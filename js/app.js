// ============================================
// V3 核心入口：Worker RPC / 圖片轉碼 / Store 接線 / PWA 註冊
// ============================================
pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.js';

// 1. 懶載入 opencv.js Web Worker（首次呼叫閱卷/掃描/預覽時才初始化）
window.engine = (() => {
  let worker = null;
  let seq = 0;
  const pending = new Map();

  function ensureWorker() {
    if (!worker) {
      worker = new Worker('js/engine/worker.js');
      worker.onmessage = (e) => {
        const p = pending.get(e.data.id);
        if (!p) return;
        pending.delete(e.data.id);
        e.data.ok ? p.resolve(e.data.result) : p.reject(new Error(e.data.error));
      };
      worker.onerror = (err) => {
        pending.forEach((p) => p.reject(new Error(err.message || 'Worker 執行錯誤')));
        pending.clear();
      };
    }
    return worker;
  }

  return (cmd, payload = {}, transfer = []) => new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject });
    ensureWorker().postMessage({ id, cmd, payload }, transfer);
  });
})();

// 2. 音效播放（改讀靜態 sounds/ 目錄）
function playSound(name) {
  const audio = new Audio(`sounds/${encodeURIComponent(name)}.wav`);
  audio.play().catch(() => {});
}

// 3. Blob / ImageData / JPEG Base64 互轉工具
async function blobToImageData(blob, maxWidth = 2500) {
  const bmp = await createImageBitmap(blob);
  const scale = Math.min(1, maxWidth / bmp.width);
  const w = Math.round(bmp.width * scale);
  const h = Math.round(bmp.height * scale);
  const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h });
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  return ctx.getImageData(0, 0, w, h);
}

function rgbaBufferToJpegBase64(rgbaObj, quality = 0.5) {
  const canvas = Object.assign(document.createElement('canvas'), { width: rgbaObj.w, height: rgbaObj.h });
  const ctx = canvas.getContext('2d');
  const imgData = new ImageData(new Uint8ClampedArray(rgbaObj.data), rgbaObj.w, rgbaObj.h);
  ctx.putImageData(imgData, 0, 0);
  const dataUrl = canvas.toDataURL('image/jpeg', quality);
  canvas.width = 0;
  canvas.height = 0;
  return dataUrl.split(',')[1];
}

// 4. 單張 Blob 端到端閱卷並存檔（同時供「檔案上傳」與「隨拍隨閱」共用）
window.gradeAndSaveBlob = async function gradeAndSaveBlob(blob, opts = {}) {
  const imgData = await blobToImageData(blob);
  const res = await window.engine(
    'grade',
    {
      data: imgData.data.buffer,
      w: imgData.width,
      h: imgData.height,
      params: window.currentConfig || DEFAULT_PARAMS,
      correctAnswers: window.globalStandardAns || [],
      skipAnnotate: Boolean(opts.speedMode)
    },
    [imgData.data.buffer]
  );

  if (!res.ok) return { ok: false, msg: res.msg || '定位失敗' };

  // 自動學習絕對座標（差 >2px 時更新設定）
  if (res.learnedAbs) {
    Object.assign(window.currentConfig, res.learnedAbs);
    Store.request('saveConfig', { key: 'config', value: window.currentConfig }).catch(() => {});
  }

  const record = Scoring.buildRecord(res, {
    gradeAnswerMap: getGradeAnswerSetMap(),
    noGradeAnswerSet: getNoGradeAnswerSet(),
    answerSets: Object.values(window.answerSetsLookup || {}),
    correctAnswer: window.globalStandardAns || [],
    correctScore: window.globalStandardScores || [],
    autoDeductionEnabled: document.getElementById('autoDeductionToggle')?.checked ?? true,
    autoDeductionScore: parseFloat(document.getElementById('autoDeductionScore')?.value) || 5
  });

  // 雲端模式上傳標記圖至 Drive（品質 0.50，同 V2）
  const saveMarked = (window.currentConfig && window.currentConfig.saveMarkedImages !== false);
  if (!opts.speedMode && res.annotatedRgba && Store.mode === 'cloud' && navigator.onLine && saveMarked) {
    try {
      const base64 = rgbaBufferToJpegBase64(res.annotatedRgba, 0.5);
      const today = record.timestamp.slice(0, 10);
      const up = await Store.request('uploadImage', {
        base64,
        name: `${record.grade}_${record.cls}_${record.seat}_${Date.now()}.jpg`,
        date: today,
        grade: record.grade,
        cls: record.cls
      });
      if (up && (up.fileId || up.id)) record.image_id = up.fileId || up.id;
      if (up && up.url) record.image_path = up.url;
    } catch (e) {
      console.warn('標記圖上傳失敗（成績仍會儲存）:', e);
    }
  } else if (!opts.speedMode && Store.mode === 'cloud' && navigator.onLine && saveMarked && !res.annotatedRgba) {
    console.warn('標記圖未產生（annotatedRgba 為空）');
  }

  // 雲端模式必須帶 image_id 欄位；本機模式不需要
  if (Store.mode === 'cloud' && record.image_id === undefined) record.image_id = '';

  const saved = await Store.saveRecord(record);
  if (saved && (saved.id || saved.status === 'success')) {
    record.id = record.id || saved.id;
  }
  return { ok: true, record, saved };
};

