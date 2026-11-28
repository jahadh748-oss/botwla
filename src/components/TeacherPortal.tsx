import React, { useState } from 'react';
import {
  Plus,
  Send,
  Edit3,
  Trash2,
  CheckCircle2,
  AlertCircle,
  BookOpen,
} from 'lucide-react';
import {
  AppDatabaseState,
  GRADE_LEVELS,
  GradeLevel,
  QuestionItem,
} from '../types/competition';
import {
  deleteQuestion,
  generateId,
  saveQuestion,
  submitTeacherBatch,
} from '../services/firebaseDb';
import { soundEngine } from '../services/soundEngine';

interface TeacherPortalProps {
  dbState: AppDatabaseState;
  teacherId: string;
}

const OPTION_LETTERS = ['أ', 'ب', 'ج', 'د'];
const REQUIRED_QUESTIONS_FOR_LEVEL_1 = 10;
const REQUIRED_QUESTIONS_FOR_SHORT_LEVEL = 5;

export const TeacherPortal: React.FC<TeacherPortalProps> = ({
  dbState,
  teacherId,
}) => {
  const teacher = dbState.teachers[teacherId];

  const defaultGrade: GradeLevel =
    teacher && teacher.grade !== 'جميع المراحل'
      ? teacher.grade
      : 'الأول متوسط';

  const [selectedGrade, setSelectedGrade] = useState<GradeLevel>(defaultGrade);
  const [selectedLevel, setSelectedLevel] = useState<1 | 2 | 3>(1);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [questionText, setQuestionText] = useState('');
  const [shortAnswer, setShortAnswer] = useState('');
  const [options, setOptions] = useState<[string, string, string, string]>([
    '',
    '',
    '',
    '',
  ]);
  const [correctIndex, setCorrectIndex] = useState<number>(0);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);

  if (!teacher) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 text-center">
        <p className="text-base font-semibold text-rose-700 dark:text-rose-300">
          لم يتم العثور على ملف المدرس. يرجى مراجعة مدير المدرسة.
        </p>
      </div>
    );
  }

  const allTeacherQuestions = Object.values(dbState.questions)
    .filter(
      (q) =>
        q.teacherId === teacher.id &&
        q.grade === selectedGrade &&
        q.level === selectedLevel
    )
    .sort((a, b) => a.createdAt - b.createdAt);

  const readyToSendQuestions = allTeacherQuestions.filter(
    (q) => q.status === 'draft' || q.status === 'rejected'
  );

  const submittedOrApprovedQuestions = allTeacherQuestions.filter(
    (q) => q.status === 'submitted' || q.status === 'approved'
  );

  const isShortAnswerLevel = selectedLevel === 2 || selectedLevel === 3;
  const requiredQuestionsCount = isShortAnswerLevel
    ? REQUIRED_QUESTIONS_FOR_SHORT_LEVEL
    : REQUIRED_QUESTIONS_FOR_LEVEL_1;

  const validDraftCount = readyToSendQuestions.filter((q) => {
    if (!q.text.trim()) return false;
    if (isShortAnswerLevel) {
      return Boolean(q.shortAnswer?.trim());
    }
    return (
      q.options.every((opt) => opt.trim().length > 0) &&
      q.correctIndex >= 0 &&
      q.correctIndex <= 3
    );
  }).length;

  const canSubmitBatch = validDraftCount >= requiredQuestionsCount;

  const teacherBatches = Object.values(dbState.batches)
    .filter((b) => b.teacherId === teacher.id)
    .sort((a, b) => b.submittedAt - a.submittedAt);

  const handleSaveDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');

    if (!questionText.trim()) {
      setError('يرجى كتابة نص السؤال.');
      return;
    }

    if (isShortAnswerLevel) {
      if (!shortAnswer.trim()) {
        setError('يرجى كتابة الجواب المختصر الواضح (عبارة واحدة) للسؤال.');
        return;
      }
    } else if (options.some((opt) => !opt.trim())) {
      setError('يجب إدخال جميع الاختيارات الأربعة للسؤال.');
      return;
    }

    const existing = editingId ? dbState.questions[editingId] : null;
    const item: QuestionItem = {
      id: editingId || generateId('q'),
      text: questionText.trim(),
      options: isShortAnswerLevel
        ? ['', '', '', '']
        : [
            options[0].trim(),
            options[1].trim(),
            options[2].trim(),
            options[3].trim(),
          ],
      correctIndex: isShortAnswerLevel ? 0 : correctIndex,
      ...(isShortAnswerLevel ? { shortAnswer: shortAnswer.trim() } : {}),
      subject: teacher.subject,
      grade: selectedGrade,
      level: selectedLevel,
      teacherId: teacher.id,
      teacherName: teacher.name,
      status:
        existing && existing.status === 'submitted'
          ? 'submitted'
          : 'draft',
      createdAt: existing?.createdAt || Date.now(),
      updatedAt: Date.now(),
    };

    try {
      await saveQuestion(item);
      soundEngine.playClick();
      setEditingId(null);
      setQuestionText('');
      setShortAnswer('');
      setOptions(['', '', '', '']);
      setCorrectIndex(0);
      setNotice(
        editingId
          ? 'تم تعديل السؤال بنجاح.'
          : 'تمت إضافة السؤال إلى قائمة الإعداد.'
      );
    } catch {
      setError('تعذر حفظ السؤال. تأكد من الاتصال بالإنترنت.');
    }
  };

  const handleSendToAdmin = async () => {
    if (!canSubmitBatch || sending) return;
    setSending(true);
    setError('');
    setNotice('');
    try {
      await submitTeacherBatch(
        teacher,
        selectedGrade,
        selectedLevel,
        readyToSendQuestions
      );
      soundEngine.playCorrect();
      setNotice(
        `تم إرسال (${readyToSendQuestions.length}) سؤالاً لمرحلة (${selectedGrade}) إلى بوابة مدير المدرسة بنجاح.`
      );
    } catch {
      setError('حدث خطأ أثناء إرسال الأسئلة إلى المدير.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 space-y-6">
      {/* Teacher Header */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-400">
            بوابة المدرس · اختصاص: {teacher.subject}
          </p>
          <h1 className="mt-1 font-display text-2xl font-extrabold text-slate-900 dark:text-slate-50">
            أهلاً بك: {teacher.name}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            {selectedLevel === 3
              ? 'أضف 5 أسئلة على الأقل للمستوى الثالث (سلم الخمس درجات) بإجابة واضحة ومختصرة لكل سؤال لإرسالها إلى مدير المدرسة.'
              : selectedLevel === 2
                ? 'أضف 5 أسئلة على الأقل للمستوى الثاني (الجولة السريعة) مع جواب مختصر من عبارة واحدة لكل سؤال لإرسالها إلى مدير المدرسة.'
                : 'أضف 10 أسئلة على الأقل بأربع اختيارات وتحديد الإجابة الصحيحة لكل مرحلة لإرسالها إلى مدير المدرسة.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
              المرحلة الدراسية (معزولة)
            </label>
            <select
              value={selectedGrade}
              onChange={(e) => {
                setSelectedGrade(e.target.value as GradeLevel);
                setEditingId(null);
              }}
              className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2 text-sm font-bold text-slate-900 dark:text-slate-100 focus:border-emerald-700 focus:outline-none"
            >
              {teacher.grade === 'جميع المراحل' ? (
                GRADE_LEVELS.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))
              ) : (
                <>
                  <option value={teacher.grade}>{teacher.grade}</option>
                  {GRADE_LEVELS.filter((g) => g !== teacher.grade).map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </>
              )}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
              جولة المسابقة
            </label>
            <select
              value={selectedLevel}
              onChange={(e) => {
                const rawVal = Number(e.target.value);
                const lvl: 1 | 2 | 3 = rawVal === 3 ? 3 : rawVal === 2 ? 2 : 1;
                setSelectedLevel(lvl);
                setEditingId(null);
                setQuestionText('');
                setShortAnswer('');
                setOptions(['', '', '', '']);
                setError('');
                setNotice('');
              }}
              className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2 text-sm font-bold text-slate-900 dark:text-slate-100 focus:border-emerald-700 focus:outline-none"
            >
              <option value={1}>المستوى الأول: تقاطع المعلومات (X . O)</option>
              <option value={2}>المستوى الثاني: الجولة السريعة</option>
              <option value={3}>المستوى الثالث: سلم الخمس درجات</option>
            </select>
          </div>
        </div>
      </div>

      {notice && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 px-4 py-3 text-sm font-semibold text-emerald-900 dark:text-emerald-200">
          {notice}
        </div>
      )}
      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/60 px-4 py-3 text-sm font-semibold text-rose-800 dark:text-rose-200"
        >
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Add/Edit Question Form */}
        <form
          onSubmit={handleSaveDraft}
          className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 h-fit"
        >
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-50">
              {editingId ? 'تعديل السؤال' : 'إضافة سؤال جديد'}
            </h2>
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              {teacher.subject} · {selectedGrade}
            </span>
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1.5">
              نص السؤال
            </label>
            <textarea
              rows={3}
              value={questionText}
              onChange={(e) => setQuestionText(e.target.value)}
              placeholder="اكتب السؤال بوضوح..."
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none"
            />
          </div>

          {isShortAnswerLevel ? (
            <div>
              <label className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1.5">
                الجواب المختصر الواضح (من عبارة واحدة — بدون خيارات)
              </label>
              <input
                type="text"
                value={shortAnswer}
                onChange={(e) => setShortAnswer(e.target.value)}
                placeholder="اكتب الإجابة المختصرة هنا..."
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm font-semibold text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none"
              />
            </div>
          ) : (
            <div className="space-y-2.5">
              <label className="block text-sm font-semibold text-slate-800 dark:text-slate-200">
                الاختيارات الأربعة (انقر الدائرة لتحديد الإجابة الصحيحة)
              </label>
              {options.map((opt, idx) => (
                <div
                  key={idx}
                  className={`flex items-center gap-2.5 rounded-xl border p-2 transition-colors ${
                    correctIndex === idx
                      ? 'border-emerald-500 bg-emerald-50/60 dark:bg-emerald-950/40'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800'
                  }`}
                >
                  <input
                    type="radio"
                    name="teacherCorrectOpt"
                    checked={correctIndex === idx}
                    onChange={() => setCorrectIndex(idx)}
                    aria-label={`تحديد الاختيار ${OPTION_LETTERS[idx]} كإجابة صحيحة`}
                    className="h-4 w-4 text-emerald-700 cursor-pointer"
                  />
                  <span className="font-display text-xs font-bold text-slate-600 dark:text-slate-300 w-5 text-center">
                    {OPTION_LETTERS[idx]}
                  </span>
                  <input
                    type="text"
                    value={opt}
                    onChange={(e) => {
                      const next = [...options] as [
                        string,
                        string,
                        string,
                        string,
                      ];
                      next[idx] = e.target.value;
                      setOptions(next);
                    }}
                    placeholder={`أدخل الاختيار (${OPTION_LETTERS[idx]})`}
                    className="flex-1 bg-transparent py-1 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
                  />
                </div>
              ))}
            </div>
          )}

          <div className="flex items-center gap-2 pt-2">
            <button
              type="submit"
              className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 dark:bg-emerald-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-slate-800 dark:hover:bg-emerald-600 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>{editingId ? 'حفظ التعديل' : 'إضافة إلى القائمة'}</span>
            </button>

            {editingId && (
              <button
                type="button"
                onClick={() => {
                  setEditingId(null);
                  setQuestionText('');
                  setShortAnswer('');
                  setOptions(['', '', '', '']);
                  setCorrectIndex(0);
                }}
                className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2.5 text-sm font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                إلغاء
              </button>
            )}
          </div>
        </form>

        {/* Right: Draft List + Minimum Progress + Submit to Admin */}
        <div className="lg:col-span-7 space-y-6">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-50">
                  مسودة أسئلة{' '}
                  {selectedLevel === 3
                    ? 'المستوى الثالث (سلم الخمس درجات)'
                    : selectedLevel === 2
                      ? 'المستوى الثاني (الجولة السريعة)'
                      : 'المستوى الأول'}{' '}
                  ({selectedGrade})
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 tabular-nums">
                  تم إعداد {validDraftCount} من {requiredQuestionsCount}{' '}
                  أسئلة مطلوبة قبل الإرسال
                </p>
              </div>

              <button
                type="button"
                disabled={!canSubmitBatch || sending}
                onClick={handleSendToAdmin}
                className={`inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold transition-colors whitespace-nowrap ${
                  canSubmitBatch
                    ? 'bg-emerald-800 dark:bg-emerald-600 text-white hover:bg-emerald-900 dark:hover:bg-emerald-500 cursor-pointer'
                    : 'bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400 cursor-not-allowed'
                }`}
              >
                <Send className="h-4 w-4" />
                <span>
                  {sending ? 'جاري الإرسال...' : 'إرسال إلى مدير المدرسة'}
                </span>
              </button>
            </div>

            {/* Progress bar */}
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div
                className={`h-full transition-all duration-300 ${
                  canSubmitBatch ? 'bg-emerald-700' : 'bg-amber-500'
                }`}
                style={{
                  width: `${Math.min(
                    100,
                    (validDraftCount / requiredQuestionsCount) * 100
                  )}%`,
                }}
              />
            </div>

            {!canSubmitBatch && (
              <div className="flex items-center gap-2 text-xs text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 rounded-xl px-3.5 py-2.5">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>
                  يتبقى{' '}
                  <strong className="tabular-nums">
                    {requiredQuestionsCount - validDraftCount}
                  </strong>{' '}
                  أسئلة لإكمال الحد الأدنى ({requiredQuestionsCount} أسئلة) قبل إرسالها إلى المدير.
                </span>
              </div>
            )}

            {readyToSendQuestions.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                لا توجد أسئلة في مسودة هذه المرحلة حالياً. استخدم النموذج لإضافة الأسئلة.
              </div>
            ) : (
              <div className="space-y-3 max-h-[480px] overflow-y-auto pl-1">
                {readyToSendQuestions.map((q, idx) => (
                  <div
                    key={q.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/60 p-4 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="text-xs font-bold text-slate-500 dark:text-slate-400">
                        سؤال {idx + 1}
                        {q.status === 'rejected' && (
                          <span className="text-rose-700 dark:text-rose-300">
                            {' '}
                            · مُرجع للتعديل ({q.adminNote || 'راجع الصياغة'})
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(q.id);
                            setQuestionText(q.text);
                            setShortAnswer(q.shortAnswer || '');
                            setOptions([...q.options] as [
                              string,
                              string,
                              string,
                              string,
                            ]);
                            setCorrectIndex(q.correctIndex);
                          }}
                          className="rounded p-1 text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700 cursor-pointer"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteQuestion(q.id)}
                          className="rounded p-1 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                    <p className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                      {q.text}
                    </p>
                    {q.level === 2 || q.level === 3 ? (
                      <div className="rounded-lg border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/60 px-3 py-1.5 text-xs font-bold text-emerald-900 dark:text-emerald-200">
                        الجواب المختصر: {q.shortAnswer}
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 gap-1.5 text-xs">
                        {q.options.map((opt, oIdx) => (
                          <div
                            key={oIdx}
                            className={`rounded-lg px-2.5 py-1.5 border ${
                              q.correctIndex === oIdx
                                ? 'border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/60 font-bold text-emerald-900 dark:text-emerald-200'
                                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300'
                            }`}
                          >
                            {OPTION_LETTERS[oIdx]}) {opt}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Previously Submitted Batches & Questions */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <div className="flex items-center gap-2">
              <BookOpen className="h-5 w-5 text-emerald-800 dark:text-emerald-400" />
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-50">
                الأسئلة المرسلة والمعتمدة ({submittedOrApprovedQuestions.length})
              </h2>
            </div>

            {teacherBatches.length > 0 && (
              <div className="space-y-2">
                {teacherBatches.map((b) => (
                  <div
                    key={b.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 px-4 py-2.5 text-xs"
                  >
                    <span className="font-semibold text-slate-800 dark:text-slate-100">
                      دفعة المستوى {b.level} · {b.grade} ({b.questionIds?.length || 0} سؤال)
                    </span>
                    <span className="inline-flex items-center gap-1 font-bold text-emerald-800 dark:text-emerald-300">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {b.status === 'approved'
                        ? 'معتمدة في بنك المسابقة'
                        : b.status === 'returned'
                          ? 'مُرجعة للتعديل'
                          : 'تم الإرسال للمدير'}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {submittedOrApprovedQuestions.length > 0 && (
              <div className="space-y-2 max-h-[300px] overflow-y-auto">
                {submittedOrApprovedQuestions.map((q) => (
                  <div
                    key={q.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 text-sm"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-slate-900 dark:text-slate-100 truncate">
                        {q.text}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {q.status === 'approved'
                          ? 'معتمد في المسابقة'
                          : 'مرسل بانتظار اعتماد المدير'}
                        {(q.level === 2 || q.level === 3) && q.shortAnswer
                          ? ` · الجواب: ${q.shortAnswer}`
                          : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(q.id);
                          setQuestionText(q.text);
                          setShortAnswer(q.shortAnswer || '');
                          setOptions([...q.options] as [
                            string,
                            string,
                            string,
                            string,
                          ]);
                          setCorrectIndex(q.correctIndex);
                        }}
                        title="تعديل وإعادة إرسال"
                        className="rounded p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <Edit3 className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteQuestion(q.id)}
                        title="حذف"
                        className="rounded p-1.5 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
