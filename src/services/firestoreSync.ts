import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { loadPersistedState } from '../data/defaultState';
import {
  Exam,
  ExamResult,
  ObjectiveOption,
  Professor,
  School,
  StudentClass,
} from '../types/omr';
import { OperationType, db, handleFirestoreError } from '../firebase';

export const WORKSPACE_ID = 'prova_flash_principal';

export interface WorkspaceSnapshot {
  schools: School[];
  classes: StudentClass[];
  professors: Professor[];
  exams: Exam[];
  results: ExamResult[];
}

export function sanitizeId(raw: string, fallback = 'doc'): string {
  const cleaned = (raw || '').trim().replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 120);
  return cleaned.length > 0 ? cleaned : fallback;
}

export function getResultDocId(r: ExamResult): string {
  return sanitizeId(`${r.examId}_${r.classId}_${r.studentCode}`, 'res');
}

function normalizeSchool(s: School): School {
  return {
    id: sanitizeId(s.id, 'esc'),
    name: (s.name || 'ESCOLA').trim().slice(0, 120) || 'ESCOLA',
  };
}

function normalizeClass(c: StudentClass): StudentClass {
  return {
    id: sanitizeId(c.id, 'tur'),
    schoolId: sanitizeId(c.schoolId, 'esc'),
    name: (c.name || 'TURMA').trim().slice(0, 100) || 'TURMA',
    students: (c.students || []).slice(0, 100).map((st, idx) => ({
      code: (st.code || String(idx + 1).padStart(3, '0')).trim().slice(0, 10) || '001',
      name: (st.name || 'ALUNO').trim().slice(0, 120) || 'ALUNO',
    })),
  };
}

function normalizeProfessor(p: Professor): Professor {
  return {
    id: sanitizeId(p.id, 'prof'),
    schoolId: sanitizeId(p.schoolId, 'esc'),
    name: (p.name || 'PROFESSOR').trim().slice(0, 120) || 'PROFESSOR',
    classIds: (p.classIds || []).slice(0, 50).map((cid) => sanitizeId(cid, 'tur')),
    password: (p.password || '123').trim().slice(0, 64) || '123',
  };
}

function normalizeExam(ex: Exam): Exam {
  const qs = (ex.questions || []).slice(0, 40).map((q, idx) => ({
    number: Number.isInteger(q.number) && q.number >= 1 && q.number <= 40 ? q.number : idx + 1,
    type: q.type === 'open' ? ('open' as const) : ('objective' as const),
    answer: (q.answer || (q.type === 'open' ? '' : 'A')).slice(0, 64),
  }));
  if (qs.length === 0) {
    qs.push({ number: 1, type: 'objective', answer: 'A' });
  }
  return {
    id: sanitizeId(ex.id, 'PRV'),
    schoolId: sanitizeId(ex.schoolId || 'esc-1', 'esc'),
    professorId: sanitizeId(ex.professorId || 'prof-1', 'prof'),
    classId: sanitizeId(ex.classId || 'tur-1', 'tur'),
    title: (ex.title || 'AVALIAÇÃO').trim().slice(0, 120) || 'AVALIAÇÃO',
    subject: (ex.subject || 'Geral').trim().slice(0, 80) || 'Geral',
    totalScore: Math.max(1, Math.min(100, Number(ex.totalScore) || 10)),
    questions: qs,
  };
}

function sanitizeAnswersMap(
  raw?: Record<number, ObjectiveOption | number | null>
): Record<string, ObjectiveOption | number | null> {
  const out: Record<string, ObjectiveOption | number | null> = {};
  if (!raw) return out;
  Object.entries(raw)
    .slice(0, 40)
    .forEach(([k, v]) => {
      if (v === undefined) out[String(k)] = null;
      else out[String(k)] = v;
    });
  return out;
}

