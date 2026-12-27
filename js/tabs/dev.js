// ============================================
// 🔐 開發者模式相關函數
// ============================================

var devLoggedIn = false;

async function _devAuthRequest(action, data = {}) {
  if (typeof Store !== 'undefined' && Store.mode === 'local') {
    try {
      return await LocalClient.post(action, data);
    } catch (e) {
      return await GasClient.post(action, data);
    }
  }
  return await GasClient.post(action, data);
}

async function devLogin() {
  const username = document.getElementById('devUsername').value.trim();
  const password = document.getElementById('devPassword').value.trim();

  if (!username || !password) {
    document.getElementById('devLoginError').textContent = '請輸入帳號和密碼';
    document.getElementById('devLoginError').style.display = 'block';
    return;
  }

  try {
    const result = await _devAuthRequest('devLogin', { username, password });

    if (result && result.status !== 'error') {
      if (result.token) {
        localStorage.setItem('devToken', result.token);
        sessionStorage.setItem('devToken', result.token);
      }
      document.getElementById('devLoginForm').style.display = 'none';
      document.getElementById('devPanel').style.display = 'block';
      document.getElementById('devUserDisplay').textContent = '👤 ' + username;
      devLoggedIn = true;
      await loadDevAccounts();
      initCalibration();
      refreshUploadSettings();
    } else {
      document.getElementById('devLoginError').textContent = result?.message || '帳號或密碼錯誤';
      document.getElementById('devLoginError').style.display = 'block';
    }
  } catch (error) {
    document.getElementById('devLoginError').textContent = '登入失敗：' + error.message;
    document.getElementById('devLoginError').style.display = 'block';
  }
}

async function devLogout() {
  try {
    const token = sessionStorage.getItem('devToken') || localStorage.getItem('devToken') || '';
    await _devAuthRequest('devLogout', { token });
  } catch (e) {}

  localStorage.removeItem('devToken');
  sessionStorage.removeItem('devToken');
  document.getElementById('devLoginForm').style.display = 'block';
  document.getElementById('devPanel').style.display = 'none';
  document.getElementById('devUsername').value = '';
  document.getElementById('devPassword').value = '';
  document.getElementById('devLoginError').style.display = 'none';
  devLoggedIn = false;
  initCalibration();
  var curVal = getConcurrency();
  if (curVal > 6) setConcurrency(6);
  refreshUploadSettings();
}

async function checkDevStatus() {
  try {
    const token = sessionStorage.getItem('devToken') || localStorage.getItem('devToken') || '';
    const result = await _devAuthRequest('devStatus', { token });
    devLoggedIn = Boolean(result && (result.logged_in === true || (result.ok === true && result.username)));

    if (devLoggedIn) {
      document.getElementById('devLoginForm').style.display = 'none';
      document.getElementById('devPanel').style.display = 'block';
      document.getElementById('devUserDisplay').textContent = '👤 ' + (result.username || '');
      await loadDevAccounts();
    }
    initCalibration();
    refreshUploadSettings();
  } catch (e) {}
}

function refreshUploadSettings() {
  const speedSection = document.getElementById('speedModeSection');
  const devOpts = document.querySelectorAll('#concurrencySelect .dev-only-opt');
  const devHint = document.getElementById('devModeHint');
  if (speedSection) speedSection.style.display = devLoggedIn ? 'block' : 'none';
  devOpts.forEach(o => { o.hidden = !devLoggedIn; });
  if (devHint) devHint.style.display = devLoggedIn ? 'none' : 'inline-block';
  if (!devLoggedIn && getConcurrency() > 6) setConcurrency(6);
}

async function loadDevAccounts() {
  try {
    const result = await _devAuthRequest('devAccounts', { op: 'list' });
    const accounts = Array.isArray(result) ? result : (result?.accounts || []);

    if (!result || result.status !== 'error') {
      const list = document.getElementById('devAccountList');
      if (!list) return;
      if (accounts.length === 0) {
        list.innerHTML = '<div class="text-muted">尚無自訂開發者帳號</div>';
      } else {
        let html = '<div class="fw-bold mb-1">已新增的帳號：</div><ul class="list-group">';
        accounts.forEach(acc => {
          html += `<li class="list-group-item d-flex justify-content-between align-items-center">
            <span>${acc.username}</span>
            <button class="btn btn-sm btn-outline-danger" onclick="deleteDevAccount('${acc.username}')">🗑️ 刪除</button>
          </li>`;
        });
        html += '</ul>';
        list.innerHTML = html;
      }
    }
  } catch (e) {
    console.error('載入帳號失敗:', e);
  }
}

async function addDevAccount() {
  const username = document.getElementById('newDevUsername').value.trim();
  const password = document.getElementById('newDevPassword').value.trim();
  const msgEl = document.getElementById('devAccountMsg');

  if (!username || !password) {
    msgEl.textContent = '請輸入帳號和密碼';
    msgEl.style.display = 'block';
    msgEl.className = 'text-danger mt-2 small';
    return;
  }

  try {
    const result = await _devAuthRequest('devAccounts', { op: 'add', username, password });
    const isOk = !result || result.status !== 'error';

    msgEl.textContent = result?.message || (isOk ? '帳號已新增' : '新增失敗');
    msgEl.style.display = 'block';
    msgEl.className = (isOk ? 'text-success' : 'text-danger') + ' mt-2 small';

    if (isOk) {
      document.getElementById('newDevUsername').value = '';
      document.getElementById('newDevPassword').value = '';
      await loadDevAccounts();
    }
  } catch (error) {
    msgEl.textContent = '新增失敗：' + error.message;
    msgEl.style.display = 'block';
    msgEl.className = 'text-danger mt-2 small';
  }
}

async function deleteDevAccount(username) {
  if (!confirm(`確定要刪除帳號「${username}」嗎？`)) return;

  const msgEl = document.getElementById('devAccountMsg');

  try {
    const result = await _devAuthRequest('devAccounts', { op: 'delete', username });
    const isOk = !result || result.status !== 'error';

    msgEl.textContent = result?.message || (isOk ? '帳號已刪除' : '刪除失敗');
    msgEl.style.display = 'block';
    msgEl.className = (isOk ? 'text-success' : 'text-danger') + ' mt-2 small';

    if (isOk) {
      await loadDevAccounts();
    }
  } catch (error) {
    msgEl.textContent = '刪除失敗：' + error.message;
    msgEl.style.display = 'block';
    msgEl.className = 'text-danger mt-2 small';
  }
}

document.addEventListener('DOMContentLoaded', function() {
  const devTabBtn = document.querySelector('button[data-bs-target="#dev"]');
  if (devTabBtn) {
    devTabBtn.addEventListener('click', function() {
      setTimeout(checkDevStatus, 100);
    });
  }
});