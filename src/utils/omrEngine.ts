import {
  Exam,
  ExamCodeStatus,
  OBJECTIVE_OPTIONS,
  ObjectiveOption,
  OmrAnchors,
  Point2D,
  QuestionReadFlag,
  Student,
} from '../types/omr';
import {
  EXAM_CODE_BAR,
  FIDUCIAL_BL,
  FIDUCIAL_BR,
  FIDUCIAL_SIZE,
  FIDUCIAL_TL,
  FIDUCIAL_TR,
  SHEET_H,
  SHEET_W,
  SPAN_W,
  computeExamCodeSignature,
  getExamCodeBarBits,
  getExamCodeBarCells,
  getSheetGeometry,
  sheetToUv,
} from './omrGeometry';

export interface OmrAnalysisResult {
  studentCode: string;
  studentName: string;
  readCodeRaw: string;
  answers: Record<number, ObjectiveOption | number | null>;
  flags: Record<number, QuestionReadFlag>;
  annotatedUrl: string;
  anchors: OmrAnchors;
  anchorConfidence: number;
  examCodeStatus: ExamCodeStatus;
  matchedOtherExamId?: string;
  matchedOtherExamTitle?: string;
}

/**
 * Solves 8x8 linear system via Gaussian elimination with partial pivoting
 * to compute 3x3 perspective homography matrix H mapping canonical (u, v) -> image (x, y).
 */
function computeHomography(
  src: [Point2D, Point2D, Point2D, Point2D],
  dst: [Point2D, Point2D, Point2D, Point2D]
): (u: number, v: number) => Point2D {
  const A: number[][] = [];
  const b: number[] = [];

  for (let i = 0; i < 4; i++) {
    const sx = src[i].x;
    const sy = src[i].y;
    const dx = dst[i].x;
    const dy = dst[i].y;
    A.push([sx, sy, 1, 0, 0, 0, -dx * sx, -dx * sy]);
    b.push(dx);
    A.push([0, 0, 0, sx, sy, 1, -dy * sx, -dy * sy]);
    b.push(dy);
  }

  const n = 8;
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let row = col + 1; row < n; row++) {
      if (Math.abs(A[row][col]) > Math.abs(A[pivot][col])) pivot = row;
    }
    [A[col], A[pivot]] = [A[pivot], A[col]];
    [b[col], b[pivot]] = [b[pivot], b[col]];

    const div = Math.abs(A[col][col]) < 1e-10 ? 1e-10 : A[col][col];
    for (let j = col; j < n; j++) A[col][j] /= div;
    b[col] /= div;

    for (let row = 0; row < n; row++) {
      if (row === col) continue;
      const factor = A[row][col];
      for (let j = col; j < n; j++) A[row][j] -= factor * A[col][j];
      b[row] -= factor * b[col];
    }
  }

  const [h0, h1, h2, h3, h4, h5, h6, h7] = b;
  return (u: number, v: number): Point2D => {
    const denom = h6 * u + h7 * v + 1;
    const safeDenom = Math.abs(denom) < 1e-6 ? 1e-6 : denom;
    return {
      x: (h0 * u + h1 * v + h2) / safeDenom,
      y: (h3 * u + h4 * v + h5) / safeDenom,
    };
  };
}

function buildIntegralImage(arr: Float32Array, w: number, h: number): Float64Array {
  const stride = w + 1;
  const sat = new Float64Array((w + 1) * (h + 1));
  for (let y = 1; y <= h; y++) {
    let rowSum = 0;
    const rowOff = (y - 1) * w;
    const satRow = y * stride;
    const prevSatRow = (y - 1) * stride;
    for (let x = 1; x <= w; x++) {
      rowSum += arr[rowOff + (x - 1)];
      sat[satRow + x] = sat[prevSatRow + x] + rowSum;
    }
  }
  return sat;
}