function normalizeResult(r: ExamResult): ExamResult {
  return {
    schoolId: sanitizeId(r.schoolId || 'esc-1', 'esc'),
    professorId: sanitizeId(r.professorId || 'prof-1', 'prof'),
    classId: sanitizeId(r.classId || 'tur-1', 'tur'),
    examId: sanitizeId(r.examId || 'PRV-1', 'PRV'),
    examTitle: (r.examTitle || 'AVALIAÇÃO').trim().slice(0, 120) || 'AVALIAÇÃO',
    studentCode: (r.studentCode || '001').trim().slice(0, 10) || '001',
    studentName: (r.studentName || 'ESTUDANTE').trim().slice(0, 120) || 'ESTUDANTE',
    hits: Math.max(0, Math.min(40, Number(r.hits) || 0)),
    score: Math.max(0, Math.min(100, Number(r.score) || 0)),
    answers: sanitizeAnswersMap(r.answers) as unknown as Record<
      number,
      ObjectiveOption | number | null
    >,
  };
}

function stableJson(val: unknown): string {
  return JSON.stringify(val);
}

function wsCol(name: 'schools' | 'classes' | 'professors' | 'exams' | 'results') {
  return collection(db, 'workspaces', WORKSPACE_ID, name);
}

function wsDoc(name: 'schools' | 'classes' | 'professors' | 'exams' | 'results', id: string) {
  return doc(db, 'workspaces', WORKSPACE_ID, name, id);
}

/**
 * Ensures the shared institutional workspace exists and registers the current session member.
 * Migrates any pre-existing localStorage data once if the workspace has no schools yet.
 */
