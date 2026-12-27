// ============================================
// ☁️ Google Apps Script 相關函數
// ============================================

// 載入 GAS 設定
async function loadGasConfig() {
  try {
    if (typeof Store !== 'undefined' && Store.mode === 'cloud') {
      const _u = (typeof GasClient!=='undefined' && GasClient.getUrl) ? GasClient.getUrl() : (localStorage.getItem('gasUrl') || '');
      document.getElementById('gasUrl').value = _u;
      document.getElementById('gasEnabled').checked = true;
      document.getElementById('gasAutoUpload').checked = true;
      return;
    }

    const result = await Store.request('getGasConfig', {});
    if (result && result.status === "success") {
      const config = result.config || {};
      document.getElementById('gasUrl').value = config.gas_url || localStorage.getItem('gasUrl') || '';
      document.getElementById('gasEnabled').checked = config.enabled || false;
      document.getElementById('gasAutoUpload').checked = config.auto_upload || false;
    } else {
      console.error("載入設定失敗:", result?.message);
    }
  } catch (error) {
    console.error("載入設定時發生錯誤:", error);
  }
}

// 儲存 GAS 設定
async function saveGasConfig() {
  const config = {
    gas_url: document.getElementById('gasUrl').value.trim(),
    enabled: document.getElementById('gasEnabled').checked,
    auto_upload: document.getElementById('gasAutoUpload').checked
  };

  if (config.enabled && config.gas_url && !config.gas_url.includes('script.google.com')) {
    showAlert('URL 格式錯誤', '請輸入正確的 Google Apps Script Web App URL', 'error');
    return;
  }

  // 同步寫入 localStorage 供 V3 雲端資料層即時使用
  localStorage.setItem('gasUrl', config.gas_url);

  if (typeof Store !== 'undefined' && Store.mode === 'cloud') {
    showToast('GAS Web App URL 已儲存！', 'success');
    return;
  }

  showLoading(true, '儲存設定中...');

  try {
    const result = await Store.request('saveGasConfig', config);
    if (!result || result.status !== "error") {
      showToast('設定已儲存！', 'success');
    } else {
      showAlert('儲存失敗', result.message, 'error');
    }
  } catch (error) {
    showAlert('儲存錯誤', error.message, 'error');
  }

  showLoading(false);
}

// 從 Google Sheets 獲取排序後的數據
async function getSortedDataFromGas() {
  if (typeof Store !== 'undefined' && Store.mode === 'cloud') {
    showToast('雲端模式已直接讀取 Google Sheets，無須執行此操作', 'info');
    return;
  }
  const subjectName = document.getElementById('subjectName').value.trim();
  const subjectNumber = document.getElementById('subjectNumber').value.trim();

  if (!subjectName || !subjectNumber) {
    showAlert('輸入不完整', '請輸入科目名稱和科目編號', 'warning');
    return;
  }

  showConfirm(
    '確認獲取數據',
    `確定要從 Google Sheets 獲取排序後的數據嗎？<br><br>` +
    `<strong>科目：</strong>${subjectName}<br>` +
    `<strong>編號：</strong>${subjectNumber}<br><br>` +
    `<span class="text-danger">這將覆蓋本地的成績數據。</span>`,
    async () => {
      const statusDiv = document.getElementById('uploadStatus');
      const progressBar = document.getElementById('uploadProgressBar');
      const resultDiv = document.getElementById('uploadResult');

      statusDiv.style.display = 'block';
      progressBar.style.width = '30%';
      progressBar.textContent = '準備獲取數據...';
      progressBar.classList.remove('bg-danger');
      progressBar.classList.add('progress-bar-animated', 'progress-bar-striped');

      try {
        progressBar.style.width = '70%';
        progressBar.textContent = '等待回應中...';

        const result = await Store.request('getSortedDataFromGas', {
          subject: subjectName,
          subjectNumber: subjectNumber,
          sortBy: 'grade_class_seat'
        });

        progressBar.style.width = '100%';

        if (result && result.status !== "error") {
          progressBar.classList.remove('progress-bar-animated');
          progressBar.textContent = '✅ 獲取成功！';

          const records = Array.isArray(result) ? result : (result.data || []);
          const recordCount = result.recordCount ?? records.length;

          resultDiv.innerHTML = `
            <div class="alert alert-success">
              <strong>✅ 成功從 Google Sheets 獲取排序數據！</strong><br>
              科目：${result.subject || subjectName}<br>
              編號：${result.subjectNumber || subjectNumber}<br>
              記錄數量：${recordCount}<br>
              排序方式：年級→班級→座號<br>
              <small class="text-muted">時間：${new Date().toLocaleString()}</small>
            </div>
          `;

          setTimeout(() => {
            statusDiv.style.display = 'none';
            progressBar.classList.add('progress-bar-animated');
          }, 5000);

          console.log('獲取的數據:', records);
        } else {
          progressBar.classList.remove('progress-bar-animated', 'progress-bar-striped');
          progressBar.classList.add('bg-danger');
          progressBar.textContent = '❌ 獲取失敗';

          let errorHtml = `
            <div class="alert alert-danger">
              <strong>❌ 獲取排序數據失敗！</strong><br>
              ${result?.message || '未知錯誤'}
          `;

          if (result?.diagnosis) {
            errorHtml += '<hr><strong>診斷資訊：</strong><pre style="font-size: 12px;">' + JSON.stringify(result.diagnosis, null, 2) + '</pre>';
          }

          errorHtml += `<br><small class="text-muted">時間：${new Date().toLocaleString()}</small></div>`;
          resultDiv.innerHTML = errorHtml;
        }
      } catch (error) {
        progressBar.classList.remove('progress-bar-animated', 'progress-bar-striped');
        progressBar.classList.add('bg-danger');
        progressBar.textContent = '❌ 錯誤';

        let errorMessage = error.message;
        if (error.message.includes('Failed to fetch')) {
          errorMessage = '無法連線到伺服器';
        } else if (error.message.includes('timeout')) {
          errorMessage = '連線逾時';
        }

        resultDiv.innerHTML = `
          <div class="alert alert-danger">
            <strong>獲取時發生錯誤！</strong><br>
            ${errorMessage}
            <hr>
            <small class="text-muted">技術詳情: ${error.message}</small>
            <br><small class="text-muted">時間：${new Date().toLocaleString()}</small>
          </div>
        `;

        console.error('獲取錯誤詳情:', error);
      }
    }
  );
}