function rectSum(
  sat: Float64Array,
  w: number,
  h: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number
): { sum: number; area: number } {
  const cx0 = Math.max(0, Math.min(w, Math.round(x0)));
  const cy0 = Math.max(0, Math.min(h, Math.round(y0)));
  const cx1 = Math.max(0, Math.min(w, Math.round(x1)));
  const cy1 = Math.max(0, Math.min(h, Math.round(y1)));
  if (cx1 <= cx0 || cy1 <= cy0) return { sum: 0, area: 0 };
  const stride = w + 1;
  const sum =
    sat[cy1 * stride + cx1] -
    sat[cy0 * stride + cx1] -
    sat[cy1 * stride + cx0] +
    sat[cy0 * stride + cx0];
  return { sum, area: (cx1 - cx0) * (cy1 - cy0) };
}

function detectFiducialAnchors(
  gray: Float32Array,
  sat: Float64Array,
  w: number,
  h: number
): { anchors: OmrAnchors; confidence: number } {
  const minDim = Math.min(w, h);
  const candidateRadii = [
    Math.max(4, Math.round(minDim * 0.011)),
    Math.max(6, Math.round(minDim * 0.017)),
    Math.max(8, Math.round(minDim * 0.024)),
  ];

  function searchCorner(
    qx0: number,
    qy0: number,
    qx1: number,
    qy1: number,
    corner: 'TL' | 'TR' | 'BL' | 'BR'
  ): { pt: Point2D; score: number } {
    const rw = Math.max(10, qx1 - qx0);
    const rh = Math.max(10, qy1 - qy0);

    let bestScore = -1e9;
    let bestX = corner.includes('L') ? qx0 + rw * 0.15 : qx1 - rw * 0.15;
    let bestY = corner.includes('T') ? qy0 + rh * 0.15 : qy1 - rh * 0.15;
    let bestR = candidateRadii[1];

    for (const r of candidateRadii) {
      const step = Math.max(2, Math.round(r * 0.45));
      const pad = Math.max(4, Math.round(r * 1.05));
      const outerR = Math.round(r * 2.1);

      for (let y = qy0 + pad; y <= qy1 - pad; y += step) {
        for (let x = qx0 + pad; x <= qx1 - pad; x += step) {
          const inner = rectSum(sat, w, h, x - r, y - r, x + r + 1, y + r + 1);
          if (inner.area === 0) continue;
          const innerMean = inner.sum / inner.area;
          if (innerMean > 135) continue; // Marker center must be reasonably dark

          const outer = rectSum(
            sat,
            w,
            h,
            x - outerR,
            y - outerR,
            x + outerR + 1,
            y + outerR + 1
          );
          const ringArea = outer.area - inner.area;
          if (ringArea <= 0) continue;
          const ringMean = (outer.sum - inner.sum) / ringArea;

          const contrast = ringMean - innerMean;
          if (contrast < 35) continue;

          // Check corner edge sharpness: the square must be significantly darker than its ring
          const ratioPenalty = innerMean / Math.max(1, ringMean);
          if (ratioPenalty > 0.65) continue;

          // Corner proximity preference
          const dxNorm = corner.includes('L') ? (x - qx0) / rw : (qx1 - x) / rw;
          const dyNorm = corner.includes('T') ? (y - qy0) / rh : (qy1 - y) / rh;
          const cornerBias = (dxNorm + dyNorm) * 14;

          const score = contrast * (1 - ratioPenalty * 0.5) - cornerBias;
          if (score > bestScore) {
            bestScore = score;
            bestX = x;
            bestY = y;
            bestR = r;
          }
        }
      }
    }

    // Sub-pixel centroid refinement inside the winning box
    const refR = Math.round(bestR * 1.35);
    const outer = rectSum(
      sat,
      w,
      h,
      bestX - refR * 2,
      bestY - refR * 2,
      bestX + refR * 2,
      bestY + refR * 2
    );
    const inner = rectSum(sat, w, h, bestX - bestR, bestY - bestR, bestX + bestR, bestY + bestR);
    const localCutoff =
      outer.area > inner.area && inner.area > 0
        ? ((outer.sum - inner.sum) / (outer.area - inner.area) + inner.sum / inner.area) * 0.5
        : 120;

    let sumW = 0;
    let sumX = 0;
    let sumY = 0;
    for (let dy = -refR; dy <= refR; dy++) {
      const py = Math.round(bestY + dy);
      if (py < 0 || py >= h) continue;
      for (let dx = -refR; dx <= refR; dx++) {
        const px = Math.round(bestX + dx);
        if (px < 0 || px >= w) continue;
        const val = gray[py * w + px];
        if (val < localCutoff) {
          const weight = localCutoff - val;
          sumW += weight;
          sumX += px * weight;
          sumY += py * weight;
        }
      }
    }

    const refinedPt =
      sumW > 0
        ? { x: sumX / sumW, y: sumY / sumW }
        : { x: bestX, y: bestY };

    return { pt: refinedPt, score: bestScore };
  }

  const rx = Math.round(w * 0.36);
  const ry = Math.round(h * 0.36);

  const tl = searchCorner(0, 0, rx, ry, 'TL');
  const tr = searchCorner(w - rx, 0, w, ry, 'TR');
  const bl = searchCorner(0, h - ry, rx, h, 'BL');
  const br = searchCorner(w - rx, h - ry, w, h, 'BR');

  const avgScore = (tl.score + tr.score + bl.score + br.score) / 4;
  const confidence = Math.max(0, Math.min(100, Math.round((avgScore / 140) * 100)));

  return {
    anchors: {
      tl: tl.pt,
      tr: tr.pt,
      br: br.pt,
      bl: bl.pt,
    },
    confidence,
  };
}

