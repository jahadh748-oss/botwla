import {
  ref,
  onValue,
  set,
  update,
  remove,
  runTransaction,
} from 'firebase/database';
import { rtdb } from '../config/firebase';
import {
  AppDatabaseState,
  AppSettings,
  BoardCell,
  DEFAULT_SUBJECTS,
  GradeLevel,
  Level2QuestionView,
  Level2State,
  Level3State,
  LiveGameState,
  MatchHistoryEntry,
  QuestionItem,
  SubmissionBatch,
  Teacher,
  Team,
} from '../types/competition';
import {
  checkBoardOutcome,
  pickNonRepeatingLevel2Question,
  pickNonRepeatingLevel3Question,
  pickNonRepeatingQuestion,
} from '../utils/gameLogic';

const ROOT_PATH = 'alhamza_championship';

function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

export function createDefaultBoard(subjects: string[] = DEFAULT_SUBJECTS): BoardCell[] {
  return Array.from({ length: 9 }, (_, index) => ({
    index,
    subject: subjects[index] || DEFAULT_SUBJECTS[index] || `مادة ${index + 1}`,
    owner: null,
    locked: false,
  }));
}

export function createDefaultLiveGame(subjects: string[] = DEFAULT_SUBJECTS): LiveGameState {
  return {
    status: 'idle',
    level: 1,
    grade: 'الأول متوسط',
    questionDurationSeconds: 60,
    includeDiagonals: false,
    teamXId: null,
    teamOId: null,
    currentTurn: 'X',
    board: createDefaultBoard(subjects),
    activeQuestion: null,
    lastFeedback: null,
    winner: null,
    winningLine: null,
    usedQuestionIdsBySubject: {},
    startedAt: null,
    updatedAt: Date.now(),
  };
}

export function createDefaultLevel2State(): Level2State {
  return {
    status: 'idle',
    grade: 'الأول متوسط',
    durationSeconds: 240,
    pointsPerQuestion: 10,
    teamXId: null,
    teamOId: null,
    currentTurnSymbol: 'O',
    turnStartedAt: null,
    skipsRemaining: 2,
    answerRevealed: false,
    currentQuestion: null,
    usedQuestionIds: [],
    scoreO: 0,
    scoreX: 0,
    correctCountO: 0,
    correctCountX: 0,
    wrongCountO: 0,
    wrongCountX: 0,
    lastActionFeedback: null,
    updatedAt: Date.now(),
  };
}

export function createDefaultLevel3State(): Level3State {
  return {
    status: 'idle',
    grade: 'الأول متوسط',
    durationSeconds: 30,
    stepPoints: [5, 10, 15, 20, 25],
    teamXId: null,
    teamOId: null,
    currentTurnSymbol: 'X',
    stepX: 0,
    stepO: 0,
    scoreX: 0,
    scoreO: 0,
    questionStartedAt: null,
    answerRevealed: false,
    currentQuestion: null,
    usedQuestionIds: [],
    reachedTopBy: null,
    lastActionFeedback: null,
    updatedAt: Date.now(),
  };
}

export function createEmptyDatabaseState(): AppDatabaseState {
  return {
    teachers: {},
    teams: {},
    questions: {},
    batches: {},
    subjects: [...DEFAULT_SUBJECTS],
    activeCompetitionLevel: 1,
    liveGame: createDefaultLiveGame(DEFAULT_SUBJECTS),
    level2: createDefaultLevel2State(),
    level3: createDefaultLevel3State(),
    matchHistory: {},
    settings: {
      themeMode: 'light',
      questionDisplayMode: 'focus',
    },
  };
}

function normalizeState(raw: Partial<AppDatabaseState> | null): AppDatabaseState {
  if (!raw) return createEmptyDatabaseState();

  const subjects =
    Array.isArray(raw.subjects) && raw.subjects.length > 0
      ? raw.subjects
      : [...DEFAULT_SUBJECTS];

  const rawGame = raw.liveGame;
  const normalizedBoard: BoardCell[] = Array.from({ length: 9 }, (_, idx) => {
    const cell = rawGame?.board?.[idx];
    return {
      index: idx,
      subject: cell?.subject || subjects[idx] || DEFAULT_SUBJECTS[idx],
      owner: cell?.owner === 'X' || cell?.owner === 'O' ? cell.owner : null,
      locked: Boolean(cell?.locked),
      ...(cell?.answeredByTeamName
        ? { answeredByTeamName: cell.answeredByTeamName }
        : {}),
    };
  });

  const liveGame: LiveGameState = {
    status: rawGame?.status || 'idle',
    level: rawGame?.level || 1,
    grade: rawGame?.grade || 'الأول متوسط',
    questionDurationSeconds: rawGame?.questionDurationSeconds || 60,
    includeDiagonals: Boolean(rawGame?.includeDiagonals),
    teamXId: rawGame?.teamXId || null,
    teamOId: rawGame?.teamOId || null,
    currentTurn: rawGame?.currentTurn === 'O' ? 'O' : 'X',
    board: normalizedBoard,
    activeQuestion: rawGame?.activeQuestion || null,
    lastFeedback: rawGame?.lastFeedback || null,
    winner: rawGame?.winner || null,
    winningLine: Array.isArray(rawGame?.winningLine) ? rawGame.winningLine : null,
    usedQuestionIdsBySubject: rawGame?.usedQuestionIdsBySubject || {},
    startedAt: rawGame?.startedAt || null,
    updatedAt: rawGame?.updatedAt || Date.now(),
  };

  // Normalize questions options tuple
  const rawQuestions = raw.questions || {};
  const normalizedQuestions: Record<string, QuestionItem> = {};
  for (const [id, q] of Object.entries(rawQuestions)) {
    if (!q) continue;
    normalizedQuestions[id] = {
      ...q,
      options: [
        q.options?.[0] || '',
        q.options?.[1] || '',
        q.options?.[2] || '',
        q.options?.[3] || '',
      ],
    };
  }

  const rawL2 = raw.level2;
  const level2: Level2State = {
    status: rawL2?.status || 'idle',
    grade: rawL2?.grade || liveGame.grade || 'الأول متوسط',
    durationSeconds: rawL2?.durationSeconds || 240,
    pointsPerQuestion: rawL2?.pointsPerQuestion ?? 10,
    teamXId: rawL2?.teamXId ?? liveGame.teamXId ?? null,
    teamOId: rawL2?.teamOId ?? liveGame.teamOId ?? null,
    currentTurnSymbol: rawL2?.currentTurnSymbol === 'X' ? 'X' : 'O',
    turnStartedAt: rawL2?.turnStartedAt || null,
    skipsRemaining:
      typeof rawL2?.skipsRemaining === 'number' ? rawL2.skipsRemaining : 2,
    answerRevealed: Boolean(rawL2?.answerRevealed),
    currentQuestion: rawL2?.currentQuestion || null,
    usedQuestionIds: Array.isArray(rawL2?.usedQuestionIds)
      ? rawL2.usedQuestionIds
      : [],
    scoreO: rawL2?.scoreO || 0,
    scoreX: rawL2?.scoreX || 0,
    correctCountO: rawL2?.correctCountO || 0,
    correctCountX: rawL2?.correctCountX || 0,
    wrongCountO: rawL2?.wrongCountO || 0,
    wrongCountX: rawL2?.wrongCountX || 0,
    lastActionFeedback: rawL2?.lastActionFeedback || null,
    updatedAt: rawL2?.updatedAt || Date.now(),
  };

  const rawL3 = raw.level3;
  const rawSteps = Array.isArray(rawL3?.stepPoints) ? rawL3.stepPoints : [];
  const stepPoints: [number, number, number, number, number] = [
    Number(rawSteps[0]) > 0 ? Number(rawSteps[0]) : 5,
    Number(rawSteps[1]) > 0 ? Number(rawSteps[1]) : 10,
    Number(rawSteps[2]) > 0 ? Number(rawSteps[2]) : 15,
    Number(rawSteps[3]) > 0 ? Number(rawSteps[3]) : 20,
    Number(rawSteps[4]) > 0 ? Number(rawSteps[4]) : 25,
  ];
  const level3: Level3State = {
    status: rawL3?.status || 'idle',
    grade: rawL3?.grade || level2.grade || liveGame.grade || 'الأول متوسط',
    durationSeconds: rawL3?.durationSeconds || 30,
    stepPoints,
    teamXId: rawL3?.teamXId ?? level2.teamXId ?? liveGame.teamXId ?? null,
    teamOId: rawL3?.teamOId ?? level2.teamOId ?? liveGame.teamOId ?? null,
    currentTurnSymbol: rawL3?.currentTurnSymbol === 'O' ? 'O' : 'X',
    stepX: typeof rawL3?.stepX === 'number' ? rawL3.stepX : 0,
    stepO: typeof rawL3?.stepO === 'number' ? rawL3.stepO : 0,
    scoreX: rawL3?.scoreX || 0,
    scoreO: rawL3?.scoreO || 0,
    questionStartedAt: rawL3?.questionStartedAt || null,
    answerRevealed: Boolean(rawL3?.answerRevealed),
    currentQuestion: rawL3?.currentQuestion || null,
    usedQuestionIds: Array.isArray(rawL3?.usedQuestionIds)
      ? rawL3.usedQuestionIds
      : [],
    reachedTopBy:
      rawL3?.reachedTopBy === 'X' || rawL3?.reachedTopBy === 'O'
        ? rawL3.reachedTopBy
        : null,
    lastActionFeedback: rawL3?.lastActionFeedback || null,
    updatedAt: rawL3?.updatedAt || Date.now(),
  };

  const settings: AppSettings = {
    themeMode: raw.settings?.themeMode === 'dark' ? 'dark' : 'light',
    questionDisplayMode:
      raw.settings?.questionDisplayMode === 'split' ? 'split' : 'focus',
  };

  const activeCompetitionLevel: 1 | 2 | 3 =
    raw.activeCompetitionLevel === 3
      ? 3
      : raw.activeCompetitionLevel === 2
        ? 2
        : 1;

  return {
    teachers: raw.teachers || {},
    teams: raw.teams || {},
    questions: normalizedQuestions,
    batches: raw.batches || {},
    subjects,
    activeCompetitionLevel,
    liveGame,
    level2,
    level3,
    matchHistory: raw.matchHistory || {},
    settings,
  };
}

