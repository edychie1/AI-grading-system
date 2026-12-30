const ScanOverlay = (() => {
  function draw(corners, ok, srcW, srcH, stableRatio = 0) {
    const canvas = document.getElementById('scanOverlay');
    const video = document.getElementById('scanVideo');
    if (!canvas || !video) return;

    const rect = video.getBoundingClientRect();
    if (canvas.width !== Math.round(rect.width) || canvas.height !== Math.round(rect.height)) {
      canvas.width = Math.round(rect.width);
      canvas.height = Math.round(rect.height);
    }
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    if (!corners || corners.length === 0) return;
    const sx = canvas.width / srcW;
    const sy = canvas.height / srcH;

    if (corners.length === 4) {
      ctx.beginPath();
      corners.forEach(([x, y], i) => {
        if (i === 0) ctx.moveTo(x * sx, y * sy);
        else ctx.lineTo(x * sx, y * sy);
      });
      ctx.closePath();
      ctx.lineWidth = ok ? 4 : 2;
      ctx.strokeStyle = ok ? '#22c55e' : '#f59e0b';
      ctx.fillStyle = ok ? `rgba(34, 197, 94, ${0.12 + 0.18 * stableRatio})` : 'rgba(245, 158, 11, 0.10)';
      ctx.fill();
      ctx.stroke();
    }

    corners.forEach(([x, y]) => {
      const size = 18;
      const px = x * sx - size / 2;
      const py = y * sy - size / 2;
      ctx.fillStyle = ok ? '#22c55e' : '#f59e0b';
      ctx.fillRect(px, py, size, size);
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#ffffff';
      ctx.strokeRect(px, py, size, size);
    });
  }

  return { draw };
})();