// ============================================
// 📐 校正功能與參數載入
// ============================================
async function loadConfigParams() {
  try {
    const raw = await Store.request('getConfig', Store.mode === 'local' ? {} : { key: 'config' });
    const savedParams = (raw && raw.value && typeof raw.value === 'object' && !Array.isArray(raw.value))
      ? raw.value
      : ((raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : null);
    const allowed = new Set(Object.keys((typeof DEFAULT_PARAMS !== 'undefined' && DEFAULT_PARAMS) ? DEFAULT_PARAMS : currentConfig));
    if (savedParams && Object.keys(savedParams).length > 0) {
      for (let key in savedParams) {
        if (!allowed.has(key)) continue; // 忽略非校正/不相容欄位
        if (currentConfig.hasOwnProperty(key)) {
          currentConfig[key] = savedParams[key];
        }
      }
      // 載入自動扣分設定
      const autoDedEl = document.getElementById('autoDeductionToggle');
      if (autoDedEl && savedParams.autoDeductionEnabled !== undefined) {
        autoDedEl.checked = savedParams.autoDeductionEnabled;
      }
      const autoDedScoreEl = document.getElementById('autoDeductionScore');
      if (autoDedScoreEl && savedParams.autoDeductionScore !== undefined) {
        autoDedScoreEl.value = savedParams.autoDeductionScore;
      }
    }
  } catch (err) {
    console.error("無法載入參數:", err);
  }
}

async function initCalibration() {
  await loadConfigParams();
  const container = document.getElementById('paramControls');
  if (!container) return;

  const isDev = devLoggedIn;
  const disabledAttr = isDev ? '' : 'disabled';
  const lockHtml = isDev ? '' : '<div class="alert alert-danger py-1 px-2 small mb-2">🔒 請先開啟開發者模式才能修改校正參數</div>';

  let html = lockHtml;
  // 依 config.js 的順序顯示，僅顯示有中文標籤的校正參數（避免重複/非校正欄位）
  const keys = (typeof CONFIG_LABELS !== 'undefined' && CONFIG_LABELS)
    ? Object.keys(CONFIG_LABELS)
    : Object.keys(currentConfig);
  for (const key of keys) {
    if (!(key in currentConfig)) continue;
    let labelName = (typeof configLabels !== 'undefined' && configLabels && configLabels[key]) ? configLabels[key] : key;
    let val = currentConfig[key];
    if (typeof val === 'boolean') {
      let checked = val ? 'checked' : '';
      html += `<div class="mb-2 row align-items-center">
                <label class="col-7 col-form-label small fw-bold" style="font-size:12px;">${labelName}</label>
                <div class="col-5">
                  <div class="form-check form-switch m-0 d-flex justify-content-center">
                    <input class="form-check-input" type="checkbox" ${checked} style="transform: scale(1.3);"
                           ${disabledAttr}
                           onchange="currentConfig['${key}'] = this.checked">
                  </div>
                </div>
              </div>`;
    } else if (Array.isArray(val)) {
      html += `<div class="mb-2 row align-items-center">
                <label class="col-7 col-form-label small fw-bold" style="font-size:12px;">${labelName}</label>
                <div class="col-5">
                  <input type="text" class="form-control form-control-sm text-center" value="${val.join(',')}"
                         ${disabledAttr}
                         onchange="currentConfig['${key}'] = this.value.split(',').map(v => Number(v.trim())).filter(v => !isNaN(v) && v > 0)">
                </div>
              </div>`;
    } else if (typeof val === 'string') {
      html += `<div class="mb-2 row align-items-center">
                <label class="col-7 col-form-label small fw-bold" style="font-size:12px;">${labelName}</label>
                <div class="col-5">
                  <input type="text" class="form-control form-control-sm text-center" value="${val.replace(/"/g, '&quot;')}"
                         ${disabledAttr}
                         onchange="currentConfig['${key}'] = this.value.trim()">
                </div>
              </div>`;
    } else if (val !== null && typeof val === 'object') {
      html += `<div class="mb-2 row align-items-center">
                <label class="col-7 col-form-label small fw-bold" style="font-size:12px;">${labelName}</label>
                <div class="col-5">
                  <input type="text" class="form-control form-control-sm text-center"
                         value="${JSON.stringify(val).replace(/"/g, '&quot;')}"
                         ${disabledAttr}
                         onchange="try { currentConfig['${key}'] = JSON.parse(this.value); } catch(e) {}">
                </div>
              </div>`;
    } else {
      html += `<div class="mb-2 row align-items-center">
                <label class="col-7 col-form-label small fw-bold" style="font-size:12px;">${labelName}</label>
                <div class="col-5">
                  <input type="number" step="any" class="form-control form-control-sm text-center" value="${Number.isFinite(val) ? val : 0}"
                         ${disabledAttr}
                         onchange="currentConfig['${key}'] = Number(this.value)">
                </div>
              </div>`;
    }
  }
  container.innerHTML = html;

  const previewBtn = document.querySelector('#calibration .btn-warning');
  const saveBtn = document.querySelector('#calibration .btn-success');
  if (previewBtn) { previewBtn.disabled = !isDev; previewBtn.textContent = '產生預覽圖（描繪定位框）'; }
  if (saveBtn) { saveBtn.disabled = !isDev; saveBtn.textContent = '儲存並套用參數'; }
}

async function previewCalibration() {
  if (!devLoggedIn) {
    showToast('請先開啟開發者模式才能產生預覽圖', 'warning');
    return;
  }
  const fileInput = document.getElementById('calibFileInput');
  if (!fileInput || fileInput.files.length === 0) {
    showToast('請先選擇一張圖片來進行預覽！', 'warning');
    return;
  }

  showLoading(true, '使用瀏覽器引擎產生預覽圖...');
  try {
    const file = fileInput.files[0];
    let blob = file;
    if (file.type === 'application/pdf') {
      const pages = await convertPdfToImages(file);
      if (!pages || pages.length === 0) throw new Error('PDF 轉換失敗，沒有可預覽的頁面');
      blob = pages[0];
    }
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
    const placeholder = document.getElementById('calibPlaceholder');
    if (placeholder) placeholder.style.display = 'none';
  } catch (err) {
    showAlert('預覽載入失敗', err.message, 'error');
  }
  showLoading(false);
}

async function saveSystemParams() {
  if (!devLoggedIn) {
    showToast('請先開啟開發者模式才能儲存校正參數', 'warning');
    return;
  }
  showLoading(true, "儲存校正參數...");
  try {
    // 只儲存校正/辨識相關參數（排除重複/非校正欄位），並以相同 config 物件儲存
    const allowed = new Set(Object.keys((typeof DEFAULT_PARAMS !== 'undefined' && DEFAULT_PARAMS) ? DEFAULT_PARAMS : currentConfig));
    const toSave = {};
    for (const k of allowed) {
      if (currentConfig[k] !== undefined) toSave[k] = currentConfig[k];
    }
    const payload = (typeof Store !== 'undefined' && Store.mode === 'local')
      ? toSave
      : { key: 'config', value: toSave };
    const res = await Store.request('saveConfig', payload);
    if (res && res.status === 'error') {
      showAlert('權限不足', res.message || '請先開啟開發者模式才能儲存校正參數', 'warning');
    } else {
      // 以儲存值回填，確保畫面與實際一致
      for (const k in toSave) currentConfig[k] = toSave[k];
      await initCalibration();
      showToast('參數已成功儲存！', 'success');
      playSound('設定成功');
    }
  } catch (err) {
    showAlert('儲存失敗', err.message || String(err), 'error');
  }
  showLoading(false);
}