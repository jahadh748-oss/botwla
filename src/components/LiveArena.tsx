import React, { useEffect, useRef, useState } from 'react';
import {
  Volume2,
  VolumeX,
  Music,
  Mic,
  MicOff,
  Clock,
  Trophy,
  RotateCcw,
  Play,
  Pause,
  CheckCircle2,
  AlertCircle,
  Lock,
  Sparkles,
  Zap,
} from 'lucide-react';
import { AppDatabaseState, UserSession } from '../types/competition';
import {
  resetMatchToIdle,
  selectCellForQuestion,
  startLevel2Match,
  startNewMatch,
  submitAnswer,
  triggerQuestionTimeout,
  updateLiveGameConfig,
} from '../services/firebaseDb';
import { getApprovedQuestionsForCell } from '../utils/gameLogic';
import { getSubjectCellPalette } from '../utils/subjectColors';
import { soundEngine } from '../services/soundEngine';
import { Level2Arena } from './Level2Arena';
import { Level3Arena } from './Level3Arena';
import arenaBannerImg from '../assets/images/arena_banner_1795799572344.jpg';

interface LiveArenaProps {
  dbState: AppDatabaseState;
  session: UserSession;
  onOpenAuth: (tab?: 'admin' | 'teacher' | 'team') => void;
  onGoToAdmin: () => void;
}

const OPTION_LETTERS = ['أ', 'ب', 'ج', 'د'];

