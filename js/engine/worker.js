importScripts('../config.js');
importScripts('../../vendor/opencv.js');
importScripts('pipeline.js');

const cvReady = new Promise((resolve) => {
  if (typeof cv !== 'undefined' && cv.Mat) return resolve();
  cv.onRuntimeInitialized = resolve;
});

onmessage = async (e) => {
  const { id, cmd, payload } = e.data;
  try {
    await cvReady;
    let result;
    const transfer = [];

    if (cmd === 'ping') {
      result = { ready: true };
    } else if (cmd === 'grade') {
      result = gradeSheet(payload);
      if (result.annotatedRgba?.data) transfer.push(result.annotatedRgba.data);
    } else if (cmd === 'detect') {
      result = detectCorners(payload);
    } else if (cmd === 'preview') {
      result = generatePreview(payload);
      if (result.previewRgba?.data) transfer.push(result.previewRgba.data);
    } else {
      throw new Error(`未知指令: ${cmd}`);
    }

    postMessage({ id, ok: true, result }, transfer);
  } catch (err) {
    postMessage({ id, ok: false, error: String(err?.message || err) });
  }
};