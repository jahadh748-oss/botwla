export type GradeLevel = 'الأول متوسط' | 'الثاني متوسط' | 'الثالث متوسط';

export const GRADE_LEVELS: GradeLevel[] = [
  'الأول متوسط',
  'الثاني متوسط',
  'الثالث متوسط',
];

export const DEFAULT_SUBJECTS: string[] = [
  'الفيزياء',
  'الكيمياء',
  'الأحياء',
  'الرياضيات',
  'اللغة العربية',
  'اللغة الإنجليزية',
  'الاجتماعيات',
  'التربية الإسلامية',
  'الحاسوب',
];

export const ADMIN_PASSCODE = 'A60B50';

export type QuestionStatus = 'draft' | 'submitted' | 'approved' | 'rejected';

export interface Teacher {
  id: string;
  name: string;
  subject: string;
  grade: GradeLevel | 'جميع المراحل';
  passcode: string;
  createdAt: number;
}

export interface Team {
  id: string;
  name: string;
  passcode: string;
  grade: GradeLevel;
  points: number;
  wins: number;
  draws: number;
  matchesPlayed: number;
  createdAt: number;
}

export interface QuestionItem {
  id: string;
  text: string;
  options: [string, string, string, string];
  correctIndex: number; // 0..3 (Level 1)
  shortAnswer?: string; // One-phrase answer (Level 2)
  subject: string;
  grade: GradeLevel;
  level: number; // 1 = تقاطع المعلومات X.O, 2 = الجولة السريعة, 3 = سلم المعرفة (5 درجات)
  teacherId: string;
  teacherName: string;
  status: QuestionStatus;
  batchId?: string;
  adminNote?: string;
  createdAt: number;
  updatedAt: number;
}

export interface SubmissionBatch {
  id: string;
  teacherId: string;
  teacherName: string;
  subject: string;
  grade: GradeLevel;
  level: number;
  status: 'submitted' | 'approved' | 'partial' | 'returned';
  questionIds: string[];
  submittedAt: number;
  adminNote?: string;
}

export interface BoardCell {
  index: number;
  subject: string;
  owner: 'X' | 'O' | null;
  locked: boolean;
  answeredByTeamName?: string;
}

export interface ActiveQuestionState {
  cellIndex: number;
  questionId: string;
  text: string;
  options: [string, string, string, string];
  correctIndex: number;
  subject: string;
  startedAt: number;
  durationSeconds: number;
  answered: boolean;
  selectedOption: number | null;
  isCorrect: boolean | null;
  timedOut: boolean;
}

export interface LastTurnFeedback {
  type: 'correct' | 'wrong' | 'timeout';
  teamSymbol: 'X' | 'O';
  teamName: string;
  subject: string;
  message: string;
  timestamp: number;
}

export interface MatchHistoryEntry {
  id: string;
  date: number;
  grade: GradeLevel;
  level: number;
  teamXId: string;
  teamXName: string;
  teamOId: string;
  teamOName: string;
  winner: 'X' | 'O' | 'DRAW';
  pointsAwardedX: number;
  pointsAwardedO: number;
}

export interface LiveGameState {
  status: 'idle' | 'live' | 'paused' | 'finished';
  level: number;
  grade: GradeLevel;
  questionDurationSeconds: number;
  includeDiagonals: boolean;
  teamXId: string | null;
  teamOId: string | null;
  currentTurn: 'X' | 'O';
  board: BoardCell[];
  activeQuestion: ActiveQuestionState | null;
  lastFeedback: LastTurnFeedback | null;
  winner: 'X' | 'O' | 'DRAW' | null;
  winningLine: number[] | null;
  usedQuestionIdsBySubject: Record<string, string[]>;
  startedAt: number | null;
  updatedAt: number;
}

export interface Level2QuestionView {
  questionId: string;
  text: string;
  shortAnswer: string;
  subject: string;
  teacherName: string;
}

export interface Level2State {
  status: 'idle' | 'playing' | 'between_turns' | 'finished';
  grade: GradeLevel;
  durationSeconds: number; // default 240 (4 minutes)
  pointsPerQuestion: number; // default 10
  teamXId: string | null;
  teamOId: string | null;
  currentTurnSymbol: 'O' | 'X'; // Team O (second team) plays first
  turnStartedAt: number | null;
  skipsRemaining: number; // max 2 per turn
  answerRevealed: boolean;
  currentQuestion: Level2QuestionView | null;
  usedQuestionIds: string[];
  scoreO: number;
  scoreX: number;
  correctCountO: number;
  correctCountX: number;
  wrongCountO: number;
  wrongCountX: number;
  lastActionFeedback: {
    type: 'correct' | 'wrong' | 'skip' | 'reveal' | 'turn_end';
    message: string;
    timestamp: number;
  } | null;
  updatedAt: number;
}

export interface Level3State {
  status: 'idle' | 'playing' | 'finished';
  grade: GradeLevel;
  durationSeconds: number; // default 30 seconds
  stepPoints: [number, number, number, number, number]; // default [5, 10, 15, 20, 25]
  teamXId: string | null;
  teamOId: string | null;
  currentTurnSymbol: 'X' | 'O'; // Team 1 (X) starts first
  stepX: number; // 0..5 (0 = start, 5 = top rung)
  stepO: number; // 0..5
  scoreX: number;
  scoreO: number;
  questionStartedAt: number | null;
  answerRevealed: boolean;
  currentQuestion: Level2QuestionView | null;
  usedQuestionIds: string[];
  reachedTopBy: 'X' | 'O' | null;
  lastActionFeedback: {
    type: 'correct' | 'wrong' | 'timeout' | 'reveal';
    message: string;
    timestamp: number;
  } | null;
  updatedAt: number;
}

export type ThemeMode = 'light' | 'dark';
export type QuestionDisplayMode = 'focus' | 'split';

export interface AppSettings {
  themeMode: ThemeMode;
  questionDisplayMode: QuestionDisplayMode;
}

export interface AppDatabaseState {
  teachers: Record<string, Teacher>;
  teams: Record<string, Team>;
  questions: Record<string, QuestionItem>;
  batches: Record<string, SubmissionBatch>;
  subjects: string[];
  activeCompetitionLevel: 1 | 2 | 3;
  liveGame: LiveGameState;
  level2: Level2State;
  level3: Level3State;
  matchHistory: Record<string, MatchHistoryEntry>;
  settings: AppSettings;
}

export type UserSession =
  | { role: 'guest' }
  | { role: 'admin' }
  | { role: 'teacher'; teacherId: string }
  | { role: 'team'; teamId: string };
