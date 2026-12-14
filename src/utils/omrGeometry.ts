import { OBJECTIVE_OPTIONS, ObjectiveOption } from '../types/omr';

export const SHEET_W = 592;
export const SHEET_H = 840;

// 4 corner fiducial squares (centers inside 592x840 sheet)
export const FIDUCIAL_SIZE = 20;
export const FIDUCIAL_MARGIN = 10;
export const FIDUCIAL_TL = { x: 20, y: 20 };
export const FIDUCIAL_TR = { x: 572, y: 20 };
export const FIDUCIAL_BL = { x: 20, y: 820 };
export const FIDUCIAL_BR = { x: 572, y: 820 };

export const SPAN_W = FIDUCIAL_TR.x - FIDUCIAL_TL.x; // 552
export const SPAN_H = FIDUCIAL_BL.y - FIDUCIAL_TL.y; // 800

export function sheetToUv(x: number, y: number): { u: number; v: number } {
  return {
    u: (x - FIDUCIAL_TL.x) / SPAN_W,
    v: (y - FIDUCIAL_TL.y) / SPAN_H,
  };
}

// 16-cell optical exam code bar placed cleanly under "CÓD. PROVA" badge
export const EXAM_CODE_BAR = {
  x: 490,
  y: 59,
  cellW: 5,
  cellH: 9,
  cellCount: 16,
};

export function computeExamCodeSignature(examId: string): number {
  const normalized = (examId || '').trim().toUpperCase();
  let hash = 2166136261;
  for (let i = 0; i < normalized.length; i++) {
    hash ^= normalized.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) & 0xfff; // 12-bit signature (0..4095)
}

export function getExamCodeBarBits(examId: string): number[] {
  const sig = computeExamCodeSignature(examId);
  const dataBits: number[] = [];
  let ones = 0;
  for (let i = 11; i >= 0; i--) {
    const bit = (sig >> i) & 1;
    dataBits.push(bit);
    ones += bit;
  }
  const parity = ones % 2;
  // [DARK_CAL, LIGHT_CAL, ...12_DATA_BITS..., PARITY, DARK_CAL]
  return [1, 0, ...dataBits, parity, 1];
}

export interface ExamCodeCellCoord {
  index: number;
  x: number;
  y: number;
  w: number;
  h: number;
  cx: number;
  cy: number;
  u: number;
  v: number;
}

export function getExamCodeBarCells(): ExamCodeCellCoord[] {
  const cells: ExamCodeCellCoord[] = [];
  for (let i = 0; i < EXAM_CODE_BAR.cellCount; i++) {
    const x = EXAM_CODE_BAR.x + i * EXAM_CODE_BAR.cellW;
    const y = EXAM_CODE_BAR.y;
    const cx = x + EXAM_CODE_BAR.cellW / 2;
    const cy = y + EXAM_CODE_BAR.cellH / 2;
    const { u, v } = sheetToUv(cx, cy);
    cells.push({
      index: i,
      x,
      y,
      w: EXAM_CODE_BAR.cellW,
      h: EXAM_CODE_BAR.cellH,
      cx,
      cy,
      u,
      v,
    });
  }
  return cells;
}

export interface DigitBubbleCoord {
  colIndex: 0 | 1 | 2; // 0=C, 1=D, 2=U
  digit: number; // 0..9
  x: number;
  y: number;
  r: number;
  u: number;
  v: number;
}

export interface ObjectiveBubbleCoord {
  indexInObjective: number;
  option: ObjectiveOption;
  x: number;
  y: number;
  r: number;
  u: number;
  v: number;
}

export interface ObjectiveRowMeta {
  indexInObjective: number;
  isRightCol: boolean;
  labelX: number;
  y: number;
  r: number;
  bubbles: ObjectiveBubbleCoord[];
}

