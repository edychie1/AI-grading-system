// 純函式 OpenCV.js 閱卷管線（在 Web Worker 內執行，與 V2 app.py 1:1 對齊）
const _maskCache = new Map();

function getCircularMask(boxS) {
  if (_maskCache.has(boxS)) return _maskCache.get(boxS);
  const mask = new cv.Mat(boxS, boxS, cv.CV_8UC1, new cv.Scalar(0));
  const half = Math.floor(boxS / 2);
  cv.circle(mask, new cv.Point(half, half), half, new cv.Scalar(255), -1);
  if (_maskCache.size >= 8) {
    const firstKey = _maskCache.keys().next().value;
    _maskCache.get(firstKey).delete();
    _maskCache.delete(firstKey);
  }
  _maskCache.set(boxS, mask);
  return mask;
}

function median(arr) {
  if (!arr.length) return 0;
  const s = [...arr].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

function findSquareBlocks(bin, areaMin = 100, areaMax = 50000) {
  const contours = new cv.MatVector();
  const hier = new cv.Mat();
  cv.findContours(bin, contours, hier, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE);
  const pts = [];
  for (let i = 0; i < contours.size(); i++) {
    const c = contours.get(i);
    const area = cv.contourArea(c);
    if (area >= areaMin && area <= areaMax) {
      const r = cv.boundingRect(c);
      const aspect = r.width / (r.height || 1);
      const fill = area / ((r.width * r.height) || 1);
      if (aspect >= 0.6 && aspect <= 1.65 && fill >= 0.6) {
        const m = cv.moments(c, false);
        if (m.m00 !== 0) {
          const score = fill * (1 - Math.abs(Math.log(aspect)));
          pts.push({ x: Math.floor(m.m10 / m.m00), y: Math.floor(m.m01 / m.m00), score });
        }
      }
    }
    c.delete();
  }
  contours.delete();
  hier.delete();
  return pts;
}

function pickByQuadrant(pts, w, h) {
  const imgCorners = [[0, 0], [w, 0], [w, h], [0, h]];
  const result = [null, null, null, null];
  const bestScore = [-999, -999, -999, -999];
  const maxDim = Math.max(w, h);
  for (const p of pts) {
    let nearest = 0;
    let minD = Infinity;
    for (let i = 0; i < 4; i++) {
      const d = Math.hypot(p.x - imgCorners[i][0], p.y - imgCorners[i][1]);
      if (d < minD) { minD = d; nearest = i; }
    }
    const sc = p.score - minD / maxDim;
    if (sc > bestScore[nearest]) {
      result[nearest] = p;
      bestScore[nearest] = sc;
    }
  }
  return result.every(Boolean) ? result : [];
}

function getFourCorners(srcBGR) {
  const scale = 2000.0 / srcBGR.cols;
  const resized = new cv.Mat();
  cv.resize(srcBGR, resized, new cv.Size(2000, Math.floor(srcBGR.rows * scale)), 0, 0, cv.INTER_LINEAR);

  const gray = new cv.Mat();
  const blur = new cv.Mat();
  const bin = new cv.Mat();
  cv.cvtColor(resized, gray, cv.COLOR_BGR2GRAY);
  cv.GaussianBlur(gray, blur, new cv.Size(5, 5), 0);
  cv.threshold(blur, bin, 0, 255, cv.THRESH_BINARY_INV + cv.THRESH_OTSU);

  let pts = findSquareBlocks(bin);
  if (pts.length < 4) {
    cv.threshold(blur, bin, 200, 255, cv.THRESH_BINARY_INV);
    pts = findSquareBlocks(bin);
  }

  const picked = pickByQuadrant(pts, resized.cols, resized.rows);
  [resized, gray, blur, bin].forEach((m) => m.delete());
  if (picked.length < 4) return null;
  const inv = 1.0 / scale;
  return picked.map((p) => [p.x * inv, p.y * inv]);
}

function findAnchors(gray, anchorThresh = 200) {
  const roiW = Math.floor(gray.cols * 0.10);

  function _find(threshold) {
    const roi = gray.roi(new cv.Rect(0, 0, roiW, gray.rows));
    const th = new cv.Mat();
    cv.threshold(roi, th, threshold, 255, cv.THRESH_BINARY_INV);
    const cnts = new cv.MatVector();
    const hier = new cv.Mat();
    cv.findContours(th, cnts, hier, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE);
    const raw = [];
    for (let i = 0; i < cnts.size(); i++) {
      const c = cnts.get(i);
      const r = cv.boundingRect(c);
      c.delete();
      const area = r.width * r.height;
      if (area < 50) continue;
      const aspect = r.width / r.height;
      if (aspect > 0.1 && aspect < 3.0) {
        raw.push({ x: r.x, y: r.y, w: r.width, h: r.height, cy: r.y + Math.floor(r.height / 2), area });
      }
    }
    [roi, th, cnts, hier].forEach((m) => m.delete());
    if (!raw.length) return [];

    raw.sort((a, b) => b.area - a.area);
    const medX = median(raw.slice(0, 30).map((c) => c.x));
    const aligned = raw.filter((c) => Math.abs(c.x - medX) < 15);
    if (!aligned.length) return [];

    const medArea = median(aligned.map((c) => c.area));
    const strict = aligned.filter((c) => c.area / medArea > 0.5 && c.area / medArea < 2.0);
    strict.sort((a, b) => a.cy - b.cy);

    const unique = [];
    for (const cand of strict) {
      if (!unique.length) { unique.push(cand); continue; }
      const last = unique[unique.length - 1];
      if (Math.abs(cand.cy - last.cy) < 15) {
        if (cand.area > last.area) unique[unique.length - 1] = cand;
      } else {
        unique.push(cand);
      }
    }
    return unique;
  }

  let unique = _find(anchorThresh);
  if (unique.length < 20) {
    const candidate = _find(Math.max(anchorThresh - 30, 80));
    if (candidate.length > unique.length) unique = candidate;
  }
  return unique.map((c) => [c.x, c.y, c.w, c.h]);
}

function fixDirection(warped) {
  const gray = new cv.Mat();
  cv.cvtColor(warped, gray, cv.COLOR_BGR2GRAY);

  const w = gray.cols;
  const h = gray.rows;
  const mx = Math.floor(w * 0.12);
  const my = Math.floor(h * 0.12);
  const factor = (w / 2000) * (w / 2000);
  const minA = Math.max(8, Math.round(50 * factor));
  const maxA = Math.max(400, Math.round(8000 * factor));
  const minGap = Math.max(8, Math.round(15 * (w / 2000)));

  const sides = [
    { name: 'left',   rect: new cv.Rect(0, 0, mx, h),      vertical: true },
    { name: 'right',  rect: new cv.Rect(w - mx, 0, mx, h), vertical: true },
    { name: 'top',    rect: new cv.Rect(0, 0, w, my),      vertical: false },
    { name: 'bottom', rect: new cv.Rect(0, h - my, w, my), vertical: false }
  ];

  function countEdgeRows(threshold) {
    const counts = [];
    for (const s of sides) {
      const roi = gray.roi(s.rect);
      const bin = new cv.Mat();
      cv.threshold(roi, bin, threshold, 255, cv.THRESH_BINARY_INV);
      const cands = findSquareBlocks(bin, minA, maxA);
      const coords = cands.map((p) => (s.vertical ? p.y : p.x)).sort((a, b) => a - b);
      const unique = [];
      for (const c of coords) {
        if (!unique.length || c - unique[unique.length - 1] > minGap) unique.push(c);
      }
      counts.push({ name: s.name, count: unique.length });
      bin.delete();
      roi.delete();
    }
    counts.sort((a, b) => b.count - a.count);
    return counts;
  }

  let counts = countEdgeRows(200);
  if (counts[0].count < 20) {
    const candidate = countEdgeRows(170);
    if (candidate[0].count > counts[0].count) counts = candidate;
  }
  gray.delete();

  const best = counts[0];
  const second = counts[1];
  if (best.count < 20 || best.count < second.count + 5) return warped;

  const rotated = new cv.Mat();
  if (best.name === 'right') {
    cv.rotate(warped, rotated, cv.ROTATE_180);
    warped.delete();
    return rotated;
  }
  if (best.name === 'top') {
    cv.rotate(warped, rotated, cv.ROTATE_90_COUNTERCLOCKWISE);
    warped.delete();
    return rotated;
  }
  if (best.name === 'bottom') {
    cv.rotate(warped, rotated, cv.ROTATE_90_CLOCKWISE);
    warped.delete();
    return rotated;
  }
  rotated.delete();
  return warped;
}

function autoAlignAndCrop(srcBGR, p) {
  const rectPts = getFourCorners(srcBGR);
  if (rectPts) {
    const [tl, tr, br, bl] = rectPts;
    const maxW = Math.max(Math.hypot(br[0] - bl[0], br[1] - bl[1]), Math.hypot(tr[0] - tl[0], tr[1] - tl[1]));
    const maxH = Math.max(Math.hypot(tr[0] - br[0], tr[1] - br[1]), Math.hypot(tl[0] - bl[0], tl[1] - bl[1]));
    const tmpW = maxW > maxH ? (p.PERSP_W || 2828) : (p.PERSP_H || 2034);
    const tmpH = maxW > maxH ? (p.PERSP_H || 2034) : (p.PERSP_W || 2828);
    const pad = p.PAD ?? 60;

    const srcMat = cv.matFromArray(4, 1, cv.CV_32FC2, rectPts.flat());
    const dstMat = cv.matFromArray(4, 1, cv.CV_32FC2, [
      pad, pad,
      tmpW - pad - 1, pad,
      tmpW - pad - 1, tmpH - pad - 1,
      pad, tmpH - pad - 1
    ]);
    const M = cv.getPerspectiveTransform(srcMat, dstMat);
    let warped = new cv.Mat();
    cv.warpPerspective(srcBGR, warped, M, new cv.Size(tmpW, tmpH), cv.INTER_LINEAR, cv.BORDER_CONSTANT, new cv.Scalar(255, 255, 255, 255));
    srcMat.delete();
    dstMat.delete();
    M.delete();

    warped = fixDirection(warped);
    const targetW = p.TARGET_WIDTH || 2000;
    const scale = targetW / warped.cols;
    const out = new cv.Mat();
    cv.resize(warped, out, new cv.Size(targetW, Math.floor(warped.rows * scale)), 0, 0, cv.INTER_LINEAR);
    warped.delete();
    return out;
  }

  // Fallback：左側定位點角度旋轉
  const gray = new cv.Mat();
  cv.cvtColor(srcBGR, gray, cv.COLOR_BGR2GRAY);
  const anchors = findAnchors(gray, p.ANCHOR_THRESH || 200);
  gray.delete();

  let working = srcBGR.clone();
  if (anchors.length >= 2) {
    const first = anchors[0];
    const last = anchors[anchors.length - 1];
    const topP = new cv.Point(first[0] + Math.floor(first[2] / 2), first[1] + Math.floor(first[3] / 2));
    const dx = (last[0] + Math.floor(last[2] / 2)) - topP.x;
    const dy = (last[1] + Math.floor(last[3] / 2)) - topP.y;
    const angle = (Math.atan2(dx, dy) * 180) / Math.PI;
    const M = cv.getRotationMatrix2D(topP, -angle, 1.0);
    const rot = new cv.Mat();
    cv.warpAffine(working, rot, M, new cv.Size(working.cols, working.rows), cv.INTER_LINEAR, cv.BORDER_CONSTANT, new cv.Scalar(255, 255, 255, 255));
    M.delete();
    working.delete();
    working = rot;
  }

  const targetW = p.TARGET_WIDTH || 2000;
  const scale = targetW / working.cols;
  const out = new cv.Mat();
  cv.resize(working, out, new cv.Size(targetW, Math.floor(working.rows * scale)), 0, 0, cv.INTER_LINEAR);
  working.delete();
  return out;
}

function buildAbsoluteAnchors(p) {
  const ax = Math.round(Number(p.ABS_ANCHOR_X) || 0);
  const ys = Array.isArray(p.ABS_ROW_YS) ? p.ABS_ROW_YS.map(Number).filter((v) => !Number.isNaN(v) && v > 0) : [];
  if (ax > 0 && ys.length === 25) {
    return ys.map((y) => [ax, Math.round(y), 16, 10]);
  }
  const y0 = Number(p.ABS_ROW_Y0) || 0;
  const gap = Number(p.ABS_ROW_GAP) || 0;
  if (ax > 0 && y0 > 0 && gap > 0) {
    const out = [];
    for (let i = 0; i < 25; i++) out.push([ax, Math.round(y0 + i * gap), 16, 10]);
    return out;
  }
  return [];
}

function resolveReadingAnchors(gray, p) {
  const useLeft = p.USE_LEFT_ANCHORS !== false;
  let detectedCount = 0;
  if (useLeft) {
    const raw = findAnchors(gray, p.ANCHOR_THRESH || 200);
    detectedCount = raw.length;
    if (raw.length === 27) {
      const dedup = [];
      for (const a of raw) {
        if (!dedup.length || a[1] - dedup[dedup.length - 1][1] > 30) dedup.push(a);
      }
      if (dedup.length === 27) {
        return { anchors: dedup.slice(1, 26), usedAbs: false, detectedCount, useLeft };
      }
    }
  }
  const abs = buildAbsoluteAnchors(p);
  if (abs.length === 25) {
    return { anchors: abs, usedAbs: true, detectedCount, useLeft };
  }
  return { anchors: [], usedAbs: false, detectedCount, useLeft };
}

function maskedScore(threshInv, x, y, boxS) {
  const ix = Math.round(x);
  const iy = Math.round(y);
  if (ix < 0 || iy < 0 || ix + boxS > threshInv.cols || iy + boxS > threshInv.rows) return 0;
  const roi = threshInv.roi(new cv.Rect(ix, iy, boxS, boxS));
  const mask = getCircularMask(boxS);
  const dst = new cv.Mat();
  cv.bitwise_and(roi, mask, dst);
  const score = cv.countNonZero(dst);
  roi.delete();
  dst.delete();
  return score;
}

function readInfoRow(threshInv, drawBGR, anchor, offset, gap, boxS, yAdj, pThresh, count, showScore) {
  const xStart = anchor[0] + offset;
  const yStart = anchor[1] + yAdj;
  let bestIdx = -1;
  let bestScore = -1;

  for (let i = 0; i < count; i++) {
    const x = xStart + i * gap;
    const score = maskedScore(threshInv, x, yStart, boxS);
    if (score > bestScore) { bestScore = score; bestIdx = i; }
    if (drawBGR) {
      const cx = Math.floor(x + boxS / 2);
      const cy = Math.floor(yStart + boxS / 2);
      const color = score > pThresh ? new cv.Scalar(0, 255, 0) : new cv.Scalar(0, 0, 255);
      cv.circle(drawBGR, new cv.Point(cx, cy), Math.floor(boxS / 2), color, 5);
      if (showScore) {
        cv.putText(drawBGR, String(score), new cv.Point(Math.floor(x), Math.floor(yStart - 15)), cv.FONT_HERSHEY_SIMPLEX, 1.0, new cv.Scalar(255, 0, 255), 2);
      }
    }
  }
  return bestScore > pThresh ? String(bestIdx) : 'X';
}

function readAnswerRow(threshInv, drawBGR, anchor, offset, gap, boxS, yAdj, pThresh, correctAns, showScore) {
  const xA = anchor[0];
  const yA = anchor[1] + yAdj;
  const opts = ['A', 'B', 'C', 'D'];
  const scores = [];
  const marked = [];

  for (let i = 0; i < 4; i++) {
    const x = xA + offset + i * gap;
    const s = maskedScore(threshInv, x, yA, boxS);
    scores.push(s);
    if (s > pThresh) marked.push(i);
  }

  const multi = marked.length > 1;
  if (drawBGR) {
    for (let i = 0; i < 4; i++) {
      const x = xA + offset + i * gap;
      const cx = Math.floor(x + boxS / 2);
      const cy = Math.floor(yA + boxS / 2);
      let color;
      if (correctAns) {
        const isCorrectOpt = String(correctAns).toUpperCase().includes(opts[i]);
        const isMarked = scores[i] > pThresh;
        if (multi && isMarked) color = isCorrectOpt ? new cv.Scalar(255, 0, 0) : new cv.Scalar(42, 102, 139);
        else if (isCorrectOpt && isMarked) color = new cv.Scalar(0, 255, 0);
        else if (isCorrectOpt) color = new cv.Scalar(255, 0, 0);
        else if (isMarked) color = new cv.Scalar(0, 255, 255);
        else color = new cv.Scalar(0, 0, 200);
      } else {
        color = scores[i] > pThresh ? new cv.Scalar(0, 255, 0) : new cv.Scalar(0, 0, 255);
      }
      cv.circle(drawBGR, new cv.Point(cx, cy), Math.floor(boxS / 2), color, 5);
      if (showScore) {
        cv.putText(drawBGR, String(scores[i]), new cv.Point(Math.floor(x), Math.floor(yA - 15)), cv.FONT_HERSHEY_SIMPLEX, 1.0, new cv.Scalar(255, 0, 255), 2);
      }
    }
  }

  const ans = marked.length ? marked.map((i) => opts[i]).join('') : 'X';
  if (drawBGR) {
    cv.putText(drawBGR, ans, new cv.Point(Math.floor(xA + offset - 45), Math.floor(yA + 35)), cv.FONT_HERSHEY_SIMPLEX, 1.2, new cv.Scalar(255, 0, 0), 3);
  }
  return ans;
}

function mergeTwoRowField(v1, v2, offset2) {
  const n1 = v1 !== 'X' ? parseInt(v1, 10) : NaN;
  const n2 = v2 !== 'X' ? parseInt(v2, 10) : NaN;
  if (!Number.isNaN(n1) && !Number.isNaN(n2)) return 'X'; // 兩列同時畫記視為異常
  if (!Number.isNaN(n1)) return String(n1 + 1);
  if (!Number.isNaN(n2)) return String(n2 + offset2);
  return 'X';
}

function matToRgbaBuffer(bgrMat) {
  const rgba = new cv.Mat();
  cv.cvtColor(bgrMat, rgba, cv.COLOR_BGR2RGBA);
  const copy = new Uint8ClampedArray(rgba.data);
  const w = rgba.cols;
  const h = rgba.rows;
  rgba.delete();
  return { data: copy.buffer, w, h };
}

function decodeRgbaToBgr(buffer, w, h) {
  const rgba = new cv.Mat(h, w, cv.CV_8UC4);
  rgba.data.set(new Uint8Array(buffer));
  const bgr = new cv.Mat();
  cv.cvtColor(rgba, bgr, cv.COLOR_RGBA2BGR);
  rgba.delete();
  return bgr;
}

function checkAbsGeometryUpdate(anchors, p) {
  if (anchors.length !== 25) return null;
  const newX = Math.round(median(anchors.map((a) => a[0])));
  const newYs = anchors.map((a) => Math.round(a[1]));
  const newY0 = newYs[0];
  const newGap = Math.round((newYs[24] - newYs[0]) / 24);

  const oldX = Number(p.ABS_ANCHOR_X) || 0;
  const oldY0 = Number(p.ABS_ROW_Y0) || 0;
  const oldYs = Array.isArray(p.ABS_ROW_YS) ? p.ABS_ROW_YS : [];
  const changed = !oldX || !oldY0 || oldYs.length !== 25 ||
    Math.abs(newX - oldX) > 2 || Math.abs(newY0 - oldY0) > 2;
  if (!changed) return null;
  return { ABS_ANCHOR_X: newX, ABS_ROW_Y0: newY0, ABS_ROW_GAP: newGap, ABS_ROW_YS: newYs };
}

function gradeSheet({ data, w, h, params = {}, correctAnswers = [], skipAnnotate = false }) {
  const p = { ...DEFAULT_PARAMS, ...params };
  const srcBGR = decodeRgbaToBgr(data, w, h);
  const aligned = autoAlignAndCrop(srcBGR, p);
  srcBGR.delete();

  const gray = new cv.Mat();
  cv.cvtColor(aligned, gray, cv.COLOR_BGR2GRAY);
  const { anchors, usedAbs, detectedCount } = resolveReadingAnchors(gray, p);

  if (anchors.length < 25) {
    gray.delete();
    aligned.delete();
    return { ok: false, status: 'error', msg: `定位失敗（偵測到 ${detectedCount} / 27 個定位點，且無可用絕對座標）` };
  }

  const threshInv = new cv.Mat();
  cv.threshold(gray, threshInv, 0, 255, cv.THRESH_BINARY_INV + cv.THRESH_OTSU);
  gray.delete();

  const drawImg = skipAnnotate ? null : aligned;
  const showScore = !skipAnnotate && p.SHOW_PIXEL_SCORE !== false;

  const rawGradeIdx = readInfoRow(threshInv, drawImg, anchors[0], p.INFO_X_START, p.INFO_GAP, p.INFO_BOX_SIZE, p.INFO_Y_ADJ, p.PIXEL_THRESHOLD, p.INFO_COUNT_GRADE, showScore);
  const cls1 = readInfoRow(threshInv, drawImg, anchors[1], p.INFO_X_START, p.INFO_GAP, p.INFO_BOX_SIZE, p.INFO_Y_ADJ, p.PIXEL_THRESHOLD, p.INFO_COUNT_CLASS1, showScore);
  const cls2 = readInfoRow(threshInv, drawImg, anchors[2], p.INFO_X_START, p.INFO_GAP, p.INFO_BOX_SIZE, p.INFO_Y_ADJ, p.PIXEL_THRESHOLD, p.INFO_COUNT_CLASS2, showScore);
  const seat1 = readInfoRow(threshInv, drawImg, anchors[3], p.INFO_X_START, p.INFO_GAP, p.INFO_BOX_SIZE, p.INFO_Y_ADJ, p.PIXEL_THRESHOLD, p.INFO_COUNT_SEAT1, showScore);
  const seat2 = readInfoRow(threshInv, drawImg, anchors[4], p.INFO_X_START, p.INFO_GAP, p.INFO_BOX_SIZE, p.INFO_Y_ADJ, p.PIXEL_THRESHOLD, p.INFO_COUNT_SEAT2, showScore);

  const gradeMap = p.GRADE_IDX_MAP || DEFAULT_PARAMS.GRADE_IDX_MAP;
  const detectedGrade = rawGradeIdx !== 'X' ? (gradeMap[rawGradeIdx] || String(parseInt(rawGradeIdx, 10) + 1)) : 'X';
  const detectedClass = mergeTwoRowField(cls1, cls2, 17);
  const detectedSeat = mergeTwoRowField(seat1, seat2, 17);

  // 直欄優先（1:1 對應 app.py：左欄 1-20、中欄 21-40、右欄 41-60）
  const answers = new Array(60).fill('X');
  for (let row = 0; row < 20; row++) {
    const anchor = anchors[5 + row];
    answers[row]      = readAnswerRow(threshInv, drawImg, anchor, p.L_OFFSET, p.ANS_GAP, p.ANS_BOX_SIZE, p.ANS_Y_ADJ, p.PIXEL_THRESHOLD, correctAnswers[row], showScore);
    answers[row + 20] = readAnswerRow(threshInv, drawImg, anchor, p.M_OFFSET, p.ANS_GAP, p.ANS_BOX_SIZE, p.ANS_Y_ADJ, p.PIXEL_THRESHOLD, correctAnswers[row + 20], showScore);
    answers[row + 40] = readAnswerRow(threshInv, drawImg, anchor, p.R_OFFSET, p.ANS_GAP, p.ANS_BOX_SIZE, p.ANS_Y_ADJ, p.PIXEL_THRESHOLD, correctAnswers[row + 40], showScore);
  }

  const learnedAbs = !usedAbs ? checkAbsGeometryUpdate(anchors, p) : null;
  const annotatedRgba = drawImg ? matToRgbaBuffer(drawImg) : null;

  threshInv.delete();
  aligned.delete();

  return {
    ok: true,
    status: 'success',
    detected_grade: detectedGrade,
    raw_grade: rawGradeIdx,
    detected_class: detectedClass,
    detected_seat: detectedSeat,
    answers,
    readMode: usedAbs ? 'absolute' : 'anchor',
    learnedAbs,
    annotatedRgba
  };
}

function generatePreview({ data, w, h, params = {} }) {
  const p = { ...DEFAULT_PARAMS, ...params };
  const srcBGR = decodeRgbaToBgr(data, w, h);
  const aligned = autoAlignAndCrop(srcBGR, p);
  srcBGR.delete();

  const gray = new cv.Mat();
  cv.cvtColor(aligned, gray, cv.COLOR_BGR2GRAY);
  const { anchors, usedAbs, detectedCount, useLeft } = resolveReadingAnchors(gray, p);
  const threshInv = new cv.Mat();
  cv.threshold(gray, threshInv, 0, 255, cv.THRESH_BINARY_INV + cv.THRESH_OTSU);
  gray.delete();

  for (const a of anchors) {
    const aw = Math.max(a[2], 16);
    const ah = Math.max(a[3], 10);
    cv.rectangle(aligned, new cv.Point(a[0], a[1]), new cv.Point(a[0] + aw, a[1] + ah), new cv.Scalar(0, 0, 255), 3);
    cv.putText(aligned, String(a[0]), new cv.Point(a[0], Math.max(18, a[1] - 10)), cv.FONT_HERSHEY_SIMPLEX, 0.6, new cv.Scalar(0, 0, 255), 2);
  }

  if (anchors.length >= 25) {
    const show = p.SHOW_PIXEL_SCORE !== false;
    readInfoRow(threshInv, aligned, anchors[0], p.INFO_X_START, p.INFO_GAP, p.INFO_BOX_SIZE, p.INFO_Y_ADJ, p.PIXEL_THRESHOLD, p.INFO_COUNT_GRADE, show);
    readInfoRow(threshInv, aligned, anchors[1], p.INFO_X_START, p.INFO_GAP, p.INFO_BOX_SIZE, p.INFO_Y_ADJ, p.PIXEL_THRESHOLD, p.INFO_COUNT_CLASS1, show);
    readInfoRow(threshInv, aligned, anchors[2], p.INFO_X_START, p.INFO_GAP, p.INFO_BOX_SIZE, p.INFO_Y_ADJ, p.PIXEL_THRESHOLD, p.INFO_COUNT_CLASS2, show);
    readInfoRow(threshInv, aligned, anchors[3], p.INFO_X_START, p.INFO_GAP, p.INFO_BOX_SIZE, p.INFO_Y_ADJ, p.PIXEL_THRESHOLD, p.INFO_COUNT_SEAT1, show);
    readInfoRow(threshInv, aligned, anchors[4], p.INFO_X_START, p.INFO_GAP, p.INFO_BOX_SIZE, p.INFO_Y_ADJ, p.PIXEL_THRESHOLD, p.INFO_COUNT_SEAT2, show);
    for (let row = 0; row < 20; row++) {
      const a = anchors[5 + row];
      readAnswerRow(threshInv, aligned, a, p.L_OFFSET, p.ANS_GAP, p.ANS_BOX_SIZE, p.ANS_Y_ADJ, p.PIXEL_THRESHOLD, null, show);
      readAnswerRow(threshInv, aligned, a, p.M_OFFSET, p.ANS_GAP, p.ANS_BOX_SIZE, p.ANS_Y_ADJ, p.PIXEL_THRESHOLD, null, show);
      readAnswerRow(threshInv, aligned, a, p.R_OFFSET, p.ANS_GAP, p.ANS_BOX_SIZE, p.ANS_Y_ADJ, p.PIXEL_THRESHOLD, null, show);
    }
  }

  const modeTag = usedAbs ? 'ABS' : (useLeft ? 'LEFT-ANCHOR' : 'ABS-MISSING');
  cv.putText(
    aligned,
    `Anchors: ${detectedCount} / 27  Mode: ${modeTag}`,
    new cv.Point(30, aligned.rows - 30),
    cv.FONT_HERSHEY_SIMPLEX,
    1.1,
    new cv.Scalar(0, 0, 255),
    3
  );

  const previewRgba = matToRgbaBuffer(aligned);
  threshInv.delete();
  aligned.delete();
  return { ok: true, previewRgba, detectedCount, modeTag };
}

function quadArea(pts) {
  let sum = 0;
  for (let i = 0; i < 4; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % 4];
    sum += x1 * y2 - x2 * y1;
  }
  return Math.abs(sum) / 2;
}

