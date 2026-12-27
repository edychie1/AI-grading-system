// 本機模式：直接對接 127.0.0.1:5000 的 V2 Flask 後端（零改動）
const LocalClient = (() => {
  const BASE = () => localStorage.getItem('localApiUrl') || 'http://127.0.0.1:5000';

  const LOCAL_MAP = {
    getDashboardData:  ['POST', '/api/getDashboardData'],
    saveGradeData:     ['POST', '/api/saveGradeData'],
    updateRecord:      ['POST', '/api/updateRecord'],
    deleteRecord:      ['POST', '/api/deleteRecord'],
    batchDeleteRecords:['POST', '/api/batchDeleteRecords'],
    clearAllRecords:   ['POST', '/api/clearAllRecords'],
    detectDuplicates:  ['GET',  '/api/detectDuplicates'],
    getRanking:        ['POST', '/api/getRanking'],
    getExamSummary:    ['GET',  '/api/getExamSummary'],
    getClassComparison:['GET',  '/api/getClassComparison'],
    getChartData:      ['POST', '/api/getChartData'],
    saveCorrectAnswer: ['POST', '/api/saveCorrectAnswer'],
    listAnswerSets:    ['GET',  '/api/listAnswerSets'],
    saveAnswerSet:     ['POST', '/api/saveAnswerSet'],
    loadAnswerSet:     ['POST', '/api/loadAnswerSet'],
    deleteAnswerSet:   ['POST', '/api/deleteAnswerSet'],
    getGradeAnswerMap: ['GET',  '/api/getGradeAnswerMap'],
    saveGradeAnswerMap:['POST', '/api/saveGradeAnswerMap'],
    getConfig:         ['POST', '/api/getConfig'],
    saveConfig:        ['POST', '/api/saveConfig'],
    devLogin:          ['POST', '/api/devLogin'],
    devStatus:         ['GET',  '/api/devStatus'],
    devLogout:         ['POST', '/api/devLogout'],
    exportExcel:       ['GET',  '/api/exportExcel'],
    exportPDF:         ['GET',  '/api/exportPDF'],
    analyzeErrors:    ['POST', '/api/analyzeErrors'],
    getAnalysisHistory:['GET', '/api/getAnalysisHistory'],
    getAnalysisDetail: ['POST', '/api/getAnalysisDetail'],
    deleteAnalysis:   ['POST', '/api/deleteAnalysis'],
    openImageFolder:   ['POST', '/api/openImageFolder'],
    clearImageFolder:  ['POST', '/api/clearImageFolder'],
    getGasConfig:      ['GET',  '/api/getGasConfig'],
    saveGasConfig:     ['POST', '/api/saveGasConfig'],
    uploadToGas:       ['POST', '/api/uploadToGas'],
    testGasConnection: ['POST', '/api/testGasConnection'],
    getSortedDataFromGas:['POST','/api/getSortedDataFromGas'],
    getGeminiConfig:   ['GET',  '/api/getGeminiConfig'],
    saveGeminiConfig:  ['POST', '/api/saveGeminiConfig'],
    getImageLocationConfig: ['POST', '/api/getImageLocationConfig'],
    saveImageLocationConfig:['POST', '/api/saveImageLocationConfig'],
    getDefaultImagePath:    ['POST', '/api/getDefaultImagePath']
  };

  async function probe() {
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 1200);
      const res = await fetch(BASE() + '/api/devStatus', { signal: ctrl.signal });
      clearTimeout(t);
      return res.ok;
    } catch {
      return false;
    }
  }

  async function post(action, data = {}) {
    if (action === 'uploadImage') return { fileId: '', url: '' };
    if (action === 'devAccounts') {
      const methodMap = { list: 'GET', add: 'POST', delete: 'DELETE' };
      const method = methodMap[data.op] || 'GET';
      const res = await fetch(BASE() + '/api/devAccounts', {
        method,
        credentials: 'include',
        headers: method === 'GET' ? undefined : { 'Content-Type': 'application/json' },
        body: method === 'GET' ? undefined : JSON.stringify(data)
      });
      return res.json();
    }
    if (action === 'saveCorrectAnswer' && data && Array.isArray(data.answers)) {
      const arr = data.answers.map((ans, i) => ({ ans: ans || 'X', score: String(data.scores?.[i] ?? 0) }));
      const res = await fetch(BASE() + '/api/saveCorrectAnswer', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(arr)
      });
      return res.json();
    }
    const spec = LOCAL_MAP[action];
    if (!spec) throw new Error(`本機模式不支援 action: ${action}`);
    const [method, path] = spec;
    const res = await fetch(BASE() + path, {
      method,
      credentials: 'include',
      headers: method === 'GET' ? undefined : { 'Content-Type': 'application/json' },
      body: method === 'GET' ? undefined : JSON.stringify(data)
    });
    if (!res.ok) throw new Error(`本機 HTTP ${res.status}`);
    const ct = res.headers.get('content-type') || '';
    if (ct.includes('application/json')) return res.json();
    return res.blob();
  }

  return { BASE, probe, post };
})();