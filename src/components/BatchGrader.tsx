import React, { useRef, useState } from 'react';
import {
  Camera,
  ImagePlus,
  Sparkles,
  Layers,
  ScanSearch,
  RefreshCw,
  AlertTriangle,
  Crosshair,
  Trash2,
  CheckCircle2,
} from 'lucide-react';
import { generateId } from '../data/defaultState';
import {
  BatchItem,
  Exam,
  OBJECTIVE_OPTIONS,
  ObjectiveOption,
  OmrAnchors,
  QuestionReadFlag,
  Student,
} from '../types/omr';
import {
  analyzeImageWithOMR,
  generateSyntheticOmrCardImage,
} from '../utils/omrEngine';
import { CameraCaptureModal } from './CameraCaptureModal';

interface BatchGraderProps {
  schoolName: string;
  className: string;
  profName: string;
  exams: Exam[];
  allSavedExams?: Exam[];
  activeExam: Exam;
  students: Student[];
  batchQueue: BatchItem[];
  selectedIndex: number;
  onSelectExam: (examId: string) => void;
  onSwitchExamAndReprocess?: (targetExamId: string, queue: BatchItem[], selIdx: number) => void;
  onUpdateBatch: (items: BatchItem[], nextSelectedIndex?: number) => void;
  onSaveBatchToReport: () => void;
  onNotify: (msg: string, type: 'success' | 'error' | 'info' | 'warning') => void;
}

export function computeBatchItemScore(item: BatchItem, exam: Exam) {
  const totalQ = exam.questions.length;
  const weight = exam.totalScore / Math.max(1, totalQ);
  let hits = 0;
  exam.questions.forEach((q) => {
    const ans = item.answers[q.number];
    if (q.type === 'objective') {
      if (ans && ans === q.answer) hits += 1;
    } else if (typeof ans === 'number') {
      hits += ans;
    }
  });
  return {
    score: Number((hits * weight).toFixed(2)),
    hits,
    totalQ,
  };
}

