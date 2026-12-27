// ============================================
// 核心：全域狀態、顯示工具、資料載入、檔案上傳與閱卷流程、初始化
// （沿用 js/store/*、js/scoring.js、js/app.js 既有模組，不重複實作）
// ============================================

// ---------- 全域狀態（V2 內嵌腳本沿用；var 使其成為 window 屬性，供跨檔案與 inline handler 使用） ----------
var allData = [];
var filteredData = [];
var globalStandardAns = [];
var globalStandardScores = [];
var gradeAnswerMap = {};
var noGradeAnswerSet = '';
var answerSetsLookup = {};
var editingRowIndex = -1;
var reviewDirty = false;
var reviewModalCloseBound = false;
var pendingQueue = [];
var _autoStartAfterSelect = false;
var currentConfig = Object.assign({}, (typeof DEFAULT_PARAMS !== 'undefined') ? DEFAULT_PARAMS : {});
var configLabels = (typeof CONFIG_LABELS !== 'undefined') ? CONFIG_LABELS : {};

// ============================================
// 顯示工具
// ============================================
function showLoading(show, text) {
  const el = document.getElementById('loading');
  if (!el) return;
  el.style.display = show ? 'flex' : 'none';
  if (text) {
    const t = document.getElementById('loadingText');
    if (t) t.innerText = text;
  }
}

function createToastContainer() {
  const container = document.createElement('div');
  container.id = 'toastContainer';
  container.className = 'toast-container position-fixed bottom-0 end-0 p-3';
  container.style.zIndex = '9999';
  document.body.appendChild(container);
  return container;
}

function showToast(message, type = 'info', duration = 3000) {
  const toastContainer = document.getElementById('toastContainer') || createToastContainer();
  const toastId = 'toast-' + Date.now();
  const icons = { success: '✅', error: '❌', warning: '⚠️', info: 'ℹ️' };
  const bgColors = {
    success: 'bg-success',
    error: 'bg-danger',
    warning: 'bg-warning text-dark',
    info: 'bg-info text-dark'
  };
  const toastHtml = `
    <div id="${toastId}" class="toast ${bgColors[type]}" role="alert" aria-live="assertive" aria-atomic="true" data-bs-delay="${duration}">
      <div class="toast-header ${bgColors[type]} text-white">
        <strong class="me-auto">${icons[type]} 提示</strong>
        <button type="button" class="btn-close btn-close-white" data-bs-dismiss="toast"></button>
      </div>
      <div class="toast-body text-white">${message}</div>
    </div>`;
  toastContainer.insertAdjacentHTML('beforeend', toastHtml);
  const toastEl = document.getElementById(toastId);
  const toast = new bootstrap.Toast(toastEl);
  toast.show();
  toastEl.addEventListener('hidden.bs.toast', () => toastEl.remove());
}

function showModal(title, content) {
  const modalHtml = `
    <div class="modal fade" id="tempModal" tabindex="-1">
      <div class="modal-dialog modal-dialog-scrollable">
        <div class="modal-content">
          <div class="modal-header">
            <h5 class="modal-title">${title}</h5>
            <button type="button" class="btn-close" data-bs-dismiss="modal"></button>
          </div>
          <div class="modal-body">${content}</div>
        </div>
      </div>
    </div>`;
  const modalEl = document.createElement('div');
  modalEl.innerHTML = modalHtml;
  document.body.appendChild(modalEl);
  const modal = new bootstrap.Modal(modalEl.querySelector('#tempModal'));
  modal.show();
  modalEl.querySelector('#tempModal').addEventListener('hidden.bs.modal', () => modalEl.remove());
}

function showAlert(title, message, type = 'info') {
  const icons = { success: '✅', error: '❌', warning: '⚠️', info: 'ℹ️' };
  const content = `
    <div class="text-center py-2">
      <div style="font-size: 3rem;">${icons[type]}</div>
      <p class="mt-3 mb-0">${message}</p>
    </div>
    <div class="text-center mt-3">
      <button class="btn btn-${type === 'error' ? 'danger' : type === 'success' ? 'success' : type === 'warning' ? 'warning' : 'primary'}" data-bs-dismiss="modal">確定</button>
    </div>`;
  showModal(title, content);
}