export function subscribeToChampionship(
  onData: (state: AppDatabaseState) => void,
  onError: (err: Error) => void
): () => void {
  const rootRef = ref(rtdb, ROOT_PATH);
  let initialized = false;

  const unsubscribe = onValue(
    rootRef,
    (snapshot) => {
      const val = snapshot.val();
      if (!val && !initialized) {
        initialized = true;
        const initial = createEmptyDatabaseState();
        set(rootRef, initial).catch((err) => onError(err));
        onData(initial);
        return;
      }
      initialized = true;
      onData(normalizeState(val));
    },
    (error) => {
      onError(error);
    }
  );

  return unsubscribe;
}

export function generateId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

// ---------- Teachers CRUD ----------
export async function saveTeacher(teacher: Teacher): Promise<void> {
  await set(ref(rtdb, `${ROOT_PATH}/teachers/${teacher.id}`), teacher);
}

export async function deleteTeacher(teacherId: string): Promise<void> {
  await remove(ref(rtdb, `${ROOT_PATH}/teachers/${teacherId}`));
}

// ---------- Teams CRUD ----------
export async function saveTeam(team: Team): Promise<void> {
  await set(ref(rtdb, `${ROOT_PATH}/teams/${team.id}`), team);
}

export async function deleteTeam(teamId: string): Promise<void> {
  await remove(ref(rtdb, `${ROOT_PATH}/teams/${teamId}`));
}

export async function resetAllContestantScores(
  state: AppDatabaseState
): Promise<void> {
  const now = Date.now();
  const updates: Record<string, unknown> = {
    [`${ROOT_PATH}/level2/scoreO`]: 0,
    [`${ROOT_PATH}/level2/scoreX`]: 0,
    [`${ROOT_PATH}/level2/correctCountO`]: 0,
    [`${ROOT_PATH}/level2/correctCountX`]: 0,
    [`${ROOT_PATH}/level2/wrongCountO`]: 0,
    [`${ROOT_PATH}/level2/wrongCountX`]: 0,
    [`${ROOT_PATH}/level2/updatedAt`]: now,
    [`${ROOT_PATH}/level3/scoreX`]: 0,
    [`${ROOT_PATH}/level3/scoreO`]: 0,
    [`${ROOT_PATH}/level3/stepX`]: 0,
    [`${ROOT_PATH}/level3/stepO`]: 0,
    [`${ROOT_PATH}/level3/reachedTopBy`]: null,
    [`${ROOT_PATH}/level3/updatedAt`]: now,
    [`${ROOT_PATH}/liveGame/updatedAt`]: now,
    [`${ROOT_PATH}/matchHistory`]: null,
  };

  for (const teamId of Object.keys(state.teams || {})) {
    updates[`${ROOT_PATH}/teams/${teamId}/points`] = 0;
    updates[`${ROOT_PATH}/teams/${teamId}/wins`] = 0;
    updates[`${ROOT_PATH}/teams/${teamId}/draws`] = 0;
    updates[`${ROOT_PATH}/teams/${teamId}/matchesPlayed`] = 0;
  }

  await update(ref(rtdb), stripUndefined(updates));
}

// ---------- Subjects Management ----------
export async function saveSubjects(subjects: string[]): Promise<void> {
  await set(ref(rtdb, `${ROOT_PATH}/subjects`), subjects);
}

// ---------- Questions & Batches CRUD ----------
export async function saveQuestion(question: QuestionItem): Promise<void> {
  const clean: QuestionItem = stripUndefined({
    ...question,
    updatedAt: Date.now(),
  });
  await set(ref(rtdb, `${ROOT_PATH}/questions/${question.id}`), clean);
}

export async function deleteQuestion(questionId: string): Promise<void> {
  await remove(ref(rtdb, `${ROOT_PATH}/questions/${questionId}`));
}

export async function submitTeacherBatch(
  teacher: Teacher,
  grade: GradeLevel,
  level: number,
  draftQuestions: QuestionItem[]
): Promise<void> {
  const batchId = generateId('batch');
  const now = Date.now();
  const updates: Record<string, unknown> = {};
  const questionIds: string[] = [];

  for (const q of draftQuestions) {
    questionIds.push(q.id);
    updates[`${ROOT_PATH}/questions/${q.id}`] = {
      ...q,
      grade,
      level,
      status: 'submitted',
      batchId,
      adminNote: '',
      updatedAt: now,
    };
  }

  const batch: SubmissionBatch = {
    id: batchId,
    teacherId: teacher.id,
    teacherName: teacher.name,
    subject: teacher.subject,
    grade,
    level,
    status: 'submitted',
    questionIds,
    submittedAt: now,
  };
  updates[`${ROOT_PATH}/batches/${batchId}`] = batch;

  await update(ref(rtdb), stripUndefined(updates));
}

export async function approveBatchQuestions(batch: SubmissionBatch): Promise<void> {
  const now = Date.now();
  const updates: Record<string, unknown> = {};
  for (const qId of batch.questionIds || []) {
    updates[`${ROOT_PATH}/questions/${qId}/status`] = 'approved';
    updates[`${ROOT_PATH}/questions/${qId}/updatedAt`] = now;
  }
  updates[`${ROOT_PATH}/batches/${batch.id}/status`] = 'approved';
  await update(ref(rtdb), updates);
}

export async function returnBatchToTeacher(
  batch: SubmissionBatch,
  note: string
): Promise<void> {
  const now = Date.now();
  const updates: Record<string, unknown> = {};
  for (const qId of batch.questionIds || []) {
    updates[`${ROOT_PATH}/questions/${qId}/status`] = 'rejected';
    updates[`${ROOT_PATH}/questions/${qId}/adminNote`] = note;
    updates[`${ROOT_PATH}/questions/${qId}/updatedAt`] = now;
  }
  updates[`${ROOT_PATH}/batches/${batch.id}/status`] = 'returned';
  updates[`${ROOT_PATH}/batches/${batch.id}/adminNote`] = note;
  await update(ref(rtdb), updates);
}

export async function approveAllSubmittedQuestions(
  questions: QuestionItem[]
): Promise<void> {
  const now = Date.now();
  const updates: Record<string, unknown> = {};
  for (const q of questions) {
    updates[`${ROOT_PATH}/questions/${q.id}/status`] = 'approved';
    updates[`${ROOT_PATH}/questions/${q.id}/updatedAt`] = now;
  }
  await update(ref(rtdb), updates);
}

// ---------- Global Admin Display Settings ----------
export async function updateAppSettings(
  partial: Partial<AppSettings>
): Promise<void> {
  const updates: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(partial)) {
    if (v !== undefined) {
      updates[`${ROOT_PATH}/settings/${k}`] = v;
    }
  }
  await update(ref(rtdb), updates);
}

// ---------- Live Game Operations ----------
export async function updateLiveGameConfig(
  partial: Partial<LiveGameState>
): Promise<void> {
  const updates: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(partial)) {
    if (v !== undefined) {
      updates[`${ROOT_PATH}/liveGame/${k}`] = stripUndefined(v);
    }
  }
  updates[`${ROOT_PATH}/liveGame/updatedAt`] = Date.now();
  await update(ref(rtdb), updates);
}

