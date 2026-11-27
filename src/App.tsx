import { useEffect, useState } from 'react';
import {
  AppDatabaseState,
  UserSession,
} from './types/competition';
import {
  createEmptyDatabaseState,
  subscribeToChampionship,
} from './services/firebaseDb';
import { TopBar, ActiveView } from './components/TopBar';
import { AuthPortalModal } from './components/AuthPortalModal';
import { LiveArena } from './components/LiveArena';
import { AdminPortal } from './components/AdminPortal';
import { TeacherPortal } from './components/TeacherPortal';
import { LeaderboardView } from './components/LeaderboardView';
import { RulesView } from './components/RulesView';

const SESSION_STORAGE_KEY = 'alhamza_championship_session';

function loadSavedSession(): UserSession {
  try {
    const raw = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return { role: 'guest' };
    const parsed = JSON.parse(raw) as UserSession;
    if (parsed && parsed.role) return parsed;
  } catch {
    // Ignore storage read errors
  }
  return { role: 'guest' };
}

export default function App() {
  const [dbState, setDbState] = useState<AppDatabaseState>(
    createEmptyDatabaseState
  );
  const [loading, setLoading] = useState(true);
  const [dbError, setDbError] = useState('');
  const [session, setSession] = useState<UserSession>(loadSavedSession);
  const [activeView, setActiveView] = useState<ActiveView>(() => {
    const saved = loadSavedSession();
    if (saved.role === 'admin') return 'admin';
    if (saved.role === 'teacher') return 'teacher';
    return 'arena';
  });
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authInitialTab, setAuthInitialTab] = useState<
    'admin' | 'teacher' | 'team'
  >('team');

  useEffect(() => {
    const unsubscribe = subscribeToChampionship(
      (nextState) => {
        setDbState(nextState);
        setLoading(false);
        setDbError('');
      },
      (err) => {
        setLoading(false);
        setDbError(
          `تعذر الاتصال بقاعدة بيانات Firebase (${err.message}). تأكد من تفعيل Realtime Database والسماح بالقراءة والكتابة في قواعد المشروع.`
        );
      }
    );

    return () => unsubscribe();
  }, []);

  useEffect(() => {
    const isDark = dbState.settings?.themeMode === 'dark';
    document.documentElement.classList.toggle('dark', isDark);
  }, [dbState.settings?.themeMode]);

  const handleLoginSuccess = (nextSession: UserSession) => {
    setSession(nextSession);
    try {
      window.sessionStorage.setItem(
        SESSION_STORAGE_KEY,
        JSON.stringify(nextSession)
      );
    } catch {
      // Ignore storage write errors
    }

    if (nextSession.role === 'admin') setActiveView('admin');
    else if (nextSession.role === 'teacher') setActiveView('teacher');
    else setActiveView('arena');
  };

  const handleLogout = () => {
    const guest: UserSession = { role: 'guest' };
    setSession(guest);
    try {
      window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
    } catch {
      // Ignore
    }
    setActiveView('arena');
  };

  const handleOpenAuth = (tab: 'admin' | 'teacher' | 'team' = 'team') => {
    setAuthInitialTab(tab);
    setAuthModalOpen(true);
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100 transition-colors duration-200">
      <TopBar
        activeView={activeView}
        onSelectView={setActiveView}
        session={session}
        dbState={dbState}
        onOpenAuth={() => handleOpenAuth('team')}
        onLogout={handleLogout}
      />

      {dbError && (
        <div className="mx-auto max-w-7xl w-full px-4 pt-4 sm:px-6">
          <div
            role="alert"
            className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/60 px-4 py-3 text-sm font-semibold text-rose-800 dark:text-rose-200"
          >
            {dbError}
          </div>
        </div>
      )}

      <main className="flex-1">
        {loading ? (
          <div className="mx-auto max-w-7xl px-4 py-16 text-center">
            <div className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-emerald-700 border-t-transparent" />
            <p className="mt-3 text-sm font-semibold text-slate-600 dark:text-slate-300">
              جاري الاتصال بساحة المسابقات المباشرة...
            </p>
          </div>
        ) : (
          <>
            {activeView === 'arena' && (
              <LiveArena
                dbState={dbState}
                session={session}
                onOpenAuth={handleOpenAuth}
                onGoToAdmin={() => setActiveView('admin')}
              />
            )}

            {activeView === 'admin' && session.role === 'admin' && (
              <AdminPortal
                dbState={dbState}
                onGoToLiveArena={() => setActiveView('arena')}
              />
            )}

            {activeView === 'teacher' && session.role === 'teacher' && (
              <TeacherPortal
                dbState={dbState}
                teacherId={session.teacherId}
              />
            )}

            {activeView === 'leaderboard' && (
              <LeaderboardView dbState={dbState} />
            )}

            {activeView === 'rules' && <RulesView />}
          </>
        )}
      </main>

      <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 py-4 px-4 sm:px-6 text-center text-xs text-slate-500 dark:text-slate-400">
        بطولة متوسطة الحمزة للبنين للمسابقات التعليمية · منصة المسابقات المدرسية المباشرة
      </footer>

      <AuthPortalModal
        isOpen={authModalOpen}
        initialTab={authInitialTab}
        dbState={dbState}
        onClose={() => setAuthModalOpen(false)}
        onLoginSuccess={handleLoginSuccess}
      />
    </div>
  );
}