function quadAspect(pts) {
  const [tl, tr, br, bl] = pts;
  const wAvg = (Math.hypot(tr[0] - tl[0], tr[1] - tl[1]) + Math.hypot(br[0] - bl[0], br[1] - bl[1])) / 2;
  const hAvg = (Math.hypot(bl[0] - tl[0], bl[1] - tl[1]) + Math.hypot(br[0] - tr[0], br[1] - tr[1])) / 2;
  const hi = Math.max(wAvg, hAvg);
  const lo = Math.max(1, Math.min(wAvg, hAvg));
  return hi / lo;
}

// 480px 低解析即時偵測（手機隨拍隨閱用，單幀 <15ms）
function detectCorners({ data, w, h }) {
  const src = new cv.Mat(h, w, cv.CV_8UC4);
  src.data.set(new Uint8Array(data));
  const gray = new cv.Mat();
  const blur = new cv.Mat();
  const bin = new cv.Mat();
  cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY);
  const meanBrightness = cv.mean(gray)[0];
  cv.GaussianBlur(gray, blur, new cv.Size(3, 3), 0);
  cv.threshold(blur, bin, 0, 255, cv.THRESH_BINARY_INV + cv.THRESH_OTSU);

  // 面積門檻依 (w / 2000)^2 等比縮放
  const factor = (w / 2000) * (w / 2000);
  const minA = Math.max(8, Math.round(100 * factor));
  const maxA = Math.max(400, Math.round(50000 * factor));
  const cands = findSquareBlocks(bin, minA, maxA);
  const picked = pickByQuadrant(cands, w, h);

  [src, gray, blur, bin].forEach((m) => m.delete());

  if (picked.length < 4) {
    return { ok: false, corners: picked.map((p) => [p.x, p.y]), areaRatio: 0, aspectOk: false, brightnessOk: meanBrightness > 55 && meanBrightness < 235 };
  }
  const corners = picked.map((p) => [p.x, p.y]);
  const areaRatio = quadArea(corners) / (w * h);
  const aspect = quadAspect(corners);
  return {
    ok: true,
    corners,
    areaRatio,
    aspectOk: aspect >= 1.2 && aspect <= 1.6,
    brightnessOk: meanBrightness > 55 && meanBrightness < 235
  };
}