export async function startNewMatch(
  currentGame: LiveGameState
): Promise<void> {
  const freshBoard = currentGame.board.map((cell, idx) => ({
    index: idx,
    subject: cell.subject,
    owner: null,
    locked: false,
  }));

  const nextGame: LiveGameState = {
    ...currentGame,
    status: 'live',
    currentTurn: 'X',
    board: freshBoard,
    activeQuestion: null,
    lastFeedback: null,
    winner: null,
    winningLine: null,
    startedAt: Date.now(),
    updatedAt: Date.now(),
  };

  await set(ref(rtdb, `${ROOT_PATH}/liveGame`), stripUndefined(nextGame));
  await set(ref(rtdb, `${ROOT_PATH}/activeCompetitionLevel`), 1);
}

export async function resetMatchToIdle(
  currentGame: LiveGameState
): Promise<void> {
  const freshBoard = currentGame.board.map((cell, idx) => ({
    index: idx,
    subject: cell.subject,
    owner: null,
    locked: false,
  }));

  await set(ref(rtdb, `${ROOT_PATH}/liveGame`), {
    ...currentGame,
    status: 'idle',
    currentTurn: 'X',
    board: freshBoard,
    activeQuestion: null,
    lastFeedback: null,
    winner: null,
    winningLine: null,
    startedAt: null,
    updatedAt: Date.now(),
  });
}

// ---------- Level 2 (Speed Round) Operations ----------
export async function setActiveCompetitionLevel(
  level: 1 | 2 | 3
): Promise<void> {
  await set(ref(rtdb, `${ROOT_PATH}/activeCompetitionLevel`), level);
}

export async function updateLevel2Config(
  partial: Partial<Level2State>
): Promise<void> {
  const updates: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(partial)) {
    if (v !== undefined) {
      updates[`${ROOT_PATH}/level2/${k}`] = stripUndefined(v);
    }
  }
  updates[`${ROOT_PATH}/level2/updatedAt`] = Date.now();
  await update(ref(rtdb), updates);
}

function toLevel2QuestionView(q: QuestionItem): Level2QuestionView {
  return {
    questionId: q.id,
    text: q.text,
    shortAnswer: q.shortAnswer?.trim() || '',
    subject: q.subject,
    teacherName: q.teacherName,
  };
}

export async function startLevel2Match(
  state: AppDatabaseState
): Promise<{ ok: boolean; error?: string }> {
  const grade = state.level2.grade || state.liveGame.grade;
  const teamXId = state.level2.teamXId || state.liveGame.teamXId;
  const teamOId = state.level2.teamOId || state.liveGame.teamOId;

  if (!teamXId || !teamOId) {
    return {
      ok: false,
      error: 'يرجى تحديد الفريقين المتنافسين قبل تشغيل المستوى الثاني.',
    };
  }
  if (teamXId === teamOId) {
    return { ok: false, error: 'يجب اختيار فريقين مختلفين للتنافس.' };
  }

  const { question, updatedUsedIds } = pickNonRepeatingLevel2Question(
    state.questions,
    grade,
    state.level2.usedQuestionIds || []
  );

  if (!question) {
    return {
      ok: false,
      error: `لا توجد أسئلة معتمدة للمستوى الثاني (الجولة السريعة) في مرحلة (${grade}). يرجى اعتماد أسئلة من بوابة المدير أو تعبئة البيانات التأسيسية.`,
    };
  }

  const now = Date.now();
  const nextLevel2: Level2State = {
    ...state.level2,
    status: 'playing',
    grade,
    teamXId,
    teamOId,
    // Rule 1: Second team (O) plays first in Level 2!
    currentTurnSymbol: 'O',
    turnStartedAt: now,
    skipsRemaining: 2,
    answerRevealed: false,
    currentQuestion: toLevel2QuestionView(question),
    usedQuestionIds: updatedUsedIds,
    scoreO: 0,
    scoreX: 0,
    correctCountO: 0,
    correctCountX: 0,
    wrongCountO: 0,
    wrongCountX: 0,
    lastActionFeedback: null,
    updatedAt: now,
  };

  await update(ref(rtdb), {
    [`${ROOT_PATH}/activeCompetitionLevel`]: 2,
    [`${ROOT_PATH}/level2`]: stripUndefined(nextLevel2),
  });

  return { ok: true };
}

export async function startLevel2SecondTurn(
  state: AppDatabaseState
): Promise<{ ok: boolean; error?: string }> {
  const { level2, questions } = state;
  const { question, updatedUsedIds } = pickNonRepeatingLevel2Question(
    questions,
    level2.grade,
    level2.usedQuestionIds || []
  );

  if (!question) {
    return {
      ok: false,
      error: `لا توجد أسئلة معتمدة للمستوى الثاني في مرحلة (${level2.grade}).`,
    };
  }

  const now = Date.now();
  await update(
    ref(rtdb),
    stripUndefined({
      [`${ROOT_PATH}/level2/status`]: 'playing',
      [`${ROOT_PATH}/level2/currentTurnSymbol`]: 'X',
      [`${ROOT_PATH}/level2/turnStartedAt`]: now,
      [`${ROOT_PATH}/level2/skipsRemaining`]: 2,
      [`${ROOT_PATH}/level2/answerRevealed`]: false,
      [`${ROOT_PATH}/level2/currentQuestion`]: toLevel2QuestionView(question),
      [`${ROOT_PATH}/level2/usedQuestionIds`]: updatedUsedIds,
      [`${ROOT_PATH}/level2/lastActionFeedback`]: null,
      [`${ROOT_PATH}/level2/updatedAt`]: now,
    })
  );

  return { ok: true };
}

export async function level2AdminRevealAnswer(): Promise<void> {
  const now = Date.now();
  await update(ref(rtdb), {
    [`${ROOT_PATH}/level2/answerRevealed`]: true,
    [`${ROOT_PATH}/level2/lastActionFeedback`]: {
      type: 'reveal',
      message: 'تم إظهار الإجابة الصحيحة للجميع.',
      timestamp: now,
    },
    [`${ROOT_PATH}/level2/updatedAt`]: now,
  });
}

export async function level2AdminSkip(
  state: AppDatabaseState
): Promise<{ ok: boolean; error?: string }> {
  const { level2, questions } = state;
  if (level2.status !== 'playing' || level2.skipsRemaining <= 0) {
    return { ok: false, error: 'تم استنفاد محاولات التخطي المتاحة (مرتين).' };
  }

  const { question, updatedUsedIds } = pickNonRepeatingLevel2Question(
    questions,
    level2.grade,
    level2.usedQuestionIds || []
  );

  if (!question) {
    return { ok: false, error: 'لا توجد أسئلة متاحة للتخطي.' };
  }

  const now = Date.now();
  const nextSkips = level2.skipsRemaining - 1;
  const shiftedTurnStartedAt = (level2.turnStartedAt || now) - 15000;
  await update(
    ref(rtdb),
    stripUndefined({
      [`${ROOT_PATH}/level2/skipsRemaining`]: nextSkips,
      [`${ROOT_PATH}/level2/turnStartedAt`]: shiftedTurnStartedAt,
      [`${ROOT_PATH}/level2/answerRevealed`]: false,
      [`${ROOT_PATH}/level2/currentQuestion`]: toLevel2QuestionView(question),
      [`${ROOT_PATH}/level2/usedQuestionIds`]: updatedUsedIds,
      [`${ROOT_PATH}/level2/lastActionFeedback`]: {
        type: 'skip',
        message: `تم تخطي السؤال وخسارة 15 ثانية من الوقت (التخطيات المتبقية: ${nextSkips}).`,
        timestamp: now,
      },
      [`${ROOT_PATH}/level2/updatedAt`]: now,
    })
  );

  return { ok: true };
}

