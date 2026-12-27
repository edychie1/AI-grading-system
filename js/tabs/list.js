// ============================================
// 📋 成績列表、篩選、分頁、批次操作與資料檢查
// ============================================

// 分頁狀態
let currentPage = 1;
const PAGE_SIZE = 50;

// 批次選擇與三階段資料檢查狀態
let batchSelectMode = false;
let selectedRows = new Set();
let savedSortModeBeforeEdit = 'time_new';
const CHECK_STAGE_NAMES = ['X偵測', '多選偵測', '重複資料'];
let checkStage = 0;            // 0=未檢查；1=X偵測；2=多選偵測；3=重複資料
let isDataChecking = false;
let savedSortBeforeCheck = 'time_new';

function applyFilter() {
  currentPage = 1;  // 篩選條件變動時回到第一頁
  // 資料檢查進行中：重新顯示目前階段的清單
  if (isDataChecking && checkStage > 0) {
    runCheckStage();
    return;
  }
  const g = document.getElementById('filterGrade').value.trim();
  const c = document.getElementById('filterClass').value.trim();
  const s = document.getElementById('filterSeat').value.trim();

  const sortModeEl = document.getElementById('sortMode');
  const sortMode = sortModeEl ? sortModeEl.value : 'time_new';

  let result = allData.filter(d =>
    (g === "" || Number(d.grade) === Number(g)) &&
    (c === "" || Number(d.cls) === Number(c)) &&
    (s === "" || Number(d.seat) === Number(s))
  );

  result.sort((a, b) => {
    switch (sortMode) {
      case 'time_new': return b.rowIndex - a.rowIndex;
      case 'time_old': return a.rowIndex - b.rowIndex;
      case 'score_high': return b.score - a.score;
      case 'score_low': return a.score - b.score;
      case 'class': {
        const gradeA = parseFloat(String(a.grade || '').replace(/[^\d.-]/g, '')) || 0;
        const gradeB = parseFloat(String(b.grade || '').replace(/[^\d.-]/g, '')) || 0;
        const clsA = parseFloat(String(a.cls || '').replace(/[^\d.-]/g, '')) || 0;
        const clsB = parseFloat(String(b.cls || '').replace(/[^\d.-]/g, '')) || 0;
        const seatA = parseFloat(String(a.seat || '').replace(/[^\d.-]/g, '')) || 0;
        const seatB = parseFloat(String(b.seat || '').replace(/[^\d.-]/g, '')) || 0;

        if (gradeA !== gradeB) return gradeA - gradeB;
        if (clsA !== clsB) return clsA - clsB;
        return seatA - seatB;
      }
      default: return 0;
    }
  });

  filteredData = result;
  renderTable(result);
}