export interface SheetGeometry {
  digitBubbles: DigitBubbleCoord[];
  digitColsX: [number, number, number];
  digitStartY: number;
  digitStepY: number;
  digitRadius: number;
  objectiveRows: ObjectiveRowMeta[];
  objectiveRadius: number;
  openBoxY: number;
  openBoxBottomY: number;
}

export function getSheetGeometry(
  objectiveCount: number,
  openCount: number
): SheetGeometry {
  // 1. 3-digit Student ID Grid (fixed position inside Identification Box y=96..328)
  const digitColsX: [number, number, number] = [428, 480, 532];
  const digitStartY = 146;
  const digitStepY = 18.8;
  const digitRadius = 7.4;

  const digitBubbles: DigitBubbleCoord[] = [];
  for (let col = 0 as 0 | 1 | 2; col < 3; col = (col + 1) as 0 | 1 | 2) {
    const x = digitColsX[col];
    for (let d = 0; d <= 9; d++) {
      const y = digitStartY + d * digitStepY;
      const { u, v } = sheetToUv(x, y);
      digitBubbles.push({
        colIndex: col,
        digit: d,
        x,
        y,
        r: digitRadius,
        u,
        v,
      });
    }
  }

  // 2. Objective Questions Grid (2 columns) + Open Questions Footer
  const count = Math.max(0, objectiveCount);
  const half = Math.ceil(count / 2);

  const gridTopY = 382;
  const sheetContentBottomY = 796;

  let openReserveH = 0;
  if (openCount > 0) {
    const minObjH = half <= 1 ? 0 : (half - 1) * 18;
    const maxOpenAllowed = Math.max(96, sheetContentBottomY - (gridTopY + minObjH + 26));
    openReserveH = Math.min(maxOpenAllowed, Math.max(96, openCount * 62 + 34));
  }

  const gridBottomY =
    openCount > 0 ? sheetContentBottomY - openReserveH - 20 : 782;
  const availH = Math.max(20, gridBottomY - gridTopY);

  const maxStep = half <= 5 ? 32 : half <= 10 ? 28 : 22;
  const rowStep = half <= 1 ? 0 : Math.min(maxStep, availH / Math.max(1, half - 1));
  const objectiveRadius =
    rowStep >= 25 ? 9.2 : rowStep >= 20 ? 8.0 : 6.8;

  // Positions matching reference template: label on left, A..E aligned right of column
  const leftOptXs = [166, 195, 224, 253, 282];
  const rightOptXs = [446, 475, 504, 533, 562];

  const objectiveRows: ObjectiveRowMeta[] = [];
  for (let i = 0; i < count; i++) {
    const isRightCol = i >= half;
    const rowIdx = isRightCol ? i - half : i;
    const y = gridTopY + rowIdx * rowStep;
    const optXs = isRightCol ? rightOptXs : leftOptXs;
    const labelX = isRightCol ? 306 : 22;

    const bubbles: ObjectiveBubbleCoord[] = OBJECTIVE_OPTIONS.map((opt, oIdx) => {
      const x = optXs[oIdx];
      const { u, v } = sheetToUv(x, y);
      return {
        indexInObjective: i,
        option: opt,
        x,
        y,
        r: objectiveRadius,
        u,
        v,
      };
    });

    objectiveRows.push({
      indexInObjective: i,
      isRightCol,
      labelX,
      y,
      r: objectiveRadius,
      bubbles,
    });
  }

  const lastObjY =
    objectiveRows.length > 0
      ? Math.max(...objectiveRows.map((r) => r.y)) + objectiveRadius + 14
      : gridTopY;

  const openBoxY =
    openCount > 0
      ? Math.max(lastObjY + 6, sheetContentBottomY - openReserveH)
      : sheetContentBottomY;

  return {
    digitBubbles,
    digitColsX,
    digitStartY,
    digitStepY,
    digitRadius,
    objectiveRows,
    objectiveRadius,
    openBoxY,
    openBoxBottomY: sheetContentBottomY,
  };
}