export async function level2AdminJudge(
  state: AppDatabaseState,
  isCorrect: boolean
): Promise<void> {
  const { level2, questions, teams } = state;
  if (level2.status !== 'playing') return;

  const symbol = level2.currentTurnSymbol;
  const activeTeamId = symbol === 'O' ? level2.teamOId : level2.teamXId;
  const activeTeam = activeTeamId ? teams[activeTeamId] : null;
  const pts = isCorrect ? level2.pointsPerQuestion || 10 : 0;

  const { question, updatedUsedIds } = pickNonRepeatingLevel2Question(
    questions,
    level2.grade,
    level2.usedQuestionIds || []
  );

  const now = Date.now();
  const updates: Record<string, unknown> = {
    [`${ROOT_PATH}/level2/answerRevealed`]: false,
    [`${ROOT_PATH}/level2/usedQuestionIds`]: updatedUsedIds,
    [`${ROOT_PATH}/level2/currentQuestion`]: question
      ? toLevel2QuestionView(question)
      : null,
    [`${ROOT_PATH}/level2/updatedAt`]: now,
  };

  if (isCorrect) {
    if (symbol === 'O') {
      updates[`${ROOT_PATH}/level2/scoreO`] = (level2.scoreO || 0) + pts;
      updates[`${ROOT_PATH}/level2/correctCountO`] =
        (level2.correctCountO || 0) + 1;
    } else {
      updates[`${ROOT_PATH}/level2/scoreX`] = (level2.scoreX || 0) + pts;
      updates[`${ROOT_PATH}/level2/correctCountX`] =
        (level2.correctCountX || 0) + 1;
    }
    if (activeTeam) {
      updates[`${ROOT_PATH}/teams/${activeTeam.id}/points`] =
        (activeTeam.points || 0) + pts;
    }
    updates[`${ROOT_PATH}/level2/lastActionFeedback`] = {
      type: 'correct',
      message: `إجابة صحيحة! أُضيف ${pts} نقاط إلى رصيد ${activeTeam?.name || symbol}.`,
      timestamp: now,
    };
  } else {
    if (symbol === 'O') {
      updates[`${ROOT_PATH}/level2/wrongCountO`] =
        (level2.wrongCountO || 0) + 1;
    } else {
      updates[`${ROOT_PATH}/level2/wrongCountX`] =
        (level2.wrongCountX || 0) + 1;
    }
    updates[`${ROOT_PATH}/level2/lastActionFeedback`] = {
      type: 'wrong',
      message: `إجابة خاطئة — 0 نقاط والانتقال للسؤال التالي.`,
      timestamp: now,
    };
  }

  await update(ref(rtdb), stripUndefined(updates));
}

export async function triggerLevel2TurnTimeout(
  turnSymbol: 'O' | 'X',
  turnStartedAt: number,
  teams: Record<string, Team>
): Promise<void> {
  const l2Ref = ref(rtdb, `${ROOT_PATH}/level2`);
  let finishedMatchEntry: MatchHistoryEntry | null = null;
  let teamXWinnerBump: { id: string; wins: number; matches: number } | null =
    null;
  let teamOWinnerBump: { id: string; wins: number; matches: number } | null =
    null;
  let isDraw = false;

  await runTransaction(l2Ref, (current: Level2State | null) => {
    if (
      !current ||
      current.status !== 'playing' ||
      current.currentTurnSymbol !== turnSymbol ||
      current.turnStartedAt !== turnStartedAt
    ) {
      return current;
    }

    const now = Date.now();

    if (turnSymbol === 'O') {
      const teamOName = current.teamOId
        ? teams[current.teamOId]?.name || 'الفريق الثاني (O)'
        : 'الفريق الثاني (O)';
      return {
        ...current,
        status: 'between_turns',
        turnStartedAt: null,
        currentQuestion: null,
        answerRevealed: false,
        lastActionFeedback: {
          type: 'turn_end',
          message: `انتهى وقت الجولة السريعة لفريق (${teamOName}) بمجموع ${current.scoreO || 0} نقطة في هذا المستوى! يستعد الآن الفريق الأول (X).`,
          timestamp: now,
        },
        updatedAt: now,
      };
    }

    // Second team (X) finished -> Level 2 ends!
    const scoreO = current.scoreO || 0;
    const scoreX = current.scoreX || 0;
    const teamX = current.teamXId ? teams[current.teamXId] : null;
    const teamO = current.teamOId ? teams[current.teamOId] : null;

    if (teamX && teamO) {
      const winner: 'X' | 'O' | 'DRAW' =
        scoreX > scoreO ? 'X' : scoreO > scoreX ? 'O' : 'DRAW';
      isDraw = winner === 'DRAW';
      finishedMatchEntry = {
        id: generateId('match_l2'),
        date: now,
        grade: current.grade,
        level: 2,
        teamXId: teamX.id,
        teamXName: teamX.name,
        teamOId: teamO.id,
        teamOName: teamO.name,
        winner,
        pointsAwardedX: scoreX,
        pointsAwardedO: scoreO,
      };
      teamXWinnerBump = {
        id: teamX.id,
        wins: (teamX.wins || 0) + (winner === 'X' ? 1 : 0),
        matches: (teamX.matchesPlayed || 0) + 1,
      };
      teamOWinnerBump = {
        id: teamO.id,
        wins: (teamO.wins || 0) + (winner === 'O' ? 1 : 0),
        matches: (teamO.matchesPlayed || 0) + 1,
      };
    }

    return {
      ...current,
      status: 'finished',
      turnStartedAt: null,
      currentQuestion: null,
      answerRevealed: false,
      lastActionFeedback: {
        type: 'turn_end',
        message: 'انتهت الجولة السريعة (المستوى الثاني) لكلا الفريقين!',
        timestamp: now,
      },
      updatedAt: now,
    };
  });

  if (finishedMatchEntry) {
    const entry = finishedMatchEntry as MatchHistoryEntry;
    const extraUpdates: Record<string, unknown> = {
      [`${ROOT_PATH}/matchHistory/${entry.id}`]: entry,
    };
    if (teamXWinnerBump) {
      const x = teamXWinnerBump as { id: string; wins: number; matches: number };
      extraUpdates[`${ROOT_PATH}/teams/${x.id}/wins`] = x.wins;
      extraUpdates[`${ROOT_PATH}/teams/${x.id}/matchesPlayed`] = x.matches;
      if (isDraw && teams[x.id]) {
        extraUpdates[`${ROOT_PATH}/teams/${x.id}/draws`] =
          (teams[x.id].draws || 0) + 1;
      }
    }
    if (teamOWinnerBump) {
      const o = teamOWinnerBump as { id: string; wins: number; matches: number };
      extraUpdates[`${ROOT_PATH}/teams/${o.id}/wins`] = o.wins;
      extraUpdates[`${ROOT_PATH}/teams/${o.id}/matchesPlayed`] = o.matches;
      if (isDraw && teams[o.id]) {
        extraUpdates[`${ROOT_PATH}/teams/${o.id}/draws`] =
          (teams[o.id].draws || 0) + 1;
      }
    }
    await update(ref(rtdb), stripUndefined(extraUpdates));
  }
}

export async function resetLevel2ToIdle(current: Level2State): Promise<void> {
  await set(
    ref(rtdb, `${ROOT_PATH}/level2`),
    stripUndefined({
      ...current,
      status: 'idle',
      currentTurnSymbol: 'O',
      turnStartedAt: null,
      skipsRemaining: 2,
      answerRevealed: false,
      currentQuestion: null,
      scoreO: 0,
      scoreX: 0,
      correctCountO: 0,
      correctCountX: 0,
      wrongCountO: 0,
      wrongCountX: 0,
      lastActionFeedback: null,
      updatedAt: Date.now(),
    })
  );
  await set(ref(rtdb, `${ROOT_PATH}/activeCompetitionLevel`), 1);
}

// ---------- Level 3 (5-Rung Ladder) Operations ----------
export async function updateLevel3Config(
  partial: Partial<Level3State>
): Promise<void> {
  const updates: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(partial)) {
    if (v !== undefined) {
      updates[`${ROOT_PATH}/level3/${k}`] = stripUndefined(v);
    }
  }
  updates[`${ROOT_PATH}/level3/updatedAt`] = Date.now();
  await update(ref(rtdb), updates);
}

export async function startLevel3Match(
  state: AppDatabaseState
): Promise<{ ok: boolean; error?: string }> {
  const grade = state.level3.grade || state.level2.grade || state.liveGame.grade;
  const teamXId =
    state.level3.teamXId || state.level2.teamXId || state.liveGame.teamXId;
  const teamOId =
    state.level3.teamOId || state.level2.teamOId || state.liveGame.teamOId;

  if (!teamXId || !teamOId) {
    return {
      ok: false,
      error: 'يرجى تحديد الفريقين المتنافسين قبل تشغيل المستوى الثالث.',
    };
  }
  if (teamXId === teamOId) {
    return { ok: false, error: 'يجب اختيار فريقين مختلفين للتنافس.' };
  }

  const { question, updatedUsedIds } = pickNonRepeatingLevel3Question(
    state.questions,
    grade,
    state.level3.usedQuestionIds || []
  );

  if (!question) {
    return {
      ok: false,
      error: `لا توجد أسئلة معتمدة للمستوى الثالث (السلم) في مرحلة (${grade}). يرجى اعتماد أسئلة من بوابة المدير أو تعبئة البيانات التأسيسية.`,
    };
  }

  const now = Date.now();
  const nextLevel3: Level3State = {
    ...state.level3,
    status: 'playing',
    grade,
    teamXId,
    teamOId,
    // Team 1 (X) starts Level 3!
    currentTurnSymbol: 'X',
    stepX: 0,
    stepO: 0,
    scoreX: 0,
    scoreO: 0,
    questionStartedAt: now,
    answerRevealed: false,
    currentQuestion: toLevel2QuestionView(question),
    usedQuestionIds: updatedUsedIds,
    reachedTopBy: null,
    lastActionFeedback: null,
    updatedAt: now,
  };

  await update(ref(rtdb), {
    [`${ROOT_PATH}/activeCompetitionLevel`]: 3,
    [`${ROOT_PATH}/level3`]: stripUndefined(nextLevel3),
  });

  return { ok: true };
}

