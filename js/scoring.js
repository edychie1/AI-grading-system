// 移植 app.py check_answer_correct / _resolve_no_grade_answer_set / _save_record
const Scoring = (() => {
  function getDeviceId() {
    let id = localStorage.getItem('grading_device_id');
    if (!id) {
      id = (crypto.randomUUID ? crypto.randomUUID() : 'dev-' + Date.now() + '-' + Math.random().toString(16).slice(2));
      localStorage.setItem('grading_device_id', id);
    }
    return id;
  }

  function formatTimestamp(d = new Date()) {
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
  }

  function isNoGrade(gradeStr) {
    const g = String(gradeStr || '').trim().toUpperCase();
    return g === '' || g === 'X';
  }

  function answerSetHasData(setObj) {
    return setObj && Array.isArray(setObj.answers) && setObj.answers.some((a) => String(a || '').trim() !== '' && String(a || '').trim().toUpperCase() !== 'X');
  }

  function isCorrect(studentAns, correctAns) {
    const stu = String(studentAns || '').trim().toUpperCase();
    const std = String(correctAns || '').trim().toUpperCase();
    if (!std || std === 'X' || stu === 'X' || !stu) return false;
    if (std.includes('/')) {
      const valid = std.split('/').map((s) => s.trim());
      return stu.length === 1 && valid.includes(stu);
    }
    return stu === std;
  }

  // 解析年級對應的答案集與配分（與 app.py _resolve_no_grade_answer_set 優先序 1:1 對應）
  function resolveAnswerSet({ grade, rawGrade, gradeAnswerMap = {}, noGradeAnswerSet = '', answerSets = [], defaultAnswers = [], defaultScores = [] }) {
    const lookup = {};
    answerSets.forEach((s) => { if (s && s.name) lookup[s.name] = s; });

    const gStr = String(grade || '').trim();
    const rawStr = String(rawGrade || '').trim();
    let setName = gradeAnswerMap[gStr] || (rawStr ? gradeAnswerMap[rawStr] : '');

    if (setName && lookup[setName]) {
      return { name: setName, answers: lookup[setName].answers || [], scores: lookup[setName].scores || [] };
    }

    if (isNoGrade(gStr)) {
      const ngName = String(noGradeAnswerSet || '').trim();
      if (ngName && answerSetHasData(lookup[ngName])) {
        return { name: ngName, answers: lookup[ngName].answers, scores: lookup[ngName].scores || [] };
      }
      // 後備 1：年級對應表中年級最小且有資料的答案集
      const sortedGrades = Object.keys(gradeAnswerMap).sort((a, b) => {
        const na = Number(a), nb = Number(b);
        if (!Number.isNaN(na) && !Number.isNaN(nb)) return na - nb;
        return String(a).localeCompare(String(b));
      });
      for (const g of sortedGrades) {
        const name = String(gradeAnswerMap[g] || '').trim();
        if (name && answerSetHasData(lookup[name])) {
          return { name, answers: lookup[name].answers, scores: lookup[name].scores || [] };
        }
      }
      // 後備 2：第一個有資料的答案集
      const firstValid = answerSets.find(answerSetHasData);
      if (firstValid) {
        return { name: firstValid.name, answers: firstValid.answers, scores: firstValid.scores || [] };
      }
    }

    return { name: 'default', answers: defaultAnswers, scores: defaultScores };
  }

  function calcScore(answers, correctAnswer, correctScore, info = {}, opts = {}) {
    let raw = 0;
    let correctCount = 0;
    let validCount = 0;
    const maxQ = DEFAULT_PARAMS.MAX_QUESTIONS;

    for (let i = 0; i < maxQ; i++) {
      const std = String(correctAnswer[i] || '').trim().toUpperCase();
      if (!std || std === 'X') continue;
      validCount++;
      const stu = String(answers[i] || 'X').trim().toUpperCase();
      if (isCorrect(stu, std)) {
        correctCount++;
        raw += Number(correctScore[i]) || 0;
      }
    }

    let deduction = Number(opts.deductionScore) || 0;
    const reasons = Array.isArray(opts.deductionReasons) ? [...opts.deductionReasons] : [];
    const autoEnabled = opts.autoDeduction !== undefined ? opts.autoDeduction : true;
    const autoScore = opts.autoDeductionScore !== undefined ? Number(opts.autoDeductionScore) : 5;

    const gVal = String(info.grade || '').trim().toUpperCase();
    const cVal = String(info.cls || '').trim().toUpperCase();
    const sVal = String(info.seat || '').trim().toUpperCase();
    const missingBasic = (!gVal || gVal.includes('X') || !cVal || cVal.includes('X') || !sVal || sVal.includes('X'));

    const alreadyAuto = reasons.includes('未填寫基本資料') && deduction >= autoScore;
    if (!alreadyAuto && autoEnabled && autoScore > 0 && missingBasic) {
      deduction += autoScore;
      if (!reasons.includes('未填寫基本資料')) reasons.push('未填寫基本資料');
    }

    const r1 = (v) => Math.round(v * 10) / 10;
    return {
      raw_score: r1(raw),
      deduction_score: r1(deduction),
      score: Math.max(0, r1(raw - deduction)),
      deduction_reasons: reasons,
      rate: validCount > 0 ? `${correctCount} / ${validCount}` : '0 / 0'
    };
  }

  // 將 Worker 回傳的辨識結果組裝為符合 GAS / V2 合約的紀錄
  function buildRecord(engineResult, ctx = {}) {
    const resolved = resolveAnswerSet({
      grade: engineResult.detected_grade,
      rawGrade: engineResult.raw_grade,
      gradeAnswerMap: ctx.gradeAnswerMap,
      noGradeAnswerSet: ctx.noGradeAnswerSet,
      answerSets: ctx.answerSets,
      defaultAnswers: ctx.correctAnswer,
      defaultScores: ctx.correctScore
    });

    const scored = calcScore(
      engineResult.answers,
      resolved.answers,
      resolved.scores,
      {
        grade: engineResult.detected_grade,
        cls: engineResult.detected_class,
        seat: engineResult.detected_seat
      },
      {
        autoDeduction: ctx.autoDeductionEnabled,
        autoDeductionScore: ctx.autoDeductionScore
      }
    );

    const id = crypto.randomUUID ? crypto.randomUUID() : `rec-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    return {
      id,
      timestamp: formatTimestamp(),
      device_id: getDeviceId(),
      grade: engineResult.detected_grade,
      raw_grade: engineResult.raw_grade || '',
      cls: engineResult.detected_class,
      className: engineResult.detected_class,
      seat: engineResult.detected_seat,
      score: scored.score,
      raw_score: scored.raw_score,
      deduction_score: scored.deduction_score,
      deduction_reasons: scored.deduction_reasons,
      rate: scored.rate,
      ans: engineResult.answers,
      answers: engineResult.answers,
      used_answer_set: resolved.name,
      image_id: engineResult.image_id || '',
      image_path: engineResult.image_path || ''
    };
  }

  return { isCorrect, calcScore, resolveAnswerSet, buildRecord, formatTimestamp, isNoGrade };
})();