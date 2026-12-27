const CACHE = 'v3-shell-v5';
const SHELL = [
  './',
  './index.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './css/style.css',
  './js/config.js',
  './js/scoring.js',
  './js/store/gas.js',
  './js/store/local.js',
  './js/store/adapter.js',
  './js/engine/worker.js',
  './js/engine/pipeline.js',
  './js/scan/overlay.js',
  './js/scan/scan-controller.js',
  './js/tabs/list.js',
  './js/tabs/review.js',
  './js/tabs/setup.js',
  './js/tabs/chart.js',
  './js/tabs/analysis.js',
  './js/tabs/gas.js',
  './js/tabs/calibration.js',
  './js/tabs/dev.js',
  './js/core.js',
  './js/app.js',
  './vendor/opencv.js',
  './vendor/bootstrap.min.css',
  './vendor/bootstrap.bundle.min.js',
  './vendor/chart.min.js',
  './vendor/marked.min.js',
  './vendor/xlsx.mini.min.js',
  './vendor/pdf.min.js',
  './vendor/pdf.worker.min.js',
  './sounds/設定成功.wav',
  './sounds/錯誤.wav',
  './sounds/閱卷完成.wav'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' }))))
      .catch(() => {})
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  // GAS / 本機 Flask API 一律走網路
  if (
    url.hostname.includes('script.google.com') ||
    url.hostname.includes('script.googleusercontent.com') ||
    url.hostname === '127.0.0.1' ||
    url.hostname === 'localhost'
  ) {
    return;
  }
  e.respondWith(
    fetch(e.request).then((res) => {
      if (res && res.status === 200 && res.type === 'basic') {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy));
      }
      return res;
    }).catch(() => caches.match(e.request))
  );
});