export async function analyzeImageWithOMR(params: {
  dataUrl: string;
  exam: Exam;
  allExams?: Exam[];
  students: Student[];
  sensitivity: number; // 35..90
  manualAnchors?: OmrAnchors;
}): Promise<OmrAnalysisResult> {
  const { dataUrl, exam, allExams, students, sensitivity, manualAnchors } = params;

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 1100;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const w = Math.max(32, Math.round(img.width * scale));
      const h = Math.max(32, Math.round(img.height * scale));

      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(img, 0, 0, w, h);

      const imageData = ctx.getImageData(0, 0, w, h);
      const data = imageData.data;
      const gray = new Float32Array(w * h);
      const inkMask = new Float32Array(w * h);

      for (let i = 0, p = 0; i < data.length; i += 4, p++) {
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        gray[p] = lum;
        const minCh = Math.min(r, g, b);
        const maxCh = Math.max(r, g, b);
        const chroma = maxCh - minCh;
        // Responds strongly to black graphite, black pen, and blue pen
        inkMask[p] = Math.max(0, (255 - minCh) * 0.65 + (255 - lum) * 0.35 + chroma * 0.25);
      }

      const sat = buildIntegralImage(gray, w, h);

      let anchors: OmrAnchors;
      let anchorConfidence = 100;
      if (manualAnchors) {
        anchors = {
          tl: { x: manualAnchors.tl.x * w, y: manualAnchors.tl.y * h },
          tr: { x: manualAnchors.tr.x * w, y: manualAnchors.tr.y * h },
          br: { x: manualAnchors.br.x * w, y: manualAnchors.br.y * h },
          bl: { x: manualAnchors.bl.x * w, y: manualAnchors.bl.y * h },
        };
      } else {
        const detected = detectFiducialAnchors(gray, sat, w, h);
        anchors = detected.anchors;
        anchorConfidence = detected.confidence;
      }

      const mapUvToPixel = computeHomography(
        [
          { x: 0, y: 0 },
          { x: 1, y: 0 },
          { x: 1, y: 1 },
          { x: 0, y: 1 },
        ],
        [anchors.tl, anchors.tr, anchors.br, anchors.bl]
      );

      const topSpanPx = Math.hypot(anchors.tr.x - anchors.tl.x, anchors.tr.y - anchors.tl.y);
      const pxPerSheetUnit = topSpanPx / SPAN_W;

      /**
       * Samples bubble interior core vs local paper ring around the bubble
       * so uneven room shadows and printed borders don't cause false positives.
       */
      function measureLocalBubbleInk(pt: Point2D, radiusSheetUnits: number): number {
        const R = Math.max(3, radiusSheetUnits * pxPerSheetUnit);
        const coreR = Math.max(2.2, R * 0.66);
        const coreR2 = coreR * coreR;
        const ringInnerR2 = Math.pow(R * 1.32, 2);
        const ringOuterR = Math.ceil(R * 1.95);
        const ringOuterR2 = ringOuterR * ringOuterR;

        // Small jitter search around center (±1.5px) to tolerate tiny calibration shift
        let bestNet = -999;
        const jitterStep = Math.max(1, Math.round(R * 0.2));
        for (let oy = -jitterStep; oy <= jitterStep; oy += jitterStep) {
          for (let ox = -jitterStep; ox <= jitterStep; ox += jitterStep) {
            const cx = Math.round(pt.x + ox);
            const cy = Math.round(pt.y + oy);
            let coreSum = 0;
            let coreCnt = 0;
            let ringSum = 0;
            let ringCnt = 0;

            for (let dy = -ringOuterR; dy <= ringOuterR; dy++) {
              const py = cy + dy;
              if (py < 0 || py >= h) continue;
              for (let dx = -ringOuterR; dx <= ringOuterR; dx++) {
                const px = cx + dx;
                if (px < 0 || px >= w) continue;
                const d2 = dx * dx + dy * dy;
                if (d2 <= coreR2) {
                  coreSum += inkMask[py * w + px];
                  coreCnt++;
                } else if (d2 >= ringInnerR2 && d2 <= ringOuterR2) {
                  ringSum += inkMask[py * w + px];
                  ringCnt++;
                }
              }
            }

            if (coreCnt > 0) {
              const coreAvg = coreSum / coreCnt;
              const ringAvg = ringCnt > 0 ? ringSum / ringCnt : coreAvg * 0.4;
              const net = coreAvg - ringAvg * 0.85;
              if (net > bestNet) bestNet = net;
            }
          }
        }
        return bestNet;
      }

      const objectiveQs = exam.questions.filter((q) => q.type === 'objective');
      const openCount = exam.questions.filter((q) => q.type === 'open').length;
      const geom = getSheetGeometry(objectiveQs.length, openCount);

      // 0. Read 16-cell Optical Exam Code Bar under "CÓD. PROVA"
      const examCodeCells = getExamCodeBarCells();
      const halfSampleX = Math.max(1, Math.round(EXAM_CODE_BAR.cellW * 0.25 * pxPerSheetUnit));
      const halfSampleY = Math.max(1, Math.round(EXAM_CODE_BAR.cellH * 0.25 * pxPerSheetUnit));
      const jitterStepBar = Math.max(1, Math.round(pxPerSheetUnit * 1.3));

      let bestBarScore = -999;
      let bestBarInks: number[] = [];

      for (let oy = -jitterStepBar; oy <= jitterStepBar; oy += jitterStepBar) {
        for (let ox = -jitterStepBar; ox <= jitterStepBar; ox += jitterStepBar) {
          const inks = examCodeCells.map((cell) => {
            const pt = mapUvToPixel(cell.u, cell.v);
            const cx = Math.round(pt.x + ox);
            const cy = Math.round(pt.y + oy);
            let sum = 0;
            let cnt = 0;
            for (let dy = -halfSampleY; dy <= halfSampleY; dy++) {
              const py = cy + dy;
              if (py < 0 || py >= h) continue;
              for (let dx = -halfSampleX; dx <= halfSampleX; dx++) {
                const px = cx + dx;
                if (px < 0 || px >= w) continue;
                sum += 255 - gray[py * w + px];
                cnt++;
              }
            }
            return cnt > 0 ? sum / cnt : 0;
          });

          const calScore = Math.min(inks[0], inks[15]) - inks[1];
          if (calScore > bestBarScore) {
            bestBarScore = calScore;
            bestBarInks = inks;
          }
        }
      }

      let examCodeStatus: ExamCodeStatus = 'undetected';
      let matchedOtherExamId: string | undefined;
      let matchedOtherExamTitle: string | undefined;

      if (bestBarInks.length === 16) {
        const darkRef = (bestBarInks[0] + bestBarInks[15]) * 0.5;
        const lightRef = bestBarInks[1];
        const contrast = darkRef - lightRef;

        if (
          contrast >= 32 &&
          bestBarInks[0] - lightRef >= 20 &&
          bestBarInks[15] - lightRef >= 20
        ) {
          const mid = (darkRef + lightRef) * 0.5;
          let decodedSig = 0;
          let ones = 0;
          for (let i = 2; i <= 13; i++) {
            const bit = bestBarInks[i] >= mid ? 1 : 0;
            decodedSig = (decodedSig << 1) | bit;
            ones += bit;
          }
          const readParity = bestBarInks[14] >= mid ? 1 : 0;
          if (ones % 2 === readParity) {
            const expectedSig = computeExamCodeSignature(exam.id);
            if (decodedSig === expectedSig) {
              examCodeStatus = 'match';
            } else {
              examCodeStatus = 'mismatch';
              const foundOther = allExams?.find(
                (ex) => ex.id !== exam.id && computeExamCodeSignature(ex.id) === decodedSig
              );
              if (foundOther) {
                matchedOtherExamId = foundOther.id;
                matchedOtherExamTitle = foundOther.title;
              }
            }
          }
        }
      }

      const sensNorm = Math.max(0.35, Math.min(0.9, sensitivity / 100));
      // At 65% sensitivity -> markThresh ≈ 28; lower sensitivity requires darker ink
      const markThresh = 14 + (1 - sensNorm) * 42;

      // 1. Read 3-Digit Student ID (C, D, U)
      const detectedDigits: string[] = [];
      const digitVisuals: Array<{ pt: Point2D; rPx: number; marked: boolean }> = [];

      for (let col = 0; col < 3; col++) {
        const colBubbles = geom.digitBubbles.filter((b) => b.colIndex === col);
        const scores = colBubbles.map((b) => {
          const pt = mapUvToPixel(b.u, b.v);
          return {
            digit: b.digit,
            pt,
            rPx: b.r * pxPerSheetUnit,
            ink: measureLocalBubbleInk(pt, b.r),
          };
        });

        const sorted = [...scores].sort((a, b) => b.ink - a.ink);
        const baseline =
          (sorted[sorted.length - 1].ink +
            sorted[sorted.length - 2].ink +
            sorted[sorted.length - 3].ink) /
          3;
        const best = sorted[0];
        const second = sorted[1];

        const delta1 = best.ink - baseline;
        const delta2 = second.ink - baseline;

        if (delta1 >= markThresh && !(delta2 >= markThresh * 0.78 && delta2 >= delta1 * 0.65)) {
          detectedDigits.push(String(best.digit));
          digitVisuals.push({ pt: best.pt, rPx: best.rPx, marked: true });
        } else {
          detectedDigits.push('?');
        }
      }

      const readCodeRaw = detectedDigits.join('');
      const matchedStudent = !readCodeRaw.includes('?')
        ? students.find((st) => st.code === readCodeRaw) || null
        : null;

      // 2. Read Objective Questions
      const answers: Record<number, ObjectiveOption | number | null> = {};
      const flags: Record<number, QuestionReadFlag> = {};
      const optionVisuals: Array<{
        pt: Point2D;
        rPx: number;
        state: 'marked' | 'double' | 'unmarked';
      }> = [];

      let objCursor = 0;
      for (const q of exam.questions) {
        if (q.type === 'open') {
          answers[q.number] = 0;
          flags[q.number] = 'manual';
          continue;
        }

        const rowMeta = geom.objectiveRows[objCursor++];
        if (!rowMeta) continue;

        const optScores = rowMeta.bubbles.map((b) => {
          const pt = mapUvToPixel(b.u, b.v);
          return {
            opt: b.option,
            pt,
            rPx: b.r * pxPerSheetUnit,
            ink: measureLocalBubbleInk(pt, b.r),
          };
        });

        const sorted = [...optScores].sort((a, b) => b.ink - a.ink);
        const baseline = (sorted[3].ink + sorted[4].ink) / 2;
        const best = sorted[0];
        const second = sorted[1];
        const delta1 = best.ink - baseline;
        const delta2 = second.ink - baseline;

        if (delta1 < markThresh) {
          answers[q.number] = null;
          flags[q.number] = 'blank';
          optScores.forEach((s) =>
            optionVisuals.push({ pt: s.pt, rPx: s.rPx, state: 'unmarked' })
          );
        } else if (delta2 >= markThresh * 0.74 && delta2 >= delta1 * 0.62) {
          answers[q.number] = null;
          flags[q.number] = 'double';
          optScores.forEach((s) =>
            optionVisuals.push({
              pt: s.pt,
              rPx: s.rPx,
              state: s.opt === best.opt || s.opt === second.opt ? 'double' : 'unmarked',
            })
          );
        } else {
          answers[q.number] = best.opt;
          flags[q.number] = 'marked';
          optScores.forEach((s) =>
            optionVisuals.push({
              pt: s.pt,
              rPx: s.rPx,
              state: s.opt === best.opt ? 'marked' : 'unmarked',
            })
          );
        }
      }

      // 3. Draw Clean Diagnostic Overlay on Canvas
      ctx.save();
      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(anchors.tl.x, anchors.tl.y);
      ctx.lineTo(anchors.tr.x, anchors.tr.y);
      ctx.lineTo(anchors.br.x, anchors.br.y);
      ctx.lineTo(anchors.bl.x, anchors.bl.y);
      ctx.closePath();
      ctx.stroke();

      // Anchor corner crosshairs
      [anchors.tl, anchors.tr, anchors.br, anchors.bl].forEach((pt) => {
        ctx.fillStyle = '#22d3ee';
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 5, 0, Math.PI * 2);
        ctx.fill();
      });

      // Student ID digits
      digitVisuals.forEach((dv) => {
        ctx.beginPath();
        ctx.arc(dv.pt.x, dv.pt.y, dv.rPx * 1.15, 0, Math.PI * 2);
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2.5;
        ctx.stroke();
      });

      // Objective bubbles
      optionVisuals.forEach((ov) => {
        ctx.beginPath();
        ctx.arc(ov.pt.x, ov.pt.y, ov.rPx * 1.1, 0, Math.PI * 2);
        if (ov.state === 'marked') {
          ctx.strokeStyle = '#22c55e';
          ctx.lineWidth = 2.5;
        } else if (ov.state === 'double') {
          ctx.strokeStyle = '#f59e0b';
          ctx.lineWidth = 2.5;
        } else {
          ctx.strokeStyle = 'rgba(244, 63, 94, 0.25)';
          ctx.lineWidth = 1;
        }
        ctx.stroke();
      });
      // Optical Exam Code Bar diagnostic box
      if (examCodeStatus !== 'undetected') {
        const barTopLeftUv = sheetToUv(EXAM_CODE_BAR.x - 3, EXAM_CODE_BAR.y - 3);
        const barBotRightUv = sheetToUv(
          EXAM_CODE_BAR.x + EXAM_CODE_BAR.cellW * EXAM_CODE_BAR.cellCount + 3,
          EXAM_CODE_BAR.y + EXAM_CODE_BAR.cellH + 3
        );
        const barTL = mapUvToPixel(barTopLeftUv.u, barTopLeftUv.v);
        const barBR = mapUvToPixel(barBotRightUv.u, barBotRightUv.v);
        ctx.strokeStyle = examCodeStatus === 'match' ? '#22c55e' : '#ef4444';
        ctx.lineWidth = examCodeStatus === 'match' ? 2 : 3.5;
        ctx.strokeRect(
          barTL.x,
          barTL.y,
          barBR.x - barTL.x,
          barBR.y - barTL.y
        );
      }

      ctx.restore();

      resolve({
        studentCode: matchedStudent ? matchedStudent.code : '???',
        studentName: matchedStudent
          ? matchedStudent.name
          : 'NÃO IDENTIFICADO (SELECIONE ABAIXO)',
        readCodeRaw,
        answers,
        flags,
        annotatedUrl: canvas.toDataURL('image/jpeg', 0.9),
        anchors: {
          tl: { x: anchors.tl.x / w, y: anchors.tl.y / h },
          tr: { x: anchors.tr.x / w, y: anchors.tr.y / h },
          br: { x: anchors.br.x / w, y: anchors.br.y / h },
          bl: { x: anchors.bl.x / w, y: anchors.bl.y / h },
        },
        anchorConfidence,
        examCodeStatus,
        matchedOtherExamId,
        matchedOtherExamTitle,
      });
    };
    img.src = dataUrl;
  });
}

