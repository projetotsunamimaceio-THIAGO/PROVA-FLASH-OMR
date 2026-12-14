import React, { useMemo, useState } from 'react';
import {
  LayoutGrid,
  Users,
  FilePlus2,
  Scan,
  PieChart,
  Camera,
  LogOut,
  ScanLine,
  Printer,
  Download,
  Copy,
  Trash2,
  Search,
  Sliders,
  CheckCheck,
  Save,
} from 'lucide-react';
import { generateId } from '../data/defaultState';
import { downloadOmrSheetPng } from '../utils/exportPng';
import { analyzeImageWithOMR } from '../utils/omrEngine';
import {
  BatchItem,
  Exam,
  ExamResult,
  OBJECTIVE_OPTIONS,
  PersistedState,
  Professor,
  School,
  StudentClass,
} from '../types/omr';
import { BatchGrader, computeBatchItemScore } from './BatchGrader';
import { ConfirmModal } from './ConfirmModal';
import { OfficialReport } from './OfficialReport';
import { OmrSheetA5 } from './OmrSheetA5';

type ProfTab = 'inicio' | 'turmas' | 'prova' | 'corrigir' | 'relatorios' | 'guia';

interface ProfessorWorkspaceProps {
  state: PersistedState;
  school: School;
  professor: Professor;
  studentClass: StudentClass;
  onUpdateState: (updater: (prev: PersistedState) => PersistedState) => void;
  onLogout: () => void;
  onNotify: (msg: string, type: 'success' | 'error' | 'info' | 'warning') => void;
}