function showConfirm(title, message, onConfirm) {
  const content = `
    <div class="text-center py-2">
      <p class="mt-2 mb-0">${message}</p>
    </div>
    <div class="text-center mt-3">
      <button class="btn btn-secondary me-2" data-bs-dismiss="modal">取消</button>
      <button class="btn btn-primary" id="confirmBtn">確定</button>
    </div>`;
  showModal(title, content);
  document.getElementById('confirmBtn').onclick = () => {
    const modalEl = document.getElementById('tempModal');
    if (modalEl) bootstrap.Modal.getInstance(modalEl).hide();
    onConfirm();
  };
}

function showErrorListModal(title, failedFiles) {
  const itemsHtml = (failedFiles || []).map((r, idx) => `
    <div class="error-list-item">
      <div class="file-name">${idx + 1}. ${r.fileName || '未知檔案'}</div>
      <div class="error-msg">${r.errorMsg || '未知錯誤'}</div>
    </div>`).join('');
  const content = `
    <div class="alert alert-warning mb-3">
      <strong>共 ${(failedFiles || []).length} 張答案卡閱卷失敗</strong>
      <br><small class="text-muted">請檢查圖片是否清晰、定位點是否完整</small>
    </div>
    <div class="error-list-container">${itemsHtml}</div>
    <div class="text-center mt-3">
      <button class="btn btn-secondary" data-bs-dismiss="modal">關閉</button>
    </div>`;
  showModal(title, content);
}

// === ⌨️ 快捷鍵說明 Modal ===
function showShortcutsHelp() {
  const content = `
    <div class="table-responsive">
      <table class="table table-sm shortcut-table">
        <thead class="table-light">
          <tr><th>按鍵</th><th>功能</th><th>適用區域</th></tr>
        </thead>
        <tbody>
          <tr><td><kbd>1</kbd></td><td>輸入 A</td><td>答案設定區</td></tr>
          <tr><td><kbd>2</kbd></td><td>輸入 B</td><td>答案設定區</td></tr>
          <tr><td><kbd>3</kbd></td><td>輸入 C</td><td>答案設定區</td></tr>
          <tr><td><kbd>4</kbd></td><td>輸入 D</td><td>答案設定區</td></tr>
          <tr><td><kbd>5</kbd> / <kbd>/</kbd></td><td>輸入 / (多選答案分隔)</td><td>答案設定區</td></tr>
          <tr><td><kbd>Q</kbd> / <kbd>Enter</kbd></td><td>跳到下一題</td><td>答案設定區</td></tr>
          <tr><td><kbd>←</kbd> / <kbd>→</kbd></td><td>左右移動游標</td><td>全域</td></tr>
          <tr><td><kbd>↑</kbd> / <kbd>↓</kbd></td><td>上下移動 / 切換分頁</td><td>答案輸入框</td></tr>
          <tr><td><kbd>Tab</kbd></td><td>切換到配分欄位</td><td>答案設定區</td></tr>
          <tr><td><kbd>Shift+Tab</kbd></td><td>切換回答案欄位</td><td>答案設定區</td></tr>
          <tr><td><kbd>Delete</kbd> / <kbd>Backspace</kbd></td><td>清除當前輸入</td><td>全域</td></tr>
          <tr><td><kbd>Esc</kbd></td><td>關閉 Modal / 取消操作</td><td>全域</td></tr>
        </tbody>
      </table>
    </div>
    <div class="alert alert-info mt-3 small">
      <strong>💡 提示：</strong> 在答案設定頁面，輸入答案後按 <kbd>Enter</kbd> 或 <kbd>Q</kbd> 可快速跳到下一題，大幅提升輸入效率。
    </div>`;
  showModal('⌨️ 快捷鍵對照表', content);
}

// ============================================
// 字型設定
// ============================================
function applyFontSettingsToBody(sizePct, family) {
  let styleEl = document.getElementById('fontScaleStyle');
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = 'fontScaleStyle';
    document.head.appendChild(styleEl);
  }
  const zoom = sizePct / 100;
  styleEl.textContent = `
    html { font-size: ${sizePct}%; }
    body { font-family: ${family || "'Segoe UI', sans-serif"}; }
    .container { zoom: ${zoom}; }
    .modal { font-size: ${(1 / zoom).toFixed(4)}rem; }
  `;
}

function loadFontSettings() {
  const sizeEl = document.getElementById('fontSizeSelect');
  const familyEl = document.getElementById('fontFamilySelect');
  if (!sizeEl || !familyEl) return;
  const savedSize = localStorage.getItem('fontSize') || '100';
  const savedFamily = localStorage.getItem('fontFamily') || '';
  sizeEl.value = savedSize;
  familyEl.value = savedFamily;
  applyFontSettingsToBody(parseInt(savedSize), savedFamily);
}