export const BatchGrader: React.FC<BatchGraderProps> = ({
  schoolName,
  className,
  profName,
  exams,
  allSavedExams,
  activeExam,
  students,
  batchQueue,
  selectedIndex,
  onSelectExam,
  onSwitchExamAndReprocess,
  onUpdateBatch,
  onSaveBatchToReport,
  onNotify,
}) => {
  const [sensitivity, setSensitivity] = useState(65);
  const [isProcessing, setIsProcessing] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [calibrating, setCalibrating] = useState(false);
  const [draggingCorner, setDraggingCorner] = useState<keyof OmrAnchors | null>(null);
  const [draftAnchors, setDraftAnchors] = useState<OmrAnchors | null>(null);
  const imgContainerRef = useRef<HTMLDivElement>(null);

  const selectedItem =
    selectedIndex >= 0 && batchQueue[selectedIndex] ? batchQueue[selectedIndex] : null;

  const notifyWrongExamIfDetected = (items: BatchItem[]) => {
    const mismatches = items.filter((i) => i.examCodeStatus === 'mismatch');
    if (mismatches.length === 0) return false;
    const first = mismatches[0];
    if (first.matchedOtherExamId) {
      onNotify(
        `ALERTA: Código da prova errado! Cartão pertence à prova ${first.matchedOtherExamId} (${first.matchedOtherExamTitle || 'Outra prova'}), mas a prova selecionada é ${activeExam.id}.`,
        'error'
      );
    } else {
      onNotify(
        `ALERTA: Código da prova errado! ${mismatches.length} cartão(ões) não pertence(m) à prova selecionada (${activeExam.id}).`,
        'error'
      );
    }
    return true;
  };

  const processDataUrl = async (
    rawDataUrl: string,
    fileName: string,
    manualAnchors?: OmrAnchors
  ): Promise<BatchItem> => {
    const res = await analyzeImageWithOMR({
      dataUrl: rawDataUrl,
      exam: activeExam,
      allExams: allSavedExams && allSavedExams.length > 0 ? allSavedExams : exams,
      students,
      sensitivity,
      manualAnchors,
    });
    return {
      id: generateId('omr'),
      fileName,
      rawDataUrl,
      annotatedUrl: res.annotatedUrl,
      studentCode: res.studentCode,
      studentName: res.studentName,
      readCodeRaw: res.readCodeRaw,
      answers: res.answers,
      flags: res.flags,
      anchors: res.anchors,
      anchorConfidence: res.anchorConfidence,
      examCodeStatus: res.examCodeStatus,
      matchedOtherExamId: res.matchedOtherExamId,
      matchedOtherExamTitle: res.matchedOtherExamTitle,
    };
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    setIsProcessing(true);
    setCalibrating(false);

    try {
      const processed: BatchItem[] = [];
      for (const file of files) {
        const rawDataUrl = await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onload = (ev) => resolve(String(ev.target?.result || ''));
          reader.readAsDataURL(file);
        });
        const item = await processDataUrl(rawDataUrl, file.name);
        processed.push(item);
      }
      const nextList = [...batchQueue, ...processed];
      onUpdateBatch(nextList, batchQueue.length);
      if (!notifyWrongExamIfDetected(processed)) {
        onNotify(`${files.length} cartão(ões) processado(s) pelo leitor OMR.`, 'success');
      }
    } finally {
      e.target.value = '';
      setIsProcessing(false);
    }
  };

  const handleCameraCapture = async (rawDataUrl: string) => {
    setIsProcessing(true);
    const item = await processDataUrl(
      rawDataUrl,
      `camera_${new Date().toLocaleTimeString('pt-BR').replace(/:/g, '-')}.jpg`
    );
    const nextList = [...batchQueue, item];
    onUpdateBatch(nextList, nextList.length - 1);
    setIsProcessing(false);
    if (!notifyWrongExamIfDetected([item])) {
      onNotify(`Cartão lido (${item.studentCode}) adicionado ao lote.`, 'success');
    }
  };

  const handleSimulateBatch = async () => {
    const sampleStudents = students.slice(0, 5);
    if (sampleStudents.length === 0) {
      onNotify('Cadastre alunos na turma antes de simular um lote.', 'error');
      return;
    }

    setIsProcessing(true);
    setCalibrating(false);

    try {
      const simulatedItems: BatchItem[] = [];
      for (let sIdx = 0; sIdx < sampleStudents.length; sIdx++) {
        const st = sampleStudents[sIdx];
        const chosenAnswers: Record<number, ObjectiveOption | number | null> = {};
        activeExam.questions.forEach((q, qIdx) => {
          if (q.type === 'objective') {
            const correctOpt = (q.answer as ObjectiveOption) || 'A';
            chosenAnswers[q.number] =
              (qIdx + sIdx) % 4 === 0
                ? OBJECTIVE_OPTIONS[(OBJECTIVE_OPTIONS.indexOf(correctOpt) + 1) % 5]
                : correctOpt;
          } else {
            chosenAnswers[q.number] = sIdx % 2 === 0 ? 1 : 0.5;
          }
        });

        const tiltDeg = (sIdx - 2) * 1.4; // subtle real-world paper tilt
        const syntheticUrl = generateSyntheticOmrCardImage({
          schoolName,
          className,
          profName,
          exam: activeExam,
          student: st,
          chosenAnswers,
          tiltDeg,
        });

        const item = await processDataUrl(syntheticUrl, `cartao_${st.code}.jpg`);
        // Preserve simulated open question grades
        activeExam.questions.forEach((q) => {
          if (q.type === 'open') {
            item.answers[q.number] = chosenAnswers[q.number];
          }
        });
        simulatedItems.push(item);
      }

      onUpdateBatch(simulatedItems, 0);
      onNotify(
        `Lote simulado com ${simulatedItems.length} cartões A5 lidos pelo motor OMR!`,
        'success'
      );
    } finally {
      setIsProcessing(false);
    }
  };

  const handleReprocessCurrent = async (overrideAnchors?: OmrAnchors) => {
    if (!selectedItem || !selectedItem.rawDataUrl) return;
    setIsProcessing(true);
    const updated = await processDataUrl(
      selectedItem.rawDataUrl,
      selectedItem.fileName,
      overrideAnchors
    );
    // Preserve open question manual grades
    activeExam.questions.forEach((q) => {
      if (q.type === 'open') {
        updated.answers[q.number] = selectedItem.answers[q.number] ?? 0;
      }
    });
    const nextQueue = batchQueue.map((it, idx) =>
      idx === selectedIndex ? { ...updated, id: selectedItem.id } : it
    );
    onUpdateBatch(nextQueue, selectedIndex);
    setCalibrating(false);
    setDraftAnchors(null);
    setIsProcessing(false);
    if (!notifyWrongExamIfDetected([updated])) {
      onNotify('Cartão reprocessado com sucesso.', 'success');
    }
  };

  const handleStudentChange = (code: string) => {
    if (!selectedItem) return;
    const found = students.find((s) => s.code === code);
    const nextQueue = batchQueue.map((it, idx) =>
      idx === selectedIndex
        ? {
            ...it,
            studentCode: found ? found.code : '???',
            studentName: found ? found.name : 'NÃO IDENTIFICADO (SELECIONE ABAIXO)',
          }
        : it
    );
    onUpdateBatch(nextQueue, selectedIndex);
  };

  const handleOverrideAnswer = (qNum: number, value: ObjectiveOption | number | null) => {
    if (!selectedItem) return;
    const nextFlag: QuestionReadFlag = value === null ? 'blank' : 'manual';
    const nextQueue = batchQueue.map((it, idx) =>
      idx === selectedIndex
        ? {
            ...it,
            answers: { ...it.answers, [qNum]: value },
            flags: {
              ...it.flags,
              [qNum]: nextFlag,
            },
          }
        : it
    );
    onUpdateBatch(nextQueue, selectedIndex);
  };

  const handleRemoveItem = (idxToRemove: number) => {
    const nextQueue = batchQueue.filter((_, i) => i !== idxToRemove);
    const nextIdx =
      nextQueue.length === 0
        ? -1
        : Math.min(selectedIndex, nextQueue.length - 1);
    onUpdateBatch(nextQueue, nextIdx);
  };

  const startCalibration = () => {
    if (!selectedItem?.anchors) return;
    setDraftAnchors(JSON.parse(JSON.stringify(selectedItem.anchors)));
    setCalibrating(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!calibrating || !draggingCorner || !draftAnchors || !imgContainerRef.current) return;
    const rect = imgContainerRef.current.getBoundingClientRect();
    const x = Math.max(0.01, Math.min(0.99, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0.01, Math.min(0.99, (e.clientY - rect.top) / rect.height));
    setDraftAnchors({
      ...draftAnchors,
      [draggingCorner]: { x, y },
    });
  };

  const objCount = activeExam.questions.filter((q) => q.type === 'objective').length;
  const openCount = activeExam.questions.filter((q) => q.type === 'open').length;

  return (
    <div className="no-print grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left Column: Batch Input & Queue */}
      <div className="lg:col-span-5 bg-slate-900/75 border border-slate-800 rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-white flex items-center gap-2">
            <Layers className="w-4 h-4 text-emerald-400" />
            Receber Lote de Provas
          </h2>
          {isProcessing && (
            <span className="text-xs font-semibold text-cyan-300">Processando OMR...</span>
          )}
        </div>

        {/* Active Exam Selector */}
        <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">Modelo de Prova / Gabarito</span>
            <span className="font-mono font-bold text-cyan-400">{activeExam.id}</span>
          </div>
          <select
            value={activeExam.id}
            onChange={(e) => onSelectExam(e.target.value)}
            className="w-full bg-slate-900 border border-slate-800 focus:border-cyan-500 rounded-lg px-3 py-2 text-xs font-semibold text-white outline-none"
          >
            {exams.map((ex) => (
              <option key={ex.id} value={ex.id}>
                {ex.title} [{ex.id}] · {ex.questions.length} questões
              </option>
            ))}
          </select>
          <p className="text-xs text-slate-400 tabular-nums">
            {objCount} objetiva(s) · {openCount} aberta(s) · Nota Máx: {activeExam.totalScore}
          </p>
        </div>

        {/* Sensitivity Slider */}
        <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">Sensibilidade OMR (Caneta/Lápis)</span>
            <span className="font-mono font-bold text-cyan-400 tabular-nums">{sensitivity}%</span>
          </div>
          <input
            type="range"
            min={35}
            max={90}
            value={sensitivity}
            onChange={(e) => setSensitivity(Number(e.target.value))}
            className="w-full accent-cyan-400 cursor-pointer"
          />
        </div>

        {/* Input Actions */}
        <div className="grid grid-cols-3 gap-2.5">
          <label className="p-3 rounded-xl bg-slate-950/90 hover:bg-slate-800/80 border border-emerald-500/35 cursor-pointer flex flex-col items-center justify-center text-center gap-1.5 transition-colors">
            <ImagePlus className="w-5 h-5 text-emerald-400" />
            <span className="text-[11px] font-bold text-white">Enviar Fotos</span>
            <input
              type="file"
              accept="image/*"
              multiple
              onChange={handleFileUpload}
              className="hidden"
            />
          </label>

          <button
            type="button"
            onClick={() => setCameraOpen(true)}
            className="p-3 rounded-xl bg-slate-950/90 hover:bg-slate-800/80 border border-sky-500/35 flex flex-col items-center justify-center text-center gap-1.5 transition-colors cursor-pointer"
          >
            <Camera className="w-5 h-5 text-sky-400" />
            <span className="text-[11px] font-bold text-white">Câmera</span>
          </button>

          <button
            type="button"
            onClick={handleSimulateBatch}
            disabled={isProcessing}
            className="p-3 rounded-xl bg-slate-950/90 hover:bg-slate-800/80 border border-cyan-500/35 flex flex-col items-center justify-center text-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
          >
            <Sparkles className="w-5 h-5 text-cyan-400" />
            <span className="text-[11px] font-bold text-white">Simular (5)</span>
          </button>
        </div>

        {/* Batch Queue List */}
        {batchQueue.length > 0 && (
          <div className="pt-3 border-t border-slate-800 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-300 tabular-nums">
                Cartões no Lote ({batchQueue.length})
              </span>
              <button
                type="button"
                onClick={onSaveBatchToReport}
                className="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold cursor-pointer transition-colors whitespace-nowrap"
              >
                Salvar no Relatório
              </button>
            </div>

            <div className="max-h-[420px] overflow-y-auto space-y-2 pr-1">
              {batchQueue.map((item, idx) => {
                const { score, hits, totalQ } = computeBatchItemScore(item, activeExam);
                const isSel = idx === selectedIndex;
                const unidentified = item.studentCode === '???';
                const isWrongExam = item.examCodeStatus === 'mismatch';
                const doubleCount = Object.values(item.flags).filter((f) => f === 'double').length;

                return (
                  <div
                    key={item.id}
                    className={`rounded-xl border transition-colors flex items-center justify-between gap-2 p-2.5 ${
                      isWrongExam
                        ? isSel
                          ? 'bg-rose-500/20 border-rose-500'
                          : 'bg-rose-500/10 border-rose-500/60 hover:border-rose-400'
                        : isSel
                          ? 'bg-cyan-500/10 border-cyan-500/50'
                          : 'bg-slate-950/70 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setCalibrating(false);
                        onUpdateBatch(batchQueue, idx);
                      }}
                      className="flex-1 text-left min-w-0 cursor-pointer"
                    >
                      <p
                        className={`text-xs font-bold truncate ${
                          isWrongExam
                            ? 'text-rose-300'
                            : unidentified
                              ? 'text-amber-300'
                              : 'text-white'
                        }`}
                      >
                        <span className="font-mono text-cyan-400 mr-1.5">{item.studentCode}</span>
                        {item.studentName}
                      </p>
                      {isWrongExam ? (
                        <p className="text-[11px] font-bold text-rose-400 mt-0.5 flex items-center gap-1">
                          <AlertTriangle className="w-3 h-3 shrink-0" />
                          Código da prova errado!
                          {item.matchedOtherExamId ? ` (É da ${item.matchedOtherExamId})` : ''}
                        </p>
                      ) : (
                        <p className="text-xs text-slate-400 mt-0.5 tabular-nums">
                          Acertos: {Number(hits).toFixed(1)}/{totalQ}
                          {doubleCount > 0 ? ` · ${doubleCount} dupla marcação` : ''}
                        </p>
                      )}
                    </button>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <span
                        className={`font-mono text-xs font-bold tabular-nums px-2 py-1 rounded-lg bg-slate-900 border ${
                          isWrongExam
                            ? 'text-rose-400 border-rose-500/50'
                            : 'text-emerald-400 border-slate-800'
                        }`}
                      >
                        {score.toFixed(2)}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRemoveItem(idx)}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-slate-900"
                        title="Remover cartão do lote"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Right Column: Inspector */}
      <div className="lg:col-span-7 bg-slate-900/75 border border-slate-800 rounded-2xl p-6 min-h-[480px] flex flex-col">
        {!selectedItem ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center py-16 space-y-3">
            <div className="w-14 h-14 rounded-2xl bg-slate-950 border border-slate-800 flex items-center justify-center text-slate-500">
              <ScanSearch className="w-7 h-7" />
            </div>
            <h3 className="text-base font-bold text-slate-200">Nenhum Cartão Selecionado</h3>
            <p className="text-xs text-slate-400 max-w-sm leading-relaxed">
              Envie fotos, use a câmera ou clique em <strong>Simular (5)</strong> para visualizar a
              leitura óptica com perspectiva homográfica.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Wrong Exam Code Alert Banner */}
            {selectedItem.examCodeStatus === 'mismatch' && (
              <div className="p-4 rounded-xl bg-rose-500/15 border-2 border-rose-500/70 space-y-2.5">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <h4 className="text-sm font-extrabold text-rose-300">
                      ALERTA: Código da prova errado!
                    </h4>
                    <p className="text-xs text-rose-100 leading-relaxed">
                      O cartão enviado não corresponde à prova selecionada{' '}
                      <span className="font-mono font-bold text-white">[{activeExam.id}]</span> (
                      {activeExam.title}).
                      {selectedItem.matchedOtherExamId && (
                        <>
                          {' '}
                          Este cartão pertence à prova{' '}
                          <span className="font-mono font-bold text-amber-300">
                            [{selectedItem.matchedOtherExamId}]
                          </span>{' '}
                          ({selectedItem.matchedOtherExamTitle}).
                        </>
                      )}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 pl-7">
                  {selectedItem.matchedOtherExamId &&
                    exams.some((ex) => ex.id === selectedItem.matchedOtherExamId) &&
                    onSwitchExamAndReprocess && (
                      <button
                        type="button"
                        onClick={() =>
                          onSwitchExamAndReprocess(
                            selectedItem.matchedOtherExamId!,
                            batchQueue,
                            selectedIndex
                          )
                        }
                        className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-extrabold cursor-pointer"
                      >
                        Trocar para {selectedItem.matchedOtherExamId} e Reprocessar
                      </button>
                    )}
                  <button
                    type="button"
                    onClick={() => handleRemoveItem(selectedIndex)}
                    className="px-3 py-1.5 rounded-lg bg-rose-500/25 hover:bg-rose-500/40 border border-rose-400/50 text-rose-200 text-xs font-bold cursor-pointer"
                  >
                    Remover Cartão Errado
                  </button>
                </div>
              </div>
            )}

            {/* Score Summary Strip */}
            {(() => {
              const { score, hits, totalQ } = computeBatchItemScore(selectedItem, activeExam);
              const approved = score >= activeExam.totalScore * 0.6;
              return (
                <div className="grid grid-cols-3 gap-3">
                  <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 text-center">
                    <p className="text-xs font-medium text-slate-400">Nota Calculada</p>
                    <p className="text-2xl font-extrabold font-mono text-cyan-400 tabular-nums mt-0.5">
                      {score.toFixed(2)}
                    </p>
                  </div>
                  <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 text-center">
                    <p className="text-xs font-medium text-slate-400">Acertos</p>
                    <p className="text-2xl font-extrabold font-mono text-emerald-400 tabular-nums mt-0.5">
                      {Number(hits).toFixed(1)}/{totalQ}
                    </p>
                  </div>
                  <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 text-center flex flex-col justify-center items-center">
                    <p className="text-xs font-medium text-slate-400">Situação</p>
                    <div
                      className={`mt-1 flex items-center gap-1 text-xs font-bold ${
                        approved ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {approved ? (
                        <CheckCircle2 className="w-4 h-4" />
                      ) : (
                        <AlertTriangle className="w-4 h-4" />
                      )}
                      <span>{approved ? 'Atingiu Média' : 'Abaixo da Média'}</span>
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* Student Binding */}
            <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-slate-400">
                  Estudante Vinculado (Lido: {selectedItem.readCodeRaw})
                </p>
                <p className="text-sm font-bold text-white mt-0.5">
                  <span className="font-mono text-cyan-400">{selectedItem.studentCode}</span> —{' '}
                  {selectedItem.studentName}
                </p>
              </div>
              <select
                value={selectedItem.studentCode === '???' ? '' : selectedItem.studentCode}
                onChange={(e) => handleStudentChange(e.target.value)}
                className="bg-slate-900 border border-slate-700 focus:border-cyan-500 rounded-xl px-3 py-2 text-xs font-semibold text-white min-w-[220px] outline-none"
              >
                <option value="">-- Selecione o Aluno --</option>
                {students.map((st) => (
                  <option key={st.code} value={st.code}>
                    {st.code} - {st.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Visual Diagnostic & Optional Manual Corner Calibration */}
            {(selectedItem.annotatedUrl || selectedItem.rawDataUrl) && (
              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-300">
                    Diagnóstico OMR · Azul: Nº · Verde: Marcada · Âmbar: Dupla
                  </span>
                  <div className="flex items-center gap-3">
                    {!calibrating ? (
                      <>
                        {selectedItem.anchors && (
                          <button
                            type="button"
                            onClick={startCalibration}
                            className="text-xs font-semibold text-amber-300 hover:underline flex items-center gap-1 cursor-pointer"
                          >
                            <Crosshair className="w-3.5 h-3.5" />
                            Ajustar Cantos
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleReprocessCurrent()}
                          className="text-xs font-semibold text-cyan-400 hover:underline flex items-center gap-1 cursor-pointer"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          Reprocessar
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setCalibrating(false);
                            setDraftAnchors(null);
                          }}
                          className="text-xs font-semibold text-slate-400 hover:text-white cursor-pointer"
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          onClick={() => draftAnchors && handleReprocessCurrent(draftAnchors)}
                          className="px-3 py-1 rounded-lg bg-cyan-500 text-slate-950 text-xs font-bold cursor-pointer"
                        >
                          Aplicar e Reprocessar
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {calibrating && (
                  <p className="text-xs text-amber-300">
                    Arraste os 4 círculos ciano para o centro dos quadrados pretos dos cantos.
                  </p>
                )}

                <div
                  ref={imgContainerRef}
                  onPointerMove={handlePointerMove}
                  onPointerUp={() => setDraggingCorner(null)}
                  onPointerLeave={() => setDraggingCorner(null)}
                  className="relative w-fit max-w-full mx-auto select-none touch-none"
                >
                  <img
                    src={
                      calibrating
                        ? selectedItem.rawDataUrl
                        : selectedItem.annotatedUrl || selectedItem.rawDataUrl
                    }
                    alt="Diagnóstico visual do cartão OMR"
                    referrerPolicy="no-referrer"
                    className="max-h-72 w-auto rounded-lg bg-black block"
                  />

                  {calibrating && draftAnchors && (
                    <>
                      {(['tl', 'tr', 'br', 'bl'] as const).map((corner) => {
                        const pt = draftAnchors[corner];
                        return (
                          <button
                            key={corner}
                            type="button"
                            onPointerDown={(e) => {
                              e.preventDefault();
                              setDraggingCorner(corner);
                            }}
                            style={{
                              left: `${pt.x * 100}%`,
                              top: `${pt.y * 100}%`,
                            }}
                            className="absolute -translate-x-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-cyan-400/90 border-2 border-white shadow-lg text-[9px] font-black text-slate-950 flex items-center justify-center cursor-grab active:cursor-grabbing"
                          >
                            {corner.toUpperCase()}
                          </button>
                        );
                      })}
                    </>
                  )}
                </div>
              </div>
            )}

            {/* Question-by-Question Conferência */}
            <div className="space-y-2">
              <p className="text-xs font-bold text-slate-300">
                Conferência por Questão (clique para corrigir manualmente):
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-60 overflow-y-auto pr-1">
                {activeExam.questions.map((q) => {
                  const val = selectedItem.answers[q.number];
                  const flag = selectedItem.flags[q.number];

                  if (q.type === 'objective') {
                    const isHit = val && val === q.answer;
                    const isDouble = flag === 'double';
                    return (
                      <div
                        key={q.number}
                        className={`p-2.5 rounded-xl bg-slate-950/80 border flex items-center justify-between gap-2 ${
                          isDouble
                            ? 'border-amber-500/50'
                            : isHit
                              ? 'border-emerald-500/40'
                              : 'border-slate-800'
                        }`}
                      >
                        <div className="min-w-0">
                          <span className="font-mono text-xs font-bold text-slate-200 tabular-nums">
                            {String(q.number).padStart(2, '0')}.
                          </span>
                          <span className="text-[11px] text-slate-500 ml-1">
                            (Gab: {q.answer})
                          </span>
                          {isDouble && (
                            <span className="block text-[10px] font-semibold text-amber-400">
                              Dupla marcação
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {OBJECTIVE_OPTIONS.map((opt) => {
                            const active = val === opt;
                            return (
                              <button
                                key={opt}
                                type="button"
                                onClick={() =>
                                  handleOverrideAnswer(q.number, active ? null : opt)
                                }
                                className={`w-6 h-6 rounded-full text-[11px] font-bold cursor-pointer transition-colors ${
                                  active
                                    ? opt === q.answer
                                      ? 'bg-emerald-500 text-slate-950'
                                      : 'bg-rose-500 text-white'
                                    : 'bg-slate-800 text-slate-400 hover:text-white'
                                }`}
                              >
                                {opt}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  }

                  const numVal = typeof val === 'number' ? val : 0;
                  const openBorderCls =
                    numVal >= 1
                      ? 'border-emerald-500/40'
                      : numVal >= 0.5
                        ? 'border-amber-500/50'
                        : 'border-rose-500/40';
                  const openTitleCls =
                    numVal >= 1
                      ? 'text-emerald-300'
                      : numVal >= 0.5
                        ? 'text-amber-300'
                        : 'text-rose-300';

                  return (
                    <div
                      key={q.number}
                      className={`p-2.5 rounded-xl bg-slate-950/80 border space-y-1.5 ${openBorderCls}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className={`font-mono text-xs font-bold ${openTitleCls}`}>
                          {String(q.number).padStart(2, '0')}. Aberta
                        </span>
                        <div className="flex items-center gap-1">
                          {[0, 0.5, 1].map((w) => {
                            const active = numVal === w;
                            const activeCls =
                              w === 0
                                ? 'bg-rose-500 text-white'
                                : w === 0.5
                                  ? 'bg-amber-400 text-slate-950'
                                  : 'bg-emerald-500 text-slate-950';
                            return (
                              <button
                                key={w}
                                type="button"
                                onClick={() => handleOverrideAnswer(q.number, w)}
                                className={`px-2 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                                  active
                                    ? activeCls
                                    : 'bg-slate-800 text-slate-300 hover:text-white'
                                }`}
                              >
                                {w * 100}%
                              </button>
                            );
                          })}
                        </div>
                      </div>
                      {q.answer && (
                        <p className="text-[11px] font-mono text-slate-400 truncate">
                          Esperado: {q.answer}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>

      <CameraCaptureModal
        open={cameraOpen}
        onCapture={handleCameraCapture}
        onClose={() => setCameraOpen(false)}
      />
    </div>
  );
};
