// GAS API 封裝（依介面合約：POST + text/plain 避免 CORS preflight）
const GasClient = (() => {
  const DEFAULT_GAS_URL = 'https://script.google.com/macros/s/AKfycbyfDwGQ1i6BVISA06i29-ROhMpH04iykjDMCiGXf2D8UREt6ypUmnVfViryL2SknzRo/exec';
  function getUrl() {
    return (localStorage.getItem('gasUrl') || DEFAULT_GAS_URL).trim();
  }

  function setUrl(url) {
    localStorage.setItem('gasUrl', (url || '').trim());
  }

  function getDevToken() {
    return sessionStorage.getItem('devToken') || localStorage.getItem('devToken') || '';
  }

  function setDevToken(token) {
    if (token) {
      sessionStorage.setItem('devToken', token);
      localStorage.setItem('devToken', token);
    } else {
      sessionStorage.removeItem('devToken');
      localStorage.removeItem('devToken');
    }
  }

  async function post(action, data = {}) {
    const url = getUrl();
    if (!url) throw new Error('尚未設定 Google Apps Script Web App URL，請至「線上同步」或「資料模式」設定');
    const res = await fetch(url, {
      method: 'POST',
      redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action, data, token: getDevToken() })
    });
    if (!res.ok) throw new Error(`GAS HTTP ${res.status}`);
    const j = await res.json();
    if (j.ok === false) throw new Error(j.error || 'GAS 處理失敗');
    return j.data !== undefined ? j.data : j;
  }

  return { getUrl, setUrl, getDevToken, setDevToken, post };
})();