// ============================================
// ⚙️ 答案設定、答案集管理與年級對應
// ============================================

function createAnsGrid() {
  const grid = document.getElementById('ansGrid');
  if (!grid) return;
  let html = '';
  for (let i = 1; i <= 60; i++) {
    html += `<div class="ans-box">
                <div class="num">${i}</div>
                <input type="text" id="stdAns_${i}" class="ans-input" maxlength="10" placeholder="答案" title="答案 (如: A, B, A/B, AB)">
                <input type="number" id="stdScore_${i}" class="score-input" placeholder="配分" step="0.5" title="配分" oninput="calculateTotalScore()">
              </div>`;
  }
  grid.innerHTML = html;

  for (let i = 1; i <= 60; i++) {
    const ansInput = document.getElementById('stdAns_' + i);
    if (ansInput) ansInput.addEventListener('keydown', handleAnsKeydown);

    const scoreInput = document.getElementById('stdScore_' + i);
    if (scoreInput) scoreInput.addEventListener('keydown', handleScoreKeydown);
  }
}

// 快捷鍵處理函數
function handleAnsKeydown(e) {
  const currentInput = e.target;
  const currentId = currentInput.id;
  const currentNum = parseInt(currentId.split('_')[1]);

  // 1->A, 2->B, 3->C, 4->D, 5->/
  const keyMap = { '1': 'A', '2': 'B', '3': 'C', '4': 'D', '5': '/' };

  if (keyMap[e.key]) {
    e.preventDefault();
    const cursorPos = currentInput.selectionStart;
    const textBefore = currentInput.value.substring(0, cursorPos);
    const textAfter = currentInput.value.substring(cursorPos);
    currentInput.value = textBefore + keyMap[e.key] + textAfter;
    const newPos = cursorPos + 1;
    currentInput.setSelectionRange(newPos, newPos);
    return;
  }

  // Q -> 下一個答案或跳到配分
  if (e.key.toLowerCase() === 'q') {
    e.preventDefault();
    if (currentNum === 60) {
      const firstScore = document.getElementById('stdScore_1');
      if (firstScore) {
        firstScore.focus();
        firstScore.select();
      }
    } else {
      const nextAns = document.getElementById('stdAns_' + (currentNum + 1));
      if (nextAns) {
        nextAns.focus();
        nextAns.select();
      }
    }
    return;
  }

  if (e.key === 'Tab' || e.key === 'Enter') {
    e.preventDefault();
    if (currentNum < 60) {
      const nextAns = document.getElementById('stdAns_' + (currentNum + 1));
      if (nextAns) {
        nextAns.focus();
        nextAns.select();
      }
    }
  }
}

// 配分輸入框的快捷鍵處理
function handleScoreKeydown(e) {
  const currentInput = e.target;
  const currentId = currentInput.id;
  const currentNum = parseInt(currentId.split('_')[1]);

  if (e.key.toLowerCase() === 'q') {
    e.preventDefault();
    if (currentNum === 60) {
      const firstAns = document.getElementById('stdAns_1');
      if (firstAns) {
        firstAns.focus();
        firstAns.select();
      }
    } else {
      const nextScore = document.getElementById('stdScore_' + (currentNum + 1));
      if (nextScore) {
        nextScore.focus();
        nextScore.select();
      }
    }
  }

  if (e.key === 'Enter') {
    e.preventDefault();
    if (currentNum < 60) {
      const nextScore = document.getElementById('stdScore_' + (currentNum + 1));
      if (nextScore) {
        nextScore.focus();
        nextScore.select();
      }
    }
  }
}

// 清空所有答案和配分
function clearAllAnswers() {
  showConfirm('確認清空', '確定要清空所有答案和配分嗎？<br><small class="text-danger">此操作無法復原，請確認！</small>', () => {
    for (let i = 1; i <= 60; i++) {
      const ansInput = document.getElementById('stdAns_' + i);
      const scoreInput = document.getElementById('stdScore_' + i);
      if (ansInput) ansInput.value = '';
      if (scoreInput) scoreInput.value = '';
    }
    calculateTotalScore();
    showToast('已清空所有答案和配分', 'success');
  });
}

function calculateTotalScore() {
  let total = 0;
  for (let i = 1; i <= 60; i++) {
    const scoreInput = document.getElementById('stdScore_' + i);
    if (scoreInput && scoreInput.value) {
      total += Number(scoreInput.value) || 0;
    }
  }
  const display = document.getElementById('totalScoreDisplay');
  if (display) {
    if (total === 100) {
      display.className = "mb-0 fw-bold text-success";
    } else {
      display.className = "mb-0 fw-bold text-danger";
    }
    display.innerText = "總配分：" + total + " 分";
  }
}