function applyFontSettings(evt) {
  if (evt) evt.stopPropagation();
  const sizeEl = document.getElementById('fontSizeSelect');
  const familyEl = document.getElementById('fontFamilySelect');
  if (!sizeEl || !familyEl) return;
  const size = sizeEl.value;
  const family = familyEl.value;
  localStorage.setItem('fontSize', size);
  localStorage.setItem('fontFamily', family);
  applyFontSettingsToBody(parseInt(size), family);
}

// ============================================
// 資料載入
// ============================================
async function loadData() {
  const firstLoad = !allData || allData.length === 0;
  if (firstLoad) showLoading(true, '讀取資料中...');
  try {
    const res = await Store.request('getDashboardData', {});
    allData = res.records || [];
    allData.forEach((d, i) => { if (d.rowIndex === undefined) d.rowIndex = i; });

    const ansData = res.correctAnswer;
    const scoreData = res.correctScore || [];
    if (Array.isArray(ansData)) {
      globalStandardAns = ansData;
    } else if (typeof ansData === 'string') {
      globalStandardAns = ansData.includes(',') ? ansData.split(',') : ansData.split('');
    } else {
      globalStandardAns = [];
    }
    globalStandardScores = scoreData;

    gradeAnswerMap = res.gradeAnswerMap || res.grade_answer_map || {};
    noGradeAnswerSet = res.noGradeAnswerSet || res.no_grade_answer_set || '';
    answerSetsLookup = {};
    (res.answerSets || res.answer_sets || []).forEach(s => { answerSetsLookup[s.name] = s; });

    for (let i = 1; i <= 60; i++) {
      const inputAns = document.getElementById('stdAns_' + i);
      const inputScore = document.getElementById('stdScore_' + i);
      if (inputAns) inputAns.value = globalStandardAns[i - 1] || '';
      if (inputScore) inputScore.value = scoreData[i - 1] !== undefined ? scoreData[i - 1] : '';
    }

    calculateTotalScore();
    applyFilter();
    updateHomeSummary();
  } catch (err) {
    showAlert('讀取失敗', err.message || String(err), 'error');
  }
  showLoading(false);
}

// 首頁即時摘要：總筆數 / 今日閱卷 / 待覆核（含 X）
function updateHomeSummary() {
  try {
    const totalEl = document.getElementById('homeTotalCount');
    if (!totalEl) return;
    const now = new Date();
    const todayStr = now.getFullYear() + '-' +
      String(now.getMonth() + 1).padStart(2, '0') + '-' +
      String(now.getDate()).padStart(2, '0');
    let todayCount = 0, xCount = 0;
    allData.forEach(d => {
      if (String(d.timestamp || '').startsWith(todayStr)) todayCount++;
      const gr = String(d.grade || '').toUpperCase();
      const cl = String(d.cls || '').toUpperCase();
      const st = String(d.seat || '').toUpperCase();
      if (gr.includes('X') || cl.includes('X') || st.includes('X')) xCount++;
    });
    totalEl.textContent = allData.length;
    document.getElementById('homeTodayCount').textContent = todayCount;
    const xEl = document.getElementById('homePendingCount');
    xEl.textContent = xCount;
    xEl.className = xCount > 0 ? 'display-5 fw-bold text-danger' : 'display-5 fw-bold text-success';
  } catch (e) { console.error('更新首頁摘要失敗', e); }
}

