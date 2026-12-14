import { User, onAuthStateChanged } from 'firebase/auth';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AdminPanel } from './components/AdminPanel';
import { CloudSyncStatus, EntryScreen } from './components/EntryScreen';
import { ProfessorWorkspace } from './components/ProfessorWorkspace';
import { ToastContainer } from './components/ToastContainer';
import {
  generateId,
  loadPersistedState,
  savePersistedState,
} from './data/defaultState';
import { auth, signInSilentlyAnonymously } from './firebase';
import {
  WorkspaceSnapshot,
  ensureWorkspaceInitialized,
  subscribeWorkspace,
  syncWorkspaceDiff,
} from './services/firestoreSync';
import { PersistedState, ToastMessage } from './types/omr';

type ScreenView = 'entry' | 'admin' | 'professor';

function toWorkspaceSnapshot(s: PersistedState): WorkspaceSnapshot {
  return {
    schools: s.schools,
    classes: s.classes,
    professors: s.professors,
    exams: s.savedExams.length > 0 ? s.savedExams : [s.exam],
    results: s.results,
  };
}

export default function App() {
  const [state, setState] = useState<PersistedState>(() => loadPersistedState());
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [view, setView] = useState<ScreenView>(() => {
    const initial = loadPersistedState();
    if (initial.session.role === 'professor') {
      const sch = initial.schools.find((s) => s.id === initial.session.schoolId);
      const prof = initial.professors.find((p) => p.id === initial.session.professorId);
      const cls = initial.classes.find((c) => c.id === initial.session.classId);
      if (sch && prof && cls) return 'professor';
    }
    return 'entry';
  });

  const [cloudStatus, setCloudStatus] = useState<CloudSyncStatus>('connecting');
  const [asyncError, setAsyncError] = useState<Error | null>(null);

  const latestStateRef = useRef<PersistedState>(state);
  latestStateRef.current = state;

  const lastRemoteRef = useRef<WorkspaceSnapshot | null>(null);
  const hasPendingLocalRef = useRef<boolean>(false);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const syncChainRef = useRef<Promise<void>>(Promise.resolve());
  const userRef = useRef<User | null>(null);

  useEffect(() => {
    savePersistedState(state);
  }, [state]);

  const notify = useCallback(
    (message: string, type: ToastMessage['type'] = 'info') => {
      const id = generateId('toast');
      setToasts((prev) => [...prev, { id, message, type }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3400);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const connectAnonymousFirebase = useCallback(async () => {
    setCloudStatus('connecting');
    const result = await signInSilentlyAnonymously();
    if (result.user) {
      return true;
    }
    if (result.anonymousDisabled) {
      setCloudStatus('needs_anonymous_provider');
    } else {
      setCloudStatus('offline');
    }
    return false;
  }, []);

  // Silent background Firebase Anonymous Auth + shared workspace listener
  useEffect(() => {
    let unsubFirestore: (() => void) | null = null;
    let cancelled = false;

    const unsubAuth = onAuthStateChanged(auth, async (user) => {
      if (unsubFirestore) {
        unsubFirestore();
        unsubFirestore = null;
      }
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      hasPendingLocalRef.current = false;
      lastRemoteRef.current = null;
      userRef.current = user;

      if (!user) {
        await connectAnonymousFirebase();
        return;
      }

      setCloudStatus('connecting');
      try {
        await ensureWorkspaceInitialized(user.uid);
        if (cancelled) return;

        unsubFirestore = subscribeWorkspace(
          (remote) => {
            if (cancelled) return;
            lastRemoteRef.current = remote;
            setCloudStatus('connected');

            if (hasPendingLocalRef.current) return;

            setState((prev) => {
              const nextExams = remote.exams.length > 0 ? remote.exams : prev.savedExams;
              const matchedActive =
                nextExams.find((ex) => ex.id === prev.exam.id) ||
                nextExams[0] ||
                prev.exam;

              return {
                ...prev,
                schools: remote.schools.length > 0 ? remote.schools : prev.schools,
                classes: remote.classes,
                professors:
                  remote.professors.length > 0 ? remote.professors : prev.professors,
                savedExams: nextExams,
                exam: matchedActive,
                results: remote.results,
              };
            });
          },
          (err) => {
            if (!cancelled) setAsyncError(err);
          }
        );
      } catch (err) {
        if (!cancelled) {
          setAsyncError(err instanceof Error ? err : new Error(String(err)));
        }
      }
    });

    return () => {
      cancelled = true;
      unsubAuth();
      if (unsubFirestore) unsubFirestore();
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    };
  }, [connectAnonymousFirebase]);

  const scheduleCloudSync = useCallback(() => {
    const activeUser = userRef.current;
    if (!activeUser || !lastRemoteRef.current) return;

    hasPendingLocalRef.current = true;
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

    debounceTimerRef.current = setTimeout(() => {
      debounceTimerRef.current = null;
      const baseline = lastRemoteRef.current;
      if (!userRef.current || !baseline) {
        hasPendingLocalRef.current = false;
        return;
      }
      const nextSnap = toWorkspaceSnapshot(latestStateRef.current);
      syncChainRef.current = syncChainRef.current
        .then(async () => {
          await syncWorkspaceDiff(baseline, nextSnap);
          lastRemoteRef.current = nextSnap;
        })
        .catch((err) => {
          setAsyncError(err instanceof Error ? err : new Error(String(err)));
        })
        .finally(() => {
          if (!debounceTimerRef.current) {
            hasPendingLocalRef.current = false;
          }
        });
    }, 1000);
  }, []);

  const updateState = useCallback(
    (updater: (prev: PersistedState) => PersistedState) => {
      setState((prev) => {
        const next = updater(prev);
        latestStateRef.current = next;
        return next;
      });
      scheduleCloudSync();
    },
    [scheduleCloudSync]
  );

  const handleRetryCloud = async () => {
    const ok = await connectAnonymousFirebase();
    if (ok) {
      notify('Conexão com Firebase estabelecida.', 'success');
    } else {
      notify(
        'Login Anônimo ainda desativado no Firebase Console (Authentication > Sign-in method).',
        'warning'
      );
    }
  };

  const handleProfessorLogin = (
    schoolId: string,
    professorId: string,
    classId: string
  ) => {
    updateState((prev) => {
      const scoped = prev.savedExams.filter(
        (ex) =>
          (ex.schoolId || 'esc-1') === schoolId &&
          (ex.professorId || 'prof-1') === professorId &&
          (ex.classId || 'tur-1') === classId
      );
      let nextExam = scoped[0];
      let nextSaved = prev.savedExams;
      if (!nextExam) {
        nextExam = {
          ...prev.exam,
          id: prev.savedExams.length === 0 ? prev.exam.id : generateId('PRV'),
          schoolId,
          professorId,
          classId,
        };
        nextSaved = [nextExam, ...prev.savedExams];
      }
      return {
        ...prev,
        session: {
          role: 'professor',
          schoolId,
          professorId,
          classId,
        },
        exam: nextExam,
        savedExams: nextSaved,
      };
    });
    const prof = state.professors.find((p) => p.id === professorId);
    if (prof) notify(`Bem-vindo, ${prof.name}.`, 'success');
    setView('professor');
  };

  const handleProfessorLogout = () => {
    setState((prev) => ({
      ...prev,
      session: { ...prev.session, role: null },
    }));
    setView('entry');
  };

  if (asyncError) {
    throw asyncError;
  }

  const activeSchool = state.schools.find((s) => s.id === state.session.schoolId);
  const activeProf = state.professors.find((p) => p.id === state.session.professorId);
  const activeClass = state.classes.find((c) => c.id === state.session.classId);

  return (
    <>
      {view === 'entry' && (
        <EntryScreen
          cloudStatus={cloudStatus}
          onRetryCloud={handleRetryCloud}
          schools={state.schools}
          professors={state.professors}
          classes={state.classes}
          initialSchoolId={state.session.schoolId}
          initialProfessorId={state.session.professorId}
          onProfessorLogin={handleProfessorLogin}
          onAdminLogin={() => {
            notify('Acesso administrativo liberado.', 'success');
            setView('admin');
          }}
          onNotify={notify}
        />
      )}

      {view === 'admin' && (
        <AdminPanel
          state={state}
          onUpdateState={updateState}
          onExit={() => setView('entry')}
          onNotify={notify}
        />
      )}

      {view === 'professor' && activeSchool && activeProf && activeClass && (
        <ProfessorWorkspace
          state={state}
          school={activeSchool}
          professor={activeProf}
          studentClass={activeClass}
          onUpdateState={updateState}
          onLogout={handleProfessorLogout}
          onNotify={notify}
        />
      )}

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </>
  );
}
