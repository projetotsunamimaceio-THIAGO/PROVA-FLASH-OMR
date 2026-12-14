import React, { useRef, useState } from 'react';
import {
  Building2,
  Users,
  UserPlus,
  LogOut,
  Pencil,
  Trash2,
  Check,
  X,
  Download,
  Upload,
  ScanLine,
  Eye,
  EyeOff,
  ChevronDown,
  ChevronUp,
  Plus,
} from 'lucide-react';
import { generateId } from '../data/defaultState';
import { PersistedState, Professor, School, StudentClass } from '../types/omr';
import { ConfirmModal } from './ConfirmModal';

interface AdminPanelProps {
  state: PersistedState;
  onUpdateState: (updater: (prev: PersistedState) => PersistedState) => void;
  onExit: () => void;
  onNotify: (msg: string, type: 'success' | 'error' | 'info' | 'warning') => void;
}

type AdminTab = 'escolas' | 'turmas' | 'professores';

export const AdminPanel: React.FC<AdminPanelProps> = ({
  state,
  onUpdateState,
  onExit,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<AdminTab>('escolas');

  // Schools form, edit & checkbox selection
  const [newSchoolName, setNewSchoolName] = useState('');
  const [editingSchoolId, setEditingSchoolId] = useState<string | null>(null);
  const [editingSchoolName, setEditingSchoolName] = useState('');
  const [selectedSchoolIds, setSelectedSchoolIds] = useState<string[]>([]);

  // Classes form, edit & checkbox selection
  const [classSchoolId, setClassSchoolId] = useState(state.schools[0]?.id || '');
  const [className, setClassName] = useState('');
  const [classStudentsRaw, setClassStudentsRaw] = useState('');
  const [editingClassId, setEditingClassId] = useState<string | null>(null);
  const [selectedClassIds, setSelectedClassIds] = useState<string[]>([]);

  // Individual Students management per class (edit + checkbox delete)
  const [managedClassId, setManagedClassId] = useState<string | null>(
    state.classes[0]?.id || null
  );
  const [newSingleStudentName, setNewSingleStudentName] = useState('');
  const [editingStudentCode, setEditingStudentCode] = useState<string | null>(null);
  const [editingStudentName, setEditingStudentName] = useState('');
  const [selectedStudentCodes, setSelectedStudentCodes] = useState<string[]>([]);

  // Professors form, edit & checkbox selection
  const [profName, setProfName] = useState('');
  const [profSchoolId, setProfSchoolId] = useState(state.schools[0]?.id || '');
  const [profPassword, setProfPassword] = useState('');
  const [profClassIds, setProfClassIds] = useState<string[]>([]);
  const [editingProfId, setEditingProfId] = useState<string | null>(null);
  const [revealedPwdIds, setRevealedPwdIds] = useState<Record<string, boolean>>({});
  const [selectedProfIds, setSelectedProfIds] = useState<string[]>([]);

  // Confirm delete modal ("Deseja excluir?")
  const [confirmDelete, setConfirmDelete] = useState<{
    type: 'schools' | 'classes' | 'students' | 'professors';
    ids: string[];
    classId?: string;
    label: string;
  } | null>(null);

  const importInputRef = useRef<HTMLInputElement>(null);

  const effectiveClassSchoolId = state.schools.some((s) => s.id === classSchoolId)
    ? classSchoolId
    : state.schools[0]?.id || '';
  const effectiveProfSchoolId = state.schools.some((s) => s.id === profSchoolId)
    ? profSchoolId
    : state.schools[0]?.id || '';

  const schoolClassesForProf = state.classes.filter(
    (c) => c.schoolId === effectiveProfSchoolId
  );

  const managedClass = state.classes.find((c) => c.id === managedClassId) || null;

  const parseStudentsFromText = (raw: string) => {
    const lines = raw
      .split('\n')
      .map((l) => l.replace(/^\d+[\s\-.)]+/, '').trim().toUpperCase())
      .filter(Boolean);
    const uniqueSorted = [...new Set(lines)].sort((a, b) => a.localeCompare(b, 'pt-BR'));
    return uniqueSorted.map((name, idx) => ({
      code: String(idx + 1).padStart(3, '0'),
      name,
    }));
  };

  const renumberStudents = (names: string[]) => {
    const uniqueSorted = [...new Set(names.map((n) => n.trim().toUpperCase()).filter(Boolean))].sort(
      (a, b) => a.localeCompare(b, 'pt-BR')
    );
    return uniqueSorted.map((name, idx) => ({
      code: String(idx + 1).padStart(3, '0'),
      name,
    }));
  };

  // --- SCHOOLS HANDLERS ---
  const handleAddSchool = (e: React.FormEvent) => {
    e.preventDefault();
    const name = newSchoolName.trim().toUpperCase();
    if (!name) return;
    const newSchool: School = { id: generateId('esc'), name };
    onUpdateState((prev) => ({ ...prev, schools: [...prev.schools, newSchool] }));
    setNewSchoolName('');
    onNotify('Escola cadastrada com sucesso.', 'success');
  };

  const handleSaveSchoolEdit = (id: string) => {
    const name = editingSchoolName.trim().toUpperCase();
    if (!name) return;
    onUpdateState((prev) => ({
      ...prev,
      schools: prev.schools.map((s) => (s.id === id ? { ...s, name } : s)),
    }));
    setEditingSchoolId(null);
    onNotify('Nome da escola atualizado.', 'success');
  };

  const toggleSchoolSelect = (id: string) => {
    setSelectedSchoolIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleAllSchools = () => {
    if (selectedSchoolIds.length === state.schools.length) {
      setSelectedSchoolIds([]);
    } else {
      setSelectedSchoolIds(state.schools.map((s) => s.id));
    }
  };

  const requestDeleteSchools = (ids: string[]) => {
    if (ids.length === 0) return;
    if (state.schools.length - ids.length < 1) {
      onNotify('É necessário manter pelo menos 1 escola cadastrada.', 'warning');
      return;
    }
    const label =
      ids.length === 1
        ? state.schools.find((s) => s.id === ids[0])?.name || '1 escola'
        : `${ids.length} escolas selecionadas`;
    setConfirmDelete({ type: 'schools', ids, label });
  };

  // --- CLASSES & STUDENTS HANDLERS ---
  const handleSaveClass = (e: React.FormEvent) => {
    e.preventDefault();
    const name = className.trim().toUpperCase();
    const students = parseStudentsFromText(classStudentsRaw);
    if (!effectiveClassSchoolId || !name || students.length === 0) {
      onNotify('Preencha a escola, o nome da turma e ao menos 1 aluno.', 'error');
      return;
    }

    if (editingClassId) {
      onUpdateState((prev) => ({
        ...prev,
        classes: prev.classes.map((c) =>
          c.id === editingClassId
            ? { ...c, schoolId: effectiveClassSchoolId, name, students }
            : c
        ),
      }));
      setEditingClassId(null);
      onNotify(`Turma "${name}" atualizada com ${students.length} alunos.`, 'success');
    } else {
      const newClass: StudentClass = {
        id: generateId('tur'),
        schoolId: effectiveClassSchoolId,
        name,
        students,
      };
      onUpdateState((prev) => ({ ...prev, classes: [...prev.classes, newClass] }));
      setManagedClassId(newClass.id);
      onNotify(`Turma "${name}" criada com ${students.length} alunos numerados.`, 'success');
    }

    setClassName('');
    setClassStudentsRaw('');
  };

  const startEditClass = (c: StudentClass) => {
    setEditingClassId(c.id);
    setClassSchoolId(c.schoolId);
    setClassName(c.name);
    setClassStudentsRaw(c.students.map((s) => s.name).join('\n'));
  };

  const cancelEditClass = () => {
    setEditingClassId(null);
    setClassName('');
    setClassStudentsRaw('');
  };

  const toggleClassSelect = (id: string) => {
    setSelectedClassIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleAllClasses = () => {
    if (selectedClassIds.length === state.classes.length) {
      setSelectedClassIds([]);
    } else {
      setSelectedClassIds(state.classes.map((c) => c.id));
    }
  };

  const requestDeleteClasses = (ids: string[]) => {
    if (ids.length === 0) return;
    const label =
      ids.length === 1
        ? state.classes.find((c) => c.id === ids[0])?.name || '1 turma'
        : `${ids.length} turmas selecionadas`;
    setConfirmDelete({ type: 'classes', ids, label });
  };

  // --- INDIVIDUAL STUDENTS HANDLERS ---
  const handleAddSingleStudent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!managedClass) return;
    const name = newSingleStudentName.trim().toUpperCase();
    if (!name) return;

    const updatedStudents = renumberStudents([
      ...managedClass.students.map((s) => s.name),
      name,
    ]);
    onUpdateState((prev) => ({
      ...prev,
      classes: prev.classes.map((c) =>
        c.id === managedClass.id ? { ...c, students: updatedStudents } : c
      ),
    }));
    setNewSingleStudentName('');
    onNotify(`Aluno "${name}" adicionado e lista renumerada.`, 'success');
  };

  const handleSaveStudentEdit = (code: string) => {
    if (!managedClass) return;
    const name = editingStudentName.trim().toUpperCase();
    if (!name) return;

    const updatedStudents = renumberStudents(
      managedClass.students.map((s) => (s.code === code ? name : s.name))
    );
    onUpdateState((prev) => ({
      ...prev,
      classes: prev.classes.map((c) =>
        c.id === managedClass.id ? { ...c, students: updatedStudents } : c
      ),
    }));
    setEditingStudentCode(null);
    onNotify('Nome do aluno atualizado.', 'success');
  };

  const toggleStudentSelect = (code: string) => {
    setSelectedStudentCodes((prev) =>
      prev.includes(code) ? prev.filter((x) => x !== code) : [...prev, code]
    );
  };

  const toggleAllStudents = () => {
    if (!managedClass) return;
    if (selectedStudentCodes.length === managedClass.students.length) {
      setSelectedStudentCodes([]);
    } else {
      setSelectedStudentCodes(managedClass.students.map((s) => s.code));
    }
  };

  const requestDeleteStudents = (codes: string[]) => {
    if (!managedClass || codes.length === 0) return;
    const label =
      codes.length === 1
        ? managedClass.students.find((s) => s.code === codes[0])?.name || '1 aluno'
        : `${codes.length} alunos selecionados`;
    setConfirmDelete({
      type: 'students',
      ids: codes,
      classId: managedClass.id,
      label,
    });
  };

  // --- PROFESSORS HANDLERS ---
  const toggleProfClass = (cid: string) => {
    setProfClassIds((prev) =>
      prev.includes(cid) ? prev.filter((id) => id !== cid) : [...prev, cid]
    );
  };

  const handleProfSchoolChange = (newSchoolId: string) => {
    setProfSchoolId(newSchoolId);
    const validIds = state.classes
      .filter((c) => c.schoolId === newSchoolId)
      .map((c) => c.id);
    setProfClassIds(validIds);
  };

  const handleSaveProfessor = (e: React.FormEvent) => {
    e.preventDefault();
    const name = profName.trim().toUpperCase();
    const pwd = profPassword.trim();
    const selectedClasses = profClassIds.filter((cid) =>
      schoolClassesForProf.some((c) => c.id === cid)
    );

    if (!name || !effectiveProfSchoolId || !pwd || selectedClasses.length === 0) {
      onNotify('Preencha nome, escola, senha e selecione ao menos 1 turma.', 'error');
      return;
    }

    if (editingProfId) {
      onUpdateState((prev) => ({
        ...prev,
        professors: prev.professors.map((p) =>
          p.id === editingProfId
            ? {
                ...p,
                name,
                schoolId: effectiveProfSchoolId,
                classIds: selectedClasses,
                password: pwd,
              }
            : p
        ),
      }));
      setEditingProfId(null);
      onNotify(`Dados de "${name}" atualizados.`, 'success');
    } else {
      const newProf: Professor = {
        id: generateId('prof'),
        name,
        schoolId: effectiveProfSchoolId,
        classIds: selectedClasses,
        password: pwd,
      };
      onUpdateState((prev) => ({
        ...prev,
        professors: [...prev.professors, newProf],
      }));
      onNotify(`Professor "${name}" cadastrado com sucesso.`, 'success');
    }

    setProfName('');
    setProfPassword('');
    setProfClassIds([]);
  };

  const startEditProfessor = (p: Professor) => {
    setEditingProfId(p.id);
    setProfName(p.name);
    setProfSchoolId(p.schoolId);
    setProfPassword(p.password);
    setProfClassIds(p.classIds);
  };

  const cancelEditProfessor = () => {
    setEditingProfId(null);
    setProfName('');
    setProfPassword('');
    setProfClassIds([]);
  };

  const toggleProfSelect = (id: string) => {
    setSelectedProfIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleAllProfs = () => {
    if (selectedProfIds.length === state.professors.length) {
      setSelectedProfIds([]);
    } else {
      setSelectedProfIds(state.professors.map((p) => p.id));
    }
  };

  const requestDeleteProfs = (ids: string[]) => {
    if (ids.length === 0) return;
    if (state.professors.length - ids.length < 1) {
      onNotify('É necessário manter pelo menos 1 professor cadastrado.', 'warning');
      return;
    }
    const label =
      ids.length === 1
        ? state.professors.find((p) => p.id === ids[0])?.name || '1 professor'
        : `${ids.length} professores selecionados`;
    setConfirmDelete({ type: 'professors', ids, label });
  };

  // --- CONFIRM DELETE EXECUTION ---
  const handleConfirmDelete = () => {
    if (!confirmDelete) return;
    const { type, ids, classId } = confirmDelete;

    onUpdateState((prev) => {
      if (type === 'schools') {
        const idSet = new Set(ids);
        return {
          ...prev,
          schools: prev.schools.filter((s) => !idSet.has(s.id)),
          classes: prev.classes.filter((c) => !idSet.has(c.schoolId)),
          professors: prev.professors.filter((p) => !idSet.has(p.schoolId)),
          savedExams: prev.savedExams.filter((ex) => !idSet.has(ex.schoolId)),
          results: prev.results.filter((r) => !idSet.has(r.schoolId)),
        };
      }
      if (type === 'classes') {
        const idSet = new Set(ids);
        return {
          ...prev,
          classes: prev.classes.filter((c) => !idSet.has(c.id)),
          professors: prev.professors.map((p) => ({
            ...p,
            classIds: p.classIds.filter((cid) => !idSet.has(cid)),
          })),
          savedExams: prev.savedExams.filter((ex) => !idSet.has(ex.classId)),
          results: prev.results.filter((r) => !idSet.has(r.classId)),
        };
      }
      if (type === 'students' && classId) {
        const codeSet = new Set(ids);
        return {
          ...prev,
          classes: prev.classes.map((c) => {
            if (c.id !== classId) return c;
            const remainingNames = c.students
              .filter((s) => !codeSet.has(s.code))
              .map((s) => s.name);
            return { ...c, students: renumberStudents(remainingNames) };
          }),
        };
      }
      const idSet = new Set(ids);
      return {
        ...prev,
        professors: prev.professors.filter((p) => !idSet.has(p.id)),
        savedExams: prev.savedExams.filter((ex) => !idSet.has(ex.professorId)),
        results: prev.results.filter((r) => !idSet.has(r.professorId)),
      };
    });

    if (type === 'schools') setSelectedSchoolIds([]);
    if (type === 'classes') setSelectedClassIds([]);
    if (type === 'students') setSelectedStudentCodes([]);
    if (type === 'professors') setSelectedProfIds([]);

    setConfirmDelete(null);
    onNotify('Exclusão concluída.', 'info');
  };

  // --- BACKUP EXPORT / IMPORT ---
  const handleExportBackup = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `prova-flash-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('Backup JSON exportado.', 'success');
  };

  const handleImportBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as PersistedState;
      if (
        !Array.isArray(parsed.schools) ||
        !Array.isArray(parsed.classes) ||
        !Array.isArray(parsed.professors)
      ) {
        onNotify('Arquivo de backup inválido.', 'error');
        return;
      }
      onUpdateState(() => parsed);
      onNotify('Backup restaurado com sucesso.', 'success');
    } catch {
      onNotify('Não foi possível ler o arquivo de backup.', 'error');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="no-print min-h-screen bg-slate-950 text-slate-100">
      {/* Top Bar */}
      <header className="border-b border-slate-800/80 bg-slate-950/90 backdrop-blur-md sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-8">
          <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
            <ScanLine className="w-5 h-5 text-cyan-400" />
            <span className="text-base font-extrabold tracking-tight text-white">
              PROVA FLASH
            </span>
          </div>

          <nav className="flex items-center gap-2 overflow-x-auto">
            <button
              type="button"
              onClick={() => setActiveTab('escolas')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                activeTab === 'escolas'
                  ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Escolas
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('turmas')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                activeTab === 'turmas'
                  ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Turmas & Alunos
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('professores')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                activeTab === 'professores'
                  ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Professores
            </button>
          </nav>

          <button
            type="button"
            onClick={onExit}
            className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-semibold text-rose-300 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Voltar ao Início
          </button>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-8 py-8 space-y-6">
        {/* Backup utility bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-800/80">
          <div>
            <h1 className="text-xl font-extrabold text-white">Painel Administrativo</h1>
            <p className="text-xs text-slate-400 mt-0.5 tabular-nums">
              {state.schools.length} escola(s) · {state.classes.length} turma(s) ·{' '}
              {state.professors.length} professor(es)
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleExportBackup}
              className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-cyan-400" />
              Exportar Backup
            </button>
            <button
              type="button"
              onClick={() => importInputRef.current?.click()}
              className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5 text-emerald-400" />
              Restaurar Backup
            </button>
            <input
              ref={importInputRef}
              type="file"
              accept="application/json"
              onChange={handleImportBackup}
              className="hidden"
            />
          </div>
        </div>

        {/* TAB 1: ESCOLAS */}
        {activeTab === 'escolas' && (
          <section className="bg-slate-900/70 border border-slate-800 rounded-2xl p-6 space-y-6">
            <div>
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <Building2 className="w-4 h-4 text-cyan-400" />
                Cadastrar Escola
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                Base única reutilizável. Várias turmas e professores podem compartilhar a mesma escola.
              </p>
            </div>

            <form
              onSubmit={handleAddSchool}
              className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end"
            >
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Nome Oficial da Escola
                </label>
                <input
                  type="text"
                  value={newSchoolName}
                  onChange={(e) => setNewSchoolName(e.target.value)}
                  placeholder="Ex: ESCOLA MUNICIPAL MODELO"
                  required
                  className="w-full bg-slate-950 border border-slate-800 focus:border-cyan-500 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-white uppercase outline-none"
                />
              </div>
              <button
                type="submit"
                className="py-2.5 px-5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold uppercase tracking-wide h-[42px] cursor-pointer"
              >
                + Salvar Escola
              </button>
            </form>

            <div className="pt-4 border-t border-slate-800 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="flex items-center gap-2.5 text-xs font-bold text-slate-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={
                      state.schools.length > 0 &&
                      selectedSchoolIds.length === state.schools.length
                    }
                    onChange={toggleAllSchools}
                    className="accent-cyan-400 w-4 h-4 rounded cursor-pointer"
                  />
                  <span>
                    Escolas Cadastradas ({state.schools.length}) — Selecionar todas
                  </span>
                </label>

                {selectedSchoolIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => requestDeleteSchools(selectedSchoolIds)}
                    className="px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Apagar selecionadas ({selectedSchoolIds.length})
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {state.schools.map((s) => {
                  const classCount = state.classes.filter((c) => c.schoolId === s.id).length;
                  const isEditing = editingSchoolId === s.id;
                  const isChecked = selectedSchoolIds.includes(s.id);
                  return (
                    <div
                      key={s.id}
                      className={`p-4 rounded-xl border flex items-center justify-between gap-3 transition-colors ${
                        isChecked
                          ? 'bg-rose-500/10 border-rose-500/40'
                          : 'bg-slate-950/70 border-slate-800'
                      }`}
                    >
                      {isEditing ? (
                        <div className="flex-1 flex items-center gap-2">
                          <input
                            type="text"
                            value={editingSchoolName}
                            onChange={(e) => setEditingSchoolName(e.target.value)}
                            className="flex-1 bg-slate-900 border border-cyan-500 rounded-lg px-2.5 py-1.5 text-xs font-bold text-white uppercase outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => handleSaveSchoolEdit(s.id)}
                            className="p-1.5 rounded-lg bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30 cursor-pointer"
                            title="Salvar"
                          >
                            <Check className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingSchoolId(null)}
                            className="p-1.5 rounded-lg bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
                            title="Cancelar"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      ) : (
                        <>
                          <div className="flex items-center gap-3 min-w-0">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => toggleSchoolSelect(s.id)}
                              aria-label={`Selecionar escola ${s.name}`}
                              className="accent-rose-500 w-4 h-4 shrink-0 cursor-pointer"
                            />
                            <div className="min-w-0">
                              <p className="text-sm font-bold text-white truncate">{s.name}</p>
                              <p className="text-xs text-slate-400 tabular-nums">
                                {classCount} turma(s) vinculada(s)
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingSchoolId(s.id);
                                setEditingSchoolName(s.name);
                              }}
                              className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-xs font-semibold text-slate-300 hover:text-cyan-300 flex items-center gap-1 cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                              Editar
                            </button>
                            <button
                              type="button"
                              onClick={() => requestDeleteSchools([s.id])}
                              className="p-2 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-900 cursor-pointer"
                              title="Apagar escola"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        )}

        {/* TAB 2: TURMAS & ALUNOS */}
        {activeTab === 'turmas' && (
          <div className="space-y-6">
            <section className="bg-slate-900/70 border border-slate-800 rounded-2xl p-6 space-y-6">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <h2 className="text-base font-bold text-white flex items-center gap-2">
                    <Users className="w-4 h-4 text-cyan-400" />
                    {editingClassId
                      ? 'Editar Turma & Lista em Lote'
                      : 'Cadastrar Série, Turma e Lista de Alunos'}
                  </h2>
                  <p className="text-xs text-slate-400 mt-1">
                    Cole os nomes (1 por linha). O sistema ordena de A a Z e gera os códigos 001,
                    002...
                  </p>
                </div>
                {editingClassId && (
                  <button
                    type="button"
                    onClick={cancelEditClass}
                    className="text-xs font-semibold text-slate-300 hover:text-white underline cursor-pointer"
                  >
                    Cancelar edição
                  </button>
                )}
              </div>

              <form onSubmit={handleSaveClass} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                      Vincular à Escola
                    </label>
                    <select
                      value={effectiveClassSchoolId}
                      onChange={(e) => setClassSchoolId(e.target.value)}
                      required
                      className="w-full bg-slate-950 border border-slate-800 focus:border-cyan-500 rounded-xl px-3.5 py-2.5 text-sm font-medium text-white outline-none"
                    >
                      {state.schools.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                      Nome da Série / Turma
                    </label>
                    <input
                      type="text"
                      value={className}
                      onChange={(e) => setClassName(e.target.value)}
                      placeholder="Ex: 3º ANO - TURMA A"
                      required
                      className="w-full bg-slate-950 border border-slate-800 focus:border-cyan-500 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-white uppercase outline-none"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-semibold text-slate-300">
                      Lista de Alunos (1 por linha)
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setClassStudentsRaw(
                          [
                            'Ana Clara Souza',
                            'Bruno Henrique Lima',
                            'Carlos Eduardo Silva',
                            'Daniela Ferreira Costa',
                            'Eduardo Martins',
                            'Fernanda Oliveira',
                            'Gabriel Santos Rocha',
                            'Helena Beatriz Alves',
                            'Ismael Alves Bento',
                            'Julia Mendes Pereira',
                            'Lucas Gabriel Nogueira',
                            'Pyetra Ester',
                          ].join('\n')
                        )
                      }
                      className="text-xs font-semibold text-cyan-400 hover:underline cursor-pointer"
                    >
                      Inserir exemplo (12 alunos)
                    </button>
                  </div>
                  <textarea
                    rows={5}
                    value={classStudentsRaw}
                    onChange={(e) => setClassStudentsRaw(e.target.value)}
                    placeholder={'Ana Clara Souza\nCarlos Eduardo Lima\nMaria Beatriz Silva...'}
                    required
                    className="w-full bg-slate-950 border border-slate-800 focus:border-cyan-500 rounded-xl px-3.5 py-2.5 text-sm text-white outline-none"
                  />
                </div>

                <button
                  type="submit"
                  className="px-6 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold uppercase tracking-wide cursor-pointer"
                >
                  {editingClassId
                    ? 'Atualizar Turma e Números'
                    : 'Salvar Turma e Gerar Números (001...)'}
                </button>
              </form>

              <div className="pt-4 border-t border-slate-800 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <label className="flex items-center gap-2.5 text-xs font-bold text-slate-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={
                        state.classes.length > 0 &&
                        selectedClassIds.length === state.classes.length
                      }
                      onChange={toggleAllClasses}
                      className="accent-cyan-400 w-4 h-4 rounded cursor-pointer"
                    />
                    <span>Turmas Cadastradas ({state.classes.length}) — Selecionar todas</span>
                  </label>

                  {selectedClassIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => requestDeleteClasses(selectedClassIds)}
                      className="px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Apagar selecionadas ({selectedClassIds.length})
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {state.classes.map((c) => {
                    const sch = state.schools.find((s) => s.id === c.schoolId);
                    const isChecked = selectedClassIds.includes(c.id);
                    const isManaged = managedClassId === c.id;
                    return (
                      <div
                        key={c.id}
                        className={`p-4 rounded-xl border flex items-center justify-between gap-3 transition-colors ${
                          isChecked
                            ? 'bg-rose-500/10 border-rose-500/40'
                            : isManaged
                              ? 'bg-cyan-500/10 border-cyan-500/40'
                              : 'bg-slate-950/70 border-slate-800'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => toggleClassSelect(c.id)}
                            aria-label={`Selecionar turma ${c.name}`}
                            className="accent-rose-500 w-4 h-4 shrink-0 cursor-pointer"
                          />
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-white truncate">{c.name}</p>
                            <p className="text-xs text-slate-400 mt-0.5 tabular-nums truncate">
                              {sch?.name || ''} · {c.students.length} aluno(s) (001 a{' '}
                              {String(c.students.length).padStart(3, '0')})
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setManagedClassId(isManaged ? null : c.id);
                              setSelectedStudentCodes([]);
                              setEditingStudentCode(null);
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-xs font-semibold text-cyan-300 flex items-center gap-1 cursor-pointer"
                            title="Editar ou apagar alunos individualmente"
                          >
                            Alunos
                            {isManaged ? (
                              <ChevronUp className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => startEditClass(c)}
                            className="p-2 rounded-lg text-slate-400 hover:text-cyan-300 hover:bg-slate-900 cursor-pointer"
                            title="Editar turma"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => requestDeleteClasses([c.id])}
                            className="p-2 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-900 cursor-pointer"
                            title="Apagar turma"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* INDIVIDUAL STUDENTS MANAGER (EDIT + CHECKBOX DELETE) */}
            {managedClass && (
              <section className="bg-slate-900/70 border border-slate-800 rounded-2xl p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-4 pb-3 border-b border-slate-800">
                  <div>
                    <h3 className="text-base font-bold text-white">
                      Gerenciar Alunos · {managedClass.name}
                    </h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Adicione, edite o nome ou marque os checkboxes para excluir alunos com
                      renumeração automática.
                    </p>
                  </div>

                  <form onSubmit={handleAddSingleStudent} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={newSingleStudentName}
                      onChange={(e) => setNewSingleStudentName(e.target.value)}
                      placeholder="Nome do novo aluno..."
                      required
                      className="bg-slate-950 border border-slate-800 focus:border-cyan-500 rounded-xl px-3 py-2 text-xs font-semibold text-white uppercase outline-none w-52 sm:w-64"
                    />
                    <button
                      type="submit"
                      className="px-3.5 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Adicionar
                    </button>
                  </form>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <label className="flex items-center gap-2.5 text-xs font-bold text-slate-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={
                        managedClass.students.length > 0 &&
                        selectedStudentCodes.length === managedClass.students.length
                      }
                      onChange={toggleAllStudents}
                      className="accent-cyan-400 w-4 h-4 rounded cursor-pointer"
                    />
                    <span>
                      Alunos na turma ({managedClass.students.length}) — Selecionar todos
                    </span>
                  </label>

                  {selectedStudentCodes.length > 0 && (
                    <button
                      type="button"
                      onClick={() => requestDeleteStudents(selectedStudentCodes)}
                      className="px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Apagar alunos ({selectedStudentCodes.length})
                    </button>
                  )}
                </div>

                {managedClass.students.length === 0 ? (
                  <p className="text-xs text-slate-400 py-6 text-center">
                    Nenhum aluno cadastrado nesta turma.
                  </p>
                ) : (
                  <div className="flex flex-col gap-2 max-h-[420px] overflow-y-auto pr-1">
                    {managedClass.students.map((st) => {
                      const isEditing = editingStudentCode === st.code;
                      const isChecked = selectedStudentCodes.includes(st.code);
                      return (
                        <div
                          key={st.code}
                          className={`p-3 rounded-xl border flex items-center justify-between gap-2 transition-colors ${
                            isChecked
                              ? 'bg-rose-500/10 border-rose-500/40'
                              : 'bg-slate-950/75 border-slate-800'
                          }`}
                        >
                          {isEditing ? (
                            <div className="flex-1 flex items-center gap-1.5">
                              <input
                                type="text"
                                value={editingStudentName}
                                onChange={(e) => setEditingStudentName(e.target.value)}
                                className="flex-1 bg-slate-900 border border-cyan-500 rounded-lg px-2 py-1 text-xs font-bold text-white uppercase outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => handleSaveStudentEdit(st.code)}
                                className="p-1.5 rounded-lg bg-emerald-500/20 text-emerald-300 cursor-pointer"
                                title="Salvar"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingStudentCode(null)}
                                className="p-1.5 rounded-lg bg-slate-800 text-slate-400 cursor-pointer"
                                title="Cancelar"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <>
                              <div className="flex items-center gap-2.5 min-w-0">
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  onChange={() => toggleStudentSelect(st.code)}
                                  aria-label={`Selecionar aluno ${st.name}`}
                                  className="accent-rose-500 w-4 h-4 shrink-0 cursor-pointer"
                                />
                                <span className="px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/30 font-mono text-[11px] font-bold text-cyan-300 tabular-nums shrink-0">
                                  {st.code}
                                </span>
                                <span className="text-xs font-semibold text-slate-200 truncate">
                                  {st.name}
                                </span>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingStudentCode(st.code);
                                    setEditingStudentName(st.name);
                                  }}
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-cyan-300 hover:bg-slate-900 cursor-pointer"
                                  title="Editar aluno"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => requestDeleteStudents([st.code])}
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-900 cursor-pointer"
                                  title="Apagar aluno"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            )}
          </div>
        )}

        {/* TAB 3: PROFESSORES */}
        {activeTab === 'professores' && (
          <section className="bg-slate-900/70 border border-slate-800 rounded-2xl p-6 space-y-6">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-bold text-white flex items-center gap-2">
                  <UserPlus className="w-4 h-4 text-cyan-400" />
                  {editingProfId ? 'Editar Professor' : 'Cadastrar Professor e Senha de Acesso'}
                </h2>
                <p className="text-xs text-slate-400 mt-1">
                  Defina o nome do professor, a escola de atuação, suas turmas e a senha individual.
                </p>
              </div>
              {editingProfId && (
                <button
                  type="button"
                  onClick={cancelEditProfessor}
                  className="text-xs font-semibold text-slate-300 hover:text-white underline cursor-pointer"
                >
                  Cancelar edição
                </button>
              )}
            </div>

            <form onSubmit={handleSaveProfessor} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    Nome do Professor
                  </label>
                  <input
                    type="text"
                    value={profName}
                    onChange={(e) => setProfName(e.target.value)}
                    placeholder="Ex: PROF. THIAGO ROCHA"
                    required
                    className="w-full bg-slate-950 border border-slate-800 focus:border-cyan-500 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-white uppercase outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    Escola Principal
                  </label>
                  <select
                    value={effectiveProfSchoolId}
                    onChange={(e) => handleProfSchoolChange(e.target.value)}
                    required
                    className="w-full bg-slate-950 border border-slate-800 focus:border-cyan-500 rounded-xl px-3.5 py-2.5 text-sm font-medium text-white outline-none"
                  >
                    {state.schools.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    Senha do Professor
                  </label>
                  <input
                    type="text"
                    value={profPassword}
                    onChange={(e) => setProfPassword(e.target.value)}
                    placeholder="Ex: 1234"
                    required
                    className="w-full bg-slate-950 border border-slate-800 focus:border-cyan-500 rounded-xl px-3.5 py-2.5 text-sm font-mono text-white outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-2">
                  Turmas vinculadas a este professor:
                </label>
                {schoolClassesForProf.length === 0 ? (
                  <p className="text-xs text-amber-300">
                    Cadastre ao menos uma Série/Turma para esta escola antes de vincular professores.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                    {schoolClassesForProf.map((c) => {
                      const checked = profClassIds.includes(c.id);
                      return (
                        <label
                          key={c.id}
                          className={`flex items-center gap-2.5 p-3 rounded-xl border cursor-pointer transition-colors ${
                            checked
                              ? 'bg-cyan-500/10 border-cyan-500/40 text-white'
                              : 'bg-slate-950/70 border-slate-800 text-slate-300 hover:border-slate-700'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleProfClass(c.id)}
                            className="accent-cyan-400 w-4 h-4"
                          />
                          <span className="text-xs font-semibold truncate">{c.name}</span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>

              <button
                type="submit"
                className="px-6 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold uppercase tracking-wide cursor-pointer"
              >
                {editingProfId ? 'Salvar Alterações' : '+ Cadastrar Professor'}
              </button>
            </form>

            <div className="pt-4 border-t border-slate-800 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="flex items-center gap-2.5 text-xs font-bold text-slate-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={
                      state.professors.length > 0 &&
                      selectedProfIds.length === state.professors.length
                    }
                    onChange={toggleAllProfs}
                    className="accent-cyan-400 w-4 h-4 rounded cursor-pointer"
                  />
                  <span>
                    Professores Ativos ({state.professors.length}) — Selecionar todos
                  </span>
                </label>

                {selectedProfIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => requestDeleteProfs(selectedProfIds)}
                    className="px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Apagar selecionados ({selectedProfIds.length})
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {state.professors.map((p) => {
                  const sch = state.schools.find((s) => s.id === p.schoolId);
                  const turmasNames = state.classes
                    .filter((c) => c.schoolId === p.schoolId && p.classIds.includes(c.id))
                    .map((c) => c.name)
                    .join(', ');
                  const pwdVisible = Boolean(revealedPwdIds[p.id]);
                  const isChecked = selectedProfIds.includes(p.id);
                  return (
                    <div
                      key={p.id}
                      className={`p-4 rounded-xl border flex items-start justify-between gap-3 transition-colors ${
                        isChecked
                          ? 'bg-rose-500/10 border-rose-500/40'
                          : 'bg-slate-950/70 border-slate-800'
                      }`}
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleProfSelect(p.id)}
                          aria-label={`Selecionar professor ${p.name}`}
                          className="accent-rose-500 w-4 h-4 mt-0.5 shrink-0 cursor-pointer"
                        />
                        <div className="min-w-0 space-y-1">
                          <p className="text-sm font-bold text-white truncate">{p.name}</p>
                          <p className="text-xs text-slate-400 truncate">{sch?.name || ''}</p>
                          <p className="text-xs text-slate-400">
                            Turmas: {turmasNames || 'Nenhuma'}
                          </p>
                          <div className="flex items-center gap-2 text-xs text-slate-400 pt-0.5">
                            <span>Senha:</span>
                            <code className="font-mono text-cyan-300">
                              {pwdVisible ? p.password : '••••••'}
                            </code>
                            <button
                              type="button"
                              onClick={() =>
                                setRevealedPwdIds((prev) => ({
                                  ...prev,
                                  [p.id]: !prev[p.id],
                                }))
                              }
                              className="text-slate-500 hover:text-slate-200 cursor-pointer"
                            >
                              {pwdVisible ? (
                                <EyeOff className="w-3.5 h-3.5" />
                              ) : (
                                <Eye className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => startEditProfessor(p)}
                          className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-xs font-semibold text-slate-300 hover:text-cyan-300 flex items-center gap-1 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          Editar
                        </button>
                        <button
                          type="button"
                          onClick={() => requestDeleteProfs([p.id])}
                          className="p-2 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-900 cursor-pointer"
                          title="Apagar professor"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        )}
      </main>

      <ConfirmModal
        open={Boolean(confirmDelete)}
        title="Deseja excluir?"
        message={`Deseja excluir "${confirmDelete?.label || ''}"? Esta ação removerá os itens selecionados e seus vínculos.`}
        confirmLabel="Sim, excluir"
        cancelLabel="Cancelar"
        onConfirm={handleConfirmDelete}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
};