// ============================================
// 自動扣分設定
// ============================================
async function saveAutoDeductionSetting() {
  const enabled = !!(document.getElementById('autoDeductionToggle') || {}).checked;
  const scoreEl = document.getElementById('autoDeductionScore');
  const score = parseFloat(scoreEl && scoreEl.value) || 5;
  currentConfig.autoDeductionEnabled = enabled;
  currentConfig.autoDeductionScore = score;
  try {
    if (Store.mode === 'local') {
      await Store.request('saveConfig', { autoDeductionEnabled: enabled, autoDeductionScore: score });
    } else {
      const raw = await Store.request('getConfig', { key: 'config' });
      const base = (raw && raw.value && typeof raw.value === 'object' && !Array.isArray(raw.value))
        ? raw.value
        : ((raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : {});
      base.autoDeductionEnabled = enabled;
      base.autoDeductionScore = score;
      await Store.request('saveConfig', { key: 'config', value: base });
    }
    if (typeof playSound === 'function') playSound('設定成功');
  } catch (err) {
    console.error('儲存自動扣分設定失敗:', err);
  }
}

// ============================================
// 圖片存檔位置（本機模式走 V2 API；雲端模式僅存標記圖開關）
// ============================================
async function loadImageLocationConfig() {
  try {
    if (Store.mode === 'local') {
      const res = await Store.request('getImageLocationConfig', {});
      const cfg = (res && res.config) ? res.config : {};
      const p = document.getElementById('currentImagePath');
      if (p) p.value = cfg.save_path || '';
      const sm = document.getElementById('saveMarkedImages');
      if (sm) sm.checked = cfg.save_marked_images !== false;
      const ac = document.getElementById('autoCreateFolders');
      if (ac) ac.checked = cfg.auto_create_folders !== false;
    } else {
      const p = document.getElementById('currentImagePath');
      if (p) p.value = '（雲端模式：標記圖自動上傳至 Google Drive）';
      // 從雲端 config 載入「儲存標記圖」設定
      try {
        const raw = await Store.request('getConfig', { key: 'config' });
        const cfg = (raw && raw.value && typeof raw.value === 'object' && !Array.isArray(raw.value)) ? raw.value : (raw || {});
        const sm = document.getElementById('saveMarkedImages');
        if (sm && cfg.saveMarkedImages !== undefined) sm.checked = cfg.saveMarkedImages !== false;
      } catch {}
    }
    const sm = document.getElementById('saveMarkedImages');
    currentConfig.saveMarkedImages = sm ? sm.checked : true;
  } catch (err) {
    console.error('載入圖片存檔設定失敗:', err);
  }
}

async function saveImageLocation() {
  const smEl = document.getElementById('saveMarkedImages');
  const acEl = document.getElementById('autoCreateFolders');
  const saveMarked = smEl ? smEl.checked : true;
  const autoCreate = acEl ? acEl.checked : true;
  currentConfig.saveMarkedImages = saveMarked;

  if (Store.mode !== 'local') {
    try {
      // 僅更新 saveMarkedImages，不覆蓋校正參數
      const raw = await Store.request('getConfig', { key: 'config' });
      const base = (raw && raw.value && typeof raw.value === 'object' && !Array.isArray(raw.value)) ? raw.value : ((raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : {});
      base.saveMarkedImages = saveMarked;
      await Store.request('saveConfig', { key: 'config', value: base });
      showToast('圖片儲存設定已儲存（雲端）', 'success');
      if (typeof playSound === 'function') playSound('設定成功');
    } catch (err) {
      showAlert('儲存失敗', err.message || String(err), 'error');
    }
    return;
  }

  const pathEl = document.getElementById('currentImagePath');
  const savePath = (pathEl ? pathEl.value : '').trim();
  if (!savePath) {
    showAlert('路徑為空', '請輸入有效的儲存路徑', 'warning');
    return;
  }
  showLoading(true, '儲存設定中...');
  try {
    const res = await Store.request('saveImageLocationConfig', {
      save_path: savePath,
      save_marked_images: saveMarked,
      auto_create_folders: autoCreate
    });
    if (res && res.status === 'success') {
      showToast('圖片存檔位置設定已儲存！', 'success');
      if (typeof playSound === 'function') playSound('設定成功');
    } else {
      showAlert('儲存失敗', (res && res.message) || '未知錯誤', 'error');
    }
  } catch (err) {
    showAlert('儲存錯誤', err.message || String(err), 'error');
  }
  showLoading(false);
}

async function resetImagePath() {
  if (Store.mode !== 'local') {
    showToast('重置存檔路徑僅限本機模式', 'warning');
    return;
  }
  const pathEl = document.getElementById('currentImagePath');
  try {
    const data = await Store.request('getDefaultImagePath', {});
    const defaultPath = (data && data.default_path) || 'scores';
    showConfirm('確認重置', `確定要重置為預設路徑（${defaultPath}）嗎？`, () => {
      if (pathEl) pathEl.value = defaultPath;
      showToast('已重置為預設路徑，請記得點擊「儲存設定」按鈕保存變更', 'success');
    });
  } catch (err) {
    showConfirm('確認重置', '確定要重置為預設路徑嗎？', () => {
      if (pathEl) pathEl.value = 'scores';
      showToast('已重置', 'success');
    });
  }
}

function browseFolder() {
  if (Store.mode !== 'local') {
    showToast('瀏覽資料夾僅限本機模式', 'warning');
    return;
  }
  const pathEl = document.getElementById('currentImagePath');
  const currentPath = pathEl ? pathEl.value : '';
  const newPath = prompt('請輸入圖片儲存資料夾路徑（例如：D:\\score 或 C:\\Users\\YourName\\Documents）：', currentPath);
  if (newPath && newPath.trim() !== '') {
    if (/^[a-zA-Z]:[\\\/]/.test(newPath) || newPath.includes('\\')) {
      if (pathEl) pathEl.value = newPath.trim();
      showToast('路徑已更新，請記得點擊「儲存設定」按鈕保存變更', 'success');
    } else {
      showAlert('路徑格式錯誤', '請使用完整路徑（例如：D:\\score）', 'error');
    }
  }
}

async function openImageFolder() {
  if (Store.mode !== 'local') {
    showToast('開啟圖片資料夾僅限本機模式', 'info');
    return;
  }
  try {
    await Store.request('openImageFolder', {});
    showToast('已開啟圖片資料夾', 'success');
  } catch (err) {
    showAlert('開啟失敗', err.message || String(err), 'error');
  }
}

// ============================================
// 資料模式切換（設定 > 資料模式與存檔位置）
// ============================================
function syncDataModeUI() {
  const isCloud = Store.mode === 'cloud';
  const cloud = document.getElementById('dataModeCloud');
  const local = document.getElementById('dataModeLocal');
  if (cloud) cloud.checked = isCloud;
  if (local) local.checked = !isCloud;
  const badge = document.getElementById('currentModeBadge');
  if (badge) {
    badge.textContent = isCloud ? '雲端模式' : '本機模式';
    badge.className = 'badge ' + (isCloud ? 'bg-light text-primary' : 'bg-light text-success');
  }
}

function setDataMode(mode) {
  Store.setMode(mode);
  syncDataModeUI();
  showToast(Store.mode === 'cloud' ? '已切換為 ☁️ 雲端模式（GAS）' : '已切換為 💻 本機模式（127.0.0.1:5000）', 'info');
  if (typeof loadData === 'function') loadData();
}

// 導覽列同步徽章 onclick 用
function flushQueue() {
  Store.flushQueue();
}

// ============================================
// 圖片 / PDF 前處理
// ============================================
function compressImage(file) {
  return new Promise((resolve) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.src = url;
    img.onload = () => {
      URL.revokeObjectURL(url);
      const canvas = document.createElement('canvas');
      const scale = Math.min(1, 2500 / img.width);
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      canvas.toBlob(resolve, 'image/jpeg', 0.95);
      img.src = '';
    };
  });
}

async function convertPdfToImages(file) {
  const arrayBuffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
  const blobs = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const viewport = page.getViewport({ scale: 2.0 });
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    canvas.height = viewport.height;
    canvas.width = viewport.width;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport: viewport }).promise;
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.95));
    blobs.push(blob);
    canvas.width = 0;
    canvas.height = 0;
  }
  pdf.destroy();
  return blobs;
}