export const LiveArena: React.FC<LiveArenaProps> = ({
  dbState,
  session,
  onOpenAuth,
  onGoToAdmin,
}) => {
  const { liveGame, teams, questions, settings } = dbState;

  const teamX = liveGame.teamXId ? teams[liveGame.teamXId] : null;
  const teamO = liveGame.teamOId ? teams[liveGame.teamOId] : null;
  const isFocusQuestionMode = settings?.questionDisplayMode !== 'split';

  const [muted, setMuted] = useState(soundEngine.isMuted());
  const [musicOn, setMusicOn] = useState(soundEngine.isMusicEnabled());
  const [voiceOn, setVoiceOn] = useState(soundEngine.isVoiceEnabled());
  const [adminStageControl, setAdminStageControl] = useState(false);
  const [actionError, setActionError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [remainingSeconds, setRemainingSeconds] = useState<number>(
    liveGame.questionDurationSeconds || 60
  );

  const lastFeedbackTsRef = useRef<number>(
    liveGame.lastFeedback?.timestamp || 0
  );
  const lastMatchStatusRef = useRef<string>(liveGame.status);
  const lastActiveQIdRef = useRef<string | null>(
    liveGame.activeQuestion?.questionId || null
  );
  const timeoutFiredForQRef = useRef<string | null>(null);

  // Sync audio feedback on real-time state transitions
  useEffect(() => {
    const fb = liveGame.lastFeedback;
    if (fb && fb.timestamp !== lastFeedbackTsRef.current) {
      lastFeedbackTsRef.current = fb.timestamp;
      if (liveGame.status !== 'finished') {
        if (fb.type === 'correct') soundEngine.playCorrect();
        else if (fb.type === 'wrong') soundEngine.playWrong();
        else if (fb.type === 'timeout') soundEngine.playTimeout();
      }
    }
  }, [liveGame.lastFeedback, liveGame.status]);

  useEffect(() => {
    if (
      liveGame.status === 'finished' &&
      lastMatchStatusRef.current !== 'finished'
    ) {
      if (liveGame.winner === 'X') {
        soundEngine.playVictory(teamX?.name);
      } else if (liveGame.winner === 'O') {
        soundEngine.playVictory(teamO?.name);
      } else if (liveGame.winner === 'DRAW') {
        soundEngine.playDraw();
      }
    } else if (
      liveGame.status === 'live' &&
      lastMatchStatusRef.current === 'idle'
    ) {
      soundEngine.playStartMatch();
    }
    lastMatchStatusRef.current = liveGame.status;
  }, [liveGame.status, liveGame.winner, teamX?.name, teamO?.name]);

  useEffect(() => {
    const qId = liveGame.activeQuestion?.questionId || null;
    if (qId && qId !== lastActiveQIdRef.current) {
      soundEngine.playCellSelect();
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    }
    lastActiveQIdRef.current = qId;
  }, [liveGame.activeQuestion?.questionId]);

  // Live synchronized countdown timer for active question
  useEffect(() => {
    const aq = liveGame.activeQuestion;
    if (!aq || liveGame.status !== 'live') {
      setRemainingSeconds(liveGame.questionDurationSeconds || 60);
      return;
    }

    const updateTick = () => {
      const elapsedMs = Date.now() - aq.startedAt;
      const left = Math.max(
        0,
        Math.ceil((aq.durationSeconds * 1000 - elapsedMs) / 1000)
      );
      setRemainingSeconds((prev) => {
        if (left !== prev && left > 0 && left <= 10) {
          soundEngine.playTick();
        }
        return left;
      });

      if (left <= 0 && timeoutFiredForQRef.current !== aq.questionId) {
        timeoutFiredForQRef.current = aq.questionId;
        triggerQuestionTimeout(aq.questionId, teams).catch(() => {});
      }
    };

    updateTick();
    const timer = window.setInterval(updateTick, 500);
    return () => window.clearInterval(timer);
  }, [
    liveGame.activeQuestion,
    liveGame.status,
    liveGame.questionDurationSeconds,
    teams,
  ]);

  const activeTeamId =
    liveGame.currentTurn === 'X' ? liveGame.teamXId : liveGame.teamOId;

  const canActNow = (() => {
    if (liveGame.status !== 'live') return false;
    if (session.role === 'team') {
      return session.teamId === activeTeamId;
    }
    if (session.role === 'admin' && adminStageControl) {
      return true;
    }
    return false;
  })();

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

  const handleCellClick = async (cellIndex: number) => {
    if (!canActNow || isSubmitting || liveGame.activeQuestion) return;
    setActionError('');
    setIsSubmitting(true);
    try {
      const res = await selectCellForQuestion(dbState, cellIndex);
      if (!res.ok && res.error) {
        setActionError(res.error);
      }
    } catch {
      setActionError('تعذر الاتصال بقاعدة البيانات. يرجى المحاولة مرة أخرى.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleOptionSelect = async (optIndex: number) => {
    if (!canActNow || isSubmitting || !liveGame.activeQuestion) return;
    setActionError('');
    setIsSubmitting(true);
    try {
      await submitAnswer(dbState, optIndex);
    } catch (err) {
      console.error('submitAnswer failed:', err);
      const msg = err instanceof Error ? err.message : '';
      setActionError(
        msg
          ? `حدث خطأ أثناء إرسال الإجابة: ${msg}`
          : 'حدث خطأ أثناء إرسال الإجابة.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const myTeam =
    session.role === 'team' ? teams[session.teamId] || null : null;

  const isMyTeamInMatch =
    myTeam &&
    (myTeam.id === liveGame.teamXId || myTeam.id === liveGame.teamOId);

  const showQuestionFullFocus =
    isFocusQuestionMode &&
    liveGame.status !== 'finished' &&
    Boolean(liveGame.activeQuestion);

  const renderActiveQuestionCard = () => {
    const aq = liveGame.activeQuestion;
    if (!aq) return null;

    const palette = getSubjectCellPalette(aq.cellIndex);

    return (
      <div className="space-y-5">
        {/* Question Header & Countdown */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
              <span
                className={`inline-block rounded-lg px-2.5 py-1 ${palette.subtle}`}
              >
                {aq.subject}
              </span>
              <span className="text-slate-600 dark:text-slate-300">
                يجيب الآن:{' '}
                <strong className="text-slate-900 dark:text-white">
                  {liveGame.currentTurn === 'X' ? teamX?.name : teamO?.name} (
                  {liveGame.currentTurn})
                </strong>
              </span>
            </div>
            <h3 className="font-display text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-50">
              السؤال المباشر
            </h3>
          </div>

          <div
            className={`flex items-center gap-2 rounded-xl border px-4 py-2 font-mono text-lg font-bold tabular-nums ${
              remainingSeconds <= 10
                ? 'border-rose-300 dark:border-rose-700 bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-200'
                : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
            }`}
          >
            <Clock className="h-4 w-4" />
            <span>{remainingSeconds} ث</span>
          </div>
        </div>

        {/* Timer Progress Bar */}
        <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
          <div
            className={`h-full transition-all duration-500 ${
              remainingSeconds <= 10 ? 'bg-rose-600' : 'bg-emerald-600'
            }`}
            style={{
              width: `${Math.min(
                100,
                (remainingSeconds / (aq.durationSeconds || 60)) * 100
              )}%`,
            }}
          />
        </div>

        {/* Question Text */}
        <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/80 p-5 sm:p-6 border border-slate-200/80 dark:border-slate-700">
          <p className="font-display text-lg sm:text-2xl font-bold text-slate-900 dark:text-white leading-relaxed">
            {aq.text}
          </p>
        </div>

        {/* 4 Options */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          {aq.options.map((opt, idx) => (
            <button
              key={idx}
              type="button"
              disabled={!canActNow || isSubmitting}
              onClick={() => handleOptionSelect(idx)}
              className={`flex items-center gap-3 rounded-xl border p-4 text-right transition-all ${
                canActNow
                  ? 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-emerald-700 dark:hover:border-emerald-500 hover:bg-emerald-50/70 dark:hover:bg-emerald-950/40 cursor-pointer'
                  : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 text-slate-700 dark:text-slate-300 cursor-default'
              }`}
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 dark:bg-slate-700 font-display text-sm font-bold text-slate-800 dark:text-slate-100 shrink-0">
                {OPTION_LETTERS[idx]}
              </span>
              <span className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100">
                {opt}
              </span>
            </button>
          ))}
        </div>

        {!canActNow && (
          <p className="text-xs text-slate-500 dark:text-slate-400 text-center">
            {session.role === 'team'
              ? 'الدور الآن للفريق المنافس لاختيار الإجابة.'
              : session.role === 'admin'
                ? 'بانتظار إجابة الفريق النشط (أو فعّل زر الإدخال من شاشة المدير بالأعلى).'
                : 'أنت تشاهد البث المباشر للمنافسة.'}
          </p>
        )}
      </div>
    );
  };

  if (dbState.activeCompetitionLevel === 2) {
    return (
      <Level2Arena
        dbState={dbState}
        session={session}
        onGoToAdmin={onGoToAdmin}
      />
    );
  }

  if (dbState.activeCompetitionLevel === 3) {
    return (
      <Level3Arena
        dbState={dbState}
        session={session}
        onGoToAdmin={onGoToAdmin}
      />
    );
  }

  const handleLaunchLevel2AfterRound1 = async () => {
    if (session.role !== 'admin' || isSubmitting) return;
    setActionError('');
    setIsSubmitting(true);
    try {
      const nextState: AppDatabaseState = {
        ...dbState,
        level2: {
          ...dbState.level2,
          grade: liveGame.grade,
          teamXId: liveGame.teamXId,
          teamOId: liveGame.teamOId,
        },
      };
      const res = await startLevel2Match(nextState);
      if (!res.ok && res.error) {
        setActionError(res.error);
      }
    } catch {
      setActionError('تعذر تشغيل المستوى الثاني. تحقق من الاتصال.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 space-y-6">
      {/* Arena Toolbar: Sound & Role Status */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3">
        <div className="flex flex-wrap items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
          <span className="font-display font-bold text-slate-900 dark:text-slate-50">
            الجولة الأولى: تقاطع المعلومات (X . O)
          </span>
          <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
            ·
          </span>
          <span>المرحلة: {liveGame.grade}</span>
          <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
            ·
          </span>
          <span className="tabular-nums">
            وقت السؤال: {liveGame.questionDurationSeconds} ثانية
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {session.role === 'admin' && liveGame.status === 'live' && (
            <button
              type="button"
              onClick={() => setAdminStageControl((prev) => !prev)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold border transition-colors whitespace-nowrap cursor-pointer ${
                adminStageControl
                  ? 'border-amber-600 bg-amber-50 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200'
                  : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
              }`}
            >
              {adminStageControl
                ? 'تحكم المنصة مفعّل (المدير)'
                : 'تفعيل الإدخال من شاشة المدير'}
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

      {/* IDLE / WAITING LOBBY */}
      {liveGame.status === 'idle' && (
        <div className="space-y-6">
          <div className="relative overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-900">
            <img
              src={arenaBannerImg}
              alt="قاعة بطولة متوسطة الحمزة للبنين للمسابقات التعليمية"
              referrerPolicy="no-referrer"
              className="h-72 sm:h-80 w-full object-cover opacity-65"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/95 via-slate-950/60 to-slate-950/30" />
            <div className="absolute inset-0 flex flex-col justify-end p-6 sm:p-10 text-white">
              <p className="text-sm font-medium text-amber-300 mb-2">
                المنافسات التعليمية المباشرة · المستوى الأول
              </p>
              <h1 className="font-display text-2xl sm:text-4xl font-extrabold max-w-2xl leading-tight">
                بطولة متوسطة الحمزة للبنين للمسابقات التعليمية
              </h1>
              <p className="mt-2 max-w-2xl text-sm sm:text-base text-slate-200 leading-relaxed">
                مسابقة تقاطع المعلومات (X . O) بنظام المواجهة المباشرة بين فريقين عبر شبكة المواد الدراسية التسع.
              </p>

              <div className="mt-5 flex flex-wrap items-center gap-3">
                {session.role === 'guest' && (
                  <>
                    <button
                      type="button"
                      onClick={() => onOpenAuth('team')}
                      className="rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-emerald-500 whitespace-nowrap cursor-pointer"
                    >
                      دخول بوابة المتنافسين
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenAuth('teacher')}
                      className="rounded-xl border border-white/30 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white backdrop-blur-xs transition-colors hover:bg-white/20 whitespace-nowrap cursor-pointer"
                    >
                      بوابة المدرس
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenAuth('admin')}
                      className="rounded-xl border border-white/30 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white backdrop-blur-xs transition-colors hover:bg-white/20 whitespace-nowrap cursor-pointer"
                    >
                      بوابة المدير
                    </button>
                  </>
                )}

                {session.role === 'admin' && (
                  <button
                    type="button"
                    onClick={onGoToAdmin}
                    className="rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-bold text-slate-950 transition-colors hover:bg-amber-400 whitespace-nowrap cursor-pointer"
                  >
                    إعداد وتشغيل المسابقة من لوحة المدير
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Team Waiting Status Banner */}
          {myTeam && (
            <div className="rounded-2xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <h2 className="font-display text-lg font-bold text-emerald-950 dark:text-emerald-100">
                  مرحباً بكم: {myTeam.name}
                </h2>
                <p className="mt-1 text-sm text-emerald-900 dark:text-emerald-200">
                  المرحلة: {myTeam.grade} · الرصيد المحفوظ:{' '}
                  <span className="font-mono font-bold tabular-nums">
                    {myTeam.points}
                  </span>{' '}
                  نقطة
                </p>
              </div>
              <div className="text-sm font-semibold text-emerald-900 dark:text-emerald-200">
                {isMyTeamInMatch ? (
                  <span>
                    مجموعتكم مرشحة لهذه الجولة (
                    {myTeam.id === liveGame.teamXId
                      ? 'المتنافس الأول X'
                      : 'المتنافس الثاني O'}
                    ) — بانتظار تشغيل اللعبة من قبل المدير.
                  </span>
                ) : (
                  <span>
                    بانتظار اختيار الفرق وتشغيل المسابقة من بوابة المدير.
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Match Setup Preview */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-50">
                الفرق المرشحة للجولة
              </h2>
              <div className="space-y-3">
                <div className="rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50/60 dark:bg-blue-950/40 p-4">
                  <div className="text-xs font-semibold text-blue-800 dark:text-blue-300">
                    المتنافس الأول (علامة X)
                  </div>
                  <div className="mt-1 font-display text-base font-bold text-slate-900 dark:text-slate-100">
                    {teamX ? teamX.name : 'لم يُحدد بعد من المدير'}
                  </div>
                  {teamX && (
                    <div className="mt-1 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                      الرصيد: {teamX.points} نقطة
                    </div>
                  )}
                </div>

                <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50/60 dark:bg-rose-950/40 p-4">
                  <div className="text-xs font-semibold text-rose-800 dark:text-rose-300">
                    المتنافس الثاني (علامة O)
                  </div>
                  <div className="mt-1 font-display text-base font-bold text-slate-900 dark:text-slate-100">
                    {teamO ? teamO.name : 'لم يُحدد بعد من المدير'}
                  </div>
                  {teamO && (
                    <div className="mt-1 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                      الرصيد: {teamO.points} نقطة
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="lg:col-span-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-50">
                  توزيع المواد في شبكة تقاطع المعلومات ({liveGame.grade})
                </h2>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  9 خانات ملونة
                </span>
              </div>
              <div className="grid grid-cols-3 gap-3">
                {liveGame.board.map((cell) => {
                  const count = getApprovedQuestionsForCell(
                    questions,
                    liveGame.grade,
                    cell.subject,
                    liveGame.level
                  ).length;
                  const palette = getSubjectCellPalette(cell.index);
                  return (
                    <div
                      key={cell.index}
                      className={`flex flex-col items-center justify-center rounded-xl border p-4 text-center min-h-[92px] shadow-xs ${palette.subtle}`}
                    >
                      <span className="font-display text-sm sm:text-base font-extrabold text-white">
                        {cell.subject}
                      </span>
                      <span className="mt-1 text-xs text-white/90 tabular-nums font-medium">
                        {count} سؤال معتمد
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* LIVE / PAUSED / FINISHED ARENA */}
      {liveGame.status !== 'idle' && (
        <div className="space-y-6">
          {/* Dual Team Scoreboard */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-stretch">
            {/* Team X Card */}
            <div
              className={`rounded-2xl border p-5 transition-all ${
                liveGame.status === 'live' && liveGame.currentTurn === 'X'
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
                      المتنافس الأول
                    </div>
                    <div className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-slate-50">
                      {teamX?.name || 'الفريق الأول'}
                    </div>
                  </div>
                </div>
                <div className="text-left">
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    النقاط
                  </div>
                  <div className="font-mono text-xl font-bold text-slate-900 dark:text-white tabular-nums">
                    {teamX?.points ?? 0}
                  </div>
                </div>
              </div>
              {liveGame.status === 'live' && liveGame.currentTurn === 'X' && (
                <div className="mt-3 flex items-center gap-1.5 text-xs font-bold text-blue-800 dark:text-blue-300">
                  <Sparkles className="h-4 w-4" />
                  <span>الدور الحالي لاختيار خانة والإجابة</span>
                </div>
              )}
            </div>

            {/* Center Match Status */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col items-center justify-center text-center">
              <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                حالة الجولة · {liveGame.grade}
              </div>
              <div className="mt-1 font-display text-xl font-extrabold text-slate-900 dark:text-slate-50">
                {liveGame.status === 'live' && 'المسابقة جارية الآن'}
                {liveGame.status === 'paused' && 'المسابقة متوقفة مؤقتاً'}
                {liveGame.status === 'finished' &&
                  (liveGame.winner === 'DRAW'
                    ? 'انتهت بالتعادل (+50 نقطة لكل فريق)'
                    : `الفائز: ${
                        liveGame.winner === 'X' ? teamX?.name : teamO?.name
                      } (+100 نقطة)`)}
              </div>

              {session.role === 'admin' && (
                <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                  {liveGame.status === 'live' && (
                    <button
                      type="button"
                      onClick={() =>
                        updateLiveGameConfig({ status: 'paused' })
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
                    >
                      <Pause className="h-3.5 w-3.5" />
                      <span>إيقاف مؤقت</span>
                    </button>
                  )}
                  {liveGame.status === 'paused' && (
                    <button
                      type="button"
                      onClick={() => updateLiveGameConfig({ status: 'live' })}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 cursor-pointer"
                    >
                      <Play className="h-3.5 w-3.5" />
                      <span>استئناف</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => startNewMatch(liveGame)}
                    className="inline-flex items-center gap-1 rounded-lg border border-emerald-700 dark:border-emerald-500 bg-emerald-50 dark:bg-emerald-950/60 px-3 py-1.5 text-xs font-semibold text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>جولة جديدة</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => resetMatchToIdle(liveGame)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                  >
                    <span>إنهاء</span>
                  </button>
                </div>
              )}
            </div>

            {/* Team O Card */}
            <div
              className={`rounded-2xl border p-5 transition-all ${
                liveGame.status === 'live' && liveGame.currentTurn === 'O'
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
                    النقاط
                  </div>
                  <div className="font-mono text-xl font-bold text-slate-900 dark:text-white tabular-nums">
                    {teamO?.points ?? 0}
                  </div>
                </div>
              </div>
              {liveGame.status === 'live' && liveGame.currentTurn === 'O' && (
                <div className="mt-3 flex items-center gap-1.5 text-xs font-bold text-rose-800 dark:text-rose-300">
                  <Sparkles className="h-4 w-4" />
                  <span>الدور الحالي لاختيار خانة والإجابة</span>
                </div>
              )}
            </div>
          </div>

          {/* Last Turn Feedback */}
          {liveGame.lastFeedback && (
            <div
              className={`rounded-xl border px-4 py-3 flex items-center gap-3 text-sm font-medium ${
                liveGame.lastFeedback.type === 'correct'
                  ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-200'
                  : 'border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 text-amber-900 dark:text-amber-200'
              }`}
            >
              {liveGame.lastFeedback.type === 'correct' ? (
                <CheckCircle2 className="h-5 w-5 text-emerald-700 dark:text-emerald-400 shrink-0" />
              ) : (
                <AlertCircle className="h-5 w-5 text-amber-700 dark:text-amber-400 shrink-0" />
              )}
              <span>{liveGame.lastFeedback.message}</span>
            </div>
          )}

          {actionError && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/60 px-4 py-3 text-sm font-medium text-rose-800 dark:text-rose-200"
            >
              {actionError}
            </div>
          )}

          {/* FULL-FOCUS DIRECT QUESTION VIEW (when enabled by Admin and question is active) */}
          {showQuestionFullFocus ? (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 shadow-sm">
              {renderActiveQuestionCard()}
            </div>
          ) : (
            /* BOARD VIEW (or Split View) */
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* 3x3 Colorful Knowledge Grid */}
              <div
                className={`${
                  isFocusQuestionMode && liveGame.status !== 'finished'
                    ? 'lg:col-span-8'
                    : 'lg:col-span-6'
                } rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6`}
              >
                <div className="flex items-center justify-between mb-4">
                  <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-50">
                    لوحة تقاطع المعلومات (X . O)
                  </h2>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    {liveGame.includeDiagonals
                      ? 'الفوز: خط أفقي أو عمودي أو قطري'
                      : 'الفوز: خط أفقي أو عمودي متصل'}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-3 sm:gap-4">
                  {liveGame.board.map((cell) => {
                    const isWinningCell = liveGame.winningLine?.includes(
                      cell.index
                    );
                    const isActiveCell =
                      liveGame.activeQuestion?.cellIndex === cell.index;
                    const approvedCount = getApprovedQuestionsForCell(
                      questions,
                      liveGame.grade,
                      cell.subject,
                      liveGame.level
                    ).length;

                    const clickable =
                      canActNow &&
                      !cell.locked &&
                      !liveGame.activeQuestion &&
                      !isSubmitting;

                    const palette = getSubjectCellPalette(cell.index);

                    return (
                      <button
                        key={cell.index}
                        type="button"
                        disabled={!clickable}
                        onClick={() => handleCellClick(cell.index)}
                        className={`relative flex flex-col items-center justify-center rounded-2xl border p-3 sm:p-5 text-center transition-all min-h-[115px] sm:min-h-[135px] ${
                          isWinningCell
                            ? 'border-amber-400 bg-amber-500 text-slate-950 ring-4 ring-amber-400/50'
                            : cell.locked && cell.owner === 'X'
                              ? 'border-blue-800 bg-blue-700 text-white ring-2 ring-blue-400/40 cursor-not-allowed'
                              : cell.locked && cell.owner === 'O'
                                ? 'border-rose-800 bg-rose-700 text-white ring-2 ring-rose-400/40 cursor-not-allowed'
                                : isActiveCell
                                  ? `${palette.card} ring-4 ring-emerald-400`
                                  : clickable
                                    ? `${palette.card} hover:-translate-y-0.5 shadow-sm cursor-pointer`
                                    : `${palette.subtle} opacity-95 cursor-default`
                        }`}
                      >
                        {cell.locked && cell.owner ? (
                          <>
                            <span className="font-display text-4xl sm:text-5xl font-black leading-none text-white">
                              {cell.owner}
                            </span>
                            <span className="mt-2 text-xs font-bold text-white/95 line-clamp-1">
                              {cell.subject}
                            </span>
                            <span className="mt-1 inline-flex items-center gap-1 text-[11px] text-white/85">
                              <Lock className="h-3 w-3" />
                              <span>مقفلة</span>
                            </span>
                          </>
                        ) : (
                          <>
                            <span className="font-display text-sm sm:text-base font-extrabold text-white leading-snug">
                              {cell.subject}
                            </span>
                            <span className="mt-2 text-xs text-white/90 tabular-nums font-medium">
                              {approvedCount} سؤال
                            </span>
                            {clickable && (
                              <span className="mt-2 text-[11px] font-bold text-white underline underline-offset-4">
                                اختر المادة
                              </span>
                            )}
                          </>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Side Panel: Outcome / Turn Instructions / Split Question */}
              <div
                className={`${
                  isFocusQuestionMode && liveGame.status !== 'finished'
                    ? 'lg:col-span-4'
                    : 'lg:col-span-6'
                } ${
                  liveGame.activeQuestion ? 'order-first lg:order-none' : ''
                } rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 min-h-[320px] flex flex-col justify-between`}
              >
                {liveGame.status === 'finished' ? (
                  <div className="flex flex-col items-center justify-center text-center py-8 space-y-4">
                    <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300">
                      <Trophy className="h-9 w-9" />
                    </div>
                    <h3 className="font-display text-2xl font-extrabold text-slate-900 dark:text-slate-50">
                      {liveGame.winner === 'DRAW'
                        ? 'انتهت الجولة بالتعادل!'
                        : `مبروك الفوز: ${
                            liveGame.winner === 'X' ? teamX?.name : teamO?.name
                          }`}
                    </h3>
                    <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 max-w-md leading-relaxed">
                      {liveGame.winner === 'DRAW'
                        ? 'لم يتمكن أي من الفريقين من تكوين خط متصل، لذا حصل كل فريق على 50 نقطة تُضاف إلى رصيده المحفوظ.'
                        : 'تم تكوين خط متصل بنجاح! تم إضافة 100 نقطة إلى رصيد الفريق الفائز وحفظ النتيجة في سجل البطولة.'}
                    </p>
                    <div className="grid grid-cols-2 gap-4 w-full max-w-sm pt-2">
                      <div className="rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/40 p-3">
                        <div className="text-xs font-semibold text-blue-800 dark:text-blue-300">
                          {teamX?.name}
                        </div>
                        <div className="mt-1 font-mono text-lg font-bold text-slate-900 dark:text-white tabular-nums">
                          {teamX?.points ?? 0} نقطة
                        </div>
                      </div>
                      <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/40 p-3">
                        <div className="text-xs font-semibold text-rose-800 dark:text-rose-300">
                          {teamO?.name}
                        </div>
                        <div className="mt-1 font-mono text-lg font-bold text-slate-900 dark:text-white tabular-nums">
                          {teamO?.points ?? 0} نقطة
                        </div>
                      </div>
                    </div>

                    {session.role === 'admin' && (
                      <div className="pt-3 w-full max-w-sm">
                        <button
                          type="button"
                          disabled={isSubmitting}
                          onClick={handleLaunchLevel2AfterRound1}
                          className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-400 px-5 py-3 text-sm font-extrabold text-slate-950 transition-colors cursor-pointer"
                        >
                          <Zap className="h-4 w-4" />
                          <span>تشغيل المستوى الثاني (الجولة السريعة)</span>
                        </button>
                      </div>
                    )}
                  </div>
                ) : liveGame.activeQuestion ? (
                  renderActiveQuestionCard()
                ) : (
                  <div className="flex flex-col items-center justify-center text-center py-10 space-y-3">
                    <div
                      className={`flex h-14 w-14 items-center justify-center rounded-2xl font-display text-2xl font-extrabold text-white ${
                        liveGame.currentTurn === 'X'
                          ? 'bg-blue-700'
                          : 'bg-rose-700'
                      }`}
                    >
                      {liveGame.currentTurn}
                    </div>
                    <h3 className="font-display text-xl font-bold text-slate-900 dark:text-slate-50">
                      دور{' '}
                      {liveGame.currentTurn === 'X'
                        ? teamX?.name
                        : teamO?.name}
                    </h3>
                    <p className="text-sm text-slate-600 dark:text-slate-300 max-w-md leading-relaxed">
                      {canActNow
                        ? 'اختر إحدى الخانات الملونة من شبكة المواد ليظهر لكم السؤال المباشر فوراً.'
                        : 'بانتظار قيام الفريق صاحب الدور باختيار مادة تعليمية من اللوحة.'}
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