/**
 * Generates a realistic synthetic photographed A5 OMR card image onto a canvas
 * (with slight desk margin, mild rotation, and filled bubbles) so "Simular Lote"
 * tests the REAL optical computer-vision engine end-to-end.
 */
export function generateSyntheticOmrCardImage(params: {
  schoolName: string;
  className: string;
  profName: string;
  exam: Exam;
  student: Student;
  chosenAnswers: Record<number, ObjectiveOption | number | null>;
  tiltDeg?: number;
}): string {
  const { schoolName, className, profName, exam, student, chosenAnswers, tiltDeg = 0 } = params;

  const canvasW = 700;
  const canvasH = 980;
  const canvas = document.createElement('canvas');
  canvas.width = canvasW;
  canvas.height = canvasH;
  const ctx = canvas.getContext('2d')!;

  // Desk background
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(0, 0, canvasW, canvasH);

  ctx.save();
  ctx.translate(canvasW / 2, canvasH / 2);
  ctx.rotate((tiltDeg * Math.PI) / 180);
  ctx.translate(-SHEET_W / 2, -SHEET_H / 2);

  // Paper drop shadow & white sheet
  ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
  ctx.fillRect(6, 8, SHEET_W, SHEET_H);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, SHEET_W, SHEET_H);

  // 4 Fiducial markers
  ctx.fillStyle = '#000000';
  const halfF = FIDUCIAL_SIZE / 2;
  [FIDUCIAL_TL, FIDUCIAL_TR, FIDUCIAL_BL, FIDUCIAL_BR].forEach((pt) => {
    ctx.fillRect(pt.x - halfF, pt.y - halfF, FIDUCIAL_SIZE, FIDUCIAL_SIZE);
  });

  // Header
  ctx.fillStyle = '#475569';
  ctx.font = 'bold 9.5px sans-serif';
  ctx.fillText(schoolName.toUpperCase().slice(0, 52), 36, 27);
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 16px sans-serif';
  ctx.fillText((exam.title || 'AVALIAÇÃO').toUpperCase().slice(0, 36), 36, 47);
  ctx.fillStyle = '#334155';
  ctx.font = 'bold 9.5px sans-serif';
  ctx.fillText(`Disciplina: ${exam.subject}  •  Turma: ${className}  •  Prof.: ${profName}`.slice(0, 64), 36, 66);

  // Exam Code Badge
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(494, 16, 76, 38);
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.2;
  ctx.strokeRect(494, 16, 76, 38);
  ctx.fillStyle = '#64748b';
  ctx.font = 'bold 7px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('CÓD. PROVA', 532, 29);
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 9.5px monospace';
  ctx.fillText(exam.id, 532, 44);
  ctx.textAlign = 'left';

  // Optical Exam Code Bar (16-cell machine-readable fingerprint)
  const examCodeBits = getExamCodeBarBits(exam.id);
  const examCodeCells = getExamCodeBarCells();
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(
    EXAM_CODE_BAR.x - 2,
    EXAM_CODE_BAR.y - 2,
    EXAM_CODE_BAR.cellW * EXAM_CODE_BAR.cellCount + 4,
    EXAM_CODE_BAR.cellH + 4
  );
  examCodeCells.forEach((cell, idx) => {
    ctx.fillStyle = examCodeBits[idx] === 1 ? '#000000' : '#ffffff';
    ctx.fillRect(cell.x, cell.y, cell.w, cell.h);
  });

  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(22, 80);
  ctx.lineTo(570, 80);
  ctx.stroke();

  // Identification boxes
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(22, 96, 362, 232);
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 1;
  ctx.strokeRect(22, 96, 362, 232);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(396, 96, 174, 232);
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.3;
  ctx.strokeRect(396, 96, 174, 232);

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 9px sans-serif';
  ctx.fillText('1. CIRCULE SEU NOME ABAIXO:', 32, 114);
  ctx.font = 'bold 8.5px sans-serif';
  ctx.fillStyle = '#1e293b';
  ctx.fillText(`${student.code}-${student.name.slice(0, 42)}`, 32, 134);

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 9px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('2. MARQUE SEU Nº:', 483, 114);
  ctx.fillStyle = '#334155';
  ctx.font = 'bold 8.2px monospace';
  ctx.fillText('C', 428, 130);
  ctx.fillText('D', 480, 130);
  ctx.fillText('U', 532, 130);
  ctx.textAlign = 'left';

  const objectiveQs = exam.questions.filter((q) => q.type === 'objective');
  const openQs = exam.questions.filter((q) => q.type === 'open');
  const geom = getSheetGeometry(objectiveQs.length, openQs.length);

  const codeDigits = student.code.padStart(3, '0').split('').map(Number);

  // Draw Digit Bubbles + Fill Student Code
  geom.digitBubbles.forEach((b) => {
    const isMarked = codeDigits[b.colIndex] === b.digit;
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
    if (isMarked) {
      ctx.fillStyle = '#111827';
      ctx.fill();
    }
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1.25;
    ctx.stroke();
    if (!isMarked) {
      ctx.fillStyle = '#1e293b';
      ctx.font = 'bold 7.6px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(b.digit), b.x, b.y + 0.5);
    }
  });

  // Objective section title
  if (objectiveQs.length > 0) {
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 8.8px sans-serif';
    ctx.fillText('3. QUESTÕES OBJETIVAS (PINTE O CÍRCULO POR COMPLETO):', 22, 354);
  }

  // Draw Objective Bubbles + Fill Chosen Answers
  let objCursor = 0;
  for (const q of objectiveQs) {
    const row = geom.objectiveRows[objCursor++];
    if (!row) continue;

    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(row.labelX, row.y + row.r + 5);
    ctx.lineTo(row.isRightCol ? 570 : 292, row.y + row.r + 5);
    ctx.stroke();

    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 10px monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(q.number).padStart(2, '0') + '.', row.labelX, row.y + 0.5);

    const chosen = chosenAnswers[q.number];
    row.bubbles.forEach((b) => {
      const isMarked = chosen === b.option;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      if (isMarked) {
        ctx.fillStyle = '#1e293b';
        ctx.fill();
      }
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 1.35;
      ctx.stroke();
      if (!isMarked) {
        ctx.fillStyle = '#1e293b';
        ctx.font = `bold ${b.r >= 8.5 ? 8.5 : 7.2}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(b.option, b.x, b.y + 0.5);
      }
    });
  }

  // Draw Open Questions connected 2x16 tables
  if (openQs.length > 0) {
    const openHeaderY = geom.openBoxY + 18;
    const openListTopY = geom.openBoxY + 32;
    const openTotalH = Math.max(60, geom.openBoxBottomY - openListTopY);
    const openBlockH = Math.min(62, openTotalH / openQs.length);
    const gridLeftX = 28;
    const gridW = 542;
    const cellW = gridW / 16;

    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(22, geom.openBoxY);
    ctx.lineTo(570, geom.openBoxY);
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#334155';
    ctx.font = 'bold 8.2px sans-serif';
    ctx.fillText(
      'QUESTÕES ABERTAS (LETRA MAIÚSCULA DE FÔRMA, 1 POR CAIXA • MÁX. 32 LETRAS):',
      28,
      openHeaderY
    );

    openQs.forEach((oq, idx) => {
      const blockTop = openListTopY + idx * openBlockH;
      const labelY = blockTop + 10;
      const gridTop = blockTop + 16;
      const gridH = Math.max(20, Math.min(36, openBlockH - 22));
      const rowH = gridH / 2;

      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 8.5px sans-serif';
      ctx.fillText(`QUESTÃO ${String(oq.number).padStart(2, '0')} (MÁX. 32 CARACTERES):`, gridLeftX, labelY);

      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 1.1;
      ctx.strokeRect(gridLeftX, gridTop, gridW, gridH);

      ctx.lineWidth = 0.95;
      ctx.beginPath();
      ctx.moveTo(gridLeftX, gridTop + rowH);
      ctx.lineTo(gridLeftX + gridW, gridTop + rowH);
      for (let c = 1; c < 16; c++) {
        const vx = gridLeftX + c * cellW;
        ctx.moveTo(vx, gridTop);
        ctx.lineTo(vx, gridTop + gridH);
      }
      ctx.stroke();
    });
  }

  ctx.restore();
  return canvas.toDataURL('image/jpeg', 0.92);
}