// ============================================
// 拖放上傳與待閱卷佇列（兩段式：先選取、再開始閱卷）
// ============================================
function handleDragOver(e) {
  e.preventDefault();
  e.stopPropagation();
  document.getElementById('dropZone').classList.add('dragover');
  document.getElementById('dropZoneText').textContent = '釋放滑鼠開始上傳...';
}

function handleDragLeave(e) {
  e.preventDefault();
  e.stopPropagation();
  document.getElementById('dropZone').classList.remove('dragover');
  document.getElementById('dropZoneText').textContent = '拖放檔案到此處，或點擊選擇檔案';
}

function handleDrop(e) {
  e.preventDefault();
  e.stopPropagation();
  document.getElementById('dropZone').classList.remove('dragover');
  document.getElementById('dropZoneText').textContent = '拖放檔案到此處，或點擊選擇檔案';
  const files = e.dataTransfer.files;
  if (files.length > 0) collectFiles(files, false);
}

function startFileSelection() {
  const fileInput = document.getElementById('fileInput');
  if (fileInput) {
    fileInput.value = '';
    fileInput.click();
  }
}

function onFilesSelected(fileList) {
  const autoStart = _autoStartAfterSelect;
  _autoStartAfterSelect = false;
  collectFiles(fileList, autoStart);
}

