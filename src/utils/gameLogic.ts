import { BoardCell, GradeLevel, QuestionItem } from '../types/competition';

const HORIZONTAL_VERTICAL_LINES: number[][] = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
];

const DIAGONAL_LINES: number[][] = [
  [0, 4, 8],
  [2, 4, 6],
];

export interface BoardOutcome {
  status: 'ONGOING' | 'WIN' | 'DRAW';
  winner: 'X' | 'O' | 'DRAW' | null;
  winningLine: number[] | null;
}

export function checkBoardOutcome(
  board: BoardCell[],
  includeDiagonals = false
): BoardOutcome {
  const lines = includeDiagonals
    ? [...HORIZONTAL_VERTICAL_LINES, ...DIAGONAL_LINES]
    : HORIZONTAL_VERTICAL_LINES;

  for (const line of lines) {
    const [a, b, c] = line;
    const ownerA = board[a]?.owner;
    if (ownerA && ownerA === board[b]?.owner && ownerA === board[c]?.owner) {
      return {
        status: 'WIN',
        winner: ownerA,
        winningLine: line,
      };
    }
  }

  // Check if either X or O can still complete at least one line
  const xCanStillWin = lines.some((line) =>
    line.every((idx) => board[idx]?.owner !== 'O')
  );
  const oCanStillWin = lines.some((line) =>
    line.every((idx) => board[idx]?.owner !== 'X')
  );

  const allLocked = board.every((cell) => cell.locked);

  if (allLocked || (!xCanStillWin && !oCanStillWin)) {
    return {
      status: 'DRAW',
      winner: 'DRAW',
      winningLine: null,
    };
  }

  return {
    status: 'ONGOING',
    winner: null,
    winningLine: null,
  };
}

export function getApprovedQuestionsForCell(
  questions: Record<string, QuestionItem>,
  grade: GradeLevel,
  subject: string,
  level = 1
): QuestionItem[] {
  return Object.values(questions).filter(
    (q) =>
      q.status === 'approved' &&
      q.grade === grade &&
      q.subject.trim() === subject.trim() &&
      q.level === level
  );
}

export function pickNonRepeatingQuestion(
  questions: Record<string, QuestionItem>,
  grade: GradeLevel,
  subject: string,
  level: number,
  usedIdsBySubject: Record<string, string[]>
): { question: QuestionItem | null; updatedUsedIds: string[] } {
  const pool = getApprovedQuestionsForCell(questions, grade, subject, level);
  if (pool.length === 0) {
    return { question: null, updatedUsedIds: [] };
  }

  const key = `${grade}__${subject}`;
  const previouslyUsed = usedIdsBySubject[key] || [];
  let remaining = pool.filter((q) => !previouslyUsed.includes(q.id));

  // If all approved questions in this subject & grade have been displayed, reset cycle
  let baseUsed = previouslyUsed;
  if (remaining.length === 0) {
    remaining = pool;
    baseUsed = [];
  }

  const randomIndex = Math.floor(Math.random() * remaining.length);
  const selected = remaining[randomIndex];

  return {
    question: selected,
    updatedUsedIds: [...baseUsed, selected.id],
  };
}

export function getApprovedLevel2Questions(
  questions: Record<string, QuestionItem>,
  grade: GradeLevel
): QuestionItem[] {
  return Object.values(questions).filter(
    (q) =>
      q.status === 'approved' &&
      q.grade === grade &&
      q.level === 2 &&
      Boolean(q.shortAnswer?.trim())
  );
}

export function pickNonRepeatingLevel2Question(
  questions: Record<string, QuestionItem>,
  grade: GradeLevel,
  usedIds: string[]
): { question: QuestionItem | null; updatedUsedIds: string[] } {
  const pool = getApprovedLevel2Questions(questions, grade);
  if (pool.length === 0) {
    return { question: null, updatedUsedIds: [] };
  }

  let remaining = pool.filter((q) => !usedIds.includes(q.id));
  let baseUsed = usedIds;

  if (remaining.length === 0) {
    remaining = pool;
    baseUsed = [];
  }

  const randomIndex = Math.floor(Math.random() * remaining.length);
  const selected = remaining[randomIndex];

  return {
    question: selected,
    updatedUsedIds: [...baseUsed, selected.id],
  };
}

export function getApprovedLevel3Questions(
  questions: Record<string, QuestionItem>,
  grade: GradeLevel
): QuestionItem[] {
  return Object.values(questions).filter(
    (q) =>
      q.status === 'approved' &&
      q.grade === grade &&
      q.level === 3 &&
      Boolean(q.shortAnswer?.trim())
  );
}

export function pickNonRepeatingLevel3Question(
  questions: Record<string, QuestionItem>,
  grade: GradeLevel,
  usedIds: string[]
): { question: QuestionItem | null; updatedUsedIds: string[] } {
  const pool = getApprovedLevel3Questions(questions, grade);
  if (pool.length === 0) {
    return { question: null, updatedUsedIds: [] };
  }

  let remaining = pool.filter((q) => !usedIds.includes(q.id));
  let baseUsed = usedIds;

  if (remaining.length === 0) {
    remaining = pool;
    baseUsed = [];
  }

  const randomIndex = Math.floor(Math.random() * remaining.length);
  const selected = remaining[randomIndex];

  return {
    question: selected,
    updatedUsedIds: [...baseUsed, selected.id],
  };
}