// 5. 校正預覽（使用本機 opencv.js Worker，不再依賴後端 /preview）
window.previewCalibrationV3 = async function previewCalibrationV3() {
  if (!window.devLoggedIn) {
    showToast('請先開啟開發者模式才能產生預覽圖', 'warning');
    return;
  }
  const fileInput = document.getElementById('calibFileInput');
  if (!fileInput?.files?.length) {
    showToast('請先選擇一張圖片來進行預覽！', 'warning');
    return;
  }
  showLoading(true, '使用瀏覽器引擎產生預覽圖...');
  try {
    const file = fileInput.files[0];
    const blob = file.type === 'application/pdf' ? (await convertPdfToImages(file))[0] : file;
    const imgData = await blobToImageData(blob);
    const res = await window.engine(
      'preview',
      { data: imgData.data.buffer, w: imgData.width, h: imgData.height, params: window.currentConfig },
      [imgData.data.buffer]
    );
    const b64 = rgbaBufferToJpegBase64(res.previewRgba, 0.7);
    const img = document.getElementById('calibPreviewImg');
    img.src = 'data:image/jpeg;base64,' + b64;
    img.style.display = 'block';
    document.getElementById('calibPlaceholder').style.display = 'none';
  } catch (err) {
    showAlert('預覽失敗', err.message, 'error');
  } finally {
    showLoading(false);
  }
};

// 6. 匯出檔案（GAS 回傳 { filename, base64 } 轉 Blob 下載；本機模式開 URL）
window.exportViaStore = async function exportViaStore(action, fallbackUrl) {
  if (!window.allData || window.allData.length === 0) {
    if (typeof showNoDataModal === 'function') showNoDataModal();
    return;
  }
  if (Store.mode === 'local') {
    window.open(LocalClient.BASE() + fallbackUrl, '_blank');
    return;
  }
  showLoading(true, '產生匯出檔案中...');
  try {
    const res = await Store.request(action, {});
    const bin = atob(res.base64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const blob = new Blob([bytes]);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = res.filename || (action === 'exportExcel' ? 'scores.xlsx' : 'scores.pdf');
    a.click();
    URL.revokeObjectURL(a.href);
  } catch (err) {
    showAlert('匯出失敗', err.message, 'error');
  } finally {
    showLoading(false);
  }
};

// 7. 資料模式切換與本機偵測（UI 同步由 core.js syncDataModeUI / setDataMode 處理）
window.initV3Shell = async function initV3Shell() {
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
  Store.updateSyncBadge();
  Store.flushQueue();

  // 自動偵測本機 V2 後端是否運行中（顯示切換提示橫幅）
  const localAlive = await LocalClient.probe();
  const hint = document.getElementById('localServerAlert');
  if (hint) {
    hint.classList.toggle('d-none', !(localAlive && Store.mode === 'cloud'));
  }
};

window.addEventListener('DOMContentLoaded', () => initV3Shell());