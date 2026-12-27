// ============================================
// 🔍 Gemini API 錯題分析相關函數
// ============================================

// 初始化分析頁面
async function initAnalysisPage() {
  await loadGeminiConfig();
  await loadAnalysisHistory();

  document.querySelectorAll('input[name="inputMethod"]').forEach(radio => {
    radio.addEventListener('change', function() {
      if (this.value === 'upload') {
        document.getElementById('uploadArea').style.display = 'block';
        document.getElementById('textArea').style.display = 'none';
      } else {
        document.getElementById('uploadArea').style.display = 'none';
        document.getElementById('textArea').style.display = 'block';
      }
    });
  });
}

// 自訂模型管理
let geminiCustomModels = [];

function populateCustomModels() {
  const select = document.getElementById('geminiModel');
  if (!select) return;
  Array.from(select.querySelectorAll('option[data-custom]')).forEach(opt => opt.remove());
  geminiCustomModels.forEach(model => {
    const opt = document.createElement('option');
    opt.value = model;
    opt.textContent = model;
    opt.dataset.custom = 'true';
    select.appendChild(opt);
  });
}

function renderCustomModels() {
  const listEl = document.getElementById('customModelList');
  if (!listEl) return;
  if (geminiCustomModels.length === 0) {
    listEl.innerHTML = '<span class="text-muted small">尚無自訂模型</span>';
  } else {
    listEl.innerHTML = geminiCustomModels.map((model, i) => `
      <span class="badge bg-secondary me-1 mb-1" style="font-size: 0.85rem;">
        ${model}
        <button type="button" class="btn-close btn-close-white ms-1" style="font-size: 0.5rem; padding: 0.2rem;" onclick="removeGeminiCustomModel(${i})" title="移除"></button>
      </span>
    `).join('');
  }
  populateCustomModels();
}

function addGeminiCustomModel() {
  const input = document.getElementById('geminiCustomModelInput');
  const model = input.value.trim();
  if (!model) {
    showToast('請輸入模型名稱', 'warning');
    return;
  }
  if (geminiCustomModels.includes(model)) {
    showToast('此模型已存在', 'warning');
    input.value = '';
    return;
  }
  geminiCustomModels.push(model);
  input.value = '';
  renderCustomModels();
  showToast(`已新增自訂模型：${model}`, 'success');
}

function removeGeminiCustomModel(index) {
  geminiCustomModels.splice(index, 1);
  renderCustomModels();
}

// 載入 Gemini 設定
async function loadGeminiConfig() {
  try {
    if (typeof Store !== 'undefined' && Store.mode === 'cloud') {
      const statusEl = document.getElementById('geminiStatus');
      if (statusEl) {
        statusEl.innerHTML = '<span class="text-success">✅ 雲端模式（由 GAS 後端管理 API Key）</span>';
      }
      return;
    }

    const result = await Store.request('getGeminiConfig', {});
    if (result && result.status === "success") {
      const config = result.config || {};
      const packages = result.packages || {};

      let statusHtml = '';
      if (packages.gemini_available === false) {
        statusHtml = '<span class="text-danger">❌ google-generativeai 套件未安裝</span>';
      } else if (config.api_key_set) {
        statusHtml = `<span class="text-success">✅ 已設定 (${config.api_key_preview})</span>`;
      } else {
        statusHtml = '<span class="text-warning">⚠️ 尚未設定 API Key</span>';
      }
      document.getElementById('geminiStatus').innerHTML = statusHtml;

      geminiCustomModels = Array.isArray(config.custom_models) ? config.custom_models : [];
      renderCustomModels();
      if (config.model_name) {
        document.getElementById('geminiModel').value = config.model_name;
      }

      if (packages.docx_available === false) {
        console.warn('python-docx 套件未安裝，Word 檔案將無法解析');
      }
      if (packages.pdf_available === false) {
        console.warn('PyPDF2 套件未安裝，PDF 檔案將無法解析');
      }
    }
  } catch (error) {
    console.error("載入 Gemini 設定失敗:", error);
    const statusEl = document.getElementById('geminiStatus');
    if (statusEl) statusEl.innerHTML = '<span class="text-danger">❌ 載入失敗</span>';
  }
}

// 儲存 Gemini 設定
async function saveGeminiConfig() {
  let apiKey = document.getElementById('geminiApiKey').value.trim();
  const modelName = document.getElementById('geminiModel').value;

  apiKey = apiKey.replace(/\s/g, '');

  if (!apiKey) {
    showToast('請輸入 Gemini API Key', 'warning');
    return;
  }

  showLoading(true, '儲存 Gemini 設定中...');

  try {
    const result = await Store.request('saveGeminiConfig', {
      api_key: apiKey,
      model_name: modelName,
      enabled: true,
      custom_models: geminiCustomModels
    });

    if (!result || result.status !== "error") {
      showToast('Gemini API 設定已儲存！', 'success');
      document.getElementById('geminiApiKey').value = '';
      await loadGeminiConfig();
    } else {
      showAlert('儲存失敗', result.message, 'error');
    }
  } catch (error) {
    showAlert('儲存錯誤', error.message, 'error');
  }

  showLoading(false);
}