function collectFiles(fileList, autoStart) {
  if (!fileList || fileList.length === 0) return;
  const validFiles = [];
  for (const f of fileList) {
    const isImage = f.type.startsWith('image/');
    const isPdf = f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf');
    if (isImage || isPdf) {
      validFiles.push(f);
    } else {
      showToast(`已略過不支援的檔案: ${f.name}`, 'warning');
    }
  }
  if (validFiles.length === 0) return;
  validFiles.forEach(f => pendingQueue.push({ kind: 'file', file: f }));
  const inputEl = document.getElementById('fileInput');
  if (inputEl) inputEl.value = '';
  showToast(`${autoStart ? '已選取' : '已加入'} ${validFiles.length} 個檔案`, 'success');
  renderPendingFileList();
  if (autoStart) {
    const files = pendingQueue.map(e => e.file);
    pendingQueue = [];
    renderPendingFileList();
    handleFiles(files);
  }
}

function entryName(entry) {
  return entry.file.name;
}

function renderPendingFileList() {
  const area = document.getElementById('pendingListArea');
  const list = document.getElementById('pendingList');
  const countEl = document.getElementById('pendingCount');
  const arrowEl = document.getElementById('pendingToggleArrow');
  if (!area || !list) return;
  if (pendingQueue.length === 0) {
    area.style.display = 'none';
    list.innerHTML = '';
    return;
  }
  area.style.display = 'block';
  if (countEl) countEl.textContent = pendingQueue.length;
  list.innerHTML = '';
  pendingQueue.forEach((e, idx) => {
    const name = entryName(e);
    const sizeText = `<span class="badge bg-light text-dark">${(e.file.size / (1024 * 1024)).toFixed(2)} MB</span>`;
    const isPdf = /\.pdf$/i.test(name);
    const item = document.createElement('div');
    item.className = 'list-group-item d-flex align-items-center gap-2 py-2';
    item.innerHTML =
      '<span>' + (isPdf ? '📄' : '🖼️') + '</span>' +
      '<span class="text-truncate flex-grow-1">' + escapeHtml(name) + '</span>' +
      sizeText +
      `<button class="btn btn-sm btn-outline-danger" title="移除" onclick="removePendingFile(${idx})">✕</button>`;
    list.appendChild(item);
  });
  if (arrowEl) arrowEl.textContent = (list.style.display === 'none') ? '▸' : '▾';
}

function togglePendingList() {
  const list = document.getElementById('pendingList');
  const arrowEl = document.getElementById('pendingToggleArrow');
  if (!list || pendingQueue.length === 0) return;
  const show = list.style.display !== 'block';
  list.style.display = show ? 'block' : 'none';
  if (arrowEl) arrowEl.textContent = show ? '▾' : '▸';
}

function removePendingFile(idx) {
  pendingQueue.splice(idx, 1);
  renderPendingFileList();
}

function clearPendingFiles() {
  pendingQueue = [];
  renderPendingFileList();
}

function fallbackToFileInput() {
  const fileInput = document.getElementById('fileInput');
  if (fileInput) {
    _autoStartAfterSelect = true;
    fileInput.value = '';
    fileInput.click();
  } else {
    showToast('找不到檔案輸入元素', 'error');
  }
}

function startGrading() {
  if (pendingQueue && pendingQueue.length > 0) {
    const files = pendingQueue.filter(e => e.kind === 'file').map(e => e.file);
    pendingQueue = [];
    renderPendingFileList();
    if (files.length > 0) {
      handleFiles(files);
      return;
    }
  }
  fallbackToFileInput();
}

// ============================================
// 並列演算數量
// ============================================
function setConcurrency(value) {
  const sel = document.getElementById('concurrencySelect');
  if (!sel) return;
  if (value > 6 && !(typeof devLoggedIn !== 'undefined' && devLoggedIn)) {
    sel.value = '6';
    return;
  }
  const opt = sel.querySelector(`option[value="${value}"]`);
  if (opt) sel.value = String(value);
}

function getConcurrency() {
  const sel = document.getElementById('concurrencySelect');
  const v = sel ? parseInt(sel.value) : 2;
  return (isNaN(v) || v < 1) ? 2 : v;
}