export async function level3AdminRevealAnswer(): Promise<void> {
  const now = Date.now();
  await update(ref(rtdb), {
    [`${ROOT_PATH}/level3/answerRevealed`]: true,
    [`${ROOT_PATH}/level3/lastActionFeedback`]: {
      type: 'reveal',
      message: 'تم إظهار الإجابة الصحيحة للجميع.',
      timestamp: now,
    },
    [`${ROOT_PATH}/level3/updatedAt`]: now,
  });
}

export async function level3AdminJudge(
  state: AppDatabaseState,
  isCorrect: boolean
): Promise<void> {
  const { level3, questions, teams } = state;
  if (level3.status !== 'playing') return;

  const symbol = level3.currentTurnSymbol;
  const currentStep = symbol === 'X' ? level3.stepX : level3.stepO;
  const targetIdx = Math.min(4, Math.max(0, currentStep));
  const stepValue = level3.stepPoints[targetIdx] ?? (targetIdx + 1) * 5;
  const activeTeamId = symbol === 'X' ? level3.teamXId : level3.teamOId;
  const activeTeam = activeTeamId ? teams[activeTeamId] : null;
  const nextTurn: 'X' | 'O' = symbol === 'X' ? 'O' : 'X';
  const now = Date.now();

  if (isCorrect) {
    const nextStep = Math.min(5, currentStep + 1);
    const nextScoreX =
      symbol === 'X' ? (level3.scoreX || 0) + stepValue : level3.scoreX || 0;
    const nextScoreO =
      symbol === 'O' ? (level3.scoreO || 0) + stepValue : level3.scoreO || 0;

    const updates: Record<string, unknown> = {
      [`${ROOT_PATH}/level3/answerRevealed`]: false,
      [`${ROOT_PATH}/level3/updatedAt`]: now,
    };

    if (symbol === 'X') {
      updates[`${ROOT_PATH}/level3/stepX`] = nextStep;
      updates[`${ROOT_PATH}/level3/scoreX`] = nextScoreX;
    } else {
      updates[`${ROOT_PATH}/level3/stepO`] = nextStep;
      updates[`${ROOT_PATH}/level3/scoreO`] = nextScoreO;
    }

    if (activeTeam) {
      updates[`${ROOT_PATH}/teams/${activeTeam.id}/points`] =
        (activeTeam.points || 0) + stepValue;
    }

    if (nextStep >= 5) {
      // Reached top rung -> competition ends immediately!
      updates[`${ROOT_PATH}/level3/status`] = 'finished';
      updates[`${ROOT_PATH}/level3/reachedTopBy`] = symbol;
      updates[`${ROOT_PATH}/level3/currentQuestion`] = null;
      updates[`${ROOT_PATH}/level3/questionStartedAt`] = null;
      updates[`${ROOT_PATH}/level3/lastActionFeedback`] = {
        type: 'correct',
        message: `إجابة صحيحة! صعد فريق (${activeTeam?.name || symbol}) إلى الدرجة الخامسة (+${stepValue} نقطة) وتُختتم المسابقة الآن!`,
        timestamp: now,
      };

      const teamX = level3.teamXId ? teams[level3.teamXId] : null;
      const teamO = level3.teamOId ? teams[level3.teamOId] : null;
      if (teamX && teamO) {
        const finalTotalX =
          (teamX.points || 0) + (symbol === 'X' ? stepValue : 0);
        const finalTotalO =
          (teamO.points || 0) + (symbol === 'O' ? stepValue : 0);
        const overallWinner: 'X' | 'O' | 'DRAW' =
          finalTotalX > finalTotalO
            ? 'X'
            : finalTotalO > finalTotalX
              ? 'O'
              : 'DRAW';

        const entryId = generateId('match_l3');
        const entry: MatchHistoryEntry = {
          id: entryId,
          date: now,
          grade: level3.grade,
          level: 3,
          teamXId: teamX.id,
          teamXName: teamX.name,
          teamOId: teamO.id,
          teamOName: teamO.name,
          winner: overallWinner,
          pointsAwardedX: nextScoreX,
          pointsAwardedO: nextScoreO,
        };
        updates[`${ROOT_PATH}/matchHistory/${entryId}`] = entry;
        updates[`${ROOT_PATH}/teams/${teamX.id}/matchesPlayed`] =
          (teamX.matchesPlayed || 0) + 1;
        updates[`${ROOT_PATH}/teams/${teamO.id}/matchesPlayed`] =
          (teamO.matchesPlayed || 0) + 1;
        if (overallWinner === 'X') {
          updates[`${ROOT_PATH}/teams/${teamX.id}/wins`] = (teamX.wins || 0) + 1;
        } else if (overallWinner === 'O') {
          updates[`${ROOT_PATH}/teams/${teamO.id}/wins`] = (teamO.wins || 0) + 1;
        } else {
          updates[`${ROOT_PATH}/teams/${teamX.id}/draws`] =
            (teamX.draws || 0) + 1;
          updates[`${ROOT_PATH}/teams/${teamO.id}/draws`] =
            (teamO.draws || 0) + 1;
        }
      }
    } else {
      const { question, updatedUsedIds } = pickNonRepeatingLevel3Question(
        questions,
        level3.grade,
        level3.usedQuestionIds || []
      );
      updates[`${ROOT_PATH}/level3/currentTurnSymbol`] = nextTurn;
      updates[`${ROOT_PATH}/level3/questionStartedAt`] = now;
      updates[`${ROOT_PATH}/level3/usedQuestionIds`] = updatedUsedIds;
      updates[`${ROOT_PATH}/level3/currentQuestion`] = question
        ? toLevel2QuestionView(question)
        : null;
      updates[`${ROOT_PATH}/level3/lastActionFeedback`] = {
        type: 'correct',
        message: `أحسنت! أُضيف +${stepValue} نقطة لفريق (${activeTeam?.name || symbol}) وصعد إلى الدرجة ${nextStep}، ينتقل الدور للفريق المنافس.`,
        timestamp: now,
      };
    }

    await update(ref(rtdb), stripUndefined(updates));
    return;
  }

  // Wrong answer -> stays on currentStep, 0 points, passes turn & draws next question
  const { question, updatedUsedIds } = pickNonRepeatingLevel3Question(
    questions,
    level3.grade,
    level3.usedQuestionIds || []
  );

  await update(
    ref(rtdb),
    stripUndefined({
      [`${ROOT_PATH}/level3/currentTurnSymbol`]: nextTurn,
      [`${ROOT_PATH}/level3/questionStartedAt`]: now,
      [`${ROOT_PATH}/level3/answerRevealed`]: false,
      [`${ROOT_PATH}/level3/usedQuestionIds`]: updatedUsedIds,
      [`${ROOT_PATH}/level3/currentQuestion`]: question
        ? toLevel2QuestionView(question)
        : null,
      [`${ROOT_PATH}/level3/lastActionFeedback`]: {
        type: 'wrong',
        message: `إجابة خاطئة — يبقى فريق (${activeTeam?.name || symbol}) في الدرجة ${currentStep} وينتقل الدور.`,
        timestamp: now,
      },
      [`${ROOT_PATH}/level3/updatedAt`]: now,
    })
  );
}

export async function triggerLevel3QuestionTimeout(
  state: AppDatabaseState,
  questionId: string,
  questionStartedAt: number
): Promise<void> {
  const l3Ref = ref(rtdb, `${ROOT_PATH}/level3`);
  await runTransaction(l3Ref, (current: Level3State | null) => {
    if (
      !current ||
      current.status !== 'playing' ||
      !current.currentQuestion ||
      current.currentQuestion.questionId !== questionId ||
      current.questionStartedAt !== questionStartedAt
    ) {
      return current;
    }

    const symbol = current.currentTurnSymbol;
    const currentStep = symbol === 'X' ? current.stepX : current.stepO;
    const activeTeamId = symbol === 'X' ? current.teamXId : current.teamOId;
    const activeTeamName = activeTeamId
      ? state.teams[activeTeamId]?.name || symbol
      : symbol;
    const nextTurn: 'X' | 'O' = symbol === 'X' ? 'O' : 'X';
    const { question, updatedUsedIds } = pickNonRepeatingLevel3Question(
      state.questions,
      current.grade,
      current.usedQuestionIds || []
    );
    const now = Date.now();

    return {
      ...current,
      currentTurnSymbol: nextTurn,
      questionStartedAt: now,
      answerRevealed: false,
      usedQuestionIds: updatedUsedIds,
      currentQuestion: question ? toLevel2QuestionView(question) : null,
      lastActionFeedback: {
        type: 'timeout',
        message: `انتهى الوقت المحدد! يبقى فريق (${activeTeamName}) في الدرجة ${currentStep} وينتقل الدور إلى الفريق التالي.`,
        timestamp: now,
      },
      updatedAt: now,
    };
  });
}

