// ============================================
// 📊 圖表繪製區塊
// ============================================
if (typeof scoreChartInstance === 'undefined') {
  var scoreChartInstance = null;
}
if (typeof rateChartInstance === 'undefined') {
  var rateChartInstance = null;
}

function loadChartData() {
  try {
    console.log("開始載入分析...");

    const gradeInputEl = document.getElementById('chartGrade');
    const classInputEl = document.getElementById('chartClass');

    const chartGrade = gradeInputEl ? gradeInputEl.value.trim() : "";
    const chartClass = classInputEl ? classInputEl.value.trim() : "";

    let dataToChart = [];
    if (typeof allData !== 'undefined') {
      dataToChart = allData.filter(d =>
        (chartGrade === "" || Number(d.grade) === Number(chartGrade)) &&
        (chartClass === "" || Number(d.cls) === Number(chartClass))
      );
    }

    if (!dataToChart || dataToChart.length === 0) {
      showToast(`找不到符合條件（年級：${chartGrade || '全部'}, 班級：${chartClass || '全部'}）的成績資料！`, 'warning');
      document.getElementById('chartSummaryCount').innerText = `0 / 0`;
      document.getElementById('chartSummaryRate').innerText = `0%`;
      if (typeof scoreChartInstance !== 'undefined' && scoreChartInstance) scoreChartInstance.destroy();
      if (typeof rateChartInstance !== 'undefined' && rateChartInstance) rateChartInstance.destroy();
      return;
    }

    let passCount = 0;
    let totalCount = dataToChart.length;
    let distribution = { "0-59分 (不及格)": 0, "60-69分": 0, "70-79分": 0, "80-89分": 0, "90-100分": 0 };

    dataToChart.forEach(row => {
      let score = Number(row.score);
      if (score >= 60) passCount++;
      if (score < 60) distribution["0-59分 (不及格)"]++;
      else if (score < 70) distribution["60-69分"]++;
      else if (score < 80) distribution["70-79分"]++;
      else if (score < 90) distribution["80-89分"]++;
      else distribution["90-100分"]++;
    });

    document.getElementById('chartSummaryCount').innerText = `${totalCount} / ${passCount}`;
    document.getElementById('chartSummaryRate').innerText = `${totalCount > 0 ? Math.round((passCount / totalCount) * 100) : 0}%`;

    const ctxScore = document.getElementById('scoreChart');
    if (ctxScore) {
      if (typeof scoreChartInstance !== 'undefined' && scoreChartInstance) scoreChartInstance.destroy();
      scoreChartInstance = new Chart(ctxScore, {
        type: 'bar',
        data: {
          labels: Object.keys(distribution),
          datasets: [{
            label: '人數',
            data: Object.values(distribution),
            backgroundColor: 'rgba(255, 99, 132, 0.6)',
            borderColor: 'rgb(255, 99, 132)',
            borderWidth: 1
          }]
        },
        options: { responsive: true }
      });
    }

    const ctxRate = document.getElementById('rateChart');
    if (typeof globalStandardAns !== 'undefined' && globalStandardAns.length > 0) {
      const numQuestions = globalStandardAns.length > 0 ? globalStandardAns.length : 60;
      const rateData = [];
      const labels = [];

      for (let i = 0; i < numQuestions; i++) {
        let correctPeople = 0;
        let c = (globalStandardAns[i] || "").toString().trim().toUpperCase().replace(/[^ABCDX\/]/g, '');

        if (c !== "") {
          dataToChart.forEach(row => {
            let studentAnsArr = [];
            try {
              studentAnsArr = Array.isArray(row.ans) ? row.ans :
                              (typeof row.ans === 'string' && row.ans.startsWith('[')) ? JSON.parse(row.ans) :
                              (row.ans || "").toString().includes(',') ? row.ans.split(',') : (row.ans || "").toString().split('');
            } catch (e) {}

            let s = (studentAnsArr[i] || "").toString().trim().toUpperCase().replace(/[^ABCDX]/g, '');
            let isCorrect = c.includes('/') ? (s.length === 1 && c.split('/').includes(s)) : (s === c);
            if (isCorrect) correctPeople++;
          });
        }
        rateData.push(((correctPeople / totalCount) * 100).toFixed(1));
        labels.push(`第${i + 1}題`);
      }

      if (ctxRate) {
        if (typeof rateChartInstance !== 'undefined' && rateChartInstance) rateChartInstance.destroy();
        rateChartInstance = new Chart(ctxRate, {
          type: 'bar',
          data: {
            labels: labels,
            datasets: [{
              label: '答對率 (%)',
              data: rateData,
              borderColor: 'rgb(54, 162, 235)',
              backgroundColor: 'rgba(54, 162, 235, 0.6)',
              borderWidth: 1
            }]
          },
          options: {
            responsive: true,
            scales: { y: { beginAtZero: true, max: 100, title: { display: true, text: '百分比 (%)' } } }
          }
        });
      }
    } else {
      console.warn("尚未設定標準答案，無法計算各題答對率！");
      if (ctxRate) {
        if (typeof rateChartInstance !== 'undefined' && rateChartInstance) rateChartInstance.destroy();
        rateChartInstance = new Chart(ctxRate, {
          type: 'bar',
          data: {
            labels: ['無法計算'],
            datasets: [{
              label: '缺少標準答案',
              data: [0],
              backgroundColor: 'rgba(200, 200, 200, 0.5)'
            }]
          },
          options: {
            responsive: true,
            plugins: {
              title: { display: true, text: '⚠️ 系統尚未載入標準答案，請先至「答案設定」輸入', color: 'red', font: { size: 16 } }
            },
            scales: { y: { beginAtZero: true, max: 100 } }
          }
        });
      }
    }
  } catch (error) {
    console.error('loadChartData 函數執行錯誤:', error);
    showAlert('圖表載入失敗', error.message, 'error');
  }
}