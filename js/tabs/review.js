// ============================================
// 🔍 覆核視窗、扣分調整、儲存與換頁功能
// ============================================

function initReviewGrid() {
  let html = '';
  for (let i = 1; i <= 60; i++) {
    html += `<div class="rev-box">
               <div class="rev-num">${i}</div>
               <input type="text" id="revAns_${i}" class="rev-input" maxlength="7">
             </div>`;
  }
  const grid = document.getElementById('reviewAnsGrid');
  if (!grid) return;
  grid.innerHTML = html;
  // 🌟 修正答案時即時更新紅色警示（X 未讀取 / 複選）
  if (!grid.dataset.warnBound) {
    grid.dataset.warnBound = '1';
    grid.addEventListener('input', _applyReviewWarn);
  }
}

let _reviewStdAns = [];
function _applyReviewWarn() {
  for (let i = 1; i <= 60; i++) {
    const el = document.getElementById('revAns_' + i);
    if (!el) continue;
    const val = el.value.trim().toUpperCase();
    const std = _reviewStdAns[i - 1] ? String(_reviewStdAns[i - 1]).trim().toUpperCase() : '';
    const hasStd = std !== '' && std !== 'X';
    const blankX = val === '' || val === 'X';
    const isMulti = val.length > 1;  // 複選作答（如 AB）
    const warn = isMulti || (hasStd && blankX);
    el.classList.toggle('rev-warn', warn);
    if (warn) {
      el.title = isMulti ? '複選作答，請人工確認' : '有標準答案但判讀為 X，請人工確認';
    } else {
      el.removeAttribute('title');
    }
  }
}

// 載入扣分資料（全域函數）
function loadDeductionData(row) {
  if (!row) {
    console.error("loadDeductionData: row is undefined!");
    return;
  }

  const deductionScoreEl = document.getElementById('revDeductionScore');
  const rawScoreDisplay = document.getElementById('rawScoreDisplay');
  const finalScoreDisplay = document.getElementById('finalScoreDisplay');

  for (let i = 1; i <= 8; i++) {
    const checkbox = document.getElementById('dedReason' + i);
    if (checkbox) checkbox.checked = false;
  }
  const otherReasonDiv = document.getElementById('otherReasonDiv');
  const otherReasonInput = document.getElementById('revOtherReason');
  if (otherReasonDiv) otherReasonDiv.style.display = 'none';
  if (otherReasonInput) otherReasonInput.value = '';

  const dedScore = parseFloat(row.deduction_score) || 0;
  if (deductionScoreEl) {
    deductionScoreEl.value = dedScore;
  }

  let rawScore = 0;
  if (row.raw_score !== undefined && row.raw_score !== null) {
    rawScore = parseFloat(row.raw_score) || 0;
  } else {
    const currentScore = parseFloat(row.score) || 0;
    rawScore = currentScore + dedScore;
  }

  if (rawScoreDisplay) rawScoreDisplay.textContent = rawScore;
  if (finalScoreDisplay) finalScoreDisplay.textContent = rawScore - dedScore;

  const reasons = row.deduction_reasons || [];
  reasons.forEach(reason => {
    for (let i = 1; i <= 8; i++) {
      const checkbox = document.getElementById('dedReason' + i);
      if (checkbox && checkbox.value === reason) {
        checkbox.checked = true;
        return;
      }
    }
    if (reason && !['年級填寫錯誤', '班級十位數填寫錯誤', '班級個位數填寫錯誤',
      '座號十位數填寫錯誤', '座號個位數填寫錯誤', '定位點上畫線', '考試作弊'].includes(reason)) {
      const checkbox = document.getElementById('dedReason8');
      if (checkbox) checkbox.checked = true;
      if (otherReasonDiv) otherReasonDiv.style.display = 'block';
      if (otherReasonInput) otherReasonInput.value = reason;
    }
  });

  if (deductionScoreEl) {
    deductionScoreEl.oninput = function() {
      const raw = parseFloat(rawScoreDisplay?.textContent) || 0;
      const ded = parseFloat(this.value) || 0;
      if (finalScoreDisplay) finalScoreDisplay.textContent = Math.max(0, raw - ded);
    };
  }

  const dedReason8 = document.getElementById('dedReason8');
  if (dedReason8) {
    dedReason8.onchange = function() {
      const otherDiv = document.getElementById('otherReasonDiv');
      if (otherDiv) {
        otherDiv.style.display = this.checked ? 'block' : 'none';
      }
    };
  }
}