export async function resetLevel3ToIdle(current: Level3State): Promise<void> {
  await set(
    ref(rtdb, `${ROOT_PATH}/level3`),
    stripUndefined({
      ...current,
      status: 'idle',
      currentTurnSymbol: 'X',
      stepX: 0,
      stepO: 0,
      scoreX: 0,
      scoreO: 0,
      questionStartedAt: null,
      answerRevealed: false,
      currentQuestion: null,
      reachedTopBy: null,
      lastActionFeedback: null,
      updatedAt: Date.now(),
    })
  );
  await set(ref(rtdb, `${ROOT_PATH}/activeCompetitionLevel`), 1);
}

export async function selectCellForQuestion(
  state: AppDatabaseState,
  cellIndex: number
): Promise<{ ok: boolean; error?: string }> {
  const { liveGame, questions } = state;
  if (liveGame.status !== 'live') {
    return { ok: false, error: 'المسابقة ليست في حالة تشغيل مباشر حالياً.' };
  }
  if (liveGame.activeQuestion) {
    return { ok: false, error: 'يوجد سؤال مفتوح حالياً بانتظار الإجابة.' };
  }
  const cell = liveGame.board[cellIndex];
  if (!cell || cell.locked) {
    return { ok: false, error: 'هذه الخانة مقفلة بالفعل.' };
  }

  const { question, updatedUsedIds } = pickNonRepeatingQuestion(
    questions,
    liveGame.grade,
    cell.subject,
    liveGame.level,
    liveGame.usedQuestionIdsBySubject
  );

  if (!question) {
    return {
      ok: false,
      error: `لا توجد أسئلة معتمدة لمادة (${cell.subject}) في مرحلة (${liveGame.grade}). يرجى اعتماد أسئلة من بوابة المدير أولاً.`,
    };
  }

  const key = `${liveGame.grade}__${cell.subject}`;
  const activeQuestion = {
    cellIndex,
    questionId: question.id,
    text: question.text,
    options: question.options,
    correctIndex: question.correctIndex,
    subject: cell.subject,
    startedAt: Date.now(),
    durationSeconds: liveGame.questionDurationSeconds || 60,
    answered: false,
    selectedOption: null,
    isCorrect: null,
    timedOut: false,
  };

  await update(ref(rtdb), {
    [`${ROOT_PATH}/liveGame/activeQuestion`]: activeQuestion,
    [`${ROOT_PATH}/liveGame/usedQuestionIdsBySubject/${key}`]: updatedUsedIds,
    [`${ROOT_PATH}/liveGame/updatedAt`]: Date.now(),
  });

  return { ok: true };
}

export async function submitAnswer(
  state: AppDatabaseState,
  selectedOption: number
): Promise<void> {
  const { liveGame, teams } = state;
  const aq = liveGame.activeQuestion;
  if (!aq || aq.answered || liveGame.status !== 'live') return;

  const currentSymbol = liveGame.currentTurn;
  const activeTeamId =
    currentSymbol === 'X' ? liveGame.teamXId : liveGame.teamOId;
  const activeTeamName = activeTeamId ? teams[activeTeamId]?.name || currentSymbol : currentSymbol;
  const isCorrect = selectedOption === aq.correctIndex;
  const nextTurn: 'X' | 'O' = currentSymbol === 'X' ? 'O' : 'X';
  const now = Date.now();

  const updatedBoard = liveGame.board.map((c, idx) => {
    const cleanCell: BoardCell = {
      index: idx,
      subject: c.subject,
      owner: c.owner ?? null,
      locked: Boolean(c.locked),
      ...(c.answeredByTeamName ? { answeredByTeamName: c.answeredByTeamName } : {}),
    };
    if (idx === aq.cellIndex && isCorrect) {
      return {
        ...cleanCell,
        owner: currentSymbol,
        locked: true,
        answeredByTeamName: activeTeamName,
      };
    }
    return cleanCell;
  });

  const outcome = isCorrect
    ? checkBoardOutcome(updatedBoard, liveGame.includeDiagonals)
    : { status: 'ONGOING' as const, winner: null, winningLine: null };

  const updates: Record<string, unknown> = {
    [`${ROOT_PATH}/liveGame/board`]: updatedBoard,
    [`${ROOT_PATH}/liveGame/activeQuestion`]: null,
    [`${ROOT_PATH}/liveGame/lastFeedback`]: {
      type: isCorrect ? 'correct' : 'wrong',
      teamSymbol: currentSymbol,
      teamName: activeTeamName,
      subject: aq.subject,
      message: isCorrect
        ? `أحسنت! أجاب فريق (${activeTeamName}) إجابة صحيحة وتم تثبيت (${currentSymbol}) في خانة ${aq.subject}.`
        : `إجابة خاطئة من فريق (${activeTeamName}) في خانة ${aq.subject}، تبقى الخانة مفتوحة وينتقل الدور.`,
      timestamp: now,
    },
    [`${ROOT_PATH}/liveGame/updatedAt`]: now,
  };

  if (outcome.status === 'WIN' && outcome.winner) {
    updates[`${ROOT_PATH}/liveGame/status`] = 'finished';
    updates[`${ROOT_PATH}/liveGame/winner`] = outcome.winner;
    updates[`${ROOT_PATH}/liveGame/winningLine`] = outcome.winningLine;

    const teamX = liveGame.teamXId ? teams[liveGame.teamXId] : null;
    const teamO = liveGame.teamOId ? teams[liveGame.teamOId] : null;
    const ptsX = outcome.winner === 'X' ? 100 : 0;
    const ptsO = outcome.winner === 'O' ? 100 : 0;

    if (teamX) {
      updates[`${ROOT_PATH}/teams/${teamX.id}/points`] = (teamX.points || 0) + ptsX;
      updates[`${ROOT_PATH}/teams/${teamX.id}/wins`] =
        (teamX.wins || 0) + (outcome.winner === 'X' ? 1 : 0);
      updates[`${ROOT_PATH}/teams/${teamX.id}/matchesPlayed`] =
        (teamX.matchesPlayed || 0) + 1;
    }
    if (teamO) {
      updates[`${ROOT_PATH}/teams/${teamO.id}/points`] = (teamO.points || 0) + ptsO;
      updates[`${ROOT_PATH}/teams/${teamO.id}/wins`] =
        (teamO.wins || 0) + (outcome.winner === 'O' ? 1 : 0);
      updates[`${ROOT_PATH}/teams/${teamO.id}/matchesPlayed`] =
        (teamO.matchesPlayed || 0) + 1;
    }

    if (teamX && teamO) {
      const historyId = generateId('match');
      const entry: MatchHistoryEntry = {
        id: historyId,
        date: now,
        grade: liveGame.grade,
        level: liveGame.level,
        teamXId: teamX.id,
        teamXName: teamX.name,
        teamOId: teamO.id,
        teamOName: teamO.name,
        winner: outcome.winner,
        pointsAwardedX: ptsX,
        pointsAwardedO: ptsO,
      };
      updates[`${ROOT_PATH}/matchHistory/${historyId}`] = entry;
    }
  } else if (outcome.status === 'DRAW') {
    updates[`${ROOT_PATH}/liveGame/status`] = 'finished';
    updates[`${ROOT_PATH}/liveGame/winner`] = 'DRAW';
    updates[`${ROOT_PATH}/liveGame/winningLine`] = null;

    const teamX = liveGame.teamXId ? teams[liveGame.teamXId] : null;
    const teamO = liveGame.teamOId ? teams[liveGame.teamOId] : null;

    if (teamX) {
      updates[`${ROOT_PATH}/teams/${teamX.id}/points`] = (teamX.points || 0) + 50;
      updates[`${ROOT_PATH}/teams/${teamX.id}/draws`] = (teamX.draws || 0) + 1;
      updates[`${ROOT_PATH}/teams/${teamX.id}/matchesPlayed`] =
        (teamX.matchesPlayed || 0) + 1;
    }
    if (teamO) {
      updates[`${ROOT_PATH}/teams/${teamO.id}/points`] = (teamO.points || 0) + 50;
      updates[`${ROOT_PATH}/teams/${teamO.id}/draws`] = (teamO.draws || 0) + 1;
      updates[`${ROOT_PATH}/teams/${teamO.id}/matchesPlayed`] =
        (teamO.matchesPlayed || 0) + 1;
    }

    if (teamX && teamO) {
      const historyId = generateId('match');
      const entry: MatchHistoryEntry = {
        id: historyId,
        date: now,
        grade: liveGame.grade,
        level: liveGame.level,
        teamXId: teamX.id,
        teamXName: teamX.name,
        teamOId: teamO.id,
        teamOName: teamO.name,
        winner: 'DRAW',
        pointsAwardedX: 50,
        pointsAwardedO: 50,
      };
      updates[`${ROOT_PATH}/matchHistory/${historyId}`] = entry;
    }
  } else {
    updates[`${ROOT_PATH}/liveGame/currentTurn`] = nextTurn;
  }

  await update(ref(rtdb), stripUndefined(updates));
}

