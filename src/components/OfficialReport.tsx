import React, { useState } from 'react';
import { FileDown, FileSpreadsheet, Trash2 } from 'lucide-react';
import { Exam, ExamResult, ObjectiveOption } from '../types/omr';
import { ConfirmModal } from './ConfirmModal';

interface OfficialReportProps {
  schoolName: string;
  className: string;
  profName: string;
  exam: Exam;
  results: ExamResult[];
  onClearExamResults: () => void;
  onDeleteSingleResult: (studentCode: string) => void;
  onPrintReport: () => void;
  onNotify: (msg: string, type: 'success' | 'error' | 'info' | 'warning') => void;
}

export const OfficialReport: React.FC<OfficialReportProps> = ({
  schoolName,
  className,
  profName,
  exam,
  results,
  onClearExamResults,
  onDeleteSingleResult,
  onPrintReport,
  onNotify,
}) => {
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  const qCount = Math.max(1, exam.questions.length);
  const pointsPerQuestion = exam.totalScore / qCount;
  const passingThreshold = exam.totalScore * 0.6;

  const totalAvg =
    results.length > 0
      ? results.reduce((acc, r) => acc + r.score, 0) / results.length
      : 0;
  const maxScore =
    results.length > 0 ? Math.max(...results.map((r) => r.score)) : 0;
  const minScore =
    results.length > 0 ? Math.min(...results.map((r) => r.score)) : 0;

  const passingCount = results.filter((r) => r.score >= passingThreshold).length;
  const passRate =
    results.length > 0 ? Math.round((passingCount / results.length) * 100) : 0;

  const resultsWithAnswers = results.filter((r) => Boolean(r.answers));

  // Diagnostic stats per question (matching official PDF format)
  const questionDiagnostics = exam.questions.map((q) => {
    const sampleSize = resultsWithAnswers.length;
    if (sampleSize === 0) {
      return {
        number: q.number,
        type: q.type,
        officialAnswer: q.type === 'objective' ? q.answer : q.answer || '-',
        fullHits: 0,
        sampleSize: 0,
        rate: 0,
        topError: '-',
      };
    }

    let fullHits = 0;
    let weightedSum = 0;
    const wrongCounts: Record<string, number> = {};

    resultsWithAnswers.forEach((r) => {
      const ans = r.answers?.[q.number];
      if (q.type === 'objective') {
        if (ans && ans === q.answer) {
          fullHits += 1;
          weightedSum += 1;
        } else if (typeof ans === 'string' && ans.length > 0) {
          wrongCounts[ans] = (wrongCounts[ans] || 0) + 1;
        }
      } else {
        const ratio = typeof ans === 'number' ? ans : 0;
        if (ratio >= 1) fullHits += 1;
        weightedSum += ratio;
      }
    });

    const rate = Math.round((weightedSum / sampleSize) * 100);
    let topError = '-';
    if (q.type === 'objective') {
      const entries = Object.entries(wrongCounts).sort((a, b) => b[1] - a[1]);
      if (entries.length > 0) {
        topError = `${entries[0][0]} (${entries[0][1]})`;
      }
    }

    return {
      number: q.number,
      type: q.type,
      officialAnswer: q.type === 'objective' ? q.answer : q.answer || '-',
      fullHits,
      sampleSize,
      rate,
      topError,
    };
  });

  const handleExportCsv = () => {
    if (results.length === 0) {
      onNotify('Não há notas salvas nesta prova para exportar.', 'warning');
      return;
    }
    const header = [
      'Codigo',
      'Estudante',
      'Acertos',
      'Total Questoes',
      'Nota Final',
      'Situacao',
    ];
    const rows = results.map((r) => {
      const approved = r.score >= passingThreshold;
      return [
        r.studentCode,
        `"${r.studentName.replace(/"/g, '""')}"`,
        Number(r.hits).toFixed(1).replace('.', ','),
        String(exam.questions.length),
        r.score.toFixed(2).replace('.', ','),
        approved ? 'Aprovado' : 'Abaixo',
      ].join(';');
    });
    const csvContent = '\uFEFF' + [header.join(';'), ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `relatorio-${exam.id}-${className.replace(/\s+/g, '_')}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    onNotify('Planilha CSV exportada para Excel.', 'success');
  };

  const countFullHitsForStudent = (r: ExamResult): number => {
    if (!r.answers) return Math.floor(r.hits);
    let count = 0;
    exam.questions.forEach((q) => {
      const ans = r.answers?.[q.number];
      if (q.type === 'objective') {
        if (ans && ans === q.answer) count += 1;
      } else if (typeof ans === 'number' && ans >= 1) {
        count += 1;
      }
    });
    return count;
  };

  return (
    <div className="space-y-5">
      {/* Control Bar */}
      <div className="no-print bg-slate-900/75 border border-slate-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-white">
            Relatório Oficial de Correções da Turma
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Documento oficial em folha A4 pronto para PDF, impressão ou planilha Excel.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setConfirmClearOpen(true)}
            disabled={results.length === 0}
            className="px-3.5 py-2 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-800 text-xs font-semibold text-rose-300 disabled:opacity-40 cursor-pointer"
          >
            Limpar Notas
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="px-3.5 py-2 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-800 text-xs font-semibold text-emerald-300 flex items-center gap-1.5 cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4" />
            Exportar CSV
          </button>
          <button
            type="button"
            onClick={onPrintReport}
            className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <FileDown className="w-4 h-4" />
            Exportar PDF / Imprimir
          </button>
        </div>
      </div>

      {/* White A4 Report Sheet matching official reference PDF */}
      <div
        id="official-report-paper"
        className="bg-white text-slate-900 rounded-2xl p-6 sm:p-9 shadow-2xl max-w-4xl mx-auto space-y-5"
      >
        {/* Dark Rounded Banner Header */}
        <div className="rounded-xl bg-[#0f172a] text-white px-6 py-5 space-y-1.5">
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-300">
            PROVAFLASH - RELATÓRIO OFICIAL DE CORREÇÕES DA TURMA
          </p>
          <h3 className="text-2xl font-extrabold text-white leading-tight">
            {exam.title}
          </h3>
          <p className="text-[11px] font-medium text-slate-300 pt-0.5">
            Disciplina: {exam.subject} &nbsp;|&nbsp; Turma: {className} &nbsp;|&nbsp; Código:{' '}
            <span className="font-mono">{exam.id}</span> &nbsp;|&nbsp; Nota Máx:{' '}
            {exam.totalScore} ({pointsPerQuestion.toFixed(2)} pts/questão)
          </p>
          <p className="text-[10px] text-slate-400">
            {schoolName} &nbsp;•&nbsp; Prof.: {profName}
          </p>
        </div>

        {/* 4 Summary KPI Boxes */}
        <div className="grid grid-cols-2 sm:grid-cols-4 print:grid-cols-4 gap-3">
          <div className="px-4 py-3 rounded-xl border border-slate-200 bg-slate-50/70">
            <p className="text-[9.5px] font-bold uppercase tracking-wide text-slate-500">
              PROVAS CORRIGIDAS
            </p>
            <p className="text-lg font-extrabold text-slate-900 tabular-nums mt-1">
              {results.length}
            </p>
          </div>

          <div className="px-4 py-3 rounded-xl border border-slate-200 bg-slate-50/70">
            <p className="text-[9.5px] font-bold uppercase tracking-wide text-slate-500">
              MÉDIA DA TURMA
            </p>
            <p className="text-lg font-extrabold text-slate-900 tabular-nums mt-1">
              {totalAvg.toFixed(2)}
            </p>
          </div>

          <div className="px-4 py-3 rounded-xl border border-slate-200 bg-slate-50/70">
            <p className="text-[9.5px] font-bold uppercase tracking-wide text-slate-500">
              APROVAÇÃO (&gt;={passingThreshold.toFixed(1)})
            </p>
            <p className="text-lg font-extrabold text-slate-900 tabular-nums mt-1">
              {passRate}% ({passingCount}/{results.length})
            </p>
          </div>

          <div className="px-4 py-3 rounded-xl border border-slate-200 bg-slate-50/70">
            <p className="text-[9.5px] font-bold uppercase tracking-wide text-slate-500">
              MAIOR / MENOR NOTA
            </p>
            <p className="text-lg font-extrabold text-slate-900 tabular-nums mt-1">
              {results.length > 0
                ? `${maxScore.toFixed(1)} / ${minScore.toFixed(1)}`
                : '0.0 / 0.0'}
            </p>
          </div>
        </div>

        {/* Official Answer Key Confirmation Box */}
        <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 px-4 py-3 space-y-1.5">
          <p className="text-[10px] font-extrabold uppercase tracking-wide text-indigo-800">
            GABARITO OFICIAL PARA COMPROVAÇÃO:
          </p>
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] font-semibold text-slate-800">
            {exam.questions.map((q) => (
              <span key={q.number} className="whitespace-nowrap">
                Q{String(q.number).padStart(2, '0')}:
                {q.type === 'objective'
                  ? q.answer
                  : q.answer
                    ? q.answer
                    : '(ABERTA)'}
              </span>
            ))}
          </div>
        </div>

        {/* Section 1: Students Grades & Question-by-Question Breakdown */}
        <div className="space-y-2 pt-1">
          <h4 className="text-sm font-extrabold text-slate-900">
            Notas, Pontuação e Questões Certas/Erradas por Aluno
          </h4>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-100/90 border-y border-slate-200 text-slate-700 text-[11px]">
                  <th className="py-2 px-2.5 font-bold w-8">#</th>
                  <th className="py-2 px-2.5 font-bold">Aluno e Respostas</th>
                  <th className="py-2 px-2.5 font-bold text-right w-16">Acertos</th>
                  <th className="py-2 px-2.5 font-bold text-right w-16">Nota</th>
                  <th className="py-2 px-2.5 font-bold text-right w-20">Situação</th>
                  <th className="no-print py-2 px-1 w-8"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {results.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="py-10 text-center text-slate-400 font-medium"
                    >
                      Nenhuma prova salva para &quot;{exam.title}&quot; nesta turma.
                    </td>
                  </tr>
                ) : (
                  results.map((r, idx) => {
                    const approved = r.score >= passingThreshold;
                    const fullHits = countFullHitsForStudent(r);

                    return (
                      <tr
                        key={r.studentCode}
                        className="align-top break-inside-avoid"
                      >
                        <td className="py-3 px-2.5 text-[11px] font-semibold text-slate-600 tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="py-3 px-2.5">
                          <p className="text-[11.5px] font-extrabold text-slate-900 uppercase">
                            {r.studentName}
                          </p>

                          {/* 3-Column Question Breakdown Grid */}
                          <div className="grid grid-cols-2 sm:grid-cols-3 print:grid-cols-3 gap-x-4 gap-y-1 mt-1.5 text-[10px] font-medium">
                            {exam.questions.map((q) => {
                              const ans = r.answers?.[q.number];

                              if (q.type === 'objective') {
                                const marked =
                                  typeof ans === 'string' && ans.length > 0
                                    ? (ans as ObjectiveOption)
                                    : '—';
                                const isRight = marked === q.answer;
                                return (
                                  <span
                                    key={q.number}
                                    className={
                                      isRight
                                        ? 'text-emerald-700 font-semibold'
                                        : 'text-rose-600 font-medium'
                                    }
                                  >
                                    {q.number}. {marked} (Gab:{q.answer}){' '}
                                    {isRight ? '✓' : '✕'}
                                  </span>
                                );
                              }

                              const ratio = typeof ans === 'number' ? ans : 0;
                              const pct = Math.round(ratio * 100);
                              const gabPreview = (q.answer || 'ABERTA').slice(0, 15);
                              const colorCls =
                                pct >= 100
                                  ? 'text-emerald-700 font-semibold'
                                  : pct >= 50
                                    ? 'text-amber-600 font-semibold'
                                    : 'text-rose-600 font-medium';
                              const symbol =
                                pct >= 100 ? '✓' : pct >= 50 ? '~' : '✕';

                              return (
                                <span key={q.number} className={colorCls}>
                                  {q.number}. {pct}% (Gab:{gabPreview}) {symbol}
                                </span>
                              );
                            })}
                          </div>
                        </td>
                        <td className="py-3 px-2.5 text-right text-[11px] font-semibold text-slate-800 tabular-nums whitespace-nowrap">
                          {fullHits}/{exam.questions.length}
                        </td>
                        <td
                          className={`py-3 px-2.5 text-right text-[11.5px] font-extrabold tabular-nums whitespace-nowrap ${
                            approved ? 'text-emerald-700' : 'text-rose-600'
                          }`}
                        >
                          {r.score.toFixed(2)}
                        </td>
                        <td
                          className={`py-3 px-2.5 text-right text-[11px] font-bold whitespace-nowrap ${
                            approved ? 'text-emerald-700' : 'text-rose-600'
                          }`}
                        >
                          {approved ? 'Aprovado' : 'Abaixo'}
                        </td>
                        <td className="no-print py-3 px-1 text-right">
                          <button
                            type="button"
                            onClick={() => onDeleteSingleResult(r.studentCode)}
                            className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                            title="Remover nota deste aluno"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Section 2: Diagnóstico por Questão */}
        <div className="space-y-2 pt-3">
          <h4 className="text-sm font-extrabold text-slate-900">
            Diagnóstico por Questão
          </h4>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-100/90 border-y border-slate-200 text-slate-700 text-[11px]">
                  <th className="py-2 px-3 font-bold">Questão</th>
                  <th className="py-2 px-3 font-bold">Tipo</th>
                  <th className="py-2 px-3 font-bold">Gabarito Oficial</th>
                  <th className="py-2 px-3 font-bold text-right">Acertos</th>
                  <th className="py-2 px-3 font-bold text-right">Taxa</th>
                  <th className="py-2 px-3 font-bold">Erro Mais Frequente</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {questionDiagnostics.map((qd) => {
                  const rateColor =
                    qd.rate >= 70
                      ? 'text-emerald-700'
                      : qd.rate >= 40
                        ? 'text-amber-600'
                        : 'text-rose-600';
                  return (
                    <tr
                      key={qd.number}
                      className="even:bg-slate-50/80 break-inside-avoid text-[11px]"
                    >
                      <td className="py-2 px-3 font-extrabold text-slate-900">
                        Q{String(qd.number).padStart(2, '0')}
                      </td>
                      <td className="py-2 px-3 text-slate-600">
                        {qd.type === 'objective' ? 'Objetiva' : 'Aberta'}
                      </td>
                      <td className="py-2 px-3 font-extrabold text-slate-900">
                        {qd.officialAnswer}
                      </td>
                      <td className="py-2 px-3 text-right text-slate-700 tabular-nums">
                        {qd.fullHits}/{qd.sampleSize}
                      </td>
                      <td
                        className={`py-2 px-3 text-right font-extrabold tabular-nums ${rateColor}`}
                      >
                        {qd.rate}%
                      </td>
                      <td className="py-2 px-3 text-slate-600 font-medium">
                        {qd.topError}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Footer Timestamp matching PDF */}
        <div className="pt-4 border-t border-slate-200 text-[10px] text-slate-500">
          ProvaFlash - Relatório emitido em{' '}
          {new Date().toLocaleDateString('pt-BR')},{' '}
          {new Date().toLocaleTimeString('pt-BR')}
        </div>
      </div>

      <ConfirmModal
        open={confirmClearOpen}
        title="Limpar notas da avaliação"
        message={`Deseja remover todas as ${results.length} notas salvas para "${exam.title}" nesta turma?`}
        confirmLabel="Limpar Notas"
        onConfirm={() => {
          onClearExamResults();
          setConfirmClearOpen(false);
        }}
        onCancel={() => setConfirmClearOpen(false)}
      />
    </div>
  );
};
