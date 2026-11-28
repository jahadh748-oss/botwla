import React, { useEffect, useRef, useState } from 'react';
import {
  TrendingUp,
  Clock,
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
  Flag,
} from 'lucide-react';
import { AppDatabaseState, UserSession } from '../types/competition';
import {
  level3AdminJudge,
  level3AdminRevealAnswer,
  resetLevel3ToIdle,
  setActiveCompetitionLevel,
  startLevel3Match,
  triggerLevel3QuestionTimeout,
} from '../services/firebaseDb';
import { getApprovedLevel3Questions } from '../utils/gameLogic';
import { soundEngine } from '../services/soundEngine';

interface Level3ArenaProps {
  dbState: AppDatabaseState;
  session: UserSession;
  onGoToAdmin: () => void;
}

const RUNG_LABELS = [
  'الدرجة الأولى',
  'الدرجة الثانية',
  'الدرجة الثالثة',
  'الدرجة الرابعة',
  'الدرجة الخامسة (القمة)',
];

function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const Level3Arena: React.FC<Level3ArenaProps> = ({
  dbState,
  session,
  onGoToAdmin,
}) => {
  const { level3, teams, questions } = dbState;
  const teamX = level3.teamXId ? teams[level3.teamXId] : null;
  const teamO = level3.teamOId ? teams[level3.teamOId] : null;

  const [muted, setMuted] = useState(soundEngine.isMuted());
  const [musicOn, setMusicOn] = useState(soundEngine.isMusicEnabled());
  const [voiceOn, setVoiceOn] = useState(soundEngine.isVoiceEnabled());
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const [remainingSeconds, setRemainingSeconds] = useState<number>(
    level3.durationSeconds || 30
  );

  const lastFeedbackTsRef = useRef<number>(
    level3.lastActionFeedback?.timestamp || 0
  );
  const lastStatusRef = useRef<string>(level3.status);
  const timeoutFiredKeyRef = useRef<string | null>(null);

  // Audio feedback synced across clients
  useEffect(() => {
    const fb = level3.lastActionFeedback;
    if (fb && fb.timestamp !== lastFeedbackTsRef.current) {
      lastFeedbackTsRef.current = fb.timestamp;
      if (fb.type === 'correct') soundEngine.playCorrect();
      else if (fb.type === 'wrong') soundEngine.playWrong();
      else if (fb.type === 'timeout') soundEngine.playTimeout();
      else if (fb.type === 'reveal') soundEngine.playCellSelect();
    }
  }, [level3.lastActionFeedback]);

  useEffect(() => {
    if (
      level3.status === 'finished' &&
      lastStatusRef.current !== 'finished'
    ) {
      const totalX = teamX?.points ?? 0;
      const totalO = teamO?.points ?? 0;
      if (totalX > totalO) soundEngine.playVictory(teamX?.name);
      else if (totalO > totalX) soundEngine.playVictory(teamO?.name);
      else soundEngine.playDraw();
    } else if (
      level3.status === 'playing' &&
      lastStatusRef.current !== 'playing'
    ) {
      soundEngine.playStartMatch();
    }
    lastStatusRef.current = level3.status;
  }, [level3.status, teamX?.points, teamO?.points, teamX?.name, teamO?.name]);

  // Synchronized per-question countdown timer (default 30s)
  useEffect(() => {
    const q = level3.currentQuestion;
    if (level3.status !== 'playing' || !q || !level3.questionStartedAt) {
      setRemainingSeconds(level3.durationSeconds || 30);
      return;
    }

    const totalMs = (level3.durationSeconds || 30) * 1000;
    const timerKey = `${q.questionId}_${level3.questionStartedAt}`;

    const updateTick = () => {
      const elapsedMs = Date.now() - (level3.questionStartedAt || Date.now());
      const left = Math.max(0, Math.ceil((totalMs - elapsedMs) / 1000));

      setRemainingSeconds((prev) => {
        if (left !== prev && left > 0 && left <= 10) {
          soundEngine.playTick();
        }
        return left;
      });

      if (left <= 0 && timeoutFiredKeyRef.current !== timerKey) {
        timeoutFiredKeyRef.current = timerKey;
        triggerLevel3QuestionTimeout(
          dbState,
          q.questionId,
          level3.questionStartedAt!
        ).catch(() => {});
      }
    };

    updateTick();
    const timer = window.setInterval(updateTick, 500);
    return () => window.clearInterval(timer);
  }, [
    level3.status,
    level3.currentQuestion,
    level3.questionStartedAt,
    level3.durationSeconds,
    dbState,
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

  const handleAdminReveal = async () => {
    if (session.role !== 'admin' || busy || level3.answerRevealed) return;
    setActionError('');
    setBusy(true);
    try {
      await level3AdminRevealAnswer();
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
      await level3AdminJudge(dbState, isCorrect);
    } catch {
      setActionError('تعذر تسجيل النتيجة والانتقال للسؤال التالي.');
    } finally {
      setBusy(false);
    }
  };

  const handleStartOrRestartLevel3 = async () => {
    if (session.role !== 'admin' || busy) return;
    setActionError('');
    setBusy(true);
    try {
      const res = await startLevel3Match(dbState);
      if (!res.ok && res.error) setActionError(res.error);
    } catch {
      setActionError('تعذر تشغيل المستوى الثالث. تحقق من الاتصال.');
    } finally {
      setBusy(false);
    }
  };

  const approvedCount = getApprovedLevel3Questions(
    questions,
    level3.grade
  ).length;
  const activeTeam = level3.currentTurnSymbol === 'X' ? teamX : teamO;
  const activeStep =
    level3.currentTurnSymbol === 'X' ? level3.stepX : level3.stepO;
  const targetRungNumber = Math.min(5, activeStep + 1);
  const targetStepPoints =
    level3.stepPoints[targetRungNumber - 1] ?? targetRungNumber * 5;
  const durationTotal = level3.durationSeconds || 30;
  const progressPercent = Math.min(
    100,
    Math.max(0, (remainingSeconds / durationTotal) * 100)
  );

  const totalPointsX = teamX?.points ?? 0;
  const totalPointsO = teamO?.points ?? 0;
  const overallLeader =
    totalPointsX > totalPointsO
      ? teamX?.name || 'الفريق الأول (X)'
      : totalPointsO > totalPointsX
        ? teamO?.name || 'الفريق الثاني (O)'
        : null;

  const renderFiveRungLadder = () => {
    const rungsDescending = [5, 4, 3, 2, 1];
    return (
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <TrendingUp className="h-5 w-5 text-emerald-700 dark:text-emerald-400" />
            <h2 className="font-display text-lg font-extrabold text-slate-900 dark:text-slate-50">
              سلم المسابقة (5 درجات)
            </h2>
          </div>
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            الوصول للدرجة 5 يُنهي البطولة
          </span>
        </div>

        {/* Physical-style Ladder Container (Two vertical side rails + 5 horizontal rungs) */}
        <div className="relative px-2 sm:px-3">
          <div className="border-x-[6px] border-amber-700/80 dark:border-amber-500/75 rounded-t-xl bg-amber-50/30 dark:bg-slate-950/50 px-3 py-3 space-y-3">
            {rungsDescending.map((rung) => {
              const pts = level3.stepPoints[rung - 1] ?? rung * 5;
              const hasTeamX = level3.stepX === rung;
              const hasTeamO = level3.stepO === rung;
              const isTargetRung =
                level3.status === 'playing' && targetRungNumber === rung;
              const passedByX = level3.stepX >= rung;
              const passedByO = level3.stepO >= rung;

              return (
                <div
                  key={rung}
                  className={`relative rounded-xl border-2 p-3 transition-all ${
                    isTargetRung
                      ? 'border-emerald-600 dark:border-emerald-400 bg-emerald-50/90 dark:bg-emerald-950/50 ring-2 ring-emerald-500/20'
                      : rung === 5 && (hasTeamX || hasTeamO)
                        ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/60'
                        : passedByX || passedByO
                          ? 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800/90'
                          : 'border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/80'
                  }`}
                >
                  {/* Rung Crossbar Connector Look */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`flex h-8 w-8 items-center justify-center rounded-lg font-mono text-sm font-black tabular-nums ${
                          rung === 5
                            ? 'bg-amber-500 text-slate-950'
                            : isTargetRung
                              ? 'bg-emerald-700 text-white'
                              : 'bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-100'
                        }`}
                      >
                        {rung === 5 ? <Trophy className="h-4 w-4" /> : rung}
                      </span>
                      <div>
                        <div className="font-display text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
                          {RUNG_LABELS[rung - 1]}
                        </div>
                        <div className="font-mono text-xs font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums">
                          +{pts} نقطة
                        </div>
                      </div>
                    </div>

                    {/* Team climber markers on this rung */}
                    <div className="flex items-center gap-1.5">
                      {hasTeamX && (
                        <span className="inline-flex items-center gap-1 rounded-lg bg-blue-700 px-2.5 py-1 text-xs font-extrabold text-white shadow-xs">
                          <span>X</span>
                          <span className="hidden sm:inline max-w-[90px] truncate">
                            {teamX?.name}
                          </span>
                        </span>
                      )}
                      {hasTeamO && (
                        <span className="inline-flex items-center gap-1 rounded-lg bg-rose-700 px-2.5 py-1 text-xs font-extrabold text-white shadow-xs">
                          <span>O</span>
                          <span className="hidden sm:inline max-w-[90px] truncate">
                            {teamO?.name}
                          </span>
                        </span>
                      )}
                      {!hasTeamX && !hasTeamO && isTargetRung && (
                        <span className="text-[11px] font-bold text-emerald-800 dark:text-emerald-300">
                          الدرجة المستهدفة الآن
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Ground Start Base (Step 0) */}
          <div className="rounded-b-xl border-2 border-t-0 border-amber-700/80 dark:border-amber-500/75 bg-slate-100 dark:bg-slate-800 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-300">
              <Flag className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
              <span>نقطة البداية (0)</span>
            </span>
            <div className="flex items-center gap-1.5">
              {level3.stepX === 0 && (
                <span className="inline-flex items-center gap-1 rounded-lg bg-blue-700 px-2.5 py-0.5 text-xs font-extrabold text-white">
                  X {teamX?.name ? `· ${teamX.name}` : ''}
                </span>
              )}
              {level3.stepO === 0 && (
                <span className="inline-flex items-center gap-1 rounded-lg bg-rose-700 px-2.5 py-0.5 text-xs font-extrabold text-white">
                  O {teamO?.name ? `· ${teamO.name}` : ''}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 space-y-6">
      {/* Level 3 Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3">
        <div className="flex flex-wrap items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
          <span className="inline-flex items-center gap-1.5 font-display font-bold text-indigo-700 dark:text-indigo-400">
            <TrendingUp className="h-4 w-4" />
            <span>المستوى الثالث والأخير: سلم المعرفة (5 درجات)</span>
          </span>
          <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
            ·
          </span>
          <span>المرحلة: {level3.grade}</span>
          <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
            ·
          </span>
          <span className="tabular-nums">
            وقت السؤال: {durationTotal} ثانية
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

      {/* TOP CUMULATIVE SCOREBOARD (Team X starts first) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-stretch">
        {/* Team X (Starts First in Level 3) */}
        <div
          className={`rounded-2xl border p-5 transition-all ${
            level3.status === 'playing' && level3.currentTurnSymbol === 'X'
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
                  المتنافس الأول (يبدأ أولاً)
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
                {totalPointsX}
              </div>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 dark:border-slate-800 pt-2.5 text-xs">
            <span className="font-semibold text-slate-700 dark:text-slate-300 tabular-nums">
              نقاط المستوى الثالث:{' '}
              <strong className="font-mono text-blue-700 dark:text-blue-300">
                +{level3.scoreX || 0}
              </strong>
            </span>
            <span className="font-bold text-slate-600 dark:text-slate-300 tabular-nums">
              الدرجة الحالية: {level3.stepX} / 5
            </span>
          </div>
        </div>

        {/* Center Status & Timer */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col items-center justify-center text-center space-y-2">
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            سلم الخمس درجات · {level3.grade}
          </div>
          <div className="font-display text-lg sm:text-xl font-extrabold text-slate-900 dark:text-slate-50">
            {level3.status === 'idle' && 'بانتظار تشغيل المستوى الثالث'}
            {level3.status === 'playing' &&
              `الدور الآن: ${activeTeam?.name || level3.currentTurnSymbol}`}
            {level3.status === 'finished' &&
              (overallLeader
                ? `بطل البطولة: ${overallLeader}`
                : 'انتهت البطولة بالتعادل!')}
          </div>

          {level3.status === 'playing' && (
            <div
              className={`inline-flex items-center gap-2 rounded-xl border px-4 py-1.5 font-mono text-xl font-extrabold tabular-nums ${
                remainingSeconds <= 10
                  ? 'border-rose-300 dark:border-rose-700 bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-200'
                  : 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200'
              }`}
            >
              <Clock className="h-4 w-4" />
              <span>{formatClock(remainingSeconds)}</span>
            </div>
          )}
        </div>

        {/* Team O */}
        <div
          className={`rounded-2xl border p-5 transition-all ${
            level3.status === 'playing' && level3.currentTurnSymbol === 'O'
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
                  المتنافس الثاني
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
                {totalPointsO}
              </div>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 dark:border-slate-800 pt-2.5 text-xs">
            <span className="font-semibold text-slate-700 dark:text-slate-300 tabular-nums">
              نقاط المستوى الثالث:{' '}
              <strong className="font-mono text-rose-700 dark:text-rose-300">
                +{level3.scoreO || 0}
              </strong>
            </span>
            <span className="font-bold text-slate-600 dark:text-slate-300 tabular-nums">
              الدرجة الحالية: {level3.stepO} / 5
            </span>
          </div>
        </div>
      </div>

      {/* Feedback Banner */}
      {level3.lastActionFeedback && (
        <div
          className={`rounded-xl border px-4 py-3 flex items-center gap-3 text-sm font-medium ${
            level3.lastActionFeedback.type === 'correct'
              ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-200'
              : level3.lastActionFeedback.type === 'wrong' ||
                  level3.lastActionFeedback.type === 'timeout'
                ? 'border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 text-amber-900 dark:text-amber-200'
                : 'border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/50 text-sky-900 dark:text-sky-200'
          }`}
        >
          {level3.lastActionFeedback.type === 'correct' ? (
            <CheckCircle2 className="h-5 w-5 text-emerald-700 dark:text-emerald-400 shrink-0" />
          ) : (
            <AlertCircle className="h-5 w-5 shrink-0" />
          )}
          <span>{level3.lastActionFeedback.message}</span>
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
      {level3.status === 'idle' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5">{renderFiveRungLadder()}</div>

          <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center space-y-5">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300">
              <TrendingUp className="h-9 w-9" />
            </div>
            <div className="space-y-2 max-w-xl mx-auto">
              <h2 className="font-display text-2xl font-extrabold text-slate-900 dark:text-slate-50">
                المستوى الثالث والأخير: سلم الخمس درجات
              </h2>
              <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
                يبدأ الفريق الأول ({teamX?.name || 'X'}) ثم يتناوب الفريقان للإجابة خلال{' '}
                <strong className="tabular-nums">{durationTotal} ثانية</strong>. كل إجابة صحيحة تمنح قيمة الدرجة وتُصعّد الفريق سلمة واحدة، وتنتهي المسابقة فور وصول أحد الفريقين إلى الدرجة الخامسة!
              </p>
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                الأسئلة المعتمدة المتوفرة لمرحلة ({level3.grade}): {approvedCount} سؤال
              </p>
            </div>

            {session.role === 'admin' && (
              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleStartOrRestartLevel3}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-800 dark:bg-emerald-600 px-6 py-3 text-sm font-bold text-white hover:bg-emerald-900 dark:hover:bg-emerald-500 cursor-pointer"
                >
                  <Play className="h-4 w-4" />
                  <span>تشغيل المستوى الثالث الآن</span>
                </button>
                <button
                  type="button"
                  onClick={onGoToAdmin}
                  className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-5 py-3 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
                >
                  تعديل الوقت ونقاط الدرجات من لوحة المدير
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* PLAYING VIEW: 5-Rung Ladder + Live Question & Admin Controls */}
      {level3.status === 'playing' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left/Side: 5-Rung Visual Ladder */}
          <div className="lg:col-span-5">{renderFiveRungLadder()}</div>

          {/* Right/Main: Time Bar + Random Question + Admin-Only Judgment */}
          <div className="lg:col-span-7 space-y-5">
            {/* Animated Time Bar (الشريط الزمني) */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm font-bold">
                <span className="text-slate-700 dark:text-slate-200">
                  يلعب الآن:{' '}
                  <strong
                    className={
                      level3.currentTurnSymbol === 'X'
                        ? 'text-blue-700 dark:text-blue-300'
                        : 'text-rose-700 dark:text-rose-300'
                    }
                  >
                    {activeTeam?.name} ({level3.currentTurnSymbol})
                  </strong>
                  {' · '}
                  <span className="text-emerald-700 dark:text-emerald-400">
                    {RUNG_LABELS[targetRungNumber - 1]} (+{targetStepPoints} نقطة)
                  </span>
                </span>
                <span className="font-mono text-base font-extrabold tabular-nums text-slate-900 dark:text-white">
                  {formatClock(remainingSeconds)} / {formatClock(durationTotal)}
                </span>
              </div>

              <div className="h-4 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                <div
                  className={`h-full transition-all duration-500 ${
                    remainingSeconds <= 10 ? 'bg-rose-600' : 'bg-emerald-600'
                  }`}
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            </div>

            {/* Random Question Card */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 space-y-6 shadow-sm">
              {level3.currentQuestion ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                      <span className="rounded-lg bg-indigo-100 dark:bg-indigo-900/50 px-3 py-1 text-indigo-900 dark:text-indigo-200">
                        {level3.currentQuestion.subject}
                      </span>
                      <span className="text-slate-500 dark:text-slate-400">
                        إعداد: {level3.currentQuestion.teacherName}
                      </span>
                    </div>
                    <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                      قيمة هذه الدرجة: +{targetStepPoints} نقطة
                    </span>
                  </div>

                  {/* Question Text */}
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 p-6 sm:p-8 text-center">
                    <p className="font-display text-xl sm:text-3xl font-extrabold text-slate-900 dark:text-white leading-relaxed">
                      {level3.currentQuestion.text}
                    </p>
                  </div>

                  {/* Answer Display Box (Hidden unless Admin clicks "إظهار الإجابة") */}
                  {level3.answerRevealed ? (
                    <div className="rounded-2xl border-2 border-emerald-500 bg-emerald-50 dark:bg-emerald-950/60 p-5 text-center space-y-1">
                      <div className="text-xs font-bold text-emerald-800 dark:text-emerald-300">
                        الإجابة الصحيحة المعتمدة
                      </div>
                      <div className="font-display text-xl sm:text-2xl font-extrabold text-emerald-950 dark:text-white">
                        {level3.currentQuestion.shortAnswer}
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
                    <div className="rounded-2xl border border-indigo-300 dark:border-indigo-700/70 bg-indigo-50/70 dark:bg-indigo-950/30 p-5 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-indigo-200 dark:border-indigo-800/60 pb-3">
                        <span className="font-display text-sm font-extrabold text-indigo-950 dark:text-indigo-200">
                          أزرار التحكم الخاصة بمدير التطبيق (حصرية للمدير)
                        </span>
                        <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                          مرجع الإجابة للمدير:{' '}
                          <strong className="text-emerald-800 dark:text-emerald-300">
                            {level3.currentQuestion.shortAnswer}
                          </strong>
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <button
                          type="button"
                          disabled={busy || level3.answerRevealed}
                          onClick={handleAdminReveal}
                          className={`inline-flex items-center justify-center gap-2 rounded-xl border px-4 py-3 text-sm font-bold transition-colors ${
                            !level3.answerRevealed && !busy
                              ? 'border-sky-600 bg-sky-700 text-white hover:bg-sky-800 cursor-pointer'
                              : 'border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-800/40 text-slate-400 cursor-not-allowed'
                          }`}
                        >
                          <Eye className="h-4 w-4" />
                          <span>
                            {level3.answerRevealed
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
                          <span>صح (+{targetStepPoints} نقطة · صعود)</span>
                        </button>

                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleAdminJudge(false)}
                          className="inline-flex items-center justify-center gap-2 rounded-xl bg-rose-700 hover:bg-rose-800 px-4 py-3 text-sm font-bold text-white transition-colors cursor-pointer"
                        >
                          <XCircle className="h-4 w-4" />
                          <span>خطأ (ينتقل الدور)</span>
                        </button>
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <div className="py-10 text-center space-y-3">
                  <p className="text-base font-bold text-slate-700 dark:text-slate-200">
                    لا توجد أسئلة متاحة حالياً في بنك المستوى الثالث لهذه المرحلة.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* FINISHED CHAMPIONSHIP SUMMARY */}
      {level3.status === 'finished' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5">{renderFiveRungLadder()}</div>

          <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center space-y-6">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300">
              <Trophy className="h-9 w-9" />
            </div>

            <div className="space-y-2">
              <p className="text-xs font-bold text-emerald-700 dark:text-emerald-400">
                وصل{' '}
                {level3.reachedTopBy === 'X'
                  ? teamX?.name || 'الفريق الأول (X)'
                  : teamO?.name || 'الفريق الثاني (O)'}{' '}
                إلى الدرجة الخامسة وأنهى السلم!
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-slate-50">
                {overallLeader
                  ? `بطل المسابقة المتوّج: ${overallLeader}`
                  : 'انتهت البطولة بالتعادل في النقاط المتراكمة!'}
              </h2>
              <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 max-w-xl mx-auto">
                تم احتساب مجموع النقاط المتراكمة عبر جميع المستويات وإعلان النتيجة النهائية للبطولة.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div
                className={`rounded-2xl border p-5 space-y-1.5 ${
                  totalPointsX > totalPointsO
                    ? 'border-amber-400 bg-amber-50/70 dark:bg-amber-950/40 ring-2 ring-amber-400/30'
                    : 'border-blue-200 dark:border-blue-800 bg-blue-50/60 dark:bg-blue-950/40'
                }`}
              >
                <div className="text-xs font-bold text-blue-800 dark:text-blue-300">
                  {teamX?.name || 'الفريق الأول (X)'}
                </div>
                <div className="font-mono text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums">
                  {totalPointsX} نقطة متراكمة
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                  نقاط المستوى الثالث: +{level3.scoreX || 0} (الدرجة {level3.stepX} / 5)
                </div>
              </div>

              <div
                className={`rounded-2xl border p-5 space-y-1.5 ${
                  totalPointsO > totalPointsX
                    ? 'border-amber-400 bg-amber-50/70 dark:bg-amber-950/40 ring-2 ring-amber-400/30'
                    : 'border-rose-200 dark:border-rose-800 bg-rose-50/60 dark:bg-rose-950/40'
                }`}
              >
                <div className="text-xs font-bold text-rose-800 dark:text-rose-300">
                  {teamO?.name || 'الفريق الثاني (O)'}
                </div>
                <div className="font-mono text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums">
                  {totalPointsO} نقطة متراكمة
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                  نقاط المستوى الثالث: +{level3.scoreO || 0} (الدرجة {level3.stepO} / 5)
                </div>
              </div>
            </div>

            {session.role === 'admin' && (
              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleStartOrRestartLevel3}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-800 dark:bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-900 dark:hover:bg-emerald-500 cursor-pointer"
                >
                  <RotateCcw className="h-4 w-4" />
                  <span>إعادة تشغيل المستوى الثالث</span>
                </button>
                <button
                  type="button"
                  onClick={() => resetLevel3ToIdle(level3)}
                  className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-5 py-2.5 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
                >
                  العودة إلى المستوى الأول (X . O)
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