export async function triggerQuestionTimeout(
  questionId: string,
  teams: Record<string, Team>
): Promise<void> {
  const gameRef = ref(rtdb, `${ROOT_PATH}/liveGame`);
  await runTransaction(gameRef, (current: LiveGameState | null) => {
    if (!current || current.status !== 'live' || !current.activeQuestion) {
      return current;
    }
    if (current.activeQuestion.questionId !== questionId) {
      return current;
    }

    const currentSymbol = current.currentTurn;
    const activeTeamId =
      currentSymbol === 'X' ? current.teamXId : current.teamOId;
    const activeTeamName = activeTeamId
      ? teams[activeTeamId]?.name || currentSymbol
      : currentSymbol;
    const nextTurn: 'X' | 'O' = currentSymbol === 'X' ? 'O' : 'X';
    const now = Date.now();

    return {
      ...current,
      currentTurn: nextTurn,
      activeQuestion: null,
      lastFeedback: {
        type: 'timeout',
        teamSymbol: currentSymbol,
        teamName: activeTeamName,
        subject: current.activeQuestion.subject,
        message: `انتهى الوقت المحدد لفريق (${activeTeamName}) في خانة ${current.activeQuestion.subject}! تُحتسب إجابة خاطئة وينتقل الدور.`,
        timestamp: now,
      },
      updatedAt: now,
    };
  });
}