// 重置扣分（全域函數）
function resetDeduction() {
  const deductionScore = document.getElementById('revDeductionScore');
  if (deductionScore) deductionScore.value = 0;

  for (let i = 1; i <= 8; i++) {
    const checkbox = document.getElementById('dedReason' + i);
    if (checkbox) checkbox.checked = false;
  }

  const otherReasonDiv = document.getElementById('otherReasonDiv');
  if (otherReasonDiv) otherReasonDiv.style.display = 'none';

  const rawScoreDisplay = document.getElementById('rawScoreDisplay');
  const finalScoreDisplay = document.getElementById('finalScoreDisplay');
  if (rawScoreDisplay && finalScoreDisplay) {
    finalScoreDisplay.textContent = rawScoreDisplay.textContent;
  }
}

function openEditModal(row) {
  editingRowIndex = row.rowIndex;
  reviewDirty = false;
  savedSortModeBeforeEdit = document.getElementById('sortMode').value;

  const currentIndex = filteredData.findIndex(d => d.rowIndex === row.rowIndex);
  const pageCounter = document.getElementById('editPageCounter');
  if (pageCounter) {
    pageCounter.textContent = `${currentIndex + 1}/${filteredData.length}`;
  }

  let imgPath = "";
  const rawImg = row.image_url || row.image_path || (row.image_id ? ('https://drive.google.com/thumbnail?id=' + encodeURIComponent(row.image_id) + '&sz=w1600') : "");
  if (rawImg) {
    if (rawImg.startsWith('http://') || rawImg.startsWith('https://') || rawImg.startsWith('data:')) {
      imgPath = rawImg;
    } else {
      let path = rawImg;
      if (path.startsWith('api/image/')) {
        path = path.substring('api/image/'.length);
      }
      const base = (typeof Store !== 'undefined' && Store.mode === 'local' && typeof LocalClient !== 'undefined')
        ? LocalClient.BASE() : '';
      imgPath = base + '/api/image/' + encodeURI(path);
    }
  }

  let imgElement = document.getElementById('reviewImg');
  if (imgElement) {
    imgElement.src = imgPath;
    imgElement.style.display = imgPath ? '' : 'none';
  }

  document.getElementById('revGrade').value = row.grade || "";
  document.getElementById('revClass').value = row.cls || "";
  document.getElementById('revSeat').value = row.seat || "";

  let ansArr = [];
  if (Array.isArray(row.ans)) {
    ansArr = row.ans;
  } else if (typeof row.ans === 'string') {
    try {
      ansArr = JSON.parse(row.ans);
    } catch (e) {
      ansArr = row.ans.includes(',') ? row.ans.split(',') : row.ans.split('');
    }
  }

  for (let i = 1; i <= 60; i++) {
    let revInput = document.getElementById('revAns_' + i);
    if (revInput) {
      revInput.value = ansArr[i - 1] || "";
    }
  }

  _reviewStdAns = getGradeCorrectAnswers(row.grade) || [];
  _applyReviewWarn();

  loadDeductionData(row);

  const modalEl = document.getElementById('reviewModal');
  if (modalEl) {
    let modal = bootstrap.Modal.getInstance(modalEl);
    if (!modal) {
      modal = new bootstrap.Modal(modalEl);
    }
    modal.show();

    if (!reviewModalCloseBound) {
      reviewModalCloseBound = true;
      modalEl.addEventListener('hidden.bs.modal', function () {
        document.body.style.overflow = 'auto';
        const backdrop = document.querySelector('.modal-backdrop');
        if (backdrop) backdrop.remove();

        if (isDataChecking && checkStage > 0) {
          runCheckStage();
          return;
        }

        const sortModeEl = document.getElementById('sortMode');
        if (sortModeEl) sortModeEl.value = savedSortModeBeforeEdit;
        applyFilter();
      });
    }
  }
}

