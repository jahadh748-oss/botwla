import React from 'react';
import { AppDatabaseState, UserSession } from '../types/competition';
import { soundEngine } from '../services/soundEngine';
import championshipEmblem from '../assets/images/championship_emblem_1795799570955.jpg';

export type ActiveView = 'arena' | 'admin' | 'teacher' | 'leaderboard' | 'rules';

interface TopBarProps {
  activeView: ActiveView;
  onSelectView: (view: ActiveView) => void;
  session: UserSession;
  dbState: AppDatabaseState;
  onOpenAuth: () => void;
  onLogout: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeView,
  onSelectView,
  session,
  dbState,
  onOpenAuth,
  onLogout,
}) => {
  const handleNav = (view: ActiveView) => {
    soundEngine.playClick();
    onSelectView(view);
  };

  const sessionLabel = (() => {
    if (session.role === 'admin') return 'المدير';
    if (session.role === 'teacher') {
      return dbState.teachers[session.teacherId]?.name || 'المدرس';
    }
    if (session.role === 'team') {
      return dbState.teams[session.teamId]?.name || 'المتنافس';
    }
    return '';
  })();

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:gap-8">
        {/* Zone 1: Single-line Brand Title */}
        <button
          type="button"
          onClick={() => handleNav('arena')}
          className="flex items-center gap-3 text-right whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-emerald-700 rounded-lg cursor-pointer"
        >
          <img
            src={championshipEmblem}
            alt="شعار بطولة متوسطة الحمزة للبنين"
            referrerPolicy="no-referrer"
            className="h-9 w-9 rounded-lg object-cover border border-slate-200 dark:border-slate-700 bg-slate-900 shrink-0"
          />
          <span className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-slate-50 tracking-tight whitespace-nowrap shrink-0">
            بطولة متوسطة الحمزة للمسابقات
          </span>
        </button>

        {/* Zone 2: Clean Single-Line Nav Links */}
        <nav
          aria-label="التنقل الرئيسي"
          className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300"
        >
          <button
            type="button"
            onClick={() => handleNav('arena')}
            className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
              activeView === 'arena'
                ? 'border-emerald-700 dark:border-emerald-400 text-emerald-800 dark:text-emerald-300 font-semibold'
                : 'border-transparent hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            ساحة اللعب المباشر
          </button>

          {session.role === 'admin' && (
            <button
              type="button"
              onClick={() => handleNav('admin')}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                activeView === 'admin'
                  ? 'border-emerald-700 dark:border-emerald-400 text-emerald-800 dark:text-emerald-300 font-semibold'
                  : 'border-transparent hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              لوحة المدير
            </button>
          )}

          {session.role === 'teacher' && (
            <button
              type="button"
              onClick={() => handleNav('teacher')}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                activeView === 'teacher'
                  ? 'border-emerald-700 dark:border-emerald-400 text-emerald-800 dark:text-emerald-300 font-semibold'
                  : 'border-transparent hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              بوابة المدرس
            </button>
          )}

          <button
            type="button"
            onClick={() => handleNav('leaderboard')}
            className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
              activeView === 'leaderboard'
                ? 'border-emerald-700 dark:border-emerald-400 text-emerald-800 dark:text-emerald-300 font-semibold'
                : 'border-transparent hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            سجل النقاط والنتائج
          </button>

          <button
            type="button"
            onClick={() => handleNav('rules')}
            className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
              activeView === 'rules'
                ? 'border-emerald-700 dark:border-emerald-400 text-emerald-800 dark:text-emerald-300 font-semibold'
                : 'border-transparent hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            قوانين البطولة
          </button>
        </nav>

        {/* Zone 3: Single Primary Action */}
        <div className="flex items-center gap-3 shrink-0">
          {session.role === 'guest' ? (
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                onOpenAuth();
              }}
              className="rounded-lg bg-emerald-800 dark:bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-900 dark:hover:bg-emerald-500 whitespace-nowrap shrink-0 cursor-pointer"
            >
              دخول البوابات
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                onLogout();
              }}
              title={sessionLabel}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-2 text-sm font-semibold text-slate-800 dark:text-slate-100 transition-colors hover:bg-slate-100 dark:hover:bg-slate-700 whitespace-nowrap shrink-0 max-w-[200px] truncate cursor-pointer"
            >
              خروج ({sessionLabel})
            </button>
          )}
        </div>
      </div>

      {/* Mobile Nav Bar */}
      <div className="flex md:hidden items-center gap-2 overflow-x-auto border-t border-slate-100 dark:border-slate-800 px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300">
        <button
          type="button"
          onClick={() => handleNav('arena')}
          className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 ${
            activeView === 'arena'
              ? 'bg-emerald-50 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-300 font-semibold'
              : 'hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          ساحة اللعب
        </button>
        {session.role === 'admin' && (
          <button
            type="button"
            onClick={() => handleNav('admin')}
            className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 ${
              activeView === 'admin'
                ? 'bg-emerald-50 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-300 font-semibold'
                : 'hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            لوحة المدير
          </button>
        )}
        {session.role === 'teacher' && (
          <button
            type="button"
            onClick={() => handleNav('teacher')}
            className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 ${
              activeView === 'teacher'
                ? 'bg-emerald-50 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-300 font-semibold'
                : 'hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            بوابة المدرس
          </button>
        )}
        <button
          type="button"
          onClick={() => handleNav('leaderboard')}
          className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 ${
            activeView === 'leaderboard'
              ? 'bg-emerald-50 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-300 font-semibold'
              : 'hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          النقاط والنتائج
        </button>
        <button
          type="button"
          onClick={() => handleNav('rules')}
          className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 ${
            activeView === 'rules'
              ? 'bg-emerald-50 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-300 font-semibold'
              : 'hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          القوانين
        </button>
      </div>
    </header>
  );
};
