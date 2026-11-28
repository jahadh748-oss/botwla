import React, { useEffect, useRef, useState } from 'react';
import {
  Zap,
  Clock,
  SkipForward,
  Eye,
  CheckCircle2,
  XCircle,
  Trophy,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
  Music,
  Mic,
  MicOff,
  AlertCircle,
  ArrowLeftRight,
  Lock,
  TrendingUp,
} from 'lucide-react';
import { AppDatabaseState, UserSession } from '../types/competition';
import {
  level2AdminJudge,
  level2AdminRevealAnswer,
  level2AdminSkip,
  resetLevel2ToIdle,
  setActiveCompetitionLevel,
  startLevel2Match,
  startLevel2SecondTurn,
  startLevel3Match,
  triggerLevel2TurnTimeout,
} from '../services/firebaseDb';
import { getApprovedLevel2Questions } from '../utils/gameLogic';
import { soundEngine } from '../services/soundEngine';

interface Level2ArenaProps {
  dbState: AppDatabaseState;
  session: UserSession;
  onGoToAdmin: () => void;
}

function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const Level2Arena: React.FC<Level2ArenaProps> = ({
  dbState,
  session,
  onGoToAdmin,
}) => {
  const { level2, teams, questions } = dbState;
  const teamO = level2.teamOId ? teams[level2.teamOId] : null;
  const teamX = level2.teamXId ? teams[level2.teamXId] : null;

  const [muted, setMuted] = useState(soundEngine.isMuted());
  const [musicOn, setMusicOn] = useState(soundEngine.isMusicEnabled());
  const [voiceOn, setVoiceOn] = useState(soundEngine.isVoiceEnabled());
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const [remainingSeconds, setRemainingSeconds] = useState<number>(
    level2.durationSeconds || 240
  );

  const lastFeedbackTsRef = useRef<number>(
    level2.lastActionFeedback?.timestamp || 0
  );
  const lastStatusRef = useRef<string>(level2.status);
  const timeoutFiredKeyRef = useRef<string | null>(null);

  // Sync audio feedback across all clients
  useEffect(() => {
    const fb = level2.lastActionFeedback;
    if (fb && fb.timestamp !== lastFeedbackTsRef.current) {
      lastFeedbackTsRef.current = fb.timestamp;
      if (fb.type === 'correct') soundEngine.playCorrect();
      else if (fb.type === 'wrong') soundEngine.playWrong();
      else if (fb.type === 'turn_end') soundEngine.playTimeout();
      else if (fb.type === 'skip' || fb.type === 'reveal') {
        soundEngine.playCellSelect();
      }
    }
  }, [level2.lastActionFeedback]);

  useEffect(() => {
    if (
      level2.status === 'finished' &&
      lastStatusRef.current !== 'finished'
    ) {
      if ((level2.scoreO || 0) > (level2.scoreX || 0)) {
        soundEngine.playVictory(teamO?.name);
      } else if ((level2.scoreX || 0) > (level2.scoreO || 0)) {
        soundEngine.playVictory(teamX?.name);
      } else {
        soundEngine.playDraw();
      }
    } else if (
      level2.status === 'playing' &&
      lastStatusRef.current !== 'playing'
    ) {
      soundEngine.playStartMatch();
    }
    lastStatusRef.current = level2.status;
  }, [
    level2.status,
    level2.scoreO,
    level2.scoreX,
    teamO?.name,
    teamX?.name,
  ]);

  // Real-time synchronized countdown bar & auto-timeout
  useEffect(() => {
    if (level2.status !== 'playing' || !level2.turnStartedAt) {
      setRemainingSeconds(level2.durationSeconds || 240);
      return;
    }

    const totalMs = (level2.durationSeconds || 240) * 1000;
    const turnKey = `${level2.currentTurnSymbol}_${level2.turnStartedAt}`;

    const updateTick = () => {
      const elapsedMs = Date.now() - (level2.turnStartedAt || Date.now());
      const left = Math.max(0, Math.ceil((totalMs - elapsedMs) / 1000));

      setRemainingSeconds((prev) => {
        if (left !== prev && left > 0 && left <= 10) {
          soundEngine.playTick();
        }
        return left;
      });

      if (left <= 0 && timeoutFiredKeyRef.current !== turnKey) {
        timeoutFiredKeyRef.current = turnKey;
        triggerLevel2TurnTimeout(
          level2.currentTurnSymbol,
          level2.turnStartedAt!,
          teams
        ).catch(() => {});
      }
    };

    updateTick();
    const timer = window.setInterval(updateTick, 500);
    return () => window.clearInterval(timer);
  }, [
    level2.status,
    level2.turnStartedAt,
    level2.durationSeconds,
    level2.currentTurnSymbol,
    teams,
  ]);

  const handleToggleMute = () => {
    const next = !muted;
    soundEngine.setMuted(next);
    setMuted(next);
    if (next) setMusicOn(false);
  };

  const handleToggleMusic = () => {
    if (muted) {
      soundEngine.setMuted(false);
      setMuted(false);
    }
    const next = soundEngine.toggleMusic();
    setMusicOn(next);
  };

  const handleToggleVoice = () => {
    const next = !voiceOn;
    soundEngine.setVoiceEnabled(next);
    setVoiceOn(next);
  };

  const handleAdminSkip = async () => {
    if (session.role !== 'admin' || busy) return;
    setActionError('');
    setBusy(true);
    try {
      const res = await level2AdminSkip(dbState);
      if (!res.ok && res.error) setActionError(res.error);
    } catch {
      setActionError('تعذر تنفيذ التخطي. تحقق من الاتصال.');
    } finally {
      setBusy(false);
    }
  };

  const handleAdminReveal = async () => {
    if (session.role !== 'admin' || busy || level2.answerRevealed) return;
    setActionError('');
    setBusy(true);
    try {
      await level2AdminRevealAnswer();
    } catch {
      setActionError('تعذر إظهار الإجابة.');
    } finally {
      setBusy(false);
    }
  };

  const handleAdminJudge = async (isCorrect: boolean) => {
    if (session.role !== 'admin' || busy) return;
    setActionError('');
    setBusy(true);
    try {
      await level2AdminJudge(dbState, isCorrect);
    } catch {
      setActionError('تعذر تسجيل النتيجة والانتقال للسؤال التالي.');
    } finally {
      setBusy(false);
    }
  };

  const handleStartSecondTurn = async () => {
    if (session.role !== 'admin' || busy) return;
    setActionError('');
    setBusy(true);
    try {
      const res = await startLevel2SecondTurn(dbState);
      if (!res.ok && res.error) setActionError(res.error);
    } catch {
      setActionError('تعذر بدء جولة الفريق الأول.');
    } finally {
      setBusy(false);
    }
  };

  const handleRestartLevel2 = async () => {
    if (session.role !== 'admin' || busy) return;
    setActionError('');
    setBusy(true);
    try {
      const res = await startLevel2Match(dbState);
      if (!res.ok && res.error) setActionError(res.error);
    } catch {
      setActionError('تعذر إعادة تشغيل المستوى الثاني.');
    } finally {
      setBusy(false);
    }
  };

  const approvedCount = getApprovedLevel2Questions(
    questions,
    level2.grade
  ).length;
  const activeTeam = level2.currentTurnSymbol === 'O' ? teamO : teamX;
  const durationTotal = level2.durationSeconds || 240;
  const progressPercent = Math.min(
    100,
    Math.max(0, (remainingSeconds / durationTotal) * 100)
  );

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 space-y-6">
      {/* Level 2 Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3">
        <div className="flex flex-wrap items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
          <span className="inline-flex items-center gap-1.5 font-display font-bold text-amber-700 dark:text-amber-400">
            <Zap className="h-4 w-4" />
            <span>المستوى الثاني: الجولة السريعة</span>
          </span>
          <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
            ·
          </span>
          <span>المرحلة: {level2.grade}</span>
          <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
            ·
          </span>
          <span className="tabular-nums">
            المدة: {formatClock(durationTotal)} دقيقة
          </span>
          <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
            ·
          </span>
          <span className="tabular-nums">
            السؤال: +{level2.pointsPerQuestion} نقاط
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {session.role === 'admin' && (
            <button
              type="button"
              onClick={() => setActiveCompetitionLevel(1)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
            >
              <ArrowLeftRight className="h-3.5 w-3.5" />
              <span>العودة للمستوى الأول (X . O)</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleToggleMusic}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              musicOn && !muted
                ? 'border-emerald-700 dark:border-emerald-500 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200'
                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700'
            }`}
          >
            <Music className="h-3.5 w-3.5" />
            <span>{musicOn && !muted ? 'إيقاف الموسيقى' : 'موسيقى المسابقة'}</span>
          </button>

          <button
            type="button"
            onClick={handleToggleVoice}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              voiceOn && !muted
                ? 'border-emerald-700 dark:border-emerald-500 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200'
                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700'
            }`}
          >
            {voiceOn && !muted ? (
              <Mic className="h-3.5 w-3.5" />
            ) : (
              <MicOff className="h-3.5 w-3.5" />
            )}
            <span>التعليق الصوتي</span>
          </button>

          <button
            type="button"
            onClick={handleToggleMute}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              muted
                ? 'border-rose-300 dark:border-rose-700 bg-rose-50 dark:bg-rose-950/60 text-rose-800 dark:text-rose-200'
                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
            }`}
          >
            {muted ? (
              <VolumeX className="h-3.5 w-3.5" />
            ) : (
              <Volume2 className="h-3.5 w-3.5" />
            )}
            <span>{muted ? 'الصوت مكتوم' : 'كتم الكل'}</span>
          </button>
        </div>
      </div>

      {/* TOP CUMULATIVE SCOREBOARD (Team O plays first, then Team X) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-stretch">
        {/* Team O (Plays First in Level 2) */}
        <div
          className={`rounded-2xl border p-5 transition-all ${
            level2.status === 'playing' && level2.currentTurnSymbol === 'O'
              ? 'border-rose-600 dark:border-rose-500 bg-rose-50/80 dark:bg-rose-950/50 ring-2 ring-rose-600/20'
              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
          }`}
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-rose-700 font-display text-2xl font-extrabold text-white shrink-0">
                O
              </div>
              <div>
                <div className="text-xs font-semibold text-rose-800 dark:text-rose-300">
                  المتنافس الثاني (يبدأ أولاً)
                </div>
                <div className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-slate-50">
                  {teamO?.name || 'الفريق الثاني'}
                </div>
              </div>
            </div>
            <div className="text-left">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                المجموع الكلي
              </div>
              <div className="font-mono text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums">
                {teamO?.points ?? 0}
              </div>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 dark:border-slate-800 pt-2.5 text-xs">
            <span className="font-semibold text-slate-700 dark:text-slate-300 tabular-nums">
              نقاط المستوى الثاني:{' '}
              <strong className="font-mono text-rose-700 dark:text-rose-300">
                +{level2.scoreO || 0}
              </strong>
            </span>
            <span className="text-slate-500 dark:text-slate-400 tabular-nums">
              صحيح: {level2.correctCountO || 0} · خطأ: {level2.wrongCountO || 0}
            </span>
          </div>
        </div>

        {/* Center Status & Timer Card */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col items-center justify-center text-center space-y-2">
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            حالة الجولة السريعة · {level2.grade}
          </div>
          <div className="font-display text-lg sm:text-xl font-extrabold text-slate-900 dark:text-slate-50">
            {level2.status === 'idle' && 'بانتظار بدء الجولة السريعة'}
            {level2.status === 'playing' &&
              `الدور الآن: ${activeTeam?.name || level2.currentTurnSymbol}`}
            {level2.status === 'between_turns' &&
              `انتهى دور ${teamO?.name || 'الفريق الثاني'} — يستعد ${
                teamX?.name || 'الفريق الأول'
              }`}
            {level2.status === 'finished' && 'انتهى المستوى الثاني'}
          </div>

          {level2.status === 'playing' && (
            <div
              className={`inline-flex items-center gap-2 rounded-xl border px-4 py-1.5 font-mono text-xl font-extrabold tabular-nums ${
                remainingSeconds <= 10
                  ? 'border-rose-300 dark:border-rose-700 bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-200'
                  : remainingSeconds <= 30
                    ? 'border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-200'
                    : 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200'
              }`}
            >
              <Clock className="h-4 w-4" />
              <span>{formatClock(remainingSeconds)}</span>
            </div>
          )}
        </div>

        {/* Team X (Plays Second in Level 2) */}
        <div
          className={`rounded-2xl border p-5 transition-all ${
            level2.status === 'playing' && level2.currentTurnSymbol === 'X'
              ? 'border-blue-600 dark:border-blue-500 bg-blue-50/80 dark:bg-blue-950/50 ring-2 ring-blue-600/20'
              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
          }`}
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-blue-700 font-display text-2xl font-extrabold text-white shrink-0">
                X
              </div>
              <div>
                <div className="text-xs font-semibold text-blue-800 dark:text-blue-300">
                  المتنافس الأول (يلعب ثانياً)
                </div>
                <div className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-slate-50">
                  {teamX?.name || 'الفريق الأول'}
                </div>
              </div>
            </div>
            <div className="text-left">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                المجموع الكلي
              </div>
              <div className="font-mono text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums">
                {teamX?.points ?? 0}
              </div>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 dark:border-slate-800 pt-2.5 text-xs">
            <span className="font-semibold text-slate-700 dark:text-slate-300 tabular-nums">
              نقاط المستوى الثاني:{' '}
              <strong className="font-mono text-blue-700 dark:text-blue-300">
                +{level2.scoreX || 0}
              </strong>
            </span>
            <span className="text-slate-500 dark:text-slate-400 tabular-nums">
              صحيح: {level2.correctCountX || 0} · خطأ: {level2.wrongCountX || 0}
            </span>
          </div>
        </div>
      </div>

      {/* Feedback Banner */}
      {level2.lastActionFeedback && (
        <div
          className={`rounded-xl border px-4 py-3 flex items-center gap-3 text-sm font-medium ${
            level2.lastActionFeedback.type === 'correct'
              ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-200'
              : level2.lastActionFeedback.type === 'wrong' ||
                  level2.lastActionFeedback.type === 'turn_end'
                ? 'border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 text-amber-900 dark:text-amber-200'
                : 'border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/50 text-sky-900 dark:text-sky-200'
          }`}
        >
          {level2.lastActionFeedback.type === 'correct' ? (
            <CheckCircle2 className="h-5 w-5 text-emerald-700 dark:text-emerald-400 shrink-0" />
          ) : (
            <AlertCircle className="h-5 w-5 shrink-0" />
          )}
          <span>{level2.lastActionFeedback.message}</span>
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/60 px-4 py-3 text-sm font-semibold text-rose-800 dark:text-rose-200"
        >
          {actionError}
        </div>
      )}

      {/* IDLE VIEW */}
      {level2.status === 'idle' && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center space-y-5">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300">
            <Zap className="h-9 w-9" />
          </div>
          <div className="space-y-2 max-w-2xl mx-auto">
            <h2 className="font-display text-2xl font-extrabold text-slate-900 dark:text-slate-50">
              المستوى الثاني: الجولة السريعة
            </h2>
            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
              تبدأ الجولة السريعة بالفريق الثاني ({teamO?.name || 'O'}) ثم الفريق الأول (
              {teamX?.name || 'X'}). لكل فريق{' '}
              <strong className="tabular-nums">
                {formatClock(durationTotal)}
              </strong>{' '}
              دقيقة للإجابة على أكبر عدد من الأسئلة السريعة، مع إتاحة التخطي مرتين لكل فريق.
            </p>
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
              الأسئلة المعتمدة المتوفرة لمرحلة ({level2.grade}): {approvedCount} سؤال
            </p>
          </div>

          {session.role === 'admin' && (
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                disabled={busy}
                onClick={handleRestartLevel2}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-800 dark:bg-emerald-600 px-6 py-3 text-sm font-bold text-white hover:bg-emerald-900 dark:hover:bg-emerald-500 cursor-pointer"
              >
                <Play className="h-4 w-4" />
                <span>بدء الجولة السريعة الآن</span>
              </button>
              <button
                type="button"
                onClick={onGoToAdmin}
                className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-5 py-3 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
              >
                تعديل الإعدادات والوقت من لوحة المدير
              </button>
            </div>
          )}
        </div>
      )}

      {/* PLAYING VIEW */}
      {level2.status === 'playing' && (
        <div className="space-y-5">
          {/* Animated Time Bar (الشريط الزمني) */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm font-bold">
              <span className="text-slate-700 dark:text-slate-200">
                الشريط الزمني — يلعب الآن:{' '}
                <strong
                  className={
                    level2.currentTurnSymbol === 'O'
                      ? 'text-rose-700 dark:text-rose-300'
                      : 'text-blue-700 dark:text-blue-300'
                  }
                >
                  {activeTeam?.name} ({level2.currentTurnSymbol})
                </strong>
              </span>
              <span className="font-mono text-base font-extrabold tabular-nums text-slate-900 dark:text-white">
                {formatClock(remainingSeconds)} / {formatClock(durationTotal)}
              </span>
            </div>

            <div className="h-4 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div
                className={`h-full transition-all duration-500 ${
                  remainingSeconds <= 10
                    ? 'bg-rose-600'
                    : remainingSeconds <= 30
                      ? 'bg-amber-500'
                      : 'bg-emerald-600'
                }`}
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>

          {/* Random Question Card */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 space-y-6 shadow-sm">
            {level2.currentQuestion ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                    <span className="rounded-lg bg-amber-100 dark:bg-amber-900/50 px-3 py-1 text-amber-900 dark:text-amber-200">
                      {level2.currentQuestion.subject}
                    </span>
                    <span className="text-slate-500 dark:text-slate-400">
                      إعداد: {level2.currentQuestion.teacherName}
                    </span>
                  </div>
                  <div className="text-xs font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
                    محاولات التخطي المتبقية:{' '}
                    <strong className="font-mono text-slate-900 dark:text-white">
                      {level2.skipsRemaining}
                    </strong>{' '}
                    / 2
                  </div>
                </div>

                {/* Question Text */}
                <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 p-6 sm:p-8 text-center">
                  <p className="font-display text-xl sm:text-3xl font-extrabold text-slate-900 dark:text-white leading-relaxed">
                    {level2.currentQuestion.text}
                  </p>
                </div>

                {/* Answer Display Box (Hidden from contestants unless Admin clicks "إظهار الإجابة") */}
                {level2.answerRevealed ? (
                  <div className="rounded-2xl border-2 border-emerald-500 bg-emerald-50 dark:bg-emerald-950/60 p-5 text-center space-y-1">
                    <div className="text-xs font-bold text-emerald-800 dark:text-emerald-300">
                      الإجابة الصحيحة المعتمدة
                    </div>
                    <div className="font-display text-xl sm:text-2xl font-extrabold text-emerald-950 dark:text-white">
                      {level2.currentQuestion.shortAnswer}
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/40 py-4 px-5 text-sm font-semibold text-slate-500 dark:text-slate-400">
                    <Lock className="h-4 w-4" />
                    <span>الإجابة مخفية عن المتنافسين — بانتظار التقييم من إدارة المسابقة</span>
                  </div>
                )}

                {/* ADMIN-ONLY EXCLUSIVE CONTROLS */}
                {session.role === 'admin' && (
                  <div className="rounded-2xl border border-amber-300 dark:border-amber-700/70 bg-amber-50/70 dark:bg-amber-950/30 p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200 dark:border-amber-800/60 pb-3">
                      <span className="font-display text-sm font-extrabold text-amber-950 dark:text-amber-200">
                        أزرار التحكم الخاصة بمدير التطبيق (لا تظهر للمتسابقين)
                      </span>
                      <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                        مرجع الإجابة للمدير:{' '}
                        <strong className="text-emerald-800 dark:text-emerald-300">
                          {level2.currentQuestion.shortAnswer}
                        </strong>
                      </span>
                    </div>

                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                      <button
                        type="button"
                        disabled={busy || level2.skipsRemaining <= 0}
                        onClick={handleAdminSkip}
                        className={`inline-flex items-center justify-center gap-2 rounded-xl border px-4 py-3 text-sm font-bold transition-colors ${
                          level2.skipsRemaining > 0 && !busy
                            ? 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-900 dark:text-white hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer'
                            : 'border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-800/40 text-slate-400 cursor-not-allowed'
                        }`}
                      >
                        <SkipForward className="h-4 w-4" />
                        <span>
                          تخطي السؤال ({level2.skipsRemaining})
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={busy || level2.answerRevealed}
                        onClick={handleAdminReveal}
                        className={`inline-flex items-center justify-center gap-2 rounded-xl border px-4 py-3 text-sm font-bold transition-colors ${
                          !level2.answerRevealed && !busy
                            ? 'border-sky-600 bg-sky-700 text-white hover:bg-sky-800 cursor-pointer'
                            : 'border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-800/40 text-slate-400 cursor-not-allowed'
                        }`}
                      >
                        <Eye className="h-4 w-4" />
                        <span>
                          {level2.answerRevealed
                            ? 'الإجابة ظاهرة'
                            : 'إظهار الإجابة'}
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleAdminJudge(true)}
                        className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-4 py-3 text-sm font-bold text-white transition-colors cursor-pointer"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        <span>صح (+{level2.pointsPerQuestion} نقطة)</span>
                      </button>

                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleAdminJudge(false)}
                        className="inline-flex items-center justify-center gap-2 rounded-xl bg-rose-700 hover:bg-rose-800 px-4 py-3 text-sm font-bold text-white transition-colors cursor-pointer"
                      >
                        <XCircle className="h-4 w-4" />
                        <span>خطأ</span>
                      </button>
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="py-10 text-center space-y-3">
                <p className="text-base font-bold text-slate-700 dark:text-slate-200">
                  تم استعراض جميع أسئلة المستوى الثاني المتاحة لهذه المرحلة.
                </p>
                {session.role === 'admin' && (
                  <button
                    type="button"
                    onClick={() =>
                      triggerLevel2TurnTimeout(
                        level2.currentTurnSymbol,
                        level2.turnStartedAt || Date.now(),
                        teams
                      )
                    }
                    className="rounded-xl bg-amber-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-amber-700 cursor-pointer"
                  >
                    إنهاء الدور الحالي والانتقال
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* BETWEEN TURNS VIEW (Team O done -> Team X ready) */}
      {level2.status === 'between_turns' && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center space-y-6">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300">
            <Clock className="h-9 w-9" />
          </div>

          <div className="space-y-2 max-w-2xl mx-auto">
            <h2 className="font-display text-2xl font-extrabold text-slate-900 dark:text-slate-50">
              انتهى وقت جولة {teamO?.name || 'الفريق الثاني (O)'}
            </h2>
            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300">
              أحرز {teamO?.name || 'الفريق الثاني'} خلال الجولة السريعة{' '}
              <strong className="font-mono text-rose-700 dark:text-rose-300">
                {level2.scoreO || 0} نقطة
              </strong>{' '}
              ({level2.correctCountO || 0} إجابات صحيحة). حان الآن دور{' '}
              <strong className="text-blue-700 dark:text-blue-300">
                {teamX?.name || 'الفريق الأول (X)'}
              </strong>
              !
            </p>
          </div>

          {session.role === 'admin' ? (
            <button
              type="button"
              disabled={busy}
              onClick={handleStartSecondTurn}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-700 hover:bg-blue-800 px-6 py-3.5 text-base font-bold text-white transition-colors cursor-pointer"
            >
              <Play className="h-5 w-5" />
              <span>
                بدء جولة {teamX?.name || 'الفريق الأول (X)'} (
                {formatClock(durationTotal)})
              </span>
            </button>
          ) : (
            <p className="text-sm font-semibold text-slate-500 dark:text-slate-400">
              بانتظار قيام مدير التطبيق بتشغيل وقت الفريق الأول ({teamX?.name || 'X'}).
            </p>
          )}
        </div>
      )}

      {/* FINISHED VIEW */}
      {level2.status === 'finished' && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center space-y-6">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300">
            <Trophy className="h-9 w-9" />
          </div>

          <div className="space-y-2">
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-slate-50">
              انتهت الجولة السريعة (المستوى الثاني)
            </h2>
            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 max-w-xl mx-auto">
              تمت إضافة نقاط المستوى الثاني تراكمياً إلى رصيد كل فريق من المستوى الأول.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-2xl mx-auto">
            <div className="rounded-2xl border border-rose-200 dark:border-rose-800 bg-rose-50/60 dark:bg-rose-950/40 p-5 space-y-1.5">
              <div className="text-xs font-bold text-rose-800 dark:text-rose-300">
                {teamO?.name || 'الفريق الثاني (O)'}
              </div>
              <div className="font-mono text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums">
                {teamO?.points ?? 0} نقطة إجمالية
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                نقاط الجولة السريعة: +{level2.scoreO || 0} ({level2.correctCountO || 0} صح /{' '}
                {level2.wrongCountO || 0} خطأ)
              </div>
            </div>

            <div className="rounded-2xl border border-blue-200 dark:border-blue-800 bg-blue-50/60 dark:bg-blue-950/40 p-5 space-y-1.5">
              <div className="text-xs font-bold text-blue-800 dark:text-blue-300">
                {teamX?.name || 'الفريق الأول (X)'}
              </div>
              <div className="font-mono text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums">
                {teamX?.points ?? 0} نقطة إجمالية
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                نقاط الجولة السريعة: +{level2.scoreX || 0} ({level2.correctCountX || 0} صح /{' '}
                {level2.wrongCountX || 0} خطأ)
              </div>
            </div>
          </div>

          {session.role === 'admin' && (
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setActionError('');
                  setBusy(true);
                  try {
                    const nextState: AppDatabaseState = {
                      ...dbState,
                      level3: {
                        ...dbState.level3,
                        grade: level2.grade,
                        teamXId: level2.teamXId,
                        teamOId: level2.teamOId,
                      },
                    };
                    const res = await startLevel3Match(nextState);
                    if (!res.ok && res.error) setActionError(res.error);
                  } catch {
                    setActionError('تعذر تشغيل المستوى الثالث. تحقق من الاتصال.');
                  } finally {
                    setBusy(false);
                  }
                }}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-700 hover:bg-indigo-800 px-5 py-2.5 text-sm font-extrabold text-white transition-colors cursor-pointer"
              >
                <TrendingUp className="h-4 w-4" />
                <span>الانتقال وتشغيل المستوى الثالث (سلم الخمس درجات)</span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleRestartLevel2}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-800 dark:bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-900 dark:hover:bg-emerald-500 cursor-pointer"
              >
                <RotateCcw className="h-4 w-4" />
                <span>إعادة تشغيل المستوى الثاني</span>
              </button>
              <button
                type="button"
                onClick={() => resetLevel2ToIdle(level2)}
                className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-5 py-2.5 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
              >
                العودة إلى المستوى الأول (X . O)
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
