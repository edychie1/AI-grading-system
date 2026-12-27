// 三合一資料轉接器：雲端（GAS）/ 本機（V2 Flask）/ 離線佇列（IndexedDB）
const Store = (() => {
  const DB_NAME = 'grading-v3';
  const STORE_NAME = 'pending';

  function openDB() {
    return new Promise((resolve, reject) => {
      const rq = indexedDB.open(DB_NAME, 1);
      rq.onupgradeneeded = () => {
        if (!rq.result.objectStoreNames.contains(STORE_NAME)) {
          rq.result.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
      };
      rq.onsuccess = () => resolve(rq.result);
      rq.onerror = () => reject(rq.error);
    });
  }

  async function enqueue(rec) {
    const db = await openDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(rec);
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    await updateSyncBadge();
  }

  async function getPendingAll() {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const rq = tx.objectStore(STORE_NAME).getAll();
      rq.onsuccess = () => resolve(rq.result || []);
      rq.onerror = () => reject(rq.error);
    });
  }

  async function removeFromQueue(id) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
  }

  async function updateSyncBadge() {
    const badge = document.getElementById('syncBadge');
    if (!badge) return;
    try {
      const all = await getPendingAll();
      const count = all.length;
      const counter = document.getElementById('syncPendingCount');
      if (counter) {
        counter.textContent = String(count);
      } else {
        badge.textContent = `⏳ ${count} 筆待同步`;
      }
      badge.classList.toggle('d-none', count === 0);
    } catch {}
  }

  let flushing = false;
  async function flushQueue() {
    if (flushing || !navigator.onLine || adapter.mode !== 'cloud' || !GasClient.getUrl()) return;
    flushing = true;
    try {
      const all = await getPendingAll();
      let synced = 0;
      for (const rec of all) {
        try {
          await GasClient.post('saveGradeData', rec);
          await removeFromQueue(rec.id);
          synced++;
        } catch {
          break;
        }
      }
      await updateSyncBadge();
      if (synced > 0 && typeof showToast === 'function') {
        showToast(`✅ 已自動同步 ${synced} 筆離線成績`, 'success');
        if (typeof loadData === 'function') loadData();
      }
    } finally {
      flushing = false;
    }
  }

  const adapter = {
    mode: localStorage.getItem('dataMode') || 'cloud', // 'cloud' | 'local'

    setMode(mode) {
      this.mode = mode === 'local' ? 'local' : 'cloud';
      localStorage.setItem('dataMode', this.mode);
      updateSyncBadge();
    },

    async request(action, data = {}) {
      if (this.mode === 'local') {
        return LocalClient.post(action, data);
      }
      try {
        return await GasClient.post(action, data);
      } catch (err) {
        if (action === 'saveGradeData' && (!navigator.onLine || String(err.message).includes('Failed to fetch'))) {
          const rec = { ...data, id: data.id || (crypto.randomUUID ? crypto.randomUUID() : String(Date.now())) };
          await enqueue(rec);
          return { id: rec.id, queued: true };
        }
        throw err;
      }
    },

    async saveRecord(rec) {
      const payload = { ...rec, id: rec.id || (crypto.randomUUID ? crypto.randomUUID() : String(Date.now())) };
      return this.request('saveGradeData', payload);
    },

    flushQueue,
    getPendingAll,
    updateSyncBadge
  };

  window.addEventListener('online', () => flushQueue());
  return adapter;
})();