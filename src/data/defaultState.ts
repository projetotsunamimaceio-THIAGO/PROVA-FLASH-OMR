import { PersistedState } from '../types/omr';

export const STORAGE_KEY = 'prova_flash_omr_v5';
export const LEGACY_STORAGE_KEY = 'prova_flash_omr_v4';
export const ADMIN_PASSWORD = 'maumaurocha100529';

export function generateId(prefix = 'id'): string {
  return `${prefix}-${Math.random().toString(36).substring(2, 7).toUpperCase()}`;
}

export function createDefaultState(): PersistedState {
  return {
    schools: [{ id: 'esc-1', name: 'ESCOLA MUNICIPAL MODELO' }],
    classes: [
      {
        id: 'tur-1',
        schoolId: 'esc-1',
        name: '3º ANO - TURMA A',
        students: [
          { code: '001', name: 'ANA SOFIA VALDEVINO' },
          { code: '002', name: 'CARLOS EDUARDO SILVA' },
          { code: '003', name: 'ISMAEL ALVES BENTO' },
          { code: '004', name: 'MARCUS MOTA' },
          { code: '005', name: 'PYETRA ESTER' },
        ],
      },
    ],
    professors: [
      {
        id: 'prof-1',
        name: 'PROF. THIAGO ROCHA',
        schoolId: 'esc-1',
        classIds: ['tur-1'],
        password: '123',
      },
    ],
    session: {
      role: null,
      schoolId: 'esc-1',
      professorId: 'prof-1',
      classId: 'tur-1',
    },
    exam: {
      id: 'PRV-N2UWB',
      schoolId: 'esc-1',
      professorId: 'prof-1',
      classId: 'tur-1',
      title: 'AVALIAÇÃO DIAGNÓSTICA',
      subject: 'Matemática / Geral',
      totalScore: 10,
      questions: Array.from({ length: 10 }, (_, idx) => ({
        number: idx + 1,
        type: 'objective',
        answer: 'A',
      })),
    },
    savedExams: [],
    results: [],
  };
}

export function loadPersistedState(): PersistedState {
  const fallback = createDefaultState();
  try {
    const raw =
      localStorage.getItem(STORAGE_KEY) ||
      localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<PersistedState>;
    return {
      ...fallback,
      ...parsed,
      schools: Array.isArray(parsed.schools) && parsed.schools.length > 0 ? parsed.schools : fallback.schools,
      classes: Array.isArray(parsed.classes) ? parsed.classes : fallback.classes,
      professors: Array.isArray(parsed.professors) && parsed.professors.length > 0 ? parsed.professors : fallback.professors,
      savedExams: Array.isArray(parsed.savedExams) ? parsed.savedExams : [],
      results: Array.isArray(parsed.results) ? parsed.results : [],
    };
  } catch {
    return fallback;
  }
}

export function savePersistedState(state: PersistedState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors gracefully
  }
}