// 收集畫面上的 60 題標準答案與配分（同時相容 V3 雲端與 V2 本機）
function _collectCurrentAnswerConfig() {
  const config = [];
  const answers = [];
  const scores = [];
  for (let i = 1; i <= 60; i++) {
    const ans = document.getElementById('stdAns_' + i).value.trim().toUpperCase() || 'X';
    const scoreStr = document.getElementById('stdScore_' + i).value.trim() || '0';
    config.push({ ans, score: scoreStr });
    answers.push(ans);
    scores.push(parseFloat(scoreStr) || 0);
  }
  return (typeof Store !== 'undefined' && Store.mode === 'local') ? config : { answers, scores };
}

// ========== 答案集管理 ==========
function renderAnswerSetManager(sets) {
  const tbody = document.getElementById('answerSetManagerBody');
  const empty = document.getElementById('answerSetManagerEmpty');
  if (!tbody) return;
  tbody.innerHTML = '';
  if (empty) empty.style.display = sets.length ? 'none' : 'block';
  sets.forEach(s => {
    const tr = document.createElement('tr');
    const srcBadge = s.source === 'excel'
      ? '<span class="badge bg-success">📥 Excel 匯入</span>'
      : '<span class="badge bg-primary">⚙️ 系統設定</span>';
    const nameJs = JSON.stringify(s.name).replace(/"/g, '&quot;');
    tr.innerHTML =
      '<td class="fw-bold">' + escapeHtml(s.name) + '</td>' +
      '<td>' + srcBadge + '</td>' +
      '<td>' + (s.question_count || 0) + ' 題</td>' +
      '<td class="text-muted small">' + escapeHtml(s.created || '') + '</td>' +
      '<td class="text-end text-nowrap">' +
        '<button class="btn btn-sm btn-outline-primary me-1" onclick="loadSetByName(' + nameJs + ')">📂 載入</button>' +
        '<button class="btn btn-sm btn-outline-danger" onclick="deleteSetByName(' + nameJs + ')">🗑️ 刪除</button>' +
      '</td>';
    tbody.appendChild(tr);
  });
}

async function loadAnswerSetsList() {
  try {
    const res = await Store.request('listAnswerSets', {});
    const sets = Array.isArray(res) ? res : ((res && (res.sets || res.answer_sets)) ? (res.sets || res.answer_sets) : []);
    renderAnswerSetManager(sets);
  } catch (e) { console.error('載入答案集列表失敗', e); }
}

function openAnswerSetManager() {
  loadAnswerSetsList();
  const modal = document.getElementById('answerSetManagerModal');
  if (modal) {
    bootstrap.Modal.getOrCreateInstance(modal).show();
  }
}

async function loadSetByName(name) {
  if (!name) return;
  try {
    const res = await Store.request('loadAnswerSet', { name });
    if (res && res.status !== 'error' && res.answers) {
      for (let i = 0; i < Math.min(60, res.answers.length); i++) {
        const ans = res.answers[i];
        if (ans !== 'X') {
          document.getElementById('stdAns_' + (i + 1)).value = ans;
        }
        if (res.scores && i < res.scores.length) {
          document.getElementById('stdScore_' + (i + 1)).value = res.scores[i] || 0;
        }
      }
      calculateTotalScore();
      // 自動設為現行標準答案
      await Store.request('saveCorrectAnswer', _collectCurrentAnswerConfig());
      showToast('已載入答案集「' + name + '」並設為現行標準答案', 'success');
      loadAnswerSetsList();
    }
  } catch (e) { showAlert('載入失敗', '載入答案集失敗：' + (e.message || e), 'error'); }
}

function deleteSetByName(name) {
  if (!name) return;
  showConfirm('確認刪除', `確定要刪除答案集「${name}」？`, async () => {
    try {
      const res = await Store.request('deleteAnswerSet', { name });
      showToast(res?.message || '答案集已刪除', res?.status === 'error' ? 'error' : 'success');
      loadAnswerSetsList();
    } catch (e) { showAlert('刪除失敗', '刪除答案集失敗：' + (e.message || e), 'error'); }
  });
}

async function saveCurrentAnswerSet() {
  const name = document.getElementById('answerSetName').value.trim();
  if (!name) { showToast('請輸入答案集名稱', 'warning'); return; }
  const answers = [];
  const scores = [];
  for (let i = 1; i <= 60; i++) {
    let ans = document.getElementById('stdAns_' + i).value.trim().toUpperCase();
    answers.push(ans || 'X');
    scores.push(parseFloat(document.getElementById('stdScore_' + i).value.trim()) || 0);
  }
  try {
    const res = await Store.request('saveAnswerSet', { name, answers, scores, source: 'system' });
    // 儲存後自動設為現行標準答案
    await Store.request('saveCorrectAnswer', _collectCurrentAnswerConfig());
    playSound('設定成功');
    showToast((res?.message || '答案集已儲存') + '，已設為現行標準答案', 'success');
    loadAnswerSetsList();
    loadGradeAnswerSetMap();
  } catch (e) { showAlert('儲存失敗', '儲存答案集失敗：' + (e.message || e), 'error'); }
}

// ========== Excel 匯入答案（自動存為答案集） ==========
function _parseAnswersExcelRows(rows) {
  const cellStr = (v) => {
    if (v === null || v === undefined) return '';
    const s = String(v).trim();
    return s.toLowerCase() === 'none' ? '' : s;
  };
  let answers = [];
  let scores = [];
  for (let i = 0; i < Math.min(60, rows.length); i++) {
    const row = rows[i] || [];
    let ans = '';
    let score = 0;
    for (let c = 0; c < row.length; c++) {
      const val = cellStr(row[c]);
      if (!val) continue;
      if (/^[A-Da-dXx]$/.test(val) || /^[A-Da-d]\/[A-Da-d]$/.test(val) || /^[A-Da-d]{2}$/.test(val)) {
        if (!ans) ans = val.toUpperCase();
      } else if (/^\d+(\.\d+)?$/.test(val)) {
        if (!score) score = parseFloat(val);
      }
    }
    if (!ans && !score) {
      for (let c = 0; c < row.length; c++) {
        const val = cellStr(row[c]);
        if (val) {
          if (!ans) ans = val.toUpperCase();
          else if (!score && /^\d+(\.\d+)?$/.test(val)) score = parseFloat(val);
        }
      }
    }
    answers.push(ans || 'X');
    scores.push(score);
  }
  if (answers.length > 0 && answers.every(a => a === 'X') && rows.length > 0) {
    answers = [];
    scores = [];
    const maxCols = rows.reduce((m, r) => Math.max(m, (r || []).length), 0);
    const firstRow = rows[0] || [];
    for (let c = 0; c < Math.min(60, maxCols); c++) {
      const val = cellStr(firstRow[c]);
      answers.push(val ? val.toUpperCase() : 'X');
      scores.push(0);
    }
    if (rows.length > 1) {
      const secondRow = rows[1] || [];
      for (let c = 0; c < Math.min(60, maxCols); c++) {
        const val = cellStr(secondRow[c]);
        if (val && /^\d+(\.\d+)?$/.test(val)) scores[c] = parseFloat(val);
      }
    }
  }
  return { answers, scores };
}

async function importAnswersFromExcel() {
  const fileInput = document.getElementById('excelImportFile');
  const file = fileInput.files[0];
  if (!file) { showToast('請先選擇 Excel 檔案', 'warning'); return; }

  document.getElementById('excelFileName').value = file.name;
  showLoading(true, '正在匯入 Excel 答案...');
  try {
    let res;
    if (typeof Store !== 'undefined' && Store.mode === 'local') {
      const formData = new FormData();
      formData.append('file', file);
      const baseUrl = (typeof LocalClient !== 'undefined') ? LocalClient.BASE() : '';
      const response = await fetch(baseUrl + '/api/importAnswersFromExcel', { method: 'POST', body: formData });
      res = await response.json();
    } else {
      if (typeof XLSX === 'undefined') throw new Error('Excel 解析元件未載入（請重新整理頁面）');
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
      const parsed = _parseAnswersExcelRows(rows);
      res = { status: 'success', answers: parsed.answers, scores: parsed.scores, message: '已從 Excel 匯入 ' + Math.min(rows.length, 60) + ' 題' };
    }
    showLoading(false);
    if (res.status === 'success' && res.answers) {
      for (let i = 0; i < Math.min(60, res.answers.length); i++) {
        const ans = res.answers[i];
        if (ans !== 'X') {
          document.getElementById('stdAns_' + (i + 1)).value = ans;
        }
        if (res.scores && i < res.scores.length && res.scores[i] > 0) {
          document.getElementById('stdScore_' + (i + 1)).value = res.scores[i];
        }
      }
      calculateTotalScore();
      // 先設為現行標準答案
      await Store.request('saveCorrectAnswer', _collectCurrentAnswerConfig());
      // 自動另存為答案集
      const defaultName = file.name.replace(/\.[^.]+$/, '');
      const setName = prompt('請輸入答案集名稱（可直接按確定）：', defaultName);
      if (setName && setName.trim()) {
        const answers = [];
        const scores = [];
        for (let i = 1; i <= 60; i++) {
          answers.push(document.getElementById('stdAns_' + i).value.trim().toUpperCase() || 'X');
          scores.push(parseFloat(document.getElementById('stdScore_' + i).value.trim()) || 0);
        }
        const saveRes = await Store.request('saveAnswerSet', { name: setName.trim(), answers, scores, source: 'excel' });
        playSound('設定成功');
        showToast((saveRes?.message || '答案集已儲存') + '，已設為現行標準答案', 'success');
        loadAnswerSetsList();
        loadGradeAnswerSetMap();
      } else {
        playSound('設定成功');
        showToast(res.message || '匯入完成，已設為現行標準答案', 'success');
      }
    } else {
      showAlert('匯入失敗', res.message || '格式不符', 'error');
    }
  } catch (e) {
    showLoading(false);
    showAlert('匯入失敗', e.message || String(e), 'error');
  }
}

// ========== 年級→答案集對應 ==========
let _gradeAnswerSets = [];

function _buildGradeOption(grade, sets, selectedVal) {
  const div = document.createElement('div');
  div.className = 'grade-selector-item';
  div.dataset.grade = grade;
  div.style.cssText = 'display:inline-flex;align-items:center;gap:4px;background:#fff;padding:4px 8px;border-radius:6px;border:1px solid #dee2e6;';

  const label = document.createElement('span');
  label.textContent = grade + '年：';
  label.style.fontWeight = 'bold';
  label.style.fontSize = '0.85rem';

  const select = document.createElement('select');
  select.id = 'gradeMap_' + grade;
  select.className = 'form-select form-select-sm';
  select.style.width = '140px';

  const emptyOpt = document.createElement('option');
  emptyOpt.value = '';
  emptyOpt.textContent = '— 不使用 —';
  select.appendChild(emptyOpt);

  sets.forEach(s => {
    const opt = document.createElement('option');
    opt.value = s.name;
    opt.textContent = s.name;
    select.appendChild(opt);
  });

  if (selectedVal) select.value = selectedVal;

  const removeBtn = document.createElement('button');
  removeBtn.type = 'button';
  removeBtn.textContent = '✕';
  removeBtn.className = 'btn btn-sm btn-outline-danger';
  removeBtn.style.cssText = 'padding:0 5px;font-size:0.75rem;line-height:1.2;';
  removeBtn.title = '移除此年級';
  removeBtn.onclick = function() { div.remove(); };

  div.appendChild(label);
  div.appendChild(select);
  div.appendChild(removeBtn);
  return div;
}

function addGradeSelector(grade, selectedVal) {
  const container = document.getElementById('gradeAnswerSetMapContainer');
  if (!grade) {
    const existing = new Set();
    container.querySelectorAll('select[id^="gradeMap_"]').forEach(s => {
      const g = parseInt(s.id.replace('gradeMap_', ''));
      if (!isNaN(g)) existing.add(g);
    });
    const available = [];
    for (let i = 1; i <= 16; i++) { if (!existing.has(i)) available.push(i); }
    if (available.length === 0) { showToast('已添加所有年級（1~16）', 'info'); return; }
    const input = prompt('請輸入年級（1~16）：\n可選：' + available.join(', '));
    if (input === null) return;
    grade = parseInt(input);
    if (isNaN(grade) || grade < 1 || grade > 16) { showToast('年級必須是1~16之間的整數', 'warning'); return; }
    if (existing.has(grade)) { showToast(grade + '年級已存在', 'warning'); return; }
  }
  const div = _buildGradeOption(String(grade), _gradeAnswerSets, selectedVal || '');
  container.appendChild(div);
}

async function loadGradeAnswerSetMap() {
  try {
    const res = await Store.request('getGradeAnswerMap', {});
    const container = document.getElementById('gradeAnswerSetMapContainer');
    if (!container) return;
    container.innerHTML = '';
    if (res && res.status !== 'error') {
      const map = res.map || {};
      const setRes = await Store.request('listAnswerSets', {});
      _gradeAnswerSets = Array.isArray(setRes)
        ? setRes
        : ((setRes && (setRes.sets || setRes.answer_sets)) ? (setRes.sets || setRes.answer_sets) : []);

      const defaultGrades = [7, 8, 9];
      const savedGrades = Object.keys(map).map(Number).filter(n => !isNaN(n));
      const allGrades = [...new Set([...defaultGrades, ...savedGrades])].sort((a, b) => a - b);

      allGrades.forEach(g => {
        container.appendChild(_buildGradeOption(String(g), _gradeAnswerSets, map[String(g)] || ''));
      });

      const ngSel = document.getElementById('noGradeAnswerSetSelect');
      if (ngSel) {
        ngSel.innerHTML = '';
        const emptyOpt = document.createElement('option');
        emptyOpt.value = '';
        emptyOpt.textContent = '未設定（自動選擇）';
        ngSel.appendChild(emptyOpt);
        _gradeAnswerSets.forEach(s => {
          const opt = document.createElement('option');
          opt.value = s.name;
          opt.textContent = s.name;
          ngSel.appendChild(opt);
        });
        const savedNg = res.noGradeAnswerSet || '';
        ngSel.value = savedNg;
        if (ngSel.value !== savedNg) ngSel.value = '';
      }
    }
  } catch (e) { console.error('載入年級對應失敗', e); }
}

async function saveGradeAnswerSetMap() {
  const map = {};
  document.querySelectorAll('#gradeAnswerSetMapContainer select').forEach(sel => {
    const g = sel.id.replace('gradeMap_', '');
    if (g && sel.value) map[g] = sel.value;
  });
  try {
    const res = await Store.request('saveGradeAnswerMap', {
      map,
      noGradeAnswerSet: (document.getElementById('noGradeAnswerSetSelect')?.value) || ''
    });
    const isErr = res && res.status === 'error';
    showToast(res?.message || '年級對應已儲存', isErr ? 'error' : 'success');
    if (!isErr) playSound('設定成功');
  } catch (e) { showAlert('儲存失敗', '儲存年級對應失敗：' + (e.message || e), 'error'); }
}

// 依年級取得對應的正確答案集
function getGradeCorrectAnswers(grade) {
  const gradeKey = String(grade || '').trim();
  let setName = gradeAnswerMap[gradeKey];
  if (!setName && (!gradeKey || gradeKey.toUpperCase() === 'X')) {
    setName = noGradeAnswerSet;
    if (!setName) {
      const first = Object.values(answerSetsLookup).find(s => (s.answers || []).some(a => String(a || '').trim()));
      if (first) setName = first.name;
    }
  }
  if (setName && answerSetsLookup[setName]) {
    return answerSetsLookup[setName].answers || [];
  }
  return globalStandardAns;
}

function getNoGradeAnswerSet() {
  const sel = document.getElementById('noGradeAnswerSetSelect');
  return (sel && sel.value) ? sel.value : '';
}

function getGradeAnswerSetMap() {
  const map = {};
  document.querySelectorAll('#gradeAnswerSetMapContainer select').forEach(sel => {
    const g = sel.id.replace('gradeMap_', '');
    if (g && sel.value) map[g] = sel.value;
  });
  return map;
}

document.addEventListener('DOMContentLoaded', function() {
  const setupTabBtn = document.querySelector('button[data-bs-target="#setup"]');
  if (setupTabBtn) {
    setupTabBtn.addEventListener('click', function() {
      setTimeout(() => {
        loadAnswerSetsList();
        const grid = document.getElementById('ansGrid');
        if (grid && grid.children.length === 0) createAnsGrid();
      }, 100);
    });
  }
  setTimeout(() => {
    loadAnswerSetsList();
    const grid = document.getElementById('ansGrid');
    if (grid && grid.children.length === 0) createAnsGrid();
  }, 500);

  const excelFileEl = document.getElementById('excelImportFile');
  if (excelFileEl) {
    excelFileEl.addEventListener('change', function() {
      if (this.files && this.files[0]) {
        document.getElementById('excelFileName').value = this.files[0].name;
      }
    });
  }

  const imageLocationTab = document.querySelector('button[data-bs-target="#image-location"]');
  if (imageLocationTab && typeof loadImageLocationConfig === 'function') {
    imageLocationTab.addEventListener('click', function() {
      setTimeout(loadImageLocationConfig, 100);
    });
  }

  const uploadTab = document.querySelector('button[data-bs-target="#upload"]');
  if (uploadTab) {
    uploadTab.addEventListener('click', function() {
      setTimeout(loadGradeAnswerSetMap, 100);
    });
  }
  setTimeout(loadGradeAnswerSetMap, 500);
});