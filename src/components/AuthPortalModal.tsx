import React, { useState } from 'react';
import { X, ShieldCheck, GraduationCap, Users, KeyRound } from 'lucide-react';
import {
  ADMIN_PASSCODE,
  AppDatabaseState,
  UserSession,
} from '../types/competition';
import { soundEngine } from '../services/soundEngine';

interface AuthPortalModalProps {
  isOpen: boolean;
  initialTab?: 'admin' | 'teacher' | 'team';
  dbState: AppDatabaseState;
  onClose: () => void;
  onLoginSuccess: (session: UserSession) => void;
}

export const AuthPortalModal: React.FC<AuthPortalModalProps> = ({
  isOpen,
  initialTab = 'team',
  dbState,
  onClose,
  onLoginSuccess,
}) => {
  const [portalTab, setPortalTab] = useState<'admin' | 'teacher' | 'team'>(
    initialTab
  );
  const [passcode, setPasscode] = useState('');
  const [error, setError] = useState('');

  if (!isOpen) return null;

  const handleTabChange = (tab: 'admin' | 'teacher' | 'team') => {
    soundEngine.playClick();
    setPortalTab(tab);
    setPasscode('');
    setError('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const code = passcode.trim();
    if (!code) {
      setError('يرجى إدخال رمز المرور أولاً.');
      return;
    }

    if (portalTab === 'admin') {
      if (code === ADMIN_PASSCODE) {
        soundEngine.playCorrect();
        onLoginSuccess({ role: 'admin' });
        setPasscode('');
        setError('');
        onClose();
      } else {
        soundEngine.playWrong();
        setError('رمز مرور المدير غير صحيح.');
      }
      return;
    }

    if (portalTab === 'teacher') {
      const matchedTeacher = Object.values(dbState.teachers).find(
        (t) => t.passcode.trim() === code
      );
      if (matchedTeacher) {
        soundEngine.playClick();
        onLoginSuccess({ role: 'teacher', teacherId: matchedTeacher.id });
        setPasscode('');
        setError('');
        onClose();
      } else {
        soundEngine.playWrong();
        setError(
          'رمز مرور المدرس غير مطابق. يرجى التأكد من الرمز المعين من قبل المدير.'
        );
      }
      return;
    }

    if (portalTab === 'team') {
      const matchedTeam = Object.values(dbState.teams).find(
        (team) => team.passcode.trim() === code
      );
      if (matchedTeam) {
        soundEngine.playClick();
        onLoginSuccess({ role: 'team', teamId: matchedTeam.id });
        setPasscode('');
        setError('');
        onClose();
      } else {
        soundEngine.playWrong();
        setError('رمز مرور المجموعة غير صحيح. يرجى مراجعة مدير البطولة.');
      }
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-4">
          <h2
            id="auth-modal-title"
            className="font-display text-xl font-bold text-slate-900 dark:text-slate-50"
          >
            تسجيل الدخول إلى البوابات
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="rounded-lg p-2 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-800 dark:hover:text-slate-100 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Segmented Portal Selector */}
        <div className="mt-5 grid grid-cols-3 gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
          <button
            type="button"
            onClick={() => handleTabChange('team')}
            className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-2.5 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              portalTab === 'team'
                ? 'bg-white dark:bg-slate-700 text-emerald-800 dark:text-emerald-300 shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Users className="h-4 w-4 shrink-0" />
            <span>المتنافسون</span>
          </button>

          <button
            type="button"
            onClick={() => handleTabChange('teacher')}
            className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-2.5 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              portalTab === 'teacher'
                ? 'bg-white dark:bg-slate-700 text-emerald-800 dark:text-emerald-300 shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <GraduationCap className="h-4 w-4 shrink-0" />
            <span>المدرسون</span>
          </button>

          <button
            type="button"
            onClick={() => handleTabChange('admin')}
            className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-2.5 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              portalTab === 'admin'
                ? 'bg-white dark:bg-slate-700 text-emerald-800 dark:text-emerald-300 shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <ShieldCheck className="h-4 w-4 shrink-0" />
            <span>المدير</span>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 p-4 border border-slate-200/80 dark:border-slate-700">
            <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
              {portalTab === 'admin' &&
                'بوابة مدير البطولة: تمنحك صلاحية إدارة المدرسين والمجموعات المتنافسة، اعتماد الأسئلة، وتشغيل المسابقة المباشرة.'}
              {portalTab === 'teacher' &&
                'بوابة المدرس: أدخل رمز المرور الخاص بك لإعداد الأسئلة بحسب المرحلة الدراسية وإرسالها إلى مدير المدرسة.'}
              {portalTab === 'team' &&
                'بوابة المتنافسين: أدخل رمز المرور المخصص لمجموعتك للمشاركة المباشرة في جولات المسابقة.'}
            </p>
          </div>

          <div>
            <label
              htmlFor="portal-passcode-input"
              className="block text-sm font-semibold text-slate-800 dark:text-slate-100 mb-2"
            >
              رمز المرور
            </label>
            <div className="relative">
              <KeyRound className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="portal-passcode-input"
                type="password"
                value={passcode}
                onChange={(e) => {
                  setPasscode(e.target.value);
                  setError('');
                }}
                placeholder={
                  portalTab === 'admin'
                    ? 'أدخل رمز مرور المدير...'
                    : portalTab === 'teacher'
                      ? 'أدخل رمز مرور المدرس...'
                      : 'أدخل رمز مرور المجموعة...'
                }
                dir="ltr"
                autoFocus
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 py-3 pr-10 pl-4 text-left font-mono text-base text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
              />
            </div>
          </div>

          {error && (
            <p
              role="alert"
              className="rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/60 px-3 py-2 text-sm font-medium text-rose-700 dark:text-rose-200"
            >
              {error}
            </p>
          )}

          <button
            type="submit"
            className="w-full rounded-xl bg-emerald-800 dark:bg-emerald-600 px-5 py-3 text-base font-bold text-white transition-colors hover:bg-emerald-900 dark:hover:bg-emerald-500 cursor-pointer"
          >
            دخول إلى البوابة
          </button>
        </form>
      </div>
    </div>
  );
};
