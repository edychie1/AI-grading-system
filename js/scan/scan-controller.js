const Scan = (() => {
  let stream = null;
  let track = null;
  let wakeLock = null;
  let active = false;
  let busy = false;
  let stable = 0;
  let prevCorners = null;
  let lastDetect = 0;
  let lastShot = 0;
  let torchOn = false;
  let detCanvas = null;
  let stats = { ok: 0, fail: 0 };

  function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

  function updateStatsUI() {
    const el = document.getElementById('scanStats');
    if (el) el.innerHTML = `<span class="badge bg-success me-2">✅ 成功 ${stats.ok} 張</span><span class="badge bg-danger">❌ 失敗 ${stats.fail} 張</span>`;
  }

  function cornersMovedTooMuch(curr, prev) {
    if (!prev || prev.length !== 4 || curr.length !== 4) return false;
    return curr.some(([x, y], i) => Math.hypot(x - prev[i][0], y - prev[i][1]) >= 8);
  }

  function showFreeze(canvas) {
    const freeze = document.getElementById('scanFreeze');
    if (freeze) {
      freeze.src = canvas.toDataURL('image/jpeg', 0.85);
      freeze.style.display = 'block';
    }
  }

  function hideFreeze() {
    const freeze = document.getElementById('scanFreeze');
    const resEl = document.getElementById('scanResult');
    if (freeze) freeze.style.display = 'none';
    if (resEl) resEl.classList.add('d-none');
  }

  function showResult(payload, ok) {
    const resEl = document.getElementById('scanResult');
    if (!resEl) return;
    resEl.classList.remove('d-none', 'ok', 'err');
    resEl.classList.add(ok ? 'ok' : 'err');
    if (ok) {
      resEl.innerHTML = `<div>✅ ${payload.grade}年${payload.cls}班 ${payload.seat}號</div><div class="fs-2 mt-1">${payload.score} 分</div><div class="small mt-1">${payload.queued ? '已暫存離線佇列' : '已存檔'}</div>`;
    } else {
      resEl.innerHTML = `<div>❌ 辨識失敗，請重拍</div><div class="small mt-1">${payload.msg || '請確認四角完整且無反光'}</div>`;
    }
  }

  async function start() {
    if (!navigator.mediaDevices?.getUserMedia) {
      // 舊瀏覽器降級：直接觸發原生相機檔案上傳
      const fb = document.getElementById('cameraFallbackInput');
      if (fb) fb.click();
      return;
    }
    document.getElementById('scanPanel')?.classList.remove('d-none');
    stats = { ok: 0, fail: 0 };
    updateStatsUI();

    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920, max: 2560 }, height: { ideal: 1440 } },
        audio: false
      });
      const video = document.getElementById('scanVideo');
      video.srcObject = stream;
      await video.play();
      track = stream.getVideoTracks()[0];
      const caps = track.getCapabilities ? track.getCapabilities() : {};
      const torchBtn = document.getElementById('torchBtn');
      if (torchBtn) torchBtn.classList.toggle('d-none', !caps.torch);

      active = true;
      stable = 0;
      prevCorners = null;
      try { wakeLock = await navigator.wakeLock?.request('screen'); } catch {}
      requestAnimationFrame(loop);
    } catch (err) {
      showAlert('無法開啟相機', `${err.message}<br><small>請確認使用 HTTPS 並允許相機權限，或改用下方檔案上傳。</small>`, 'error');
      stop();
    }
  }

  function stop() {
    active = false;
    stream?.getTracks().forEach((t) => t.stop());
    stream = null;
    track = null;
    torchOn = false;
    wakeLock?.release?.().catch(() => {});
    wakeLock = null;
    document.getElementById('scanPanel')?.classList.add('d-none');
    if (stats.ok > 0 && typeof loadData === 'function') loadData();
  }

  async function loop() {
    if (!active) return;
    const now = performance.now();
    if (!busy && now - lastDetect >= 200) {
      lastDetect = now;
      await detectFrame();
    }
    if (active) requestAnimationFrame(loop);
  }

  async function detectFrame() {
    const video = document.getElementById('scanVideo');
    if (!video || !video.videoWidth || !video.videoHeight) return;
    const w = 480;
    const h = Math.round((480 * video.videoHeight) / video.videoWidth);
    if (!detCanvas || detCanvas.width !== w || detCanvas.height !== h) {
      detCanvas = Object.assign(document.createElement('canvas'), { width: w, height: h });
    }
    const ctx = detCanvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(video, 0, 0, w, h);
    const img = ctx.getImageData(0, 0, w, h);

    try {
      const res = await window.engine('detect', { data: img.data.buffer, w, h }, [img.data.buffer]);
      const qualityOk = res.ok && res.areaRatio > 0.35 && res.aspectOk && res.brightnessOk;
      if (qualityOk && !cornersMovedTooMuch(res.corners, prevCorners)) {
        stable++;
      } else {
        stable = qualityOk ? 1 : 0;
      }
      prevCorners = res.ok ? res.corners : null;
      ScanOverlay.draw(res.corners, qualityOk, w, h, Math.min(1, stable / 4));

      const hint = document.getElementById('scanHint');
      if (hint) {
        if (!res.ok) hint.textContent = '將答案卡四角方形定位點對準畫面';
        else if (!res.brightnessOk) hint.textContent = '光線過暗或反光，請調整角度';
        else if (res.areaRatio <= 0.35) hint.textContent = '請再靠近答案卡一點';
        else if (!res.aspectOk) hint.textContent = '請將手機拿正，避免嚴重傾斜';
        else hint.textContent = `鎖定中… (${stable}/4)`;
      }

      if (stable >= 4) {
        stable = 0;
        prevCorners = null;
        await capture();
      }
    } catch {}
  }

  async function capture() {
    if (busy || performance.now() - lastShot < 1500) return;
    busy = true;
    lastShot = performance.now();
    navigator.vibrate?.(60);
    playSound('設定成功');

    try {
      const video = document.getElementById('scanVideo');
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      canvas.getContext('2d').drawImage(video, 0, 0);
      showFreeze(canvas);

      const blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.9));
      const { record, saved, ok, msg } = await window.gradeAndSaveBlob(blob);
      if (ok) {
        stats.ok++;
        showResult({ ...record, queued: saved.queued }, true);
        playSound('設定成功');
      } else {
        stats.fail++;
        showResult({ msg }, false);
        playSound('錯誤');
      }
      updateStatsUI();
      await sleep(900);
    } catch (err) {
      stats.fail++;
      showResult({ msg: err.message }, false);
      playSound('錯誤');
      updateStatsUI();
      await sleep(900);
    } finally {
      hideFreeze();
      busy = false;
    }
  }

  async function toggleTorch() {
    if (!track) return;
    torchOn = !torchOn;
    try {
      await track.applyConstraints({ advanced: [{ torch: torchOn }] });
      const btn = document.getElementById('torchBtn');
      if (btn) btn.classList.toggle('btn-warning', torchOn);
    } catch {}
  }

  return { start, stop, capture, toggleTorch };
})();