// 上傳資料到 GAS
async function uploadToGas() {
  if (typeof Store !== 'undefined' && Store.mode === 'cloud') {
    showToast('雲端模式已自動同步至 Google Sheets，無須手動上傳', 'info');
    return;
  }
  const subjectName = document.getElementById('subjectName').value.trim();
  const subjectNumber = document.getElementById('subjectNumber').value.trim();

  if (!subjectName || !subjectNumber) {
    alert('❌ 請輸入科目名稱和科目編號');
    return;
  }

  if (!confirm(`確定要上傳成績資料到 Google Sheets 嗎？\n\n科目：${subjectName}\n編號：${subjectNumber}\n\n這將上傳所有成績記錄（不含圖片）。`)) {
    return;
  }

  const statusDiv = document.getElementById('uploadStatus');
  const progressBar = document.getElementById('uploadProgressBar');
  const resultDiv = document.getElementById('uploadResult');

  statusDiv.style.display = 'block';
  progressBar.style.width = '30%';
  progressBar.textContent = '準備資料中...';
  progressBar.classList.remove('bg-danger');
  progressBar.classList.add('progress-bar-animated', 'progress-bar-striped');

  try {
    progressBar.style.width = '70%';
    progressBar.textContent = '等待回應中...';

    const result = await Store.request('uploadToGas', {
      subject: subjectName,
      subjectNumber: subjectNumber
    });

    progressBar.style.width = '100%';

    if (result && result.status !== "error") {
      progressBar.classList.remove('progress-bar-animated');
      progressBar.textContent = '✅ 上傳完成！';

      const details = result.details || result || {};
      resultDiv.innerHTML = `
        <div class="alert alert-success">
          <strong>上傳成功！</strong><br>
          已上傳 ${details.uploadedRecords || 0} 筆記錄<br>
          ${details.skippedRecords || 0} 筆重複記錄已跳過<br>
          <small class="text-muted">時間：${new Date().toLocaleString()}</small>
        </div>
      `;

      setTimeout(() => {
        statusDiv.style.display = 'none';
        progressBar.classList.add('progress-bar-animated');
      }, 3000);
    } else {
      progressBar.classList.remove('progress-bar-animated', 'progress-bar-striped');
      progressBar.classList.add('bg-danger');
      progressBar.textContent = '❌ 上傳失敗';

      let errorHtml = `
        <div class="alert alert-danger">
          <strong>上傳失敗！</strong><br>
          ${result?.message || '未知錯誤'}
      `;

      if (result?.failed_records && result.failed_records.length > 0) {
        errorHtml += `<hr><strong>❌ 上傳失敗的答案卡：</strong><ul style="margin-bottom: 0; padding-left: 20px;">`;
        result.failed_records.forEach(record => {
          const name = record.name || '未知';
          let linkHtml = '';
          if (record.image_path) {
            let imgPath = record.image_path;
            if (imgPath.startsWith('http://') || imgPath.startsWith('https://')) {
              linkHtml = ` - <a href="${imgPath}" target="_blank" style="color: #0d6efd;">🖼️ 查看圖片</a>`;
            } else {
              if (imgPath.startsWith('api/image/')) {
                imgPath = imgPath.substring('api/image/'.length);
              }
              linkHtml = ` - <a href="/api/image/${imgPath}" target="_blank" style="color: #0d6efd;">🖼️ 查看圖片</a>`;
            }
          } else if (record.grade && record.cls && record.seat) {
            linkHtml = `（無圖片）`;
          }
          errorHtml += `<li>${name}${linkHtml}</li>`;
        });
        errorHtml += `</ul>`;
      }

      if (result?.diagnosis) {
        errorHtml += '<hr><strong>診斷資訊：</strong><pre style="font-size: 12px;">' + JSON.stringify(result.diagnosis, null, 2) + '</pre>';
      }

      errorHtml += `<br><small class="text-muted">時間：${new Date().toLocaleString()}</small></div>`;
      resultDiv.innerHTML = errorHtml;
    }
  } catch (error) {
    progressBar.classList.remove('progress-bar-animated', 'progress-bar-striped');
    progressBar.classList.add('bg-danger');
    progressBar.textContent = '❌ 錯誤';

    let errorMessage = error.message;
    if (error.message.includes('Failed to fetch')) {
      errorMessage = '無法連線到伺服器，請檢查網路連線或伺服器狀態';
    } else if (error.message.includes('JSON')) {
      errorMessage = '伺服器回應格式錯誤，可能是 Google Apps Script 未正確回應';
    } else if (error.message.includes('timeout')) {
      errorMessage = '連線逾時，請檢查 Google Apps Script URL 是否正確，或網路連線是否穩定';
    }

    resultDiv.innerHTML = `
      <div class="alert alert-danger">
        <strong>上傳時發生錯誤！</strong><br>
        ${errorMessage}
        <hr>
        <small class="text-muted">技術詳情: ${error.message}</small>
        <br><small class="text-muted">時間：${new Date().toLocaleString()}</small>
      </div>
    `;

    console.error('上傳錯誤詳情:', error);
  }
}