export async function ensureWorkspaceInitialized(uid: string): Promise<void> {
  const workspaceRef = doc(db, 'workspaces', WORKSPACE_ID);
  let workspaceSnap;
  try {
    workspaceSnap = await getDoc(workspaceRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `workspaces/${WORKSPACE_ID}`);
  }

  if (!workspaceSnap.exists()) {
    try {
      await setDoc(workspaceRef, {
        id: WORKSPACE_ID,
        name: 'PROVA FLASH',
        seeded: true,
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `workspaces/${WORKSPACE_ID}`);
    }
  }

  const memberRef = doc(db, 'workspaces', WORKSPACE_ID, 'members', uid);
  let memberSnap;
  try {
    memberSnap = await getDoc(memberRef);
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.GET,
      `workspaces/${WORKSPACE_ID}/members/${uid}`
    );
  }

  if (!memberSnap.exists()) {
    try {
      await setDoc(memberRef, {
        uid,
        workspaceId: WORKSPACE_ID,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.CREATE,
        `workspaces/${WORKSPACE_ID}/members/${uid}`
      );
    }
  }

  let existingSchoolsCount = 0;
  try {
    const q = query(
      wsCol('schools'),
      where('workspaceId', '==', WORKSPACE_ID),
      limit(1)
    );
    const snap = await getDocs(q);
    existingSchoolsCount = snap.size;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `workspaces/${WORKSPACE_ID}/schools`);
  }

  if (existingSchoolsCount === 0) {
    const local = loadPersistedState();
    const initialExams =
      local.savedExams.length > 0 ? local.savedExams : [local.exam];

    const schools = local.schools.map(normalizeSchool);
    const schoolIds = new Set(schools.map((s) => s.id));
    const fallbackSchoolId = schools[0]?.id || 'esc-1';

    const classes = local.classes.map((c) => {
      const nc = normalizeClass(c);
      if (!schoolIds.has(nc.schoolId)) nc.schoolId = fallbackSchoolId;
      return nc;
    });
    const classIds = new Set(classes.map((c) => c.id));
    const fallbackClassId = classes[0]?.id || '';

    const professors = local.professors.map((p) => {
      const np = normalizeProfessor(p);
      if (!schoolIds.has(np.schoolId)) np.schoolId = fallbackSchoolId;
      return np;
    });

    const exams = initialExams
      .map((ex) => {
        const nex = normalizeExam(ex);
        if (!schoolIds.has(nex.schoolId)) nex.schoolId = fallbackSchoolId;
        if (!classIds.has(nex.classId) && fallbackClassId) {
          nex.classId = fallbackClassId;
        }
        return nex;
      })
      .filter((ex) => schoolIds.has(ex.schoolId) && classIds.has(ex.classId));
    const examIds = new Set(exams.map((e) => e.id));

    const results = local.results
      .map(normalizeResult)
      .filter((r) => examIds.has(r.examId));

    if (schools.length > 0) {
      try {
        const batchSchools = writeBatch(db);
        schools.forEach((s) => {
          batchSchools.set(wsDoc('schools', s.id), {
            ...s,
            workspaceId: WORKSPACE_ID,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        });
        await batchSchools.commit();
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.CREATE,
          `workspaces/${WORKSPACE_ID}/schools`
        );
      }
    }

    if (classes.length > 0 || professors.length > 0) {
      try {
        const batchCP = writeBatch(db);
        classes.forEach((c) => {
          batchCP.set(wsDoc('classes', c.id), {
            ...c,
            workspaceId: WORKSPACE_ID,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        });
        professors.forEach((p) => {
          batchCP.set(wsDoc('professors', p.id), {
            ...p,
            workspaceId: WORKSPACE_ID,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        });
        await batchCP.commit();
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.CREATE,
          `workspaces/${WORKSPACE_ID}/classes_professors`
        );
      }
    }

    if (exams.length > 0) {
      try {
        const batchExams = writeBatch(db);
        exams.forEach((ex) => {
          batchExams.set(wsDoc('exams', ex.id), {
            ...ex,
            workspaceId: WORKSPACE_ID,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        });
        await batchExams.commit();
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.CREATE,
          `workspaces/${WORKSPACE_ID}/exams`
        );
      }
    }

    if (results.length > 0) {
      try {
        const batchResults = writeBatch(db);
        results.forEach((r) => {
          const id = getResultDocId(r);
          batchResults.set(wsDoc('results', id), {
            ...r,
            id,
            workspaceId: WORKSPACE_ID,
            answers: sanitizeAnswersMap(r.answers),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        });
        await batchResults.commit();
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.CREATE,
          `workspaces/${WORKSPACE_ID}/results`
        );
      }
    }
  }
}

/**
 * Subscribes to the shared institutional Firestore subcollections.
 */
export function subscribeWorkspace(
  onSnapshotData: (snapshot: WorkspaceSnapshot) => void,
  onListenerError: (err: Error) => void
): () => void {
  const current: WorkspaceSnapshot = {
    schools: [],
    classes: [],
    professors: [],
    exams: [],
    results: [],
  };
  const ready = {
    schools: false,
    classes: false,
    professors: false,
    exams: false,
    results: false,
  };

  const emitIfReady = () => {
    if (
      ready.schools &&
      ready.classes &&
      ready.professors &&
      ready.exams &&
      ready.results
    ) {
      onSnapshotData({
        schools: [...current.schools],
        classes: [...current.classes],
        professors: [...current.professors],
        exams: [...current.exams],
        results: [...current.results],
      });
    }
  };

  const handleErr = (err: unknown, path: string) => {
    try {
      handleFirestoreError(err, OperationType.LIST, path);
    } catch (wrapped) {
      onListenerError(
        wrapped instanceof Error ? wrapped : new Error(String(wrapped))
      );
    }
  };

  const unsubSchools = onSnapshot(
    query(wsCol('schools'), where('workspaceId', '==', WORKSPACE_ID), limit(100)),
    (snap) => {
      current.schools = snap.docs
        .map((d) => {
          const data = d.data();
          return { id: String(data.id || d.id), name: String(data.name || '') };
        })
        .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
      ready.schools = true;
      emitIfReady();
    },
    (err) => handleErr(err, `workspaces/${WORKSPACE_ID}/schools`)
  );

  const unsubClasses = onSnapshot(
    query(wsCol('classes'), where('workspaceId', '==', WORKSPACE_ID), limit(100)),
    (snap) => {
      current.classes = snap.docs
        .map((d) => {
          const data = d.data();
          return {
            id: String(data.id || d.id),
            schoolId: String(data.schoolId || ''),
            name: String(data.name || ''),
            students: Array.isArray(data.students) ? data.students : [],
          };
        })
        .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
      ready.classes = true;
      emitIfReady();
    },
    (err) => handleErr(err, `workspaces/${WORKSPACE_ID}/classes`)
  );

  const unsubProfessors = onSnapshot(
    query(wsCol('professors'), where('workspaceId', '==', WORKSPACE_ID), limit(100)),
    (snap) => {
      current.professors = snap.docs
        .map((d) => {
          const data = d.data();
          return {
            id: String(data.id || d.id),
            schoolId: String(data.schoolId || ''),
            name: String(data.name || ''),
            classIds: Array.isArray(data.classIds) ? data.classIds : [],
            password: String(data.password || ''),
          };
        })
        .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
      ready.professors = true;
      emitIfReady();
    },
    (err) => handleErr(err, `workspaces/${WORKSPACE_ID}/professors`)
  );

  const unsubExams = onSnapshot(
    query(wsCol('exams'), where('workspaceId', '==', WORKSPACE_ID), limit(100)),
    (snap) => {
      current.exams = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: String(data.id || d.id),
          schoolId: String(data.schoolId || ''),
          professorId: String(data.professorId || ''),
          classId: String(data.classId || ''),
          title: String(data.title || ''),
          subject: String(data.subject || ''),
          totalScore: Number(data.totalScore || 10),
          questions: Array.isArray(data.questions) ? data.questions : [],
        };
      });
      ready.exams = true;
      emitIfReady();
    },
    (err) => handleErr(err, `workspaces/${WORKSPACE_ID}/exams`)
  );

  const unsubResults = onSnapshot(
    query(wsCol('results'), where('workspaceId', '==', WORKSPACE_ID), limit(300)),
    (snap) => {
      current.results = snap.docs.map((d) => {
        const data = d.data();
        return {
          schoolId: String(data.schoolId || ''),
          professorId: String(data.professorId || ''),
          classId: String(data.classId || ''),
          examId: String(data.examId || ''),
          examTitle: String(data.examTitle || ''),
          studentCode: String(data.studentCode || ''),
          studentName: String(data.studentName || ''),
          hits: Number(data.hits || 0),
          score: Number(data.score || 0),
          answers: (data.answers || {}) as Record<
            number,
            ObjectiveOption | number | null
          >,
        };
      });
      ready.results = true;
      emitIfReady();
    },
    (err) => handleErr(err, `workspaces/${WORKSPACE_ID}/results`)
  );

  return () => {
    unsubSchools();
    unsubClasses();
    unsubProfessors();
    unsubExams();
    unsubResults();
  };
}

/**
 * Syncs only changed, added, or deleted documents between baseline and next workspace snapshots.
 */
export async function syncWorkspaceDiff(
  prev: WorkspaceSnapshot,
  next: WorkspaceSnapshot
): Promise<void> {
  const prevSchools = new Map(prev.schools.map((s) => [s.id, normalizeSchool(s)]));
  const nextSchools = new Map(next.schools.map((s) => [s.id, normalizeSchool(s)]));

  const prevClasses = new Map(prev.classes.map((c) => [c.id, normalizeClass(c)]));
  const nextClasses = new Map(
    next.classes
      .map((c) => normalizeClass(c))
      .filter((c) => nextSchools.has(c.schoolId))
      .map((c) => [c.id, c])
  );

  const prevProfs = new Map(prev.professors.map((p) => [p.id, normalizeProfessor(p)]));
  const nextProfs = new Map(
    next.professors
      .map((p) => normalizeProfessor(p))
      .filter((p) => nextSchools.has(p.schoolId))
      .map((p) => [p.id, p])
  );

  const prevExams = new Map(prev.exams.map((e) => [e.id, normalizeExam(e)]));
  const nextExams = new Map(
    next.exams
      .map((e) => normalizeExam(e))
      .filter((e) => nextSchools.has(e.schoolId) && nextClasses.has(e.classId))
      .map((e) => [e.id, e])
  );

  const prevResults = new Map(
    prev.results.map((r) => [getResultDocId(r), normalizeResult(r)])
  );
  const nextResults = new Map(
    next.results
      .map((r) => normalizeResult(r))
      .filter((r) => nextExams.has(r.examId))
      .map((r) => [getResultDocId(r), r])
  );

  // 1. Deletes (children first)
  for (const id of prevResults.keys()) {
    if (!nextResults.has(id)) {
      try {
        await deleteDoc(wsDoc('results', id));
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.DELETE,
          `workspaces/${WORKSPACE_ID}/results/${id}`
        );
      }
    }
  }
  for (const id of prevExams.keys()) {
    if (!nextExams.has(id)) {
      try {
        await deleteDoc(wsDoc('exams', id));
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.DELETE,
          `workspaces/${WORKSPACE_ID}/exams/${id}`
        );
      }
    }
  }
  for (const id of prevProfs.keys()) {
    if (!nextProfs.has(id)) {
      try {
        await deleteDoc(wsDoc('professors', id));
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.DELETE,
          `workspaces/${WORKSPACE_ID}/professors/${id}`
        );
      }
    }
  }
  for (const id of prevClasses.keys()) {
    if (!nextClasses.has(id)) {
      try {
        await deleteDoc(wsDoc('classes', id));
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.DELETE,
          `workspaces/${WORKSPACE_ID}/classes/${id}`
        );
      }
    }
  }
  for (const id of prevSchools.keys()) {
    if (!nextSchools.has(id)) {
      try {
        await deleteDoc(wsDoc('schools', id));
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.DELETE,
          `workspaces/${WORKSPACE_ID}/schools/${id}`
        );
      }
    }
  }

  // 2. Creates & Updates (parents first)
  for (const [id, s] of nextSchools.entries()) {
    const old = prevSchools.get(id);
    if (!old) {
      try {
        await setDoc(wsDoc('schools', id), {
          ...s,
          workspaceId: WORKSPACE_ID,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.CREATE,
          `workspaces/${WORKSPACE_ID}/schools/${id}`
        );
      }
    } else if (stableJson(old) !== stableJson(s)) {
      try {
        await updateDoc(wsDoc('schools', id), {
          name: s.name,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.UPDATE,
          `workspaces/${WORKSPACE_ID}/schools/${id}`
        );
      }
    }
  }

  for (const [id, c] of nextClasses.entries()) {
    const old = prevClasses.get(id);
    if (!old) {
      try {
        await setDoc(wsDoc('classes', id), {
          ...c,
          workspaceId: WORKSPACE_ID,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.CREATE,
          `workspaces/${WORKSPACE_ID}/classes/${id}`
        );
      }
    } else if (stableJson(old) !== stableJson(c)) {
      try {
        await updateDoc(wsDoc('classes', id), {
          schoolId: c.schoolId,
          name: c.name,
          students: c.students,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.UPDATE,
          `workspaces/${WORKSPACE_ID}/classes/${id}`
        );
      }
    }
  }

  for (const [id, p] of nextProfs.entries()) {
    const old = prevProfs.get(id);
    if (!old) {
      try {
        await setDoc(wsDoc('professors', id), {
          ...p,
          workspaceId: WORKSPACE_ID,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.CREATE,
          `workspaces/${WORKSPACE_ID}/professors/${id}`
        );
      }
    } else if (stableJson(old) !== stableJson(p)) {
      try {
        await updateDoc(wsDoc('professors', id), {
          schoolId: p.schoolId,
          name: p.name,
          classIds: p.classIds,
          password: p.password,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.UPDATE,
          `workspaces/${WORKSPACE_ID}/professors/${id}`
        );
      }
    }
  }

  for (const [id, ex] of nextExams.entries()) {
    const old = prevExams.get(id);
    if (!old) {
      try {
        await setDoc(wsDoc('exams', id), {
          ...ex,
          workspaceId: WORKSPACE_ID,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.CREATE,
          `workspaces/${WORKSPACE_ID}/exams/${id}`
        );
      }
    } else if (stableJson(old) !== stableJson(ex)) {
      try {
        await updateDoc(wsDoc('exams', id), {
          title: ex.title,
          subject: ex.subject,
          totalScore: ex.totalScore,
          questions: ex.questions,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.UPDATE,
          `workspaces/${WORKSPACE_ID}/exams/${id}`
        );
      }
    }
  }

  for (const [id, r] of nextResults.entries()) {
    const old = prevResults.get(id);
    if (!old) {
      try {
        await setDoc(wsDoc('results', id), {
          ...r,
          id,
          workspaceId: WORKSPACE_ID,
          answers: sanitizeAnswersMap(r.answers),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.CREATE,
          `workspaces/${WORKSPACE_ID}/results/${id}`
        );
      }
    } else if (stableJson(old) !== stableJson(r)) {
      try {
        await updateDoc(wsDoc('results', id), {
          examTitle: r.examTitle,
          studentName: r.studentName,
          hits: r.hits,
          score: r.score,
          answers: sanitizeAnswersMap(r.answers),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.UPDATE,
          `workspaces/${WORKSPACE_ID}/results/${id}`
        );
      }
    }
  }
}