async function saveEdit() {
  let grade = document.getElementById('revGrade').value.trim();
  let cls = document.getElementById('revClass').value.trim();
  let seat = document.getElementById('revSeat').value.trim();

  let newAns = [];
  for (let i = 1; i <= 60; i++) {
    let revInput = document.getElementById('revAns_' + i);
    if (revInput) {
      newAns.push(revInput.value.trim().toUpperCase());
    }
  }

  let deductionScore = parseFloat(document.getElementById('revDeductionScore')?.value) || 0;
  let deductionReasons = [];

  for (let i = 1; i <= 8; i++) {
    const checkbox = document.getElementById('dedReason' + i);
    if (checkbox && checkbox.checked) {
      deductionReasons.push(checkbox.value);
    }
  }

  if (deductionReasons.includes('其他')) {
    const otherReason = document.getElementById('revOtherReason')?.value.trim();
    if (otherReason) {
      const idx = deductionReasons.indexOf('其他');
      deductionReasons[idx] = otherReason;
    }
  }

  if (deductionReasons.length === 0) {
    if (deductionScore > 0) {
      showAlert('缺少扣分原因', '您設定了扣分分數，但尚未選取扣分原因！<br>請勾選至少一個扣分原因，否則扣分不會生效。', 'warning');
      return;
    }
    deductionScore = 0;
  }

  showLoading(true, "儲存並重新計算成績中...");
  await new Promise(resolve => setTimeout(resolve, 50));

  try {
    const rec = allData.find(d => d.rowIndex === editingRowIndex);
    const result = await Store.request('updateRecord', {
      id: rec?.id,
      rowIndex: editingRowIndex,
      grade: grade,
      className: cls,
      cls: cls,
      seat: seat,
      answers: newAns,
      ans: newAns,
      deduction_score: deductionScore,
      deduction_reasons: deductionReasons
    });

    if (result && result.status === 'error') {
      throw new Error(result.message || '伺服器修改失敗');
    }

    if (rec) {
      rec.grade = grade;
      rec.cls = cls;
      rec.seat = seat;
      rec.ans = newAns;
      rec.score = result?.score ?? rec.score;
      rec.raw_score = result?.raw_score ?? rec.raw_score;
      rec.deduction_score = result?.deduction_score ?? deductionScore;
      rec.deduction_reasons = result?.deduction_reasons ?? deductionReasons;
      rec.rate = result?.rate || rec.rate;
    }

    const filteredRec = filteredData.find(d => d.rowIndex === editingRowIndex);
    if (filteredRec) {
      filteredRec.grade = grade;
      filteredRec.cls = cls;
      filteredRec.seat = seat;
      filteredRec.ans = newAns;
      filteredRec.score = result?.score ?? filteredRec.score;
      filteredRec.raw_score = result?.raw_score ?? filteredRec.raw_score;
      filteredRec.deduction_score = result?.deduction_score ?? deductionScore;
      filteredRec.deduction_reasons = result?.deduction_reasons ?? deductionReasons;
      filteredRec.rate = result?.rate || filteredRec.rate;
    }

    const currentIndex = filteredData.findIndex(d => d.rowIndex === editingRowIndex);

    let successMsg = "✅ 修改成功！";
    const finalDeductionScore = parseFloat(result?.deduction_score) || parseFloat(deductionScore) || 0;
    if (finalDeductionScore > 0) {
      const reasons = result?.deduction_reasons || deductionReasons || [];
      const reasonsText = reasons.join('、');
      const rawScore = parseFloat(result?.raw_score) || parseFloat(rec?.raw_score) || 0;
      const finalScore = result?.score ?? rec?.score ?? 0;
      successMsg += `\n扣 ${finalDeductionScore} 分`;
      if (reasonsText) {
        successMsg += `（${reasonsText}）`;
      }
      successMsg += `\n原始分數：${rawScore} 分 → 扣完後：${finalScore} 分`;
    }

    renderTable(filteredData);
    updateHomeSummary();
    reviewDirty = false;

    if (currentIndex !== -1 && currentIndex < filteredData.length - 1) {
      showToast(successMsg, 'success');
    } else {
      showToast(successMsg + ' 這是最後一張囉！', 'success');
    }
  } catch (err) {
    showAlert('修改失敗', err.message, 'error');
  }
  showLoading(false);
}

function prevPage() {
  if (reviewDirty && !confirm("⚠️ 目前這張有尚未儲存的修改，切換後將會遺失。\n確定要離開嗎？")) return;
  let currentIndex = filteredData.findIndex(d => d.rowIndex === editingRowIndex);
  if (currentIndex > 0) {
    openEditModal(filteredData[currentIndex - 1]);
  } else {
    showToast('這已經是第一張囉！', 'info');
  }
}

function nextPage() {
  if (reviewDirty && !confirm("⚠️ 目前這張有尚未儲存的修改，切換後將會遺失。\n確定要離開嗎？")) return;
  let currentIndex = filteredData.findIndex(d => d.rowIndex === editingRowIndex);
  if (currentIndex !== -1 && currentIndex < filteredData.length - 1) {
    openEditModal(filteredData[currentIndex + 1]);
  } else {
    showToast('這已經是最後一張囉！', 'info');
  }
}

async function confirmDelete(rowIndex) {
  const rec = allData.find(d => d.rowIndex === rowIndex);
  const infoText = rec ? `${rec.grade}年${rec.cls}班 ${rec.seat}號` : `第 ${rowIndex} 筆`;
  showConfirm('確認刪除', `確定要刪除 ${infoText} 的資料嗎？<br><small class="text-danger">此操作無法復原！</small>`, async () => {
    showLoading(true, '刪除資料中...');
    await new Promise(resolve => setTimeout(resolve, 50));
    try {
      const result = await Store.request('deleteRecord', { id: rec?.id, rowIndex: rowIndex });
      if (result && result.status === 'error') throw new Error(result.message || '刪除失敗');
      await loadData();
      showToast('刪除成功', 'success');
    } catch (err) {
      showAlert('刪除失敗', err.message, 'error');
    }
    showLoading(false);
  });
}