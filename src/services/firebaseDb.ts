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
  LiveGameState,
  MatchHistoryEntry,
  QuestionItem,
  SubmissionBatch,
  Teacher,
  Team,
} from '../types/competition';
import { checkBoardOutcome, pickNonRepeatingQuestion } from '../utils/gameLogic';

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

export function createEmptyDatabaseState(): AppDatabaseState {
  return {
    teachers: {},
    teams: {},
    questions: {},
    batches: {},
    subjects: [...DEFAULT_SUBJECTS],
    liveGame: createDefaultLiveGame(DEFAULT_SUBJECTS),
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

  const settings: AppSettings = {
    themeMode: raw.settings?.themeMode === 'dark' ? 'dark' : 'light',
    questionDisplayMode:
      raw.settings?.questionDisplayMode === 'split' ? 'split' : 'focus',
  };

  return {
    teachers: raw.teachers || {},
    teams: raw.teams || {},
    questions: normalizedQuestions,
    batches: raw.batches || {},
    subjects,
    liveGame,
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

  if (!existingState.liveGame.teamXId && !existingState.liveGame.teamOId) {
    updates[`${ROOT_PATH}/liveGame/teamXId`] = 'team_suqoor';
    updates[`${ROOT_PATH}/liveGame/teamOId`] = 'team_nujoom';
  }

  if (Object.keys(updates).length > 0) {
    await update(ref(rtdb), updates);
  }
}
