import React from 'react';
import { Exam, Student } from '../types/omr';
import {
  EXAM_CODE_BAR,
  FIDUCIAL_BL,
  FIDUCIAL_BR,
  FIDUCIAL_SIZE,
  FIDUCIAL_TL,
  FIDUCIAL_TR,
  SHEET_H,
  SHEET_W,
  getExamCodeBarBits,
  getExamCodeBarCells,
  getSheetGeometry,
} from '../utils/omrGeometry';

interface OmrSheetA5Props {
  schoolName: string;
  className: string;
  profName: string;
  exam: Exam;
  students: Student[];
}

export const OmrSheetA5: React.FC<OmrSheetA5Props> = ({
  schoolName,
  className,
  profName,
  exam,
  students,
}) => {
  const objectiveQs = exam.questions.filter((q) => q.type === 'objective');
  const openQs = exam.questions.filter((q) => q.type === 'open');
  const geom = getSheetGeometry(objectiveQs.length, openQs.length);
  const examCodeBits = getExamCodeBarBits(exam.id);
  const examCodeCells = getExamCodeBarCells();

  const halfF = FIDUCIAL_SIZE / 2;

  // Vertical student list inside fixed identification box (x: 32..374, y: 128..320)
  const colCount = students.length > 20 ? 2 : 1;
  const rowsPerCol = Math.max(1, Math.ceil(students.length / colCount));
  const studentColW = 342 / colCount;
  const studentRowH = Math.min(15.5, 190 / rowsPerCol);
  const studentFontSize = rowsPerCol > 16 ? 7.2 : rowsPerCol > 12 ? 8 : 8.5;

  // Open questions connected 2x16 grid geometry
  const openHeaderY = geom.openBoxY + 18;
  const openListTopY = geom.openBoxY + 32;
  const openTotalH = Math.max(60, geom.openBoxBottomY - openListTopY);
  const openBlockH = openQs.length > 0 ? Math.min(62, openTotalH / openQs.length) : 0;
  const gridLeftX = 28;
  const gridW = 542;
  const cellW = gridW / 16;

  return (
    <div
      id="omr-sheet-a5"
      className="w-full max-w-[540px] aspect-[148/210] bg-white text-slate-900 rounded-md shadow-2xl overflow-hidden select-none border border-slate-300"
    >
      <svg
        id="omr-sheet-svg"
        viewBox={`0 0 ${SHEET_W} ${SHEET_H}`}
        className="w-full h-full block"
        xmlns="http://www.w3.org/2000/svg"
      >
        {/* Clean White Sheet Background */}
        <rect x={0} y={0} width={SHEET_W} height={SHEET_H} fill="#ffffff" />

        {/* 4 Corner Fiducial Anchor Squares */}
        {[FIDUCIAL_TL, FIDUCIAL_TR, FIDUCIAL_BL, FIDUCIAL_BR].map((pt, i) => (
          <rect
            key={i}
            x={pt.x - halfF}
            y={pt.y - halfF}
            width={FIDUCIAL_SIZE}
            height={FIDUCIAL_SIZE}
            fill="#000000"
          />
        ))}

        {/* Header */}
        <text
          x={36}
          y={27}
          fontSize={9.5}
          fontWeight={800}
          fill="#475569"
          fontFamily="Plus Jakarta Sans, sans-serif"
        >
          {schoolName.toUpperCase().slice(0, 52)}
        </text>
        <text
          x={36}
          y={47}
          fontSize={16}
          fontWeight={900}
          fill="#0f172a"
          fontFamily="Plus Jakarta Sans, sans-serif"
        >
          {(exam.title || 'AVALIAÇÃO').toUpperCase().slice(0, 36)}
        </text>
        <text
          x={36}
          y={66}
          fontSize={9.5}
          fontWeight={700}
          fill="#334155"
          fontFamily="DM Sans, sans-serif"
        >
          {`Disciplina: ${exam.subject}   •   Turma: ${className}   •   Prof.: ${profName}`.slice(
            0,
            64
          )}
        </text>

        {/* Exam Code Badge */}
        <rect
          x={494}
          y={16}
          width={76}
          height={38}
          rx={4}
          fill="#f8fafc"
          stroke="#0f172a"
          strokeWidth={1.2}
        />
        <text
          x={532}
          y={29}
          textAnchor="middle"
          fontSize={7}
          fontWeight={800}
          fill="#64748b"
          fontFamily="DM Sans, sans-serif"
        >
          CÓD. PROVA
        </text>
        <text
          x={532}
          y={44}
          textAnchor="middle"
          fontSize={9.5}
          fontWeight={800}
          fill="#0f172a"
          fontFamily="JetBrains Mono, monospace"
        >
          {exam.id}
        </text>

        {/* Optical Exam Code Bar (16-cell machine-readable fingerprint) */}
        <rect
          x={EXAM_CODE_BAR.x - 2}
          y={EXAM_CODE_BAR.y - 2}
          width={EXAM_CODE_BAR.cellW * EXAM_CODE_BAR.cellCount + 4}
          height={EXAM_CODE_BAR.cellH + 4}
          fill="#ffffff"
          stroke="#cbd5e1"
          strokeWidth={0.6}
          rx={1.5}
        />
        {examCodeCells.map((cell, idx) => (
          <rect
            key={cell.index}
            x={cell.x}
            y={cell.y}
            width={cell.w}
            height={cell.h}
            fill={examCodeBits[idx] === 1 ? '#000000' : '#ffffff'}
          />
        ))}

        {/* Header Divider */}
        <line x1={22} y1={80} x2={570} y2={80} stroke="#0f172a" strokeWidth={2.2} />

        {/* Block 1: Student Name List Box */}
        <rect
          x={22}
          y={96}
          width={362}
          height={232}
          rx={4}
          fill="#f8fafc"
          stroke="#94a3b8"
          strokeWidth={1}
        />
        <text
          x={32}
          y={114}
          fontSize={8.8}
          fontWeight={900}
          fill="#0f172a"
          fontFamily="Plus Jakarta Sans, sans-serif"
        >
          1. CIRCULE SEU NOME ABAIXO:
        </text>

        {students.length === 0 ? (
          <text x={32} y={136} fontSize={8.5} fill="#64748b">
            Nenhum aluno cadastrado nesta turma.
          </text>
        ) : (
          students.map((st, idx) => {
            const col = Math.floor(idx / rowsPerCol);
            const row = idx % rowsPerCol;
            const x = 32 + col * studentColW;
            const y = 132 + row * studentRowH;
            const maxChars = colCount === 1 ? 52 : 25;
            return (
              <text
                key={st.code}
                x={x}
                y={y}
                fontSize={studentFontSize}
                fontWeight={700}
                fill="#1e293b"
                fontFamily="DM Sans, sans-serif"
              >
                <tspan fontFamily="JetBrains Mono, monospace" fontWeight={800}>
                  {st.code}
                </tspan>
                {`-${st.name.slice(0, maxChars)}`}
              </text>
            );
          })
        )}

        {/* Block 2: 3-Digit Student ID Bubbles (C, D, U) */}
        <rect
          x={396}
          y={96}
          width={174}
          height={232}
          rx={4}
          fill="#ffffff"
          stroke="#0f172a"
          strokeWidth={1.3}
        />
        <text
          x={483}
          y={114}
          textAnchor="middle"
          fontSize={8.8}
          fontWeight={900}
          fill="#0f172a"
          fontFamily="Plus Jakarta Sans, sans-serif"
        >
          2. MARQUE SEU Nº:
        </text>
        {(['C', 'D', 'U'] as const).map((label, colIdx) => (
          <text
            key={label}
            x={geom.digitColsX[colIdx]}
            y={130}
            textAnchor="middle"
            fontSize={8.2}
            fontWeight={800}
            fill="#334155"
            fontFamily="JetBrains Mono, monospace"
          >
            {label}
          </text>
        ))}

        {geom.digitBubbles.map((b) => (
          <g key={`${b.colIndex}-${b.digit}`}>
            <circle
              cx={b.x}
              cy={b.y}
              r={b.r}
              fill="#ffffff"
              stroke="#1e293b"
              strokeWidth={1.25}
            />
            <text
              x={b.x}
              y={b.y + 0.5}
              textAnchor="middle"
              dominantBaseline="central"
              fontSize={7.6}
              fontWeight={800}
              fill="#1e293b"
              fontFamily="JetBrains Mono, monospace"
            >
              {b.digit}
            </text>
          </g>
        ))}

        {/* Block 3: Objective Questions Grid */}
        {objectiveQs.length > 0 && (
          <g>
            <text
              x={22}
              y={354}
              fontSize={8.8}
              fontWeight={900}
              fill="#0f172a"
              fontFamily="Plus Jakarta Sans, sans-serif"
            >
              3. QUESTÕES OBJETIVAS (PINTE O CÍRCULO POR COMPLETO):
            </text>

            {objectiveQs.map((q, objIdx) => {
              const rowMeta = geom.objectiveRows[objIdx];
              if (!rowMeta) return null;
              return (
                <g key={q.number}>
                  <line
                    x1={rowMeta.labelX}
                    y1={rowMeta.y + rowMeta.r + 5}
                    x2={rowMeta.isRightCol ? 570 : 292}
                    y2={rowMeta.y + rowMeta.r + 5}
                    stroke="#e2e8f0"
                    strokeWidth={0.8}
                  />
                  <text
                    x={rowMeta.labelX}
                    y={rowMeta.y + 0.5}
                    dominantBaseline="central"
                    fontSize={10}
                    fontWeight={900}
                    fill="#0f172a"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {String(q.number).padStart(2, '0')}.
                  </text>
                  {rowMeta.bubbles.map((b) => (
                    <g key={b.option}>
                      <circle
                        cx={b.x}
                        cy={b.y}
                        r={b.r}
                        fill="#ffffff"
                        stroke="#1e293b"
                        strokeWidth={1.35}
                      />
                      <text
                        x={b.x}
                        y={b.y + 0.5}
                        textAnchor="middle"
                        dominantBaseline="central"
                        fontSize={b.r >= 8.5 ? 8.5 : 7.2}
                        fontWeight={800}
                        fill="#1e293b"
                        fontFamily="Plus Jakarta Sans, sans-serif"
                      >
                        {b.option}
                      </text>
                    </g>
                  ))}
                </g>
              );
            })}
          </g>
        )}

        {/* Block 4: Open Questions (Connected 2x16 Grid matching template) */}
        {openQs.length > 0 && (
          <g>
            <line
              x1={22}
              y1={geom.openBoxY}
              x2={570}
              y2={geom.openBoxY}
              stroke="#94a3b8"
              strokeWidth={1}
            />
            <line
              x1={18}
              y1={geom.openBoxY + 6}
              x2={18}
              y2={geom.openBoxBottomY - 4}
              stroke="#cbd5e1"
              strokeWidth={1.2}
            />
            <text
              x={28}
              y={openHeaderY}
              fontSize={8.2}
              fontWeight={800}
              fill="#334155"
              fontFamily="Plus Jakarta Sans, sans-serif"
            >
              QUESTÕES ABERTAS (LETRA MAIÚSCULA DE FÔRMA, 1 POR CAIXA • MÁX. 32 LETRAS):
            </text>

            {openQs.map((oq, idx) => {
              const blockTop = openListTopY + idx * openBlockH;
              const labelY = blockTop + 10;
              const gridTop = blockTop + 16;
              const gridH = Math.max(20, Math.min(36, openBlockH - 22));
              const rowH = gridH / 2;

              return (
                <g key={oq.number}>
                  <text
                    x={gridLeftX}
                    y={labelY}
                    fontSize={8.5}
                    fontWeight={900}
                    fill="#0f172a"
                    fontFamily="Plus Jakarta Sans, sans-serif"
                  >
                    {`QUESTÃO ${String(oq.number).padStart(2, '0')} `}
                    <tspan fontWeight={600} fill="#64748b">
                      (MÁX. 32 CARACTERES):
                    </tspan>
                  </text>

                  {/* Outer crisp border of the 2x16 connected table */}
                  <rect
                    x={gridLeftX}
                    y={gridTop}
                    width={gridW}
                    height={gridH}
                    fill="#ffffff"
                    stroke="#1e293b"
                    strokeWidth={1.1}
                  />

                  {/* Middle horizontal divider (2 rows) */}
                  <line
                    x1={gridLeftX}
                    y1={gridTop + rowH}
                    x2={gridLeftX + gridW}
                    y2={gridTop + rowH}
                    stroke="#1e293b"
                    strokeWidth={0.95}
                  />

                  {/* 15 internal vertical dividers (16 columns) */}
                  {Array.from({ length: 15 }, (_, cIdx) => {
                    const vx = gridLeftX + (cIdx + 1) * cellW;
                    return (
                      <line
                        key={cIdx}
                        x1={vx}
                        y1={gridTop}
                        x2={vx}
                        y2={gridTop + gridH}
                        stroke="#1e293b"
                        strokeWidth={0.95}
                      />
                    );
                  })}
                </g>
              );
            })}
          </g>
        )}
      </svg>
    </div>
  );
};
