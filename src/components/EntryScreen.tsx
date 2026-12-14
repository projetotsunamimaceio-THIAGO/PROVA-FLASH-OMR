import React, { useEffect, useState } from 'react';
import { ScanLine, Shield, X, Eye, EyeOff, ArrowRight, Cloud, RefreshCw, AlertTriangle } from 'lucide-react';
import { ADMIN_PASSWORD } from '../data/defaultState';
import { Professor, School, StudentClass } from '../types/omr';

export type CloudSyncStatus =
  | 'connecting'
  | 'connected'
  | 'needs_anonymous_provider'
  | 'offline';

interface EntryScreenProps {
  cloudStatus: CloudSyncStatus;
  onRetryCloud: () => void;
  schools: School[];
  professors: Professor[];
  classes: StudentClass[];
  initialSchoolId: string;
  initialProfessorId: string;
  onProfessorLogin: (schoolId: string, professorId: string, classId: string) => void;
  onAdminLogin: () => void;
  onNotify: (msg: string, type: 'success' | 'error' | 'info' | 'warning') => void;
}

export const EntryScreen: React.FC<EntryScreenProps> = ({
  cloudStatus,
  onRetryCloud,
  schools,
  professors,
  classes,
  initialSchoolId,
  initialProfessorId,
  onProfessorLogin,
  onAdminLogin,
  onNotify,
}) => {
  const [schoolId, setSchoolId] = useState<string>(() =>
    schools.some((s) => s.id === initialSchoolId) ? initialSchoolId : schools[0]?.id || ''
  );
  const [professorId, setProfessorId] = useState<string>(initialProfessorId);
  const [password, setPassword] = useState<string>('');
  const [showProfPwd, setShowProfPwd] = useState(false);

  const [adminModalOpen, setAdminModalOpen] = useState(false);
  const [adminPwd, setAdminPwd] = useState('');
  const [showAdminPwd, setShowAdminPwd] = useState(false);

  const allowedProfessors = schoolId
    ? professors.filter((p) => p.schoolId === schoolId)
    : [];

  useEffect(() => {
    if (!schools.some((s) => s.id === schoolId)) {
      setSchoolId(schools[0]?.id || '');
    }
  }, [schools, schoolId]);

  useEffect(() => {
    if (!allowedProfessors.some((p) => p.id === professorId)) {
      setProfessorId(allowedProfessors[0]?.id || '');
    }
  }, [schoolId, professors, professorId, allowedProfessors]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const prof = professors.find((p) => p.id === professorId);
    if (!schoolId || !prof || prof.schoolId !== schoolId) {
      onNotify('Selecione uma escola e um professor válido.', 'error');
      return;
    }
    if (prof.password !== password.trim()) {
      onNotify('Senha do professor incorreta.', 'error');
      return;
    }
    const allowedClasses = classes.filter(
      (c) => c.schoolId === schoolId && prof.classIds.includes(c.id)
    );
    if (allowedClasses.length === 0) {
      onNotify('Nenhuma turma vinculada a este professor nesta escola.', 'error');
      return;
    }
    setPassword('');
    onProfessorLogin(schoolId, prof.id, allowedClasses[0].id);
  };

  const handleAdminSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (adminPwd.trim() !== ADMIN_PASSWORD) {
      onNotify('Senha administrativa inválida.', 'error');
      return;
    }
    setAdminPwd('');
    setAdminModalOpen(false);
    onAdminLogin();
  };

  return (
    <div className="no-print min-h-screen flex flex-col justify-between bg-slate-950 text-slate-100 px-4 py-8 sm:px-8">
      <div className="flex-1 flex flex-col items-center justify-center max-w-md mx-auto w-full space-y-6">
        <div className="flex flex-col items-center text-center space-y-3">
          <div className="w-14 h-14 rounded-2xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
            <ScanLine className="w-7 h-7" />
          </div>
          <div>
            <h1 className="text-3xl font-extrabold tracking-tight text-white">PROVA FLASH</h1>
            <p className="text-xs font-medium text-slate-400 mt-1">
              Leitura Óptica OMR · Gestão Escolar na Nuvem
            </p>
          </div>
        </div>

        <form
          onSubmit={handleSubmit}
          className="w-full bg-slate-900/90 border border-slate-800 rounded-2xl p-6 sm:p-7 space-y-4 shadow-xl"
        >
          <div className="pb-2 border-b border-slate-800">
            <h2 className="text-sm font-bold text-slate-100">Acesso do Professor</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Entre com a senha cadastrada pelo administrador para criar provas, imprimir cartões A5
              e corrigir lotes.
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">1. Escola</label>
            <select
              value={schoolId}
              onChange={(e) => setSchoolId(e.target.value)}
              required
              className="w-full bg-slate-950 border border-slate-800 focus:border-cyan-500 rounded-xl px-3.5 py-2.5 text-sm font-medium text-white outline-none transition-colors"
            >
              <option value="">Selecione a escola...</option>
              {schools.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              2. Professor
            </label>
            <select
              value={professorId}
              onChange={(e) => setProfessorId(e.target.value)}
              required
              className="w-full bg-slate-950 border border-slate-800 focus:border-cyan-500 rounded-xl px-3.5 py-2.5 text-sm font-medium text-white outline-none transition-colors"
            >
              <option value="">
                {schoolId ? 'Selecione seu nome...' : 'Escolha a escola primeiro...'}
              </option>
              {allowedProfessors.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              3. Senha do Professor
            </label>
            <div className="relative">
              <input
                type={showProfPwd ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Digite sua senha de acesso"
                required
                className="w-full bg-slate-950 border border-slate-800 focus:border-cyan-500 rounded-xl pl-3.5 pr-10 py-2.5 text-sm text-white outline-none transition-colors"
              />
              <button
                type="button"
                onClick={() => setShowProfPwd((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-200"
                aria-label="Mostrar ou ocultar senha"
              >
                {showProfPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            className="w-full mt-2 py-3 px-4 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            Entrar no Painel
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>

        {cloudStatus === 'needs_anonymous_provider' && (
          <div className="w-full bg-amber-500/10 border border-amber-500/30 rounded-2xl p-4 space-y-2 text-xs text-amber-200">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-bold text-amber-300">
                  Ative o acesso sem conta Google no Firebase
                </p>
                <p className="text-amber-100/90 leading-relaxed">
                  No Console do Firebase, abra{' '}
                  <span className="font-semibold">Authentication &gt; Sign-in method</span>, ative{' '}
                  <span className="font-semibold">Anônimo</span> e clique em{' '}
                  <span className="font-semibold">Salvar</span>. Enquanto isso, o sistema continua
                  funcionando normalmente neste aparelho.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-between gap-2 pt-1">
              <a
                href="https://console.firebase.google.com/project/gen-lang-client-0217674273/authentication/providers"
                target="_blank"
                rel="noopener noreferrer"
                className="text-[11px] font-semibold text-amber-300 underline hover:text-amber-200"
              >
                Abrir Firebase Console
              </a>
              <button
                type="button"
                onClick={onRetryCloud}
                className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-[11px] flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                Tentar conectar
              </button>
            </div>
          </div>
        )}
      </div>

      <footer className="max-w-5xl mx-auto w-full pt-6 flex items-center justify-between gap-4 text-xs text-slate-500 border-t border-slate-900">
        <span className="flex items-center gap-1.5">
          <Cloud
            className={`w-3.5 h-3.5 ${
              cloudStatus === 'connected'
                ? 'text-emerald-400'
                : cloudStatus === 'connecting'
                  ? 'text-cyan-400 animate-pulse'
                  : 'text-amber-400'
            }`}
          />
          {cloudStatus === 'connected'
            ? 'Banco Firebase sincronizado'
            : cloudStatus === 'connecting'
              ? 'Conectando ao Firebase...'
              : 'Modo local (ative Anônimo no Firebase para sincronizar)'}
        </span>

        <button
          type="button"
          onClick={() => setAdminModalOpen(true)}
          className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 font-semibold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Shield className="w-3.5 h-3.5 text-cyan-400" />
          Painel Administrativo
        </button>
      </footer>

      {adminModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 w-full max-w-md space-y-5 shadow-2xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
                  <Shield className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">Acesso Administrativo</h3>
                  <p className="text-xs text-slate-400">Cadastro de escolas, turmas e professores</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setAdminModalOpen(false);
                  setAdminPwd('');
                }}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAdminSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Senha do Administrador
                </label>
                <div className="relative">
                  <input
                    type={showAdminPwd ? 'text' : 'password'}
                    value={adminPwd}
                    onChange={(e) => setAdminPwd(e.target.value)}
                    placeholder="Digite a senha administrativa"
                    autoFocus
                    required
                    className="w-full bg-slate-950 border border-slate-800 focus:border-cyan-500 rounded-xl pl-3.5 pr-10 py-2.5 text-sm text-white outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowAdminPwd((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-200"
                  >
                    {showAdminPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <div className="flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setAdminModalOpen(false);
                    setAdminPwd('');
                  }}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-300 bg-slate-800 hover:bg-slate-700"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl text-xs font-bold text-slate-950 bg-cyan-500 hover:bg-cyan-400"
                >
                  Entrar no Painel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