// ---------- Seed School Starter Data (Admin Utility) ----------
export async function seedSchoolStarterData(
  existingState: AppDatabaseState
): Promise<void> {
  const now = Date.now();
  const updates: Record<string, unknown> = {};

  const sampleTeachers: Teacher[] = [
    {
      id: 't_physics_1',
      name: 'الأستاذ علي حسين الربيعي',
      subject: 'الفيزياء',
      grade: 'الأول متوسط',
      passcode: 'PHY101',
      createdAt: now,
    },
    {
      id: 't_math_1',
      name: 'الأستاذ مصطفى كريم',
      subject: 'الرياضيات',
      grade: 'الأول متوسط',
      passcode: 'MTH102',
      createdAt: now,
    },
    {
      id: 't_arabic_1',
      name: 'الأستاذ حسام عبد الله',
      subject: 'اللغة العربية',
      grade: 'الأول متوسط',
      passcode: 'ARB103',
      createdAt: now,
    },
  ];

  for (const t of sampleTeachers) {
    if (!existingState.teachers[t.id]) {
      updates[`${ROOT_PATH}/teachers/${t.id}`] = t;
    }
  }

  const sampleTeams: Team[] = [
    {
      id: 'team_suqoor',
      name: 'فريق الصقور (الأول أ)',
      passcode: 'T100',
      grade: 'الأول متوسط',
      points: 0,
      wins: 0,
      draws: 0,
      matchesPlayed: 0,
      createdAt: now,
    },
    {
      id: 'team_nujoom',
      name: 'فريق النجوم (الأول ب)',
      passcode: 'T200',
      grade: 'الأول متوسط',
      points: 0,
      wins: 0,
      draws: 0,
      matchesPlayed: 0,
      createdAt: now,
    },
  ];

  for (const team of sampleTeams) {
    if (!existingState.teams[team.id]) {
      updates[`${ROOT_PATH}/teams/${team.id}`] = team;
    }
  }

  const sampleBank: Record<
    string,
    Array<{ text: string; options: [string, string, string, string]; correctIndex: number }>
  > = {
    'الفيزياء': [
      {
        text: 'ما هي وحدة قياس القوة في النظام الدولي للوحدات (SI)؟',
        options: ['النيوتن', 'الجول', 'الواط', 'الباسكال'],
        correctIndex: 0,
      },
      {
        text: 'أي من الحالات الآتية للمادة تمتلك شكلاً ثابتاً وحجماً ثابتاً؟',
        options: ['السائلة', 'الصلبة', 'الغازية', 'البلازما'],
        correctIndex: 1,
      },
      {
        text: 'تُعرّف الكتلة بأنها:',
        options: [
          'مقدار قوة جذب الأرض للجسم',
          'مقدار ما يحتويه الجسم من مادة',
          'الحيز الذي يشغله الجسم',
          'سرعة تحرك الجزيئات',
        ],
        correctIndex: 1,
      },
    ],
    'الكيمياء': [
      {
        text: 'ما هو الرمز الكيميائي لعنصر الأكسجين؟',
        options: ['Ox', 'O', 'Og', 'Os'],
        correctIndex: 1,
      },
      {
        text: 'أي من الجسيمات الآتية يحمل شحنة كهربائية موجبة داخل الذرة؟',
        options: ['الإلكترون', 'النيوترون', 'البروتون', 'الفوتون'],
        correctIndex: 2,
      },
      {
        text: 'ما الصيغة الكيميائية لمركب الماء النقي؟',
        options: ['CO2', 'H2O', 'NaCl', 'O2'],
        correctIndex: 1,
      },
    ],
    'الأحياء': [
      {
        text: 'ما هي الوحدة الأساسية لبناء جسم الكائن الحي ووظيفته؟',
        options: ['النسيج', 'الخلية', 'العضو', 'الجهاز'],
        correctIndex: 1,
      },
      {
        text: 'أي عضية في الخلية تُعد المسؤولة عن إنتاج الطاقة وتُسمى بيت الطاقة؟',
        options: ['المايتوكوندريا', 'النواة', 'الرايبوسوم', 'الفجوة'],
        correctIndex: 0,
      },
      {
        text: 'العملية التي يصنع بها النبات غذاءه بوجود ضوء الشمس هي:',
        options: ['التنفس', 'البناء الضوئي', 'النتح', 'التخمر'],
        correctIndex: 1,
      },
    ],
    'الرياضيات': [
      {
        text: 'ما ناتج العبارة الحسابية: (-5) + (+12)؟',
        options: ['-17', '+7', '-7', '+17'],
        correctIndex: 1,
      },
      {
        text: 'ما قيمة س في المعادلة: 2س + 4 = 14؟',
        options: ['4', '5', '6', '7'],
        correctIndex: 1,
      },
      {
        text: 'مجموع قياسات زوايا المثلث الداخلية يساوي:',
        options: ['90 درجة', '180 درجة', '270 درجة', '360 درجة'],
        correctIndex: 1,
      },
    ],
    'اللغة العربية': [
      {
        text: 'ما نوع الجمع في كلمة (معلمون)؟',
        options: ['جمع تكسير', 'جمع مؤنث سالم', 'جمع مذكر سالم', 'مثنى'],
        correctIndex: 2,
      },
      {
        text: 'أي علامات الترقيم تُوضع في نهاية الجملة الاستفهامية؟',
        options: ['النقطة (.)', 'الفاصلة (،)', 'علامة الاستفهام (؟)', 'النقطتان (:)'],
        correctIndex: 2,
      },
      {
        text: 'الفاعل في الجملة الفعلية يكون دائماً:',
        options: ['منصوباً', 'مرفوعاً', 'مجروراً', 'مجزوماً'],
        correctIndex: 1,
      },
    ],
    'اللغة الإنجليزية': [
      {
        text: 'Choose the correct past tense of the verb (go):',
        options: ['goed', 'went', 'gone', 'going'],
        correctIndex: 1,
      },
      {
        text: 'Which word is a plural noun?',
        options: ['child', 'book', 'apples', 'pen'],
        correctIndex: 2,
      },
      {
        text: 'Complete the sentence: She ___ a student.',
        options: ['are', 'am', 'is', 'were'],
        correctIndex: 2,
      },
    ],
    'الاجتماعيات': [
      {
        text: 'ما هما النهران اللذان يشكلان بلاد الرافدين (العراق)؟',
        options: ['النيل والفرات', 'دجلة والفرات', 'الأردن ودجلة', 'السند ودجلة'],
        correctIndex: 1,
      },
      {
        text: 'أي حضارة قديمة اشتهرت بمسلة حمورابي القانونية؟',
        options: ['الحضارة البابلية', 'الحضارة المصرية', 'الحضارة اليونانية', 'الحضارة الصينية'],
        correctIndex: 0,
      },
      {
        text: 'أكبر قارات العالم من حيث المساحة وعدد السكان هي:',
        options: ['أفريقيا', 'أوروبا', 'آسيا', 'أمريكا الشمالية'],
        correctIndex: 2,
      },
    ],
    'التربية الإسلامية': [
      {
        text: 'ما هي السورة التي تُلقب بـ (قلب القرآن)؟',
        options: ['الفاتحة', 'يس', 'البقرة', 'الإخلاص'],
        correctIndex: 1,
      },
      {
        text: 'كم عدد أركان الإسلام الأساسية؟',
        options: ['أربعة أركان', 'خمسة أركان', 'ستة أركان', 'سبعة أركان'],
        correctIndex: 1,
      },
      {
        text: 'ما اسم الغار الذي كان يتعبد فيه النبي محمد ﷺ قبل البعثة؟',
        options: ['غار ثور', 'غار حراء', 'جبل أحد', 'وادي منى'],
        correctIndex: 1,
      },
    ],
    'الحاسوب': [
      {
        text: 'أي من الآتي يُعد من وحدات الإدخال في الحاسوب؟',
        options: ['الطابعة', 'الشاشة', 'لوحة المفاتيح', 'السماعات'],
        correctIndex: 2,
      },
      {
        text: 'ما اختصار وحدة المعالجة المركزية التي تُعد عقل الحاسوب؟',
        options: ['RAM', 'CPU', 'ROM', 'USB'],
        correctIndex: 1,
      },
      {
        text: 'كم بت (Bit) يوجد في البايت الواحد (Byte)؟',
        options: ['4 بت', '8 بت', '16 بت', '32 بت'],
        correctIndex: 1,
      },
    ],
  };

  Object.entries(sampleBank).forEach(([subject, items]) => {
    items.forEach((item, idx) => {
      const qId = `demo_${subject}_${idx + 1}`;
      if (!existingState.questions[qId]) {
        const q: QuestionItem = {
          id: qId,
          text: item.text,
          options: item.options,
          correctIndex: item.correctIndex,
          subject,
          grade: 'الأول متوسط',
          level: 1,
          teacherId: 't_physics_1',
          teacherName: 'بنك المدرسة التأسيسي',
          status: 'approved',
          createdAt: now,
          updatedAt: now,
        };
        updates[`${ROOT_PATH}/questions/${qId}`] = q;
      }
    });
  });

  // Starter Level 2 Speed Round Questions (Short 1-phrase answers)
  const sampleLevel2: Array<{
    subject: string;
    text: string;
    shortAnswer: string;
  }> = [
    {
      subject: 'الفيزياء',
      text: 'ما الجهاز المستخدم لقياس درجة الحرارة؟',
      shortAnswer: 'المحرار (الثرمومتر)',
    },
    {
      subject: 'الفيزياء',
      text: 'ما هي القوة التي تجذب الأجسام نحو مركز الأرض؟',
      shortAnswer: 'الجاذبية الأرضية',
    },
    {
      subject: 'الكيمياء',
      text: 'ما الغاز الذي تتنفسه الكائنات الحية للاستمرار في الحياة؟',
      shortAnswer: 'الأكسجين',
    },
    {
      subject: 'الكيمياء',
      text: 'ما هو العنصر الكيميائي الذي رمزه Na؟',
      shortAnswer: 'الصوديوم',
    },
    {
      subject: 'الأحياء',
      text: 'ما اسم العضو المسؤول عن ضخ الدم إلى جميع أنحاء الجسم؟',
      shortAnswer: 'القلب',
    },
    {
      subject: 'الأحياء',
      text: 'ما الصبغة الخضراء المسؤولة عن امتصاص الضوء في النبات؟',
      shortAnswer: 'الكلوروفيل (اليخضور)',
    },
    {
      subject: 'الرياضيات',
      text: 'كم يساوي ناتج ضرب 12 × 12؟',
      shortAnswer: '144',
    },
    {
      subject: 'الرياضيات',
      text: 'كم عدد أضلاع الشكل السداسي المنتظم؟',
      shortAnswer: '6 أضلاع',
    },
    {
      subject: 'اللغة العربية',
      text: 'ما جمع كلمة (كتاب)؟',
      shortAnswer: 'كتب',
    },
    {
      subject: 'الاجتماعيات',
      text: 'ما هي عاصمة جمهورية العراق؟',
      shortAnswer: 'بغداد',
    },
    {
      subject: 'التربية الإسلامية',
      text: 'كم عدد سور القرآن الكريم؟',
      shortAnswer: '114 سورة',
    },
    {
      subject: 'الحاسوب',
      text: 'ماذا يُسمى البرنامج الذي يتحكم بمكونات الحاسوب الأساسية مثل ويندوز؟',
      shortAnswer: 'نظام التشغيل',
    },
  ];

  sampleLevel2.forEach((item, idx) => {
    const qId = `demo_l2_${idx + 1}`;
    if (!existingState.questions[qId]) {
      const q: QuestionItem = {
        id: qId,
        text: item.text,
        options: ['', '', '', ''],
        correctIndex: 0,
        shortAnswer: item.shortAnswer,
        subject: item.subject,
        grade: 'الأول متوسط',
        level: 2,
        teacherId: 't_physics_1',
        teacherName: 'بنك المدرسة التأسيسي',
        status: 'approved',
        createdAt: now,
        updatedAt: now,
      };
      updates[`${ROOT_PATH}/questions/${qId}`] = q;
    }
  });

  // Starter Level 3 Ladder Round Questions (Short 1-phrase answers)
  const sampleLevel3: Array<{
    subject: string;
    text: string;
    shortAnswer: string;
  }> = [
    {
      subject: 'الفيزياء',
      text: 'ما هي سرعة الضوء في الفراغ تقريباً بالكيلومتر في الثانية؟',
      shortAnswer: '300 ألف كم/ث',
    },
    {
      subject: 'الكيمياء',
      text: 'ما الغاز الأكثر وفرة في الغلاف الجوي للأرض؟',
      shortAnswer: 'النيتروجين',
    },
    {
      subject: 'الأحياء',
      text: 'كم عدد غرف قلب الإنسان؟',
      shortAnswer: 'أربع غرف',
    },
    {
      subject: 'الرياضيات',
      text: 'ما هو الجذر التربيعي للعدد 169؟',
      shortAnswer: '13',
    },
    {
      subject: 'اللغة العربية',
      text: 'ما ضد كلمة (التواضع)؟',
      shortAnswer: 'التكبر',
    },
    {
      subject: 'اللغة الإنجليزية',
      text: 'What is the opposite of the word (Hot)?',
      shortAnswer: 'Cold',
    },
    {
      subject: 'الاجتماعيات',
      text: 'ما هو أطول نهر في قارة أفريقيا والعالم؟',
      shortAnswer: 'نهر النيل',
    },
    {
      subject: 'التربية الإسلامية',
      text: 'من هو أول الخلفاء الراشدين؟',
      shortAnswer: 'أبو بكر الصديق',
    },
    {
      subject: 'الحاسوب',
      text: 'ما اختصار ذاكرة الوصول العشوائي في الحاسوب؟',
      shortAnswer: 'RAM',
    },
    {
      subject: 'العلوم',
      text: 'كم عدد كواكب المجموعة الشمسية؟',
      shortAnswer: '8 كواكب',
    },
  ];

  sampleLevel3.forEach((item, idx) => {
    const qId = `demo_l3_${idx + 1}`;
    if (!existingState.questions[qId]) {
      const q: QuestionItem = {
        id: qId,
        text: item.text,
        options: ['', '', '', ''],
        correctIndex: 0,
        shortAnswer: item.shortAnswer,
        subject: item.subject,
        grade: 'الأول متوسط',
        level: 3,
        teacherId: 't_physics_1',
        teacherName: 'بنك المدرسة التأسيسي',
        status: 'approved',
        createdAt: now,
        updatedAt: now,
      };
      updates[`${ROOT_PATH}/questions/${qId}`] = q;
    }
  });

  if (!existingState.liveGame.teamXId && !existingState.liveGame.teamOId) {
    updates[`${ROOT_PATH}/liveGame/teamXId`] = 'team_suqoor';
    updates[`${ROOT_PATH}/liveGame/teamOId`] = 'team_nujoom';
  }
  if (!existingState.level2.teamXId && !existingState.level2.teamOId) {
    updates[`${ROOT_PATH}/level2/teamXId`] = 'team_suqoor';
    updates[`${ROOT_PATH}/level2/teamOId`] = 'team_nujoom';
  }
  if (!existingState.level3.teamXId && !existingState.level3.teamOId) {
    updates[`${ROOT_PATH}/level3/teamXId`] = 'team_suqoor';
    updates[`${ROOT_PATH}/level3/teamOId`] = 'team_nujoom';
  }

  if (Object.keys(updates).length > 0) {
    await update(ref(rtdb), stripUndefined(updates));
  }
}