export const ProfessorWorkspace: React.FC<ProfessorWorkspaceProps> = ({
  state,
  school,
  professor,
  studentClass,
  onUpdateState,
  onLogout,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<ProfTab>('inicio');
  const [batchQueue, setBatchQueue] = useState<BatchItem[]>([]);
  const [selectedBatchIndex, setSelectedBatchIndex] = useState<number>(-1);
  const [studentSearch, setStudentSearch] = useState('');
  const [confirmDeleteExamOpen, setConfirmDeleteExamOpen] = useState(false);
  const [downloadingPng, setDownloadingPng] = useState(false);

  const profClasses = useMemo(
    () =>
      state.classes.filter(
        (c) => c.schoolId === school.id && professor.classIds.includes(c.id)
      ),
    [state.classes, school.id, professor.classIds]
  );

  const scopedExams = useMemo(() => {
    const matches = state.savedExams.filter((ex) => {
      const exSchool = ex.schoolId || 'esc-1';
      const exProf = ex.professorId || 'prof-1';
      const exClass = ex.classId || 'tur-1';
      return (
        exSchool === school.id &&
        exProf === professor.id &&
        exClass === studentClass.id
      );
    });
    return matches.length > 0 ? matches : [state.exam];
  }, [state.savedExams, state.exam, school.id, professor.id, studentClass.id]);

  const activeExam = useMemo(() => {
    return scopedExams.find((ex) => ex.id === state.exam.id) || scopedExams[0];
  }, [scopedExams, state.exam.id]);

  const classExamResults = useMemo(() => {
    return state.results
      .filter(
        (r) =>
          r.classId === studentClass.id &&
          (!r.examId || r.examId === activeExam.id) &&
          (!r.professorId || r.professorId === professor.id) &&
          (!r.schoolId || r.schoolId === school.id)
      )
      .sort((a, b) => a.studentCode.localeCompare(b.studentCode));
  }, [state.results, studentClass.id, activeExam.id, professor.id, school.id]);

  const filteredStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    if (!q) return studentClass.students;
    return studentClass.students.filter(
      (s) => s.name.toLowerCase().includes(q) || s.code.includes(q)
    );
  }, [studentClass.students, studentSearch]);

  const updateActiveExam = (nextExam: Exam) => {
    const normalized: Exam = {
      ...nextExam,
      schoolId: school.id,
      professorId: professor.id,
      classId: studentClass.id,
    };
    onUpdateState((prev) => {
      const idx = prev.savedExams.findIndex((e) => e.id === normalized.id);
      const nextSaved =
        idx >= 0
          ? prev.savedExams.map((e, i) => (i === idx ? normalized : e))
          : [normalized, ...prev.savedExams];
      return {
        ...prev,
        exam: normalized,
        savedExams: nextSaved,
      };
    });
  };

  const handleClassSwitch = (newClassId: string) => {
    if (!profClasses.some((c) => c.id === newClassId)) return;
    setBatchQueue([]);
    setSelectedBatchIndex(-1);
    onUpdateState((prev) => {
      const nextScoped = prev.savedExams.filter(
        (ex) =>
          (ex.schoolId || 'esc-1') === school.id &&
          (ex.professorId || 'prof-1') === professor.id &&
          (ex.classId || 'tur-1') === newClassId
      );
      let nextExam = nextScoped[0];
      let nextSaved = prev.savedExams;
      if (!nextExam) {
        nextExam = {
          id: generateId('PRV'),
          schoolId: school.id,
          professorId: professor.id,
          classId: newClassId,
          title: 'AVALIAÇÃO 01',
          subject: 'Geral',
          totalScore: 10,
          questions: Array.from({ length: 10 }, (_, idx) => ({
            number: idx + 1,
            type: 'objective',
            answer: 'A',
          })),
        };
        nextSaved = [nextExam, ...prev.savedExams];
      }
      return {
        ...prev,
        session: { ...prev.session, classId: newClassId },
        exam: nextExam,
        savedExams: nextSaved,
      };
    });
    const chosen = profClasses.find((c) => c.id === newClassId);
    if (chosen) onNotify(`Turma alterada para ${chosen.name}.`, 'info');
  };

  const handleSelectExam = (examId: string) => {
    const found = scopedExams.find((ex) => ex.id === examId);
    if (!found) return;
    setBatchQueue([]);
    setSelectedBatchIndex(-1);
    onUpdateState((prev) => ({
      ...prev,
      exam: JSON.parse(JSON.stringify(found)),
    }));
    onNotify(`Prova "${found.title}" selecionada.`, 'info');
  };

  const handleNewExam = () => {
    const newExam: Exam = {
      id: generateId('PRV'),
      schoolId: school.id,
      professorId: professor.id,
      classId: studentClass.id,
      title: `AVALIAÇÃO ${scopedExams.length + 1}`,
      subject: activeExam.subject || 'Geral',
      totalScore: activeExam.totalScore || 10,
      questions: Array.from({ length: 10 }, (_, idx) => ({
        number: idx + 1,
        type: 'objective',
        answer: 'A',
      })),
    };
    onUpdateState((prev) => ({
      ...prev,
      exam: newExam,
      savedExams: [newExam, ...prev.savedExams],
    }));
    onNotify('Nova prova criada.', 'success');
  };

  const handleDuplicateExam = () => {
    const copy: Exam = {
      ...JSON.parse(JSON.stringify(activeExam)),
      id: generateId('PRV'),
      title: `${activeExam.title} (CÓPIA)`,
    };
    onUpdateState((prev) => ({
      ...prev,
      exam: copy,
      savedExams: [copy, ...prev.savedExams],
    }));
    onNotify('Prova duplicada com novo código.', 'success');
  };

  const handleDeleteActiveExam = () => {
    if (scopedExams.length <= 1) {
      onNotify('Mantenha ao menos 1 prova cadastrada na turma.', 'warning');
      setConfirmDeleteExamOpen(false);
      return;
    }
    const remaining = scopedExams.filter((ex) => ex.id !== activeExam.id);
    const nextActive = remaining[0];
    onUpdateState((prev) => ({
      ...prev,
      savedExams: prev.savedExams.filter((ex) => ex.id !== activeExam.id),
      results: prev.results.filter((r) => r.examId !== activeExam.id),
      exam: nextActive,
    }));
    setConfirmDeleteExamOpen(false);
    onNotify('Prova removida.', 'info');
  };

  const handleQuestionCountChange = (count: number) => {
    const nextQuestions = Array.from({ length: count }, (_, idx) => {
      const existing = activeExam.questions[idx];
      return existing || { number: idx + 1, type: 'objective' as const, answer: 'A' };
    });
    updateActiveExam({ ...activeExam, questions: nextQuestions });
  };

  const triggerPrint = (mode: 'sheet' | 'report') => {
    document.body.classList.remove('print-mode-sheet', 'print-mode-report');
    document.body.classList.add(
      mode === 'sheet' ? 'print-mode-sheet' : 'print-mode-report'
    );
    setTimeout(() => {
      window.print();
    }, 60);
  };

  const handleDownloadSheetPng = async () => {
    const svgEl = document.getElementById('omr-sheet-svg');
    if (!(svgEl instanceof SVGSVGElement)) {
      onNotify('Prévia do cartão-resposta não encontrada na tela.', 'error');
      return;
    }
    setDownloadingPng(true);
    try {
      const safeTitle = (activeExam.title || 'cartao-resposta')
        .toLowerCase()
        .replace(/[^a-z0-9]+/gi, '-')
        .replace(/^-|-$/g, '');
      const filename = `gabarito-${activeExam.id}-${safeTitle || 'prova'}.png`;
      await downloadOmrSheetPng(svgEl, filename);
      onNotify('PNG do cartão-resposta baixado com sucesso!', 'success');
    } catch {
      onNotify('Não foi possível gerar o PNG do cartão-resposta.', 'error');
    } finally {
      setDownloadingPng(false);
    }
  };

  const handleSwitchExamAndReprocess = async (
    targetExamId: string,
    currentQueue: BatchItem[],
    selIdx: number
  ) => {
    const targetExam = scopedExams.find((ex) => ex.id === targetExamId);
    if (!targetExam) return;

    onUpdateState((prev) => ({
      ...prev,
      exam: JSON.parse(JSON.stringify(targetExam)),
    }));

    const reprocessed: BatchItem[] = [];
    for (const item of currentQueue) {
      if (!item.rawDataUrl) {
        reprocessed.push(item);
        continue;
      }
      const res = await analyzeImageWithOMR({
        dataUrl: item.rawDataUrl,
        exam: targetExam,
        allExams: state.savedExams,
        students: studentClass.students,
        sensitivity: 65,
      });
      reprocessed.push({
        ...item,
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
      });
    }

    setBatchQueue(reprocessed);
    setSelectedBatchIndex(selIdx);
    onNotify(
      `Prova alterada para "${targetExam.title}" (${targetExam.id}) e lote reprocessado!`,
      'success'
    );
  };

  const handleSaveBatchToReport = () => {
    if (batchQueue.length === 0) return;
    const wrongExamItems = batchQueue.filter((i) => i.examCodeStatus === 'mismatch');
    if (wrongExamItems.length > 0) {
      onNotify(
        `Existem ${wrongExamItems.length} cartão(ões) com código da prova errado! Remova-os ou selecione a prova correta antes de salvar.`,
        'error'
      );
      return;
    }

    const unidentified = batchQueue.filter((i) => i.studentCode === '???');
    if (unidentified.length > 0) {
      onNotify(
        `Selecione o estudante nos ${unidentified.length} cartão(ões) marcados como "???" antes de salvar.`,
        'error'
      );
      return;
    }

    onUpdateState((prev) => {
      const nextResults = [...prev.results];
      batchQueue.forEach((item) => {
        const { score, hits } = computeBatchItemScore(item, activeExam);
        const idx = nextResults.findIndex(
          (r) =>
            r.classId === studentClass.id &&
            r.studentCode === item.studentCode &&
            (r.examId || activeExam.id) === activeExam.id &&
            (r.professorId || professor.id) === professor.id &&
            (r.schoolId || school.id) === school.id
        );
        const record: ExamResult = {
          schoolId: school.id,
          professorId: professor.id,
          classId: studentClass.id,
          examId: activeExam.id,
          examTitle: activeExam.title,
          studentCode: item.studentCode,
          studentName: item.studentName,
          hits,
          score,
          answers: { ...item.answers },
          updatedAt: new Date().toISOString(),
        };
        if (idx >= 0) nextResults[idx] = record;
        else nextResults.push(record);
      });
      return { ...prev, results: nextResults };
    });

    onNotify(`Notas salvas para "${activeExam.title}".`, 'success');
    setActiveTab('relatorios');
  };

  const handleClearExamResults = () => {
    onUpdateState((prev) => ({
      ...prev,
      results: prev.results.filter(
        (r) =>
          !(
            r.classId === studentClass.id &&
            (!r.examId || r.examId === activeExam.id) &&
            (!r.professorId || r.professorId === professor.id) &&
            (!r.schoolId || r.schoolId === school.id)
          )
      ),
    }));
    onNotify('Notas desta prova removidas.', 'info');
  };

  const handleDeleteSingleResult = (studentCode: string) => {
    onUpdateState((prev) => ({
      ...prev,
      results: prev.results.filter(
        (r) =>
          !(
            r.classId === studentClass.id &&
            r.studentCode === studentCode &&
            (!r.examId || r.examId === activeExam.id) &&
            (!r.professorId || r.professorId === professor.id) &&
            (!r.schoolId || r.schoolId === school.id)
          )
      ),
    }));
    onNotify('Registro removido.', 'info');
  };

  const navItems: Array<{ id: ProfTab; label: string }> = [
    { id: 'inicio', label: 'Início' },
    { id: 'turmas', label: 'Turmas' },
    { id: 'prova', label: 'Prova & Cartão' },
    { id: 'corrigir', label: 'Corrigir Lote' },
    { id: 'relatorios', label: 'Relatórios' },
    { id: 'guia', label: 'Guia' },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-slate-950 text-slate-100">
      {/* 3-Zone Top Navigation Bar */}
      <header className="no-print border-b border-slate-800/80 bg-slate-950/90 backdrop-blur-md sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setActiveTab('inicio')}
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ScanLine className="w-5 h-5 text-cyan-400" />
            <span className="text-base font-extrabold tracking-tight text-white">
              PROVA FLASH
            </span>
          </button>

          <nav className="flex items-center gap-1 sm:gap-4 overflow-x-auto">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  activeTab === item.id
                    ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <select
              value={studentClass.id}
              onChange={(e) => handleClassSwitch(e.target.value)}
              aria-label="Selecionar Turma Ativa"
              className="hidden sm:block bg-slate-900 border border-slate-800 focus:border-cyan-500 rounded-xl px-3 py-1.5 text-xs font-bold text-white outline-none max-w-[180px] truncate cursor-pointer"
            >
              {profClasses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={onLogout}
              className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-semibold text-rose-300 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sair
            </button>
          </div>
        </div>
      </header>

      {/* Clean Context Sub-strip with All Linked Classes Switcher */}
      <div className="no-print border-b border-slate-900 bg-slate-950/60">
        <div className="max-w-6xl mx-auto px-4 sm:px-8 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-slate-200">{school.name}</span>
            <span aria-hidden="true">·</span>
            <span>{professor.name}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold text-slate-400">
              {profClasses.length > 1 ? `Turmas (${profClasses.length}):` : 'Turma:'}
            </span>
            {profClasses.map((c) => {
              const isActive = c.id === studentClass.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => handleClassSwitch(c.id)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                      : 'bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800'
                  }`}
                >
                  {c.name}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-8 py-7">
        {/* TAB: INÍCIO */}
        {activeTab === 'inicio' && (
          <div className="no-print grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            <div className="lg:col-span-7 flex flex-col gap-6">
              <button
                type="button"
                onClick={() => setActiveTab('prova')}
                className="flex-1 p-8 rounded-2xl bg-slate-900/75 hover:bg-slate-900 border border-slate-800 hover:border-cyan-500/40 text-left flex flex-col justify-center gap-4 transition-colors cursor-pointer group"
              >
                <div className="w-12 h-12 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-300">
                  <FilePlus2 className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="text-xl font-extrabold text-white group-hover:text-cyan-300 transition-colors">
                    Prova & Cartão A5
                  </h2>
                  <p className="text-sm text-slate-400 mt-1">
                    Configure o gabarito oficial e imprima os cartões-resposta A5 de {studentClass.name}.
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('corrigir')}
                className="flex-1 p-8 rounded-2xl bg-slate-900/75 hover:bg-slate-900 border border-slate-800 hover:border-emerald-500/40 text-left flex flex-col justify-center gap-4 transition-colors cursor-pointer group"
              >
                <div className="w-12 h-12 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-300">
                  <CheckCheck className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="text-xl font-extrabold text-white group-hover:text-emerald-300 transition-colors">
                    Corrigir Lote OMR
                  </h2>
                  <p className="text-sm text-slate-400 mt-1">
                    Envie fotos ou use a câmera para leitura óptica instantânea e conferência.
                  </p>
                </div>
              </button>
            </div>

            <div className="lg:col-span-5 flex flex-col gap-5">
              <button
                type="button"
                onClick={() => setActiveTab('turmas')}
                className="flex-1 p-6 rounded-2xl bg-slate-900/75 hover:bg-slate-900 border border-slate-800 hover:border-slate-700 text-left flex items-center gap-4 transition-colors cursor-pointer"
              >
                <div className="w-11 h-11 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center text-cyan-300 shrink-0">
                  <Users className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">
                    Turmas & Alunos ({profClasses.length})
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5 tabular-nums">
                    {profClasses.map((c) => c.name).join(' · ')} ({studentClass.students.length} alunos na ativa)
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('relatorios')}
                className="flex-1 p-6 rounded-2xl bg-slate-900/75 hover:bg-slate-900 border border-slate-800 hover:border-slate-700 text-left flex items-center gap-4 transition-colors cursor-pointer"
              >
                <div className="w-11 h-11 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center text-emerald-300 shrink-0">
                  <PieChart className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">Relatórios</h3>
                  <p className="text-xs text-slate-400 mt-0.5 tabular-nums">
                    {classExamResults.length} nota(s) salva(s) · PDF e Excel CSV
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('guia')}
                className="flex-1 p-6 rounded-2xl bg-slate-900/75 hover:bg-slate-900 border border-slate-800 hover:border-slate-700 text-left flex items-center gap-4 transition-colors cursor-pointer"
              >
                <div className="w-11 h-11 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center text-sky-300 shrink-0">
                  <Camera className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">Guia Rápido</h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Boas práticas de foto e marcação OMR
                  </p>
                </div>
              </button>
            </div>
          </div>
        )}

        {/* TAB: TURMAS & ALUNOS */}
        {activeTab === 'turmas' && (
          <div className="no-print bg-slate-900/75 border border-slate-800 rounded-2xl p-6 space-y-5">
            {profClasses.length > 0 && (
              <div className="space-y-2 pb-4 border-b border-slate-800">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Suas Turmas Vinculadas ({profClasses.length})
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {profClasses.map((c) => {
                    const isActive = c.id === studentClass.id;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => handleClassSwitch(c.id)}
                        className={`p-3.5 rounded-xl border text-left flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                          isActive
                            ? 'bg-cyan-500/15 border-cyan-500/50 text-white'
                            : 'bg-slate-950/70 hover:bg-slate-950 border-slate-800 text-slate-300'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-bold truncate">{c.name}</p>
                          <p className="text-[11px] text-slate-400 tabular-nums">
                            {c.students.length} aluno(s)
                          </p>
                        </div>
                        {isActive && (
                          <span className="text-[10px] font-bold uppercase tracking-wide text-cyan-300 shrink-0">
                            Ativa
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-800">
              <div>
                <h2 className="text-base font-bold text-white">
                  Lista Oficial da Turma · {studentClass.name}
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Cada estudante possui código fixo de 3 dígitos para leitura no cartão A5.
                </p>
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={studentSearch}
                  onChange={(e) => setStudentSearch(e.target.value)}
                  placeholder="Buscar por nome ou nº..."
                  className="w-full bg-slate-950 border border-slate-800 focus:border-cyan-500 rounded-xl pl-9 pr-3 py-2 text-xs text-white outline-none"
                />
              </div>
            </div>

            {filteredStudents.length === 0 ? (
              <p className="text-xs text-slate-400 py-8 text-center">
                Nenhum estudante encontrado.
              </p>
            ) : (
              <div className="flex flex-col gap-2">
                {filteredStudents.map((st) => (
                  <div
                    key={st.code}
                    className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 flex items-center gap-3"
                  >
                    <span className="px-2.5 py-1 rounded-lg bg-cyan-500/15 border border-cyan-500/30 font-mono text-xs font-bold text-cyan-300 tabular-nums">
                      {st.code}
                    </span>
                    <span className="text-xs font-semibold text-slate-200 truncate">
                      {st.name}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB: PROVA & CARTÃO A5 */}
        {activeTab === 'prova' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Exam & Answer Key Editor */}
            <div className="no-print lg:col-span-5 bg-slate-900/75 border border-slate-800 rounded-2xl p-5 space-y-5">
              {/* Saved Exams Toolbar */}
              <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-300">Provas da Turma</span>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={handleNewExam}
                      className="text-xs font-bold text-cyan-400 hover:underline cursor-pointer"
                    >
                      + Nova Prova
                    </button>
                    <button
                      type="button"
                      onClick={handleDuplicateExam}
                      className="text-xs font-semibold text-slate-300 hover:text-white flex items-center gap-1 cursor-pointer"
                      title="Duplicar prova atual"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      Duplicar
                    </button>
                    {scopedExams.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteExamOpen(true)}
                        className="text-xs font-semibold text-rose-400 hover:text-rose-300 flex items-center gap-1 cursor-pointer"
                        title="Excluir prova atual"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                <select
                  value={activeExam.id}
                  onChange={(e) => handleSelectExam(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-800 focus:border-cyan-500 rounded-lg px-3 py-2 text-xs font-semibold text-white outline-none"
                >
                  {scopedExams.map((ex) => (
                    <option key={ex.id} value={ex.id}>
                      {ex.title} ({ex.id} · {ex.questions.length} questões)
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-bold text-white flex items-center gap-2">
                  <Sliders className="w-4 h-4 text-cyan-400" />
                  Configurar Gabarito
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    updateActiveExam(activeExam);
                    onNotify(`Gabarito "${activeExam.title}" salvo!`, 'success');
                  }}
                  className="px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-xs font-bold text-emerald-300 flex items-center gap-1.5 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  Salvo
                </button>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Título da Avaliação
                  </label>
                  <input
                    type="text"
                    value={activeExam.title}
                    onChange={(e) =>
                      updateActiveExam({ ...activeExam, title: e.target.value })
                    }
                    className="w-full bg-slate-950 border border-slate-800 focus:border-cyan-500 rounded-xl px-3.5 py-2 text-sm font-semibold text-white outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Disciplina
                    </label>
                    <input
                      type="text"
                      value={activeExam.subject}
                      onChange={(e) =>
                        updateActiveExam({ ...activeExam, subject: e.target.value })
                      }
                      className="w-full bg-slate-950 border border-slate-800 focus:border-cyan-500 rounded-xl px-3.5 py-2 text-sm text-white outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Nota Máxima
                    </label>
                    <input
                      type="number"
                      step="0.5"
                      min={1}
                      max={100}
                      value={activeExam.totalScore}
                      onChange={(e) =>
                        updateActiveExam({
                          ...activeExam,
                          totalScore: Math.max(1, Number(e.target.value) || 10),
                        })
                      }
                      className="w-full bg-slate-950 border border-slate-800 focus:border-cyan-500 rounded-xl px-3.5 py-2 text-sm font-mono font-bold text-white outline-none"
                    />
                  </div>
                </div>

                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Total de Questões
                    </label>
                    <select
                      value={activeExam.questions.length}
                      onChange={(e) => handleQuestionCountChange(Number(e.target.value))}
                      className="w-full bg-slate-950 border border-slate-800 focus:border-cyan-500 rounded-xl px-3.5 py-2 text-sm font-semibold text-white outline-none"
                    >
                      {[5, 10, 15, 20, 25, 30].map((n) => (
                        <option key={n} value={n}>
                          {n} questões
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => triggerPrint('sheet')}
                      className="py-2 px-3 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold flex items-center justify-center gap-1.5 h-[38px] cursor-pointer"
                    >
                      <Printer className="w-4 h-4" />
                      Imprimir A5
                    </button>

                    <button
                      type="button"
                      disabled={downloadingPng}
                      onClick={handleDownloadSheetPng}
                      className="py-2 px-3 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-300 text-xs font-bold flex items-center justify-center gap-1.5 h-[38px] cursor-pointer disabled:opacity-60"
                    >
                      <Download className="w-4 h-4" />
                      {downloadingPng ? 'Gerando...' : 'Baixar PNG'}
                    </button>
                  </div>
                </div>
              </div>

              {/* Questions List */}
              <div className="pt-3 border-t border-slate-800 space-y-2">
                <span className="block text-xs font-bold text-slate-400">
                  Gabarito Oficial & Tipo
                </span>
                <div className="max-h-[380px] overflow-y-auto space-y-2 pr-1">
                  {activeExam.questions.map((q, idx) => (
                    <div
                      key={q.number}
                      className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-bold text-slate-300 w-8 tabular-nums">
                          {String(q.number).padStart(2, '0')}.
                        </span>
                        <select
                          value={q.type}
                          onChange={(e) => {
                            const nextType = e.target.value as 'objective' | 'open';
                            const nextQs = activeExam.questions.map((item, i) =>
                              i === idx
                                ? {
                                    ...item,
                                    type: nextType,
                                    answer: nextType === 'objective' ? 'A' : '',
                                  }
                                : item
                            );
                            updateActiveExam({ ...activeExam, questions: nextQs });
                          }}
                          className="bg-slate-900 border border-slate-800 rounded-lg px-2 py-1 text-xs font-semibold text-slate-200 outline-none"
                        >
                          <option value="objective">Objetiva</option>
                          <option value="open">Aberta (32 □)</option>
                        </select>

                        {q.type === 'objective' ? (
                          <div className="flex items-center gap-1">
                            {OBJECTIVE_OPTIONS.map((opt) => (
                              <button
                                key={opt}
                                type="button"
                                onClick={() => {
                                  const nextQs = activeExam.questions.map((item, i) =>
                                    i === idx ? { ...item, answer: opt } : item
                                  );
                                  updateActiveExam({ ...activeExam, questions: nextQs });
                                }}
                                className={`w-6 h-6 rounded-full text-[11px] font-bold cursor-pointer transition-colors ${
                                  q.answer === opt
                                    ? 'bg-cyan-500 text-slate-950'
                                    : 'bg-slate-800 text-slate-400 hover:text-white'
                                }`}
                              >
                                {opt}
                              </button>
                            ))}
                          </div>
                        ) : (
                          <span className="text-[11px] font-semibold text-amber-300">
                            0% / 50% / 100%
                          </span>
                        )}
                      </div>

                      {q.type === 'open' && (
                        <input
                          type="text"
                          maxLength={32}
                          value={q.answer}
                          onChange={(e) => {
                            const nextQs = activeExam.questions.map((item, i) =>
                              i === idx
                                ? { ...item, answer: e.target.value.toUpperCase() }
                                : item
                            );
                            updateActiveExam({ ...activeExam, questions: nextQs });
                          }}
                          placeholder="Resposta esperada (até 32 caracteres)..."
                          className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs font-mono text-amber-200 uppercase outline-none"
                        />
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Live Printable A5 Sheet Preview */}
            <div className="lg:col-span-7 flex flex-col items-center">
              <div className="no-print w-full max-w-[540px] flex flex-wrap items-center justify-between gap-2 mb-3 px-1">
                <span className="text-xs font-semibold text-slate-400">
                  Prévia Exata do Cartão-Resposta A5
                </span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    disabled={downloadingPng}
                    onClick={handleDownloadSheetPng}
                    className="text-xs font-bold text-emerald-400 hover:underline flex items-center gap-1 cursor-pointer disabled:opacity-60"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {downloadingPng ? 'Gerando PNG...' : 'Baixar PNG'}
                  </button>
                  <button
                    type="button"
                    onClick={() => triggerPrint('sheet')}
                    className="text-xs font-bold text-cyan-400 hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    Gerar PDF / Imprimir
                  </button>
                </div>
              </div>

              <div id="printable-a5-wrapper" className="w-full flex justify-center">
                <OmrSheetA5
                  schoolName={school.name}
                  className={studentClass.name}
                  profName={professor.name}
                  exam={activeExam}
                  students={studentClass.students}
                />
              </div>
            </div>
          </div>
        )}

        {/* TAB: CORRIGIR LOTE */}
        {activeTab === 'corrigir' && (
          <BatchGrader
            schoolName={school.name}
            className={studentClass.name}
            profName={professor.name}
            exams={scopedExams}
            allSavedExams={state.savedExams}
            activeExam={activeExam}
            students={studentClass.students}
            batchQueue={batchQueue}
            selectedIndex={selectedBatchIndex}
            onSelectExam={handleSelectExam}
            onSwitchExamAndReprocess={handleSwitchExamAndReprocess}
            onUpdateBatch={(items, nextIdx) => {
              setBatchQueue(items);
              if (typeof nextIdx === 'number') setSelectedBatchIndex(nextIdx);
            }}
            onSaveBatchToReport={handleSaveBatchToReport}
            onNotify={onNotify}
          />
        )}

        {/* TAB: RELATÓRIOS */}
        {activeTab === 'relatorios' && (
          <OfficialReport
            schoolName={school.name}
            className={studentClass.name}
            profName={professor.name}
            exam={activeExam}
            results={classExamResults}
            onClearExamResults={handleClearExamResults}
            onDeleteSingleResult={handleDeleteSingleResult}
            onPrintReport={() => triggerPrint('report')}
            onNotify={onNotify}
          />
        )}

        {/* TAB: GUIA RÁPIDO */}
        {activeTab === 'guia' && (
          <div className="no-print bg-slate-900/75 border border-slate-800 rounded-2xl p-6 sm:p-8 space-y-6">
            <div>
              <h2 className="text-lg font-bold text-white flex items-center gap-2">
                <Camera className="w-5 h-5 text-cyan-400" />
                Guia Rápido de Captura e Leitura OMR
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                Siga os 3 passos para alcançar precisão máxima na leitura automática das provas.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="p-5 rounded-xl bg-slate-950/75 border border-slate-800 space-y-2">
                <span className="text-xs font-bold text-cyan-400">
                  01. Identificação do Aluno
                </span>
                <p className="text-sm font-bold text-white">
                  Preencher os 3 dígitos (001...)
                </p>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Oriente o estudante a circular seu nome e pintar por completo as bolinhas das 3
                  colunas (Centena, Dezena e Unidade) correspondentes ao seu código.
                </p>
              </div>

              <div className="p-5 rounded-xl bg-slate-950/75 border border-slate-800 space-y-2">
                <span className="text-xs font-bold text-emerald-400">
                  02. Enquadramento da Foto
                </span>
                <p className="text-sm font-bold text-white">
                  Incluir os 4 quadrados pretos
                </p>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Fotografe de cima em ambiente iluminado garantindo que os 4 marcadores pretos dos
                  cantos do cartão A5 estejam visíveis. Se precisar, use "Ajustar Cantos".
                </p>
              </div>

              <div className="p-5 rounded-xl bg-slate-950/75 border border-slate-800 space-y-2">
                <span className="text-xs font-bold text-sky-400">
                  03. Conferência e Relatório
                </span>
                <p className="text-sm font-bold text-white">
                  Validar alertas e exportar
                </p>
                <p className="text-xs text-slate-400 leading-relaxed">
                  O leitor destaca marcações duplas em âmbar e respostas lidas em verde. Salve o
                  lote para gerar o relatório A4 em PDF e a planilha CSV para Excel.
                </p>
              </div>
            </div>
          </div>
        )}
      </main>

      <ConfirmModal
        open={confirmDeleteExamOpen}
        title="Excluir avaliação"
        message={`Deseja excluir "${activeExam.title}" (${activeExam.id}) e todas as notas associadas?`}
        confirmLabel="Excluir Prova"
        onConfirm={handleDeleteActiveExam}
        onCancel={() => setConfirmDeleteExamOpen(false)}
      />
    </div>
  );
};