// ============================================
// 🚀 檔案閱卷主流程（V3：瀏覽器 opencv.js 引擎，直接閱卷並存檔）
// ============================================
async function handleFiles(files) {
  if (!files || files.length === 0) return;

  const processArea = document.getElementById('processArea');
  const logBox = document.getElementById('logConsole');
  const finishMsg = document.getElementById('finishMsg');
  if (processArea) processArea.style.display = 'block';
  if (logBox) logBox.innerHTML = '';
  if (finishMsg) finishMsg.style.display = 'none';
  showLoading(true, '處理中...');

  const speedModeEl = document.getElementById('speedMode');
  const speedMode = (speedModeEl && speedModeEl.offsetParent !== null) ? speedModeEl.checked : false;
  const stableModeEl = document.getElementById('stableMode');
  const stableMode = (stableModeEl && stableModeEl.checked) === true;
  const effectiveConcurrency = stableMode ? 1 : getConcurrency();

  const startTime = performance.now();
  let successCount = 0;
  let failCount = 0;
  let imagesTotal = 0;
  let imagesDone = 0;
  const results = [];

  // 日誌緩衝區：減少 DOM 更新頻率
  let logBuffer = [];
  let lastLogTime = performance.now();
  const LOG_FLUSH_INTERVAL = 400;

  function flushLog() {
    if (!logBuffer.length || !logBox) { logBuffer = []; return; }
    const fragment = document.createDocumentFragment();
    logBuffer.forEach(({ msg, isError }) => {
      const div = document.createElement('div');
      div.innerText = msg;
      if (isError) div.style.color = '#ff4444';
      fragment.appendChild(div);
    });
    logBox.appendChild(fragment);
    logBox.scrollTop = logBox.scrollHeight;
    logBuffer = [];
    lastLogTime = performance.now();
  }

  function bufferedLog(msg, isError = false) {
    logBuffer.push({ msg, isError });
    const now = performance.now();
    if (now - lastLogTime > LOG_FLUSH_INTERVAL) flushLog();
  }

  try {
    // 展開所有檔案為圖片 blob（PDF 逐頁轉換）
    const items = [];
    for (let fi = 0; fi < files.length; fi++) {
      const file = files[fi];
      const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
      try {
        if (isPdf) {
          bufferedLog(`📄 [${fi + 1}/${files.length}] 轉換 PDF: ${file.name.length > 30 ? file.name.substring(0, 27) + '...' : file.name}`);
          const pages = await convertPdfToImages(file);
          pages.forEach((blob, pi) => {
            items.push({ blob, fileIndex: fi, displayName: file.name, pageLabel: pages.length > 1 ? ` (第${pi + 1}/${pages.length}頁)` : '' });
          });
        } else {
          const blob = await compressImage(file);
          items.push({ blob, fileIndex: fi, displayName: file.name, pageLabel: '' });
        }
      } catch (err) {
        bufferedLog(`  ❌ [${fi + 1}/${files.length}] 預處理失敗: ${err.message}`, true);
        results.push({ success: false, fileName: file.name, errorMsg: err.message });
        failCount++;
      }
    }
    imagesTotal = items.length;

    bufferedLog(`\n⚡ 準備處理 ${items.length} 張圖片（最多 ${effectiveConcurrency} 張同時運算）...`);
    if (stableMode) bufferedLog(`🐢 穩定模式已啟用：並行 1、每張間隔 1 秒、每 100 張休息 3 秒`);
    if (speedMode) bufferedLog(`⚡ 速度模式已啟用：不標記存圖，速度提升`);
    flushLog();

    let nextIdx = 0;
    async function worker() {
      while (nextIdx < items.length) {
        const item = items[nextIdx++];
        const tag = `[${item.fileIndex + 1}/${files.length}]${item.pageLabel}`;
        try {
          const graded = await gradeAndSaveBlob(item.blob, { speedMode });
          imagesDone++;
          if (graded && graded.ok) {
            successCount++;
            const rec = graded.record || {};
            const queued = graded.saved && graded.saved.queued;
            bufferedLog(`  ✅ ${tag} 辨識完成，${rec.grade}年${rec.cls}班 座號 ${rec.seat}${queued ? '（已離線暫存）' : ''}`);
            results.push({ success: true, fileName: item.displayName });
          } else {
            failCount++;
            const msg = (graded && graded.msg) || '閱卷失敗';
            bufferedLog(`  ❌ ${tag} 失敗: ${msg}`, true);
            results.push({ success: false, fileName: item.displayName, errorMsg: msg });
          }
        } catch (err) {
          imagesDone++;
          failCount++;
          bufferedLog(`  ❌ ${tag} 例外: ${err.message}`, true);
          results.push({ success: false, fileName: item.displayName, errorMsg: err.message });
        }
        if (stableMode) {
          if (imagesDone % 100 === 0) {
            bufferedLog(`  😴 穩定模式：已處理 ${imagesDone} 張，休息 3 秒讓裝置喘口氣...`);
            await new Promise(r => setTimeout(r, 3000));
          } else {
            await new Promise(r => setTimeout(r, 1000));
          }
        }
      }
    }

    const workerCount = Math.max(1, Math.min(effectiveConcurrency, items.length));
    const workerPromises = [];
    for (let w = 0; w < workerCount; w++) workerPromises.push(worker());
    await Promise.all(workerPromises);
    flushLog();

    const endTime = performance.now();
    const totalTime = ((endTime - startTime) / 1000).toFixed(2);
    const avgTime = imagesTotal > 0 ? (totalTime / imagesTotal).toFixed(2) : '0';

    bufferedLog(`\n========================================`);
    bufferedLog(`📊 處理統計:`);
    bufferedLog(`  總計: ${imagesTotal} 張（${files.length} 個檔案）`);
    bufferedLog(`  成功: ${successCount} 張`);
    bufferedLog(`  失敗: ${failCount} 張`);
    bufferedLog(`  總耗時: ${totalTime} 秒`);
    bufferedLog(`  平均: ${avgTime} 秒/張`);
    bufferedLog(`  並列演算數量: ${effectiveConcurrency}`);
    if (stableMode) bufferedLog(`  模式: 🐢 穩定模式`);
    if (speedMode) bufferedLog(`  模式: ⚡ 速度模式 (不存標記圖)`);
    else bufferedLog(`  模式: 📸 完整模式 (含存檔)`);
    bufferedLog(`========================================`);

    const failedFiles = results.filter(r => !r.success);
    if (failedFiles.length > 0) {
      bufferedLog(`\n❌ 失敗的檔案列表:`);
      failedFiles.forEach((r, idx) => {
        bufferedLog(`  ${idx + 1}. ${r.fileName || '未知'} - ${r.errorMsg || '未知錯誤'}`);
      });
    } else {
      bufferedLog(`\n🎉 全部檔案閱卷成功，沒有失敗的檔案！`);
    }
    flushLog();

    if (failedFiles.length > 0) {
      showErrorListModal('⚠️ 閱卷完成但有部分失敗', failedFiles);
    }

    if (finishMsg) {
      finishMsg.style.display = 'block';
      if (failedFiles.length > 0) {
        finishMsg.className = 'alert alert-warning mt-2';
        finishMsg.innerHTML = `⚠️ 處理完畢，但有 <strong>${failedFiles.length} 張失敗</strong>，請查看上方日誌了解詳細原因。`;
      } else {
        finishMsg.className = 'alert alert-success mt-2';
        finishMsg.innerHTML = `🎉 閱卷完成！全部 <strong>${successCount} 張成功</strong>，沒有失敗的檔案！`;
      }
    }
    playSound(failedFiles.length > 0 ? '錯誤' : '閱卷完成');

    await loadData();
  } catch (err) {
    console.error('handleFiles 錯誤:', err);
    bufferedLog(`❌ 處理過程發生錯誤: ${err.message}`, true);
    flushLog();
    showToast(`處理失敗: ${err.message}`, 'error');
  }
  showLoading(false);
}

// ============================================
// 初始化
// ============================================
window.addEventListener('load', function () {
  syncDataModeUI();
  if (typeof createAnsGrid === 'function') createAnsGrid();
  if (typeof loadFontSettings === 'function') loadFontSettings();
  if (typeof checkDevStatus === 'function') checkDevStatus();
  if (typeof loadConfigParams === 'function') loadConfigParams();
  if (typeof initReviewGrid === 'function') initReviewGrid();
  if (typeof loadData === 'function') loadData();
  if (typeof loadGradeAnswerSetMap === 'function') loadGradeAnswerSetMap();
  if (typeof loadImageLocationConfig === 'function') loadImageLocationConfig();

  // 覆核視窗內任何輸入變動都標記為「未儲存」
  const reviewModalEl = document.getElementById('reviewModal');
  if (reviewModalEl) {
    reviewModalEl.addEventListener('input', function () { reviewDirty = true; });
  }
});
