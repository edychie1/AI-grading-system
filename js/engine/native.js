// ============================================
// V3 單機版原生引擎橋接：以本機 Python/OpenCV 取代 opencv.js Web Worker
// 僅由桌面版 /v3/index.html 注入，不影響 GitHub Pages 瀏覽器版
// ============================================
(function () {
  function rgbaToJpegBase64(rgba, quality) {
    const canvas = document.createElement('canvas');
    canvas.width = rgba.w;
    canvas.height = rgba.h;
    const ctx = canvas.getContext('2d');
    const imgData = new ImageData(new Uint8ClampedArray(rgba.data), rgba.w, rgba.h);
    ctx.putImageData(imgData, 0, 0);
    const url = canvas.toDataURL('image/jpeg', quality == null ? 0.9 : quality);
    canvas.width = 0;
    canvas.height = 0;
    return url.split(',')[1];
  }

  async function postV3(path, body) {
    const resp = await fetch(path, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    if (!resp.ok) throw new Error(`原生引擎 HTTP ${resp.status}`);
    return resp.json();
  }

  async function jpegBase64ToRgba(dataUrl) {
    const img = new Image();
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = () => reject(new Error('預覽圖解碼失敗'));
      img.src = dataUrl;
    });
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0);
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    canvas.width = 0;
    canvas.height = 0;
    return { data: imageData.data.buffer, w: imageData.width, h: imageData.height };
  }

  window.engine = async function (cmd, payload = {}, transfer = []) {
    if (cmd === 'ping') return { ready: true };

    if (cmd === 'grade') {
      const image = rgbaToJpegBase64(payload, 0.95);
      const res = await postV3('/api/v3/grade', {
        image,
        params: payload.params || {},
        correctAnswers: payload.correctAnswers || [],
        skipAnnotate: Boolean(payload.skipAnnotate)
      });
      return res;
    }

    if (cmd === 'preview') {
      const image = rgbaToJpegBase64(payload, 0.95);
      const res = await postV3('/api/v3/preview', {
        image,
        params: payload.params || {}
      });
      if (!res.ok) throw new Error(res.msg || '預覽失敗');
      const previewRgba = await jpegBase64ToRgba(res.previewBase64);
      const modeTag = res.read_mode === 'absolute' ? 'ABS' : 'LEFT-ANCHOR';
      return {
        ok: true,
        previewRgba,
        detectedCount: res.anchor_count || 0,
        modeTag
      };
    }

    if (cmd === 'detect') {
      const image = rgbaToJpegBase64(payload, 0.95);
      return postV3('/api/v3/detect', { image });
    }

    throw new Error(`未知原生引擎指令: ${cmd}`);
  };

  window.V3_NATIVE_ENGINE = true;

  window.initV3Shell = async function initV3Shell() {
    try {
      Store.setMode('local');
      const cloudRadio = document.getElementById('dataModeCloud');
      const localRadio = document.getElementById('dataModeLocal');
      if (cloudRadio) cloudRadio.disabled = true;
      if (localRadio) localRadio.checked = true;
      const hint = document.getElementById('localServerAlert');
      if (hint) hint.classList.add('d-none');
    } catch (e) {
      console.warn('單機版本機模式鎖定失敗:', e);
    }
    Store.updateSyncBadge();
    Store.flushQueue();
  };

  window.setDataMode = async function () {
    if (typeof showToast === 'function') {
      showToast('單機版固定使用本機資料庫', 'info');
    }
    if (typeof syncDataModeUI === 'function') syncDataModeUI();
  };

  window.onFilesPicked = function (paths) {
    if (!Array.isArray(paths) || paths.length === 0) return;
    if (typeof window.v3Native === 'undefined' || !window.v3Native) {
      if (typeof showToast === 'function') showToast('拖放接收尚未就緒，請稍後重試', 'warning');
      return;
    }
    window.v3Native.readV3Files(JSON.stringify(paths), function (resultJson) {
      let items = [];
      try {
        items = JSON.parse(resultJson || '[]');
      } catch (e) {
        items = [];
      }
      const files = items.map(function (it) {
        const bin = atob(it.base64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        return new File([bytes], it.name, { type: it.type || 'application/octet-stream' });
      });
      if (files.length > 0 && typeof collectFiles === 'function') {
        collectFiles(files, false);
      }
    });
  };
})();