// HTML 轉義（防止 OCR 辨識出的異常字元破壞版面 / XSS）
function escapeHtml(val) {
  return String(val ?? '').replace(/[&<>"']/g, ch =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

// 渲染成績列表（支援分頁與批次勾選）
function renderTable(data) {
  const tbody = document.getElementById('tableBody');
  const emptyMsg = document.getElementById('emptyMsg');
  const pager = document.getElementById('tablePagination');
  if (!data || data.length === 0) {
    tbody.innerHTML = '';
    emptyMsg.style.display = 'block';
    if (pager) pager.style.display = 'none';
    return;
  }
  emptyMsg.style.display = 'none';

  // 分頁切割
  const totalPages = Math.ceil(data.length / PAGE_SIZE);
  if (currentPage > totalPages) currentPage = totalPages;
  if (currentPage < 1) currentPage = 1;
  const pageData = data.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  let allHtml = "";

  pageData.forEach((row) => {
    let dateStr = row.timestamp ? row.timestamp.replace("T", " ") : "";
    let scoreColor = row.score >= 60 ? 'text-success' : 'text-danger';
    let rowJson = JSON.stringify(row).replace(/"/g, '&quot;');

    const checkbox = batchSelectMode
      ? `<input type="checkbox" class="me-2" ${selectedRows.has(row.rowIndex) ? 'checked' : ''} onchange="toggleRowSelect(${row.rowIndex}, this.checked)">`
      : '';

    let imgBtn = "";

    // 扣分資訊顯示
    let deductionInfo = "";
    if (row.deduction_score && row.deduction_score > 0) {
      const reasons = (row.deduction_reasons || []).join('、');
      deductionInfo = `<div class="small text-danger mt-1">
        <i class="text-danger">扣${row.deduction_score}分</i>
        ${reasons ? `<br><small>(${escapeHtml(reasons)})</small>` : ''}
      </div>`;
    }

    allHtml += `<tr>
        <td><small class="text-muted">${escapeHtml(dateStr)}</small></td>
        <td>${checkbox}${escapeHtml(row.grade)}年 ${escapeHtml(row.cls)}班 ${escapeHtml(row.seat)}號</td>
        <td class="${scoreColor} fw-bold">
          ${escapeHtml(row.score)}${deductionInfo}
        </td>
        <td>${escapeHtml(row.rate)}</td>
        <td>
          ${imgBtn}
          <button class="btn btn-sm btn-outline-warning me-1" onclick="openEditModal(${rowJson})">✏️ 編輯</button>
          <button class="btn btn-sm btn-outline-info me-1" onclick="showDetail(${rowJson})">👁️ 詳情</button>
          <button class="btn btn-sm btn-outline-danger" onclick="confirmDelete(${row.rowIndex})">✖</button>
        </td>
      </tr>`;
  });

  tbody.innerHTML = allHtml;

  // 分頁控制列
  if (pager) {
    if (totalPages > 1) {
      pager.style.display = 'flex';
      pager.innerHTML = `
        <button class="btn btn-sm btn-outline-primary" ${currentPage === 1 ? 'disabled' : ''} onclick="goPage(${currentPage - 1})">◀ 上一頁</button>
        <span class="align-self-center small fw-bold">第 ${currentPage} / ${totalPages} 頁（共 ${data.length} 筆）</span>
        <button class="btn btn-sm btn-outline-primary" ${currentPage === totalPages ? 'disabled' : ''} onclick="goPage(${currentPage + 1})">下一頁 ▶</button>`;
    } else {
      pager.style.display = 'flex';
      pager.innerHTML = `<span class="align-self-center small text-muted">共 ${data.length} 筆</span>`;
    }
  }
}

function goPage(p) {
  currentPage = p;
  renderTable(filteredData);
}

function toggleRowSelect(rowIndex, checked) {
  if (checked) {
    selectedRows.add(rowIndex);
  } else {
    selectedRows.delete(rowIndex);
  }
  updateSelectedCount();
}

async function clearAllData() {
  showConfirm(
    '確認清空所有資料',
    '確定要清空所有成績和圖片嗎？<br><br>' +
    '<strong class="text-danger">這將同時刪除所有成績資料與圖片，此操作無法復原！</strong>',
    async () => {
      showLoading(true, '清空資料與圖片中...');
      try {
        await Store.request('clearAllRecords', {});
        if (Store.mode === 'local') {
          await Store.request('clearImageFolder', {});
        }
        await loadData();
        showToast('已清空所有資料', 'success');
      } catch (err) {
        showAlert('清空失敗', err.message || String(err), 'error');
      }
      showLoading(false);
    }
  );
}

// 顯示詳情邏輯
function showDetail(row) {
  const modalEl = document.getElementById('detailModal');
  if (!modalEl) return;

  let modal = bootstrap.Modal.getInstance(modalEl);
  if (modal) modal.dispose();
  modal = new bootstrap.Modal(modalEl);

  const modalDialog = modalEl.querySelector('.modal-dialog');
  if (modalDialog) {
    modalDialog.style.maxWidth = '1100px';
    modalDialog.style.width = '95%';
  }

  document.getElementById('modalInfo').innerText = `${row.grade}年${row.cls}班 ${row.seat}號`;

  // 顯示扣分資訊
  let scoreDisplay = `${row.score}分 (${row.rate})`;
  if (row.deduction_score && row.deduction_score > 0) {
    const reasons = (row.deduction_reasons || []).join('、');
    const rawScore = row.raw_score || row.score + row.deduction_score;
    scoreDisplay = `${row.score}分 (原始分: ${rawScore}分，扣${row.deduction_score}分${reasons ? ': ' + reasons : ''}) (${row.rate})`;
  }
  document.getElementById('modalScore').innerText = scoreDisplay;

  const container = document.getElementById('compareContainer');
  container.innerHTML = "";

  container.style.display = "grid";
  container.style.gridTemplateColumns = "repeat(10, 1fr)";
  container.style.gap = "10px";

  let studentAnsArr = [];
  try {
    studentAnsArr = Array.isArray(row.ans) ? row.ans :
                    (typeof row.ans === 'string' && row.ans.startsWith('[')) ? JSON.parse(row.ans) :
                    (row.ans || "").toString().includes(',') ? row.ans.split(',') : (row.ans || "").toString().split('');
  } catch (e) {
    console.error("解析答案失敗", e);
  }

  const scoreInputs = document.querySelectorAll('.score-input');
  let allItemsHtml = "";

  const gradeSpecificAns = getGradeCorrectAnswers(row.grade);
  for (let i = 0; i < 60; i++) {
    let s = (studentAnsArr[i] || "").toString().trim().toUpperCase().replace(/[^ABCDX]/g, '');
    let c = (gradeSpecificAns && gradeSpecificAns[i] ? gradeSpecificAns[i] : "").toString().trim().toUpperCase().replace(/[^ABCDX\/]/g, '');

    if (c === "") {
      allItemsHtml += `
        <div class="compare-item" style="border-radius: 8px; overflow: hidden; border: 1px solid #d1d5db; text-align: center; margin-bottom: 8px; min-width: 82px;">
          <div style="background-color: #ffffff; color: #333333; font-size: 14px; font-weight: bold; text-align: center; padding: 4px 0;">${i + 1}</div>
          <div style="background-color: #f3f4f6; color: #9ca3af; font-size: 20px; font-weight: bold; text-align: center; padding: 8px 0;">${s || "-"}</div>
          <div style="background-color: #e5e7eb; color: #6b7280; font-size: 11px; font-weight: bold; padding: 4px 2px;">無標準答案</div>
        </div>`;
    } else {
      let isCorrect = c.includes('/') ? (s.length === 1 && c.split('/').includes(s)) : (s === c);
      let bgColor = isCorrect ? '#7CC698' : '#F28B8B';
      let questionPoint = (scoreInputs[i] && scoreInputs[i].value) ? scoreInputs[i].value : 2;
      let scoreText = isCorrect ? `${questionPoint}分` : '0分';

      allItemsHtml += `
        <div class="compare-item" style="border-radius: 8px; overflow: hidden; border: 1px solid #d1d5db; text-align: center; margin-bottom: 8px; min-width: 82px; box-shadow: 0 2px 4px rgba(0,0,0,0.05);">
          <div style="background-color: #ffffff; color: #333333; font-size: 14px; font-weight: bold; text-align: center; padding: 4px 0;">${i + 1}</div>
          <div style="background-color: ${bgColor}; color: #ffffff; font-size: 20px; font-weight: bold; text-align: center; padding: 8px 0;">${s || "X"}</div>
          <div style="background-color: #ffffff; color: #333333; font-size: 11px; font-weight: bold; display: flex; width: 100%; border-top: 1px solid #d1d5db;">
            <div style="flex: 1; text-align: center; padding: 4px 2px; border-right: 1px solid #d1d5db;">正解 ${c}</div>
            <div style="flex: 1; text-align: center; padding: 4px 2px;">${scoreText}</div>
          </div>
        </div>`;
    }
  }
  container.innerHTML = allItemsHtml;
  modal.show();
}

// ============================================
// 批次選擇、排名、重複偵測
// ============================================
function toggleBatchSelect() {
  batchSelectMode = !batchSelectMode;
  selectedRows.clear();

  const btn = document.getElementById('batchSelectBtn');
  const deleteBtn = document.getElementById('batchDeleteBtn');

  if (batchSelectMode) {
    btn.innerHTML = '☑️ 取消選擇';
    btn.classList.remove('btn-outline-danger');
    btn.classList.add('btn-danger');
    deleteBtn.style.display = 'inline-block';
  } else {
    btn.innerHTML = '☐ 批次選擇';
    btn.classList.remove('btn-danger');
    btn.classList.add('btn-outline-danger');
    deleteBtn.style.display = 'none';
  }

  updateSelectedCount();
  renderTable(filteredData);
}

function updateSelectedCount() {
  document.getElementById('selectedCount').innerText = selectedRows.size;
}

async function batchDeleteSelected() {
  if (selectedRows.size === 0) {
    showToast('請先選擇要刪除的記錄', 'warning');
    return;
  }

  showConfirm('確認批次刪除', `確定要刪除選中的 ${selectedRows.size} 筆記錄嗎？`, async () => {
    showLoading(true, '批次刪除中...');
    try {
      const rowIndices = Array.from(selectedRows);
      const ids = rowIndices
        .map(idx => (allData.find(d => d.rowIndex === idx) || {}).id)
        .filter(Boolean);
      const result = await Store.request('batchDeleteRecords', { rowIndices, ids });

      if (!result || result.status !== 'error') {
        const deletedCount = result?.deleted_count ?? result?.deleted ?? rowIndices.length;
        showToast(`已刪除 ${deletedCount} 筆記錄`, 'success');
        toggleBatchSelect();
        await loadData();
      } else {
        showAlert('刪除失敗', result.message, 'error');
      }
    } catch (err) {
      showAlert('刪除錯誤', err.message, 'error');
    }
    showLoading(false);
  });
}

// ============================================
// 檢查資料：X偵測 → 多選偵測 → 重複資料（三階段）
// ============================================
function startDataCheck() {
  if (!allData || allData.length === 0) {
    showToast('目前沒有資料可檢查', 'info');
    return;
  }
  const sortEl = document.getElementById('sortMode');
  savedSortBeforeCheck = sortEl ? sortEl.value : 'time_new';
  if (sortEl) sortEl.value = 'class';
  checkStage = 1;
  isDataChecking = true;
  runCheckStage();
}

function getCheckStageList(stage) {
  const rows = allData || [];
  if (stage === 1) {
    return rows.filter(d => {
      const g = String(d.grade || '').toUpperCase();
      const c = String(d.cls || '').toUpperCase();
      const s = String(d.seat || '').toUpperCase();
      return g.includes('X') || c.includes('X') || s.includes('X');
    });
  }
  if (stage === 2) {
    return rows.filter(d => {
      const ans = d.ans || [];
      return ans.some(a => String(a || '').length > 1);
    });
  }
  if (stage === 3) {
    const groups = {};
    rows.forEach(d => {
      const key = `${d.grade}_${d.cls}_${d.seat}`;
      if (!groups[key]) groups[key] = [];
      groups[key].push(d);
    });
    const dupKeys = new Set(Object.keys(groups).filter(k => groups[k].length > 1));
    return rows.filter(d => dupKeys.has(`${d.grade}_${d.cls}_${d.seat}`));
  }
  return [];
}

function runCheckStage() {
  if (checkStage < 1 || checkStage > CHECK_STAGE_NAMES.length) {
    finishDataCheck();
    return;
  }
  const stageList = getCheckStageList(checkStage);
  if (stageList.length === 0) {
    checkStage++;
    runCheckStage();
    return;
  }
  stageList.sort((a, b) => {
    const ga = parseFloat(String(a.grade || '').replace(/[^\d.-]/g, '')) || 0;
    const gb = parseFloat(String(b.grade || '').replace(/[^\d.-]/g, '')) || 0;
    const ca = parseFloat(String(a.cls || '').replace(/[^\d.-]/g, '')) || 0;
    const cb = parseFloat(String(b.cls || '').replace(/[^\d.-]/g, '')) || 0;
    const sa = parseFloat(String(a.seat || '').replace(/[^\d.-]/g, '')) || 0;
    const sb = parseFloat(String(b.seat || '').replace(/[^\d.-]/g, '')) || 0;
    if (ga !== gb) return ga - gb;
    if (ca !== cb) return ca - cb;
    return sa - sb;
  });
  const bar = document.getElementById('dataCheckBar');
  if (bar) bar.style.display = 'flex';
  const stageLabel = document.getElementById('dataCheckStageLabel');
  if (stageLabel) stageLabel.textContent = `階段 ${checkStage} / ${CHECK_STAGE_NAMES.length}：${CHECK_STAGE_NAMES[checkStage - 1]}`;
  const hint = document.getElementById('dataCheckHint');
  if (hint) hint.textContent = `發現 ${stageList.length} 筆資料，請逐一處理；完成後按「✅ 完成檢查」進入下一階段。`;
  filteredData = stageList;
  renderTable(stageList);
}

function finishStageCheck() {
  checkStage++;
  runCheckStage();
}

function endDataCheck(done) {
  checkStage = 0;
  isDataChecking = false;
  const bar = document.getElementById('dataCheckBar');
  if (bar) bar.style.display = 'none';
  const sortEl = document.getElementById('sortMode');
  if (sortEl) sortEl.value = savedSortBeforeCheck;
  savedSortBeforeCheck = 'time_new';
  if (done) {
    showToast('✅ 檢查資料完成！三個階段皆已處理完畢！', 'success');
  }
  applyFilter();
}

function finishDataCheck() { endDataCheck(true); }
function cancelDataCheck() { endDataCheck(false); }

// 📋 匯出待覆核清單（CSV）：基本資料含 X 或多選作答的紀錄
function exportReviewList() {
  const rows = allData.filter(d => {
    const g = String(d.grade || '').toUpperCase();
    const c = String(d.cls || '').toUpperCase();
    const s = String(d.seat || '').toUpperCase();
    const hasX = g.includes('X') || c.includes('X') || s.includes('X');
    const hasMulti = (d.ans || []).some(a => String(a || '').length > 1);
    return hasX || hasMulti;
  });

  if (rows.length === 0) {
    showToast('目前沒有需要覆核的資料 🎉', 'info');
    return;
  }

  const lines = ['時間,年級,班級,座號,分數,問題類型,作答內容'];
  rows.forEach(d => {
    const g = String(d.grade || ''); const c = String(d.cls || ''); const s = String(d.seat || '');
    const hasX = [g, c, s].some(v => v.toUpperCase().includes('X'));
    const multiIdx = (d.ans || []).map((a, i) => (String(a || '').length > 1) ? (i + 1) : null).filter(v => v !== null);
    const problems = [];
    if (hasX) problems.push('基本資料含X');
    if (multiIdx.length > 0) problems.push('多選題號:' + multiIdx.join('|'));
    const csv = v => '"' + String(v).replace(/"/g, '""') + '"';
    lines.push([csv(d.timestamp || ''), csv(g), csv(c), csv(s), csv(d.score ?? ''), csv(problems.join('；')), csv((d.ans || []).join(','))].join(','));
  });

  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = '待覆核清單_' + new Date().toISOString().slice(0, 10) + '.csv';
  a.click();
  URL.revokeObjectURL(a.href);
  showToast(`已匯出 ${rows.length} 筆待覆核資料`, 'success');
}

async function showDuplicates() {
  showLoading(true, '偵測重複資料中...');
  try {
    const result = await Store.request('detectDuplicates', {});
    const groups = result?.duplicate_groups || result?.duplicates || [];
    const totalDup = result?.total_duplicates ?? groups.length;

    if (!result || result.status !== 'error') {
      if (totalDup === 0) {
        showToast('沒有發現重複的資料', 'info');
      } else {
        let msg = `發現 ${totalDup} 筆記錄有重複：<br><br>`;
        groups.forEach((group, idx) => {
          const label = group.key ? group.key.replace(/_/g, '年') + '班' : `${group.grade}年${group.cls}班 ${group.seat}號`;
          const count = group.count ?? (group.records ? group.records.length : 2);
          msg += `${idx + 1}. ${label}（共 ${count} 筆記錄）<br>`;
        });
        msg += '<br>是否要刪除重複的資料？';

        showConfirm('發現重複資料', msg, async () => {
          const toDelete = [];
          const toDeleteIds = [];
          groups.forEach(group => {
            if (Array.isArray(group.records)) {
              for (let i = 1; i < group.records.length; i++) {
                if (group.records[i].rowIndex !== undefined) toDelete.push(group.records[i].rowIndex);
                if (group.records[i].id) toDeleteIds.push(group.records[i].id);
              }
            }
          });

          if (toDelete.length > 0 || toDeleteIds.length > 0) {
            await Store.request('batchDeleteRecords', { rowIndices: toDelete, ids: toDeleteIds });
            showToast(`已刪除 ${Math.max(toDelete.length, toDeleteIds.length)} 筆記錄`, 'success');
            await loadData();
          }
        });
      }
    }
  } catch (err) {
    showAlert('偵測失敗', err.message, 'error');
  }
  showLoading(false);
}

async function showRanking() {
  const grade = document.getElementById('chartGrade').value.trim();
  const cls = document.getElementById('chartClass').value.trim();

  showLoading(true, '載入排名中...');
  try {
    const result = await Store.request('getRanking', { grade, cls });
    const ranking = Array.isArray(result) ? result : (result?.ranking || []);

    if (ranking.length > 0) {
      let html = '<div class="table-responsive"><table class="table table-sm table-hover">';
      html += '<thead class="table-dark"><tr><th>排名</th><th>班級座號</th><th>分數</th></tr></thead><tbody>';

      ranking.slice(0, 100).forEach(r => {
        const medal = r.rank === 1 ? '🥇' : r.rank === 2 ? '🥈' : r.rank === 3 ? '🥉' : `#${r.rank}`;
        const rowClass = r.rank <= 3 ? 'table-warning' : '';
        html += `<tr class="${rowClass}"><td>${medal}</td><td>${r.grade}年${r.cls}班 ${r.seat}號</td><td class="fw-bold">${r.score}</td></tr>`;
      });

      html += '</tbody></table></div>';
      showModal('成績排名', html);
    } else {
      showToast('沒有找到排名資料', 'info');
    }
  } catch (err) {
    showAlert('載入失敗', '載入排名失敗：' + err.message, 'error');
  }
  showLoading(false);
}

async function showClassComparison() {
  showLoading(true, '載入班級比較中...');
  try {
    const result = await Store.request('getClassComparison', {});
    const comparison = Array.isArray(result) ? result : (result?.comparison || []);

    if (comparison.length > 0) {
      let html = '<div class="table-responsive"><table class="table table-sm table-hover">';
      html += '<thead class="table-dark"><tr><th>班級</th><th>人數</th><th>平均分數</th><th>最高分</th><th>最低分</th></tr></thead><tbody>';

      comparison.forEach(c => {
        const avgClass = c.average >= 60 ? 'text-success' : 'text-danger';
        html += `<tr><td>${c.class}</td><td>${c.count}</td><td class="fw-bold ${avgClass}">${c.average}</td><td>${c.max}</td><td>${c.min}</td></tr>`;
      });

      html += '</tbody></table></div>';
      showModal('班級平均分數比較', html);
    } else {
      showToast('沒有找到資料', 'info');
    }
  } catch (err) {
    showAlert('載入失敗', err.message, 'error');
  }
  showLoading(false);
}

function exportExcel() { triggerExport('exportExcel', '/api/exportExcel', 'Excel'); }
function exportPDF() { triggerExport('exportPDF', '/api/exportPDF', 'PDF'); }

async function triggerExport(action, fallbackUrl, label) {
  if (!allData || allData.length === 0) {
    showNoDataModal();
    return;
  }
  if (typeof Store !== 'undefined' && Store.mode === 'cloud') {
    showLoading(true, `正在產生 ${label} 檔案...`);
    try {
      const res = await Store.request(action, {});
      if (res && res.base64) {
        const byteChars = atob(res.base64);
        const byteNums = new Array(byteChars.length);
        for (let i = 0; i < byteChars.length; i++) byteNums[i] = byteChars.charCodeAt(i);
        const mime = action === 'exportPDF'
          ? 'application/pdf'
          : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
        const blob = new Blob([new Uint8Array(byteNums)], { type: mime });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = res.filename || (action === 'exportPDF' ? '成績報表.pdf' : '成績報表.xlsx');
        a.click();
        URL.revokeObjectURL(a.href);
        showToast(`${label} 匯出完成`, 'success');
      }
    } catch (err) {
      showAlert('匯出失敗', err.message, 'error');
    }
    showLoading(false);
    return;
  }
  if (typeof nativeBridge !== 'undefined' && nativeBridge !== null) {
    nativeBridge.openUrl(fallbackUrl);
  } else {
    window.open(fallbackUrl, '_blank');
  }
}

function showNoDataModal() {
  const modalHtml = `
    <div class="modal fade" id="noDataModal" tabindex="-1">
      <div class="modal-dialog modal-dialog-centered" style="max-width:400px">
        <div class="modal-content text-center p-4">
          <div class="mb-3" style="font-size:48px;">📭</div>
          <h5 class="fw-bold mb-2">尚無資料可匯出</h5>
          <p class="text-muted mb-4">請先上傳閱卷產生成績後再試</p>
          <div>
            <button type="button" class="btn btn-secondary px-4" data-bs-dismiss="modal">返回</button>
          </div>
        </div>
      </div>
    </div>`;
  const wrapper = document.createElement('div');
  wrapper.innerHTML = modalHtml;
  document.body.appendChild(wrapper);
  const modal = new bootstrap.Modal(wrapper.querySelector('#noDataModal'));
  modal.show();
  wrapper.querySelector('#noDataModal').addEventListener('hidden.bs.modal', () => wrapper.remove());
}