// 執行錯題分析
async function runErrorAnalysis() {
  const subject = document.getElementById('analysisSubject').value.trim();
  const grade = document.getElementById('analysisGrade').value.trim();
  const cls = document.getElementById('analysisClass').value.trim();
  const inputMethod = document.querySelector('input[name="inputMethod"]:checked').value;
  const modelName = document.getElementById('geminiModel')?.value || '';

  let requestData = {
    subject: subject,
    grade: grade,
    cls: cls,
    model: modelName
  };

  if (inputMethod === 'text') {
    const questionsText = document.getElementById('questionsText').value.trim();
    if (!questionsText) {
      showToast('請輸入題目內容', 'warning');
      return;
    }
    requestData.questions_content = questionsText;
    requestData.prompt = questionsText;
  } else {
    const fileInput = document.getElementById('analysisFileInput');
    if (!fileInput.files || fileInput.files.length === 0) {
      showToast('請選擇要上傳的檔案', 'warning');
      return;
    }

    const file = fileInput.files[0];
    const fileExtension = file.name.split('.').pop().toLowerCase();

    if (['jpg', 'jpeg', 'png'].includes(fileExtension) && file.size > 10 * 1024 * 1024) {
      showAlert('檔案過大', '圖片檔案過大！請選擇小於 10MB 的圖片', 'error');
      return;
    }

    showLoading(true, '讀取檔案中...');

    try {
      const fileContent = await readFileAsBase64(file);
      requestData.file_content = fileContent;
      requestData.file_type = fileExtension;
      requestData.images = ['jpg', 'jpeg', 'png'].includes(fileExtension) ? [fileContent] : [];
    } catch (error) {
      showAlert('檔案讀取失敗', error.message, 'error');
      showLoading(false);
      return;
    }
  }

  showLoading(true, '正在呼叫 Gemini API 進行分析...\n這可能需要數秒鐘，請耐心等待...');

  try {
    const result = await Store.request('analyzeErrors', requestData);

    if (result && result.status !== "error") {
      const markdownText = result.analysis ?? result.content ?? '';
      const totalStudents = result.total_students ?? (Array.isArray(allData) ? allData.length : 0);

      document.getElementById('analysisResultArea').style.display = 'block';
      document.getElementById('analysisStudentCount').textContent = `分析人數：${totalStudents} 人`;
      document.getElementById('analysisResultContent').innerHTML = marked.parse(markdownText);

      document.getElementById('analysisResultArea').scrollIntoView({ behavior: 'smooth' });

      await loadAnalysisHistory();
      showToast('分析完成！', 'success');
    } else {
      showAlert('分析失敗', result?.message || '未知錯誤', 'error');
    }
  } catch (error) {
    showAlert('分析錯誤', error.message, 'error');
  }

  showLoading(false);
}

// 讀取檔案為 Base64
function readFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const base64 = reader.result.split(',')[1];
      resolve(base64);
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

// 載入分析歷史紀錄
async function loadAnalysisHistory() {
  try {
    const result = await Store.request('getAnalysisHistory', {});
    const historyList = document.getElementById('analysisHistoryList');
    if (!historyList) return;

    const history = Array.isArray(result) ? result : (result?.history || []);

    if (history.length > 0) {
      let html = '';
      history.forEach(record => {
        const timestamp = record.timestamp ? record.timestamp.replace('T', ' ') : '';
        const gradeText = record.grade || '全部';
        const clsText = record.cls || '全部';

        html += `
          <div class="list-group-item list-group-item-action d-flex justify-content-between align-items-center">
            <div>
              <div class="fw-bold">${record.subject || '未指定科目'}</div>
              <small class="text-muted">
                📅 ${timestamp} | 📊 ${gradeText}年級 ${clsText}班 | 👥 ${record.total_students}人
              </small>
            </div>
            <div class="btn-group btn-group-sm">
              <button class="btn btn-outline-primary" onclick="viewAnalysisDetail('${record.id}')">👁️ 查看</button>
              <button class="btn btn-outline-danger" onclick="deleteAnalysisRecord('${record.id}')">🗑️</button>
            </div>
          </div>
        `;
      });
      historyList.innerHTML = html;
    } else {
      historyList.innerHTML = '<div class="text-center text-muted p-3">暫無分析紀錄</div>';
    }
  } catch (error) {
    console.error("載入歷史紀錄失敗:", error);
    const historyList = document.getElementById('analysisHistoryList');
    if (historyList) {
      historyList.innerHTML = '<div class="text-center text-danger p-3">載入失敗</div>';
    }
  }
}

// 查看分析詳情
async function viewAnalysisDetail(recordId) {
  showLoading(true, "載入分析結果...");

  try {
    const result = await Store.request('getAnalysisDetail', { id: recordId });

    if (result && result.status !== "error") {
      const record = result.record || result;
      document.getElementById('analysisResultArea').style.display = 'block';
      document.getElementById('analysisStudentCount').textContent = `分析人數：${record.total_students || 0} 人`;
      document.getElementById('analysisResultContent').innerHTML = marked.parse(record.analysis_result || record.content || '');

      document.getElementById('analysisResultArea').scrollIntoView({ behavior: 'smooth' });
      showToast('載入成功', 'success');
    } else {
      showAlert('載入失敗', result?.message || '未知錯誤', 'error');
    }
  } catch (error) {
    showAlert('載入錯誤', error.message, 'error');
  }

  showLoading(false);
}

// 刪除分析紀錄
async function deleteAnalysisRecord(recordId) {
  showConfirm('確認刪除', '確定要刪除此分析紀錄嗎？<br><small class="text-danger">此操作無法復原。</small>', async () => {
    showLoading(true, '刪除紀錄中...');

    try {
      const result = await Store.request('deleteAnalysis', { id: recordId });

      if (!result || result.status !== "error") {
        await loadAnalysisHistory();
        showToast('刪除成功', 'success');
      } else {
        showAlert('刪除失敗', result.message, 'error');
      }
    } catch (error) {
      showAlert('刪除錯誤', error.message, 'error');
    }

    showLoading(false);
  });
}