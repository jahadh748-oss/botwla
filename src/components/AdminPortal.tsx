import React, { useState } from 'react';
import {
  Play,
  Users,
  GraduationCap,
  Inbox,
  Database,
  Settings,
  Plus,
  Trash2,
  Edit3,
  Check,
  X,
  RotateCcw,
  Sparkles,
  Award,
  Moon,
  Sun,
  Maximize2,
  Columns2,
  Zap,
  AlertTriangle,
  TrendingUp,
} from 'lucide-react';
import {
  AppDatabaseState,
  GRADE_LEVELS,
  GradeLevel,
  QuestionItem,
  SubmissionBatch,
  Teacher,
  Team,
} from '../types/competition';
import {
  approveAllSubmittedQuestions,
  approveBatchQuestions,
  deleteQuestion,
  deleteTeacher,
  deleteTeam,
  generateId,
  resetAllContestantScores,
  resetLevel2ToIdle,
  resetLevel3ToIdle,
  resetMatchToIdle,
  returnBatchToTeacher,
  saveQuestion,
  saveSubjects,
  saveTeacher,
  saveTeam,
  seedSchoolStarterData,
  setActiveCompetitionLevel,
  startLevel2Match,
  startLevel3Match,
  startNewMatch,
  updateAppSettings,
  updateLevel2Config,
  updateLevel3Config,
  updateLiveGameConfig,
} from '../services/firebaseDb';
import {
  getApprovedLevel2Questions,
  getApprovedLevel3Questions,
  getApprovedQuestionsForCell,
} from '../utils/gameLogic';
import { getSubjectCellPalette } from '../utils/subjectColors';
import { soundEngine } from '../services/soundEngine';

interface AdminPortalProps {
  dbState: AppDatabaseState;
  onGoToLiveArena: () => void;
}

type AdminTab = 'match' | 'inbox' | 'bank' | 'teachers' | 'teams';

const OPTION_LETTERS = ['أ', 'ب', 'ج', 'د'];

export const AdminPortal: React.FC<AdminPortalProps> = ({
  dbState,
  onGoToLiveArena,
}) => {
  const [activeTab, setActiveTab] = useState<AdminTab>('match');
  const [statusNotice, setStatusNotice] = useState('');
  const [errorNotice, setErrorNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [showResetScoresConfirm, setShowResetScoresConfirm] = useState(false);

  // Teacher Form
  const [editingTeacherId, setEditingTeacherId] = useState<string | null>(null);
  const [teacherName, setTeacherName] = useState('');
  const [teacherSubject, setTeacherSubject] = useState(
    dbState.subjects[0] || 'الفيزياء'
  );
  const [teacherGrade, setTeacherGrade] = useState<GradeLevel | 'جميع المراحل'>(
    'الأول متوسط'
  );
  const [teacherPasscode, setTeacherPasscode] = useState('');

  // Team Form
  const [editingTeamId, setEditingTeamId] = useState<string | null>(null);
  const [teamName, setTeamName] = useState('');
  const [teamPasscode, setTeamPasscode] = useState('');
  const [teamGrade, setTeamGrade] = useState<GradeLevel>('الأول متوسط');
  const [teamPoints, setTeamPoints] = useState<number>(0);

  // Question Bank Filter & Modal Edit
  const [bankGrade, setBankGrade] = useState<GradeLevel>('الأول متوسط');
  const [bankSubject, setBankSubject] = useState<string>('ALL');
  const [bankLevel, setBankLevel] = useState<'ALL' | 1 | 2 | 3>('ALL');
  const [editingQuestion, setEditingQuestion] = useState<QuestionItem | null>(
    null
  );
  const [newSubjectInput, setNewSubjectInput] = useState('');

  // Direct Admin Question Add
  const [showAddQuestion, setShowAddQuestion] = useState(false);
  const [newQLevel, setNewQLevel] = useState<1 | 2 | 3>(1);
  const [newQText, setNewQText] = useState('');
  const [newQShortAnswer, setNewQShortAnswer] = useState('');
  const [newQSubject, setNewQSubject] = useState(
    dbState.subjects[0] || 'الفيزياء'
  );
  const [newQGrade, setNewQGrade] = useState<GradeLevel>('الأول متوسط');
  const [newQOptions, setNewQOptions] = useState<[string, string, string, string]>(
    ['', '', '', '']
  );
  const [newQCorrect, setNewQCorrect] = useState(0);

  const teachersList = Object.values(dbState.teachers).sort(
    (a, b) => b.createdAt - a.createdAt
  );
  const teamsList = Object.values(dbState.teams).sort(
    (a, b) => b.points - a.points
  );
  const batchesList = Object.values(dbState.batches).sort(
    (a, b) => b.submittedAt - a.submittedAt
  );
  const allQuestions = Object.values(dbState.questions);
  const submittedCount = allQuestions.filter(
    (q) => q.status === 'submitted'
  ).length;

  const isDarkMode = dbState.settings?.themeMode === 'dark';
  const questionDisplayMode = dbState.settings?.questionDisplayMode || 'focus';

  const notify = (msg: string) => {
    setErrorNotice('');
    setStatusNotice(msg);
    window.setTimeout(() => setStatusNotice(''), 4000);
  };

  const fail = (msg: string) => {
    setStatusNotice('');
    setErrorNotice(msg);
  };

  // ---------- Handlers: Match Setup ----------
  const handleCellSubjectChange = async (idx: number, subject: string) => {
    const nextBoard = dbState.liveGame.board.map((cell, i) =>
      i === idx ? { ...cell, subject } : cell
    );
    try {
      await updateLiveGameConfig({ board: nextBoard });
    } catch {
      fail('تعذر تحديث خانة المادة.');
    }
  };

  const handleStartCompetition = async () => {
    const { teamXId, teamOId, grade, board, level } = dbState.liveGame;
    if (!teamXId || !teamOId) {
      fail('يرجى اختيار المتنافس الأول (X) والمتنافس الثاني (O) قبل بدء اللعبة.');
      return;
    }
    if (teamXId === teamOId) {
      fail('يجب اختيار فريقين مختلفين للتنافس.');
      return;
    }

    const emptySubjects = board.filter(
      (c) =>
        getApprovedQuestionsForCell(dbState.questions, grade, c.subject, level)
          .length === 0
    );
    if (emptySubjects.length > 0) {
      fail(
        `تنبيه: الخانات التالية لا تحتوي على أسئلة معتمدة لمرحلة (${grade}): ${emptySubjects
          .map((e) => e.subject)
          .join('، ')}. يرجى اعتماد أسئلة لها أولاً أو تعبئة البيانات التأسيسية.`
      );
      return;
    }

    setBusy(true);
    try {
      await startNewMatch(dbState.liveGame);
      soundEngine.playStartMatch();
      onGoToLiveArena();
    } catch {
      fail('حدث خطأ أثناء تشغيل المسابقة.');
    } finally {
      setBusy(false);
    }
  };

  const handleStartLevel2 = async () => {
    setBusy(true);
    try {
      const res = await startLevel2Match(dbState);
      if (!res.ok && res.error) {
        fail(res.error);
        return;
      }
      soundEngine.playStartMatch();
      onGoToLiveArena();
    } catch {
      fail('حدث خطأ أثناء تشغيل المستوى الثاني.');
    } finally {
      setBusy(false);
    }
  };

  const handleStartLevel3 = async () => {
    setBusy(true);
    try {
      const res = await startLevel3Match(dbState);
      if (!res.ok && res.error) {
        fail(res.error);
        return;
      }
      soundEngine.playStartMatch();
      onGoToLiveArena();
    } catch {
      fail('حدث خطأ أثناء تشغيل المستوى الثالث.');
    } finally {
      setBusy(false);
    }
  };

  const handleSeedDemo = async () => {
    setBusy(true);
    try {
      await seedSchoolStarterData(dbState);
      notify(
        'تمت إضافة بيانات تأسيسية للمدرسة (فريقين، مدرسين، وأسئلة معتمدة للمستويات الثلاثة لمرحلة الأول متوسط).'
      );
    } catch {
      fail('تعذر إضافة البيانات التجريبية. تحقق من اتصال Firebase.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmResetAllScores = async () => {
    setBusy(true);
    try {
      await resetAllContestantScores(dbState);
      soundEngine.playClick();
      setShowResetScoresConfirm(false);
      notify('تم تصفير الرصيد لجميع المتسابقين في جميع الجولات بنجاح.');
    } catch {
      fail('تعذر تصفير الأرصدة. تحقق من الاتصال بقاعدة البيانات.');
    } finally {
      setBusy(false);
    }
  };

  // ---------- Handlers: Teachers ----------
  const handleSaveTeacher = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!teacherName.trim() || !teacherPasscode.trim()) {
      fail('يرجى إدخال اسم المدرس ورمز المرور.');
      return;
    }
    const duplicate = teachersList.find(
      (t) =>
        t.passcode.trim() === teacherPasscode.trim() &&
        t.id !== editingTeacherId
    );
    if (duplicate) {
      fail(
        `رمز المرور (${teacherPasscode}) مستخدم مسبقاً للمدرس ${duplicate.name}.`
      );
      return;
    }

    const teacher: Teacher = {
      id: editingTeacherId || generateId('teacher'),
      name: teacherName.trim(),
      subject: teacherSubject.trim(),
      grade: teacherGrade,
      passcode: teacherPasscode.trim(),
      createdAt:
        (editingTeacherId && dbState.teachers[editingTeacherId]?.createdAt) ||
        Date.now(),
    };

    try {
      await saveTeacher(teacher);
      setEditingTeacherId(null);
      setTeacherName('');
      setTeacherPasscode('');
      notify('تم حفظ بيانات المدرس بنجاح.');
    } catch {
      fail('تعذر حفظ بيانات المدرس.');
    }
  };

  // ---------- Handlers: Teams ----------
  const handleSaveTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!teamName.trim() || !teamPasscode.trim()) {
      fail('يرجى إدخال اسم المجموعة ورمز المرور الخاص بها.');
      return;
    }
    const duplicate = teamsList.find(
      (t) =>
        t.passcode.trim() === teamPasscode.trim() && t.id !== editingTeamId
    );
    if (duplicate) {
      fail(
        `رمز المرور (${teamPasscode}) مستخدم لمجموعة أخرى (${duplicate.name}).`
      );
      return;
    }

    const existing = editingTeamId ? dbState.teams[editingTeamId] : null;
    const team: Team = {
      id: editingTeamId || generateId('team'),
      name: teamName.trim(),
      passcode: teamPasscode.trim(),
      grade: teamGrade,
      points: Number(teamPoints) || 0,
      wins: existing?.wins || 0,
      draws: existing?.draws || 0,
      matchesPlayed: existing?.matchesPlayed || 0,
      createdAt: existing?.createdAt || Date.now(),
    };

    try {
      await saveTeam(team);
      setEditingTeamId(null);
      setTeamName('');
      setTeamPasscode('');
      setTeamPoints(0);
      notify('تم حفظ بيانات المجموعة المتنافسة بنجاح.');
    } catch {
      fail('تعذر حفظ بيانات المجموعة.');
    }
  };

  // ---------- Handlers: Questions & Batches ----------
  const handleAddSubject = async () => {
    const clean = newSubjectInput.trim();
    if (!clean) return;
    if (dbState.subjects.includes(clean)) {
      fail('هذه المادة موجودة بالفعل.');
      return;
    }
    try {
      await saveSubjects([...dbState.subjects, clean]);
      setNewSubjectInput('');
      notify(`تمت إضافة مادة (${clean}) إلى قائمة المواد.`);
    } catch {
      fail('تعذر إضافة المادة.');
    }
  };

  const handleSaveEditedQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingQuestion) return;
    if (!editingQuestion.text.trim()) {
      fail('يرجى تعبئة نص السؤال.');
      return;
    }
    const isShortLevel =
      editingQuestion.level === 2 || editingQuestion.level === 3;
    if (isShortLevel) {
      if (!editingQuestion.shortAnswer?.trim()) {
        fail('يرجى تعبئة الجواب المختصر للسؤال.');
        return;
      }
    } else if (editingQuestion.options.some((o) => !o.trim())) {
      fail('يرجى تعبئة جميع الاختيارات الأربعة.');
      return;
    }

    try {
      await saveQuestion(editingQuestion);
      setEditingQuestion(null);
      notify('تم تحديث السؤال بنجاح.');
    } catch {
      fail('تعذر تحديث السؤال.');
    }
  };

  const handleCreateAdminQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newQText.trim()) {
      fail('يرجى إدخال نص السؤال.');
      return;
    }
    const isShortLevel = newQLevel === 2 || newQLevel === 3;
    if (isShortLevel) {
      if (!newQShortAnswer.trim()) {
        fail('يرجى إدخال الجواب المختصر (عبارة واحدة) لسؤال هذا المستوى.');
        return;
      }
    } else if (newQOptions.some((o) => !o.trim())) {
      fail('يرجى إدخال الاختيارات الأربعة.');
      return;
    }

    const q: QuestionItem = {
      id: generateId('q'),
      text: newQText.trim(),
      options: isShortLevel
        ? ['', '', '', '']
        : [
            newQOptions[0].trim(),
            newQOptions[1].trim(),
            newQOptions[2].trim(),
            newQOptions[3].trim(),
          ],
      correctIndex: isShortLevel ? 0 : newQCorrect,
      ...(isShortLevel ? { shortAnswer: newQShortAnswer.trim() } : {}),
      subject: newQSubject,
      grade: newQGrade,
      level: newQLevel,
      teacherId: 'admin',
      teacherName: 'إدارة البطولة',
      status: 'approved',
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    try {
      await saveQuestion(q);
      setNewQText('');
      setNewQShortAnswer('');
      setNewQOptions(['', '', '', '']);
      setNewQCorrect(0);
      setShowAddQuestion(false);
      notify('تمت إضافة السؤال واعتماده في بنك المرحلة.');
    } catch {
      fail('تعذر إضافة السؤال.');
    }
  };

  const filteredBankQuestions = allQuestions.filter((q) => {
    if (q.grade !== bankGrade) return false;
    if (bankSubject !== 'ALL' && q.subject !== bankSubject) return false;
    if (bankLevel !== 'ALL' && q.level !== bankLevel) return false;
    return true;
  });

  const inputClass =
    'w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none';

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 space-y-6">
      {/* Admin Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-slate-900 dark:text-slate-50">
            بوابة مدير البطولة والتحكم المركزي
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            إدارة المدرسين، الفرق المتنافسة، مراجعة واعتماد الأسئلة المعزولة حسب المرحلة، وتعميم إعدادات العرض والمظهر.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy || teamsList.length === 0}
            onClick={() => setShowResetScoresConfirm(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 dark:border-rose-700 bg-rose-50 dark:bg-rose-950/50 px-4 py-2 text-xs sm:text-sm font-bold text-rose-800 dark:text-rose-200 hover:bg-rose-100 dark:hover:bg-rose-900/60 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <RotateCcw className="h-4 w-4" />
            <span>تصفير الرصيد للجميع</span>
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={handleSeedDemo}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-2 text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
          >
            <Sparkles className="h-4 w-4 text-amber-600 dark:text-amber-400" />
            <span>تعبئة بيانات تأسيسية جاهزة</span>
          </button>

          <button
            type="button"
            onClick={onGoToLiveArena}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-800 dark:bg-emerald-600 px-4 py-2 text-xs sm:text-sm font-bold text-white hover:bg-emerald-900 dark:hover:bg-emerald-500 cursor-pointer"
          >
            <span>عرض شاشة اللعب المباشر</span>
          </button>
        </div>
      </div>

      {/* Notices */}
      {statusNotice && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 px-4 py-3 text-sm font-semibold text-emerald-900 dark:text-emerald-200">
          {statusNotice}
        </div>
      )}
      {errorNotice && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/60 px-4 py-3 text-sm font-semibold text-rose-800 dark:text-rose-200"
        >
          {errorNotice}
        </div>
      )}

      {/* Segmented Navigation Tabs */}
      <div className="flex items-center gap-1 overflow-x-auto rounded-xl bg-slate-200/70 dark:bg-slate-800 p-1">
        <button
          type="button"
          onClick={() => setActiveTab('match')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
            activeTab === 'match'
              ? 'bg-white dark:bg-slate-700 text-emerald-800 dark:text-emerald-300 shadow-xs'
              : 'text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <Settings className="h-4 w-4" />
          <span>إعداد وتشغيل المسابقة</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('inbox')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
            activeTab === 'inbox'
              ? 'bg-white dark:bg-slate-700 text-emerald-800 dark:text-emerald-300 shadow-xs'
              : 'text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <Inbox className="h-4 w-4" />
          <span>أسئلة المدرسين المستلمة ({submittedCount})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('bank')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
            activeTab === 'bank'
              ? 'bg-white dark:bg-slate-700 text-emerald-800 dark:text-emerald-300 shadow-xs'
              : 'text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <Database className="h-4 w-4" />
          <span>بنك الأسئلة المعزول</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('teachers')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
            activeTab === 'teachers'
              ? 'bg-white dark:bg-slate-700 text-emerald-800 dark:text-emerald-300 shadow-xs'
              : 'text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <GraduationCap className="h-4 w-4" />
          <span>المدرسون ({teachersList.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('teams')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
            activeTab === 'teams'
              ? 'bg-white dark:bg-slate-700 text-emerald-800 dark:text-emerald-300 shadow-xs'
              : 'text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <Users className="h-4 w-4" />
          <span>المجموعات والنقاط ({teamsList.length})</span>
        </button>
      </div>

      {/* TAB 1: MATCH SETUP & GLOBAL DISPLAY SETTINGS */}
      {activeTab === 'match' && (
        <div className="space-y-6">
          {/* Admin-only Global Display Settings */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-50">
                  إعدادات المظهر وعرض الأسئلة (تُعمّم فوراً على كافة المستخدمين)
                </h2>
                <p className="mt-1 text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                  يتحكم مدير التطبيق حصرياً بهذه الإعدادات وتُطبّق تلقائياً على شاشات المتنافسين والمدرسين.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-4">
                {/* Global Theme Mode Toggle */}
                <div className="space-y-1">
                  <span className="block text-xs font-semibold text-slate-500 dark:text-slate-400">
                    مظهر التطبيق العام
                  </span>
                  <div className="inline-flex items-center gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
                    <button
                      type="button"
                      onClick={() =>
                        updateAppSettings({ themeMode: 'light' }).then(() =>
                          notify('تم تعميم الوضع الفاتح على كافة المستخدمين.')
                        )
                      }
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer transition-colors ${
                        !isDarkMode
                          ? 'bg-white text-emerald-800 shadow-xs'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      <Sun className="h-3.5 w-3.5" />
                      <span>الوضع الفاتح</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateAppSettings({ themeMode: 'dark' }).then(() =>
                          notify('تم تعميم الوضع الداكن على كافة المستخدمين.')
                        )
                      }
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer transition-colors ${
                        isDarkMode
                          ? 'bg-slate-700 text-amber-300 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <Moon className="h-3.5 w-3.5" />
                      <span>الوضع الداكن</span>
                    </button>
                  </div>
                </div>

                {/* Global Question Display Mode Toggle */}
                <div className="space-y-1">
                  <span className="block text-xs font-semibold text-slate-500 dark:text-slate-400">
                    أسلوب ظهور الأسئلة للجميع
                  </span>
                  <div className="inline-flex items-center gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
                    <button
                      type="button"
                      onClick={() =>
                        updateAppSettings({
                          questionDisplayMode: 'focus',
                        }).then(() =>
                          notify(
                            'تم تعميم العرض المباشر للأسئلة (إخفاء الرقعة أثناء السؤال ثم العودة لها بعد الإجابة).'
                          )
                        )
                      }
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer transition-colors ${
                        questionDisplayMode === 'focus'
                          ? 'bg-white dark:bg-slate-700 text-emerald-800 dark:text-emerald-300 shadow-xs'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      <Maximize2 className="h-3.5 w-3.5" />
                      <span>الظهور المباشر للسؤال</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateAppSettings({
                          questionDisplayMode: 'split',
                        }).then(() =>
                          notify(
                            'تم تعميم العرض الجانبي (ظهور الرقعة والسؤال معاً).'
                          )
                        )
                      }
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer transition-colors ${
                        questionDisplayMode === 'split'
                          ? 'bg-white dark:bg-slate-700 text-emerald-800 dark:text-emerald-300 shadow-xs'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      <Columns2 className="h-3.5 w-3.5" />
                      <span>الرقعة والسؤال معاً</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-50">
                إعدادات الجولة الأولى (تقاطع المعلومات X . O)
              </h2>

              <div>
                <label className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1.5">
                  المرحلة الدراسية (تُعزل الأسئلة حسب المرحلة المختارة)
                </label>
                <select
                  value={dbState.liveGame.grade}
                  onChange={(e) =>
                    updateLiveGameConfig({
                      grade: e.target.value as GradeLevel,
                    })
                  }
                  className={inputClass}
                >
                  {GRADE_LEVELS.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-semibold text-blue-800 dark:text-blue-300 mb-1.5">
                    المتنافس الأول (علامة X)
                  </label>
                  <select
                    value={dbState.liveGame.teamXId || ''}
                    onChange={(e) =>
                      updateLiveGameConfig({
                        teamXId: e.target.value || null,
                      })
                    }
                    className={inputClass}
                  >
                    <option value="">-- اختر الفريق الأول --</option>
                    {teamsList.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({t.grade})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-semibold text-rose-800 dark:text-rose-300 mb-1.5">
                    المتنافس الثاني (علامة O)
                  </label>
                  <select
                    value={dbState.liveGame.teamOId || ''}
                    onChange={(e) =>
                      updateLiveGameConfig({
                        teamOId: e.target.value || null,
                      })
                    }
                    className={inputClass}
                  >
                    <option value="">-- اختر الفريق الثاني --</option>
                    {teamsList.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({t.grade})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1.5">
                  وقت الإجابة لكل سؤال (بالثواني - الافتراضي 60 ثانية)
                </label>
                <input
                  type="number"
                  min={10}
                  max={300}
                  value={dbState.liveGame.questionDurationSeconds}
                  onChange={(e) =>
                    updateLiveGameConfig({
                      questionDurationSeconds: Math.max(
                        10,
                        Number(e.target.value) || 60
                      ),
                    })
                  }
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </div>

              <label className="flex items-center gap-2.5 cursor-pointer text-sm text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={dbState.liveGame.includeDiagonals}
                  onChange={(e) =>
                    updateLiveGameConfig({ includeDiagonals: e.target.checked })
                  }
                  className="h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                />
                <span>تضمين الخط القطري (المائل) ضمن شروط الفوز</span>
              </label>

              <div className="pt-2 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleStartCompetition}
                  className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-800 dark:bg-emerald-600 px-5 py-3 text-sm font-bold text-white transition-colors hover:bg-emerald-900 dark:hover:bg-emerald-500 cursor-pointer"
                >
                  <Play className="h-4 w-4" />
                  <span>تشغيل المسابقة الآن</span>
                </button>

                {dbState.liveGame.status !== 'idle' && (
                  <button
                    type="button"
                    onClick={() => resetMatchToIdle(dbState.liveGame)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-3 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
                  >
                    <RotateCcw className="h-4 w-4" />
                    <span>إعادة للانتظار</span>
                  </button>
                )}
              </div>
            </div>

            {/* 9 Cells Configuration */}
            <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-50">
                    تخصيص المواد في الخانات التسع الملونة ({dbState.liveGame.grade})
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    يتم سحب الأسئلة المعتمدة تلقائياً لكل خانة من بنك المرحلة المحددة فقط.
                  </p>
                </div>
                <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                  المستوى 2 (الجولة السريعة) متاح بالأسفل
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {dbState.liveGame.board.map((cell, idx) => {
                  const count = getApprovedQuestionsForCell(
                    dbState.questions,
                    dbState.liveGame.grade,
                    cell.subject,
                    dbState.liveGame.level
                  ).length;
                  const palette = getSubjectCellPalette(idx);

                  return (
                    <div
                      key={cell.index}
                      className={`rounded-xl border p-3.5 space-y-2 ${palette.subtle}`}
                    >
                      <div className="flex items-center justify-between text-xs text-white/90">
                        <span>خانة رقم {idx + 1}</span>
                        <span className="font-bold tabular-nums">
                          {count} معتمد
                        </span>
                      </div>
                      <select
                        value={cell.subject}
                        onChange={(e) =>
                          handleCellSubjectChange(idx, e.target.value)
                        }
                        className="w-full rounded-lg border border-white/30 bg-white/95 dark:bg-slate-900 px-2.5 py-2 text-sm font-bold text-slate-900 dark:text-white focus:outline-none"
                      >
                        {dbState.subjects.map((subj) => (
                          <option key={subj} value={subj}>
                            {subj}
                          </option>
                        ))}
                      </select>
                    </div>
                  );
                })}
              </div>

              {/* Add custom subject */}
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={newSubjectInput}
                  onChange={(e) => setNewSubjectInput(e.target.value)}
                  placeholder="إضافة اسم مادة جديدة..."
                  className="flex-1 min-w-[200px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-emerald-700 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleAddSubject}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 dark:bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 dark:hover:bg-emerald-600 cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  <span>إضافة مادة</span>
                </button>
              </div>
            </div>
          </div>

          {/* LEVEL 2 (SPEED ROUND) SETUP & LAUNCH */}
          <div className="rounded-2xl border border-amber-300/70 dark:border-amber-700/60 bg-white dark:bg-slate-900 p-6 space-y-5">
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
              <div>
                <div className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-700 dark:text-amber-400">
                  <Zap className="h-4 w-4" />
                  <span>المرحلة الثانية بعد انتهاء X . O</span>
                </div>
                <h2 className="mt-1 font-display text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-50">
                  إعدادات وتشغيل المستوى الثاني (الجولة السريعة)
                </h2>
                <p className="mt-0.5 text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                  يبدأ الفريق الثاني (O) أولاً، ثم الفريق الأول (X). النقاط تُضاف تراكمياً إلى رصيد الفريقين وتظهر أعلى الشاشة.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  الشاشة المعروضة للجميع الآن:
                </span>
                <div className="inline-flex items-center gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
                  <button
                    type="button"
                    onClick={() =>
                      setActiveCompetitionLevel(1).then(() =>
                        notify('تم تحويل شاشة اللعب إلى المستوى الأول (X . O).')
                      )
                    }
                    className={`rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer ${
                      dbState.activeCompetitionLevel === 1
                        ? 'bg-white dark:bg-slate-700 text-emerald-800 dark:text-emerald-300 shadow-xs'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    المستوى 1 (X . O)
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setActiveCompetitionLevel(2).then(() =>
                        notify('تم تحويل شاشة اللعب إلى المستوى الثاني (الجولة السريعة).')
                      )
                    }
                    className={`rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer ${
                      dbState.activeCompetitionLevel === 2
                        ? 'bg-white dark:bg-slate-700 text-amber-700 dark:text-amber-300 shadow-xs'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    المستوى 2 (السريعة)
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setActiveCompetitionLevel(3).then(() =>
                        notify('تم تحويل شاشة اللعب إلى المستوى الثالث (سلم الخمس درجات).')
                      )
                    }
                    className={`rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer ${
                      dbState.activeCompetitionLevel === 3
                        ? 'bg-white dark:bg-slate-700 text-indigo-700 dark:text-indigo-300 shadow-xs'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    المستوى 3 (السلم)
                  </button>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  المرحلة الدراسية للمستوى 2
                </label>
                <select
                  value={dbState.level2.grade}
                  onChange={(e) =>
                    updateLevel2Config({
                      grade: e.target.value as GradeLevel,
                    })
                  }
                  className={inputClass}
                >
                  {GRADE_LEVELS.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-rose-800 dark:text-rose-300 mb-1">
                  الفريق الثاني (O — يبدأ أولاً)
                </label>
                <select
                  value={dbState.level2.teamOId || ''}
                  onChange={(e) =>
                    updateLevel2Config({
                      teamOId: e.target.value || null,
                    })
                  }
                  className={inputClass}
                >
                  <option value="">-- اختر الفريق الثاني --</option>
                  {teamsList.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-blue-800 dark:text-blue-300 mb-1">
                  الفريق الأول (X — يلعب ثانياً)
                </label>
                <select
                  value={dbState.level2.teamXId || ''}
                  onChange={(e) =>
                    updateLevel2Config({
                      teamXId: e.target.value || null,
                    })
                  }
                  className={inputClass}
                >
                  <option value="">-- اختر الفريق الأول --</option>
                  {teamsList.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  وقت الجولة لكل فريق (بالثواني — الافتراضي 240 = 4 دقائق)
                </label>
                <input
                  type="number"
                  min={30}
                  max={900}
                  step={30}
                  value={dbState.level2.durationSeconds}
                  onChange={(e) =>
                    updateLevel2Config({
                      durationSeconds: Math.max(
                        30,
                        Number(e.target.value) || 240
                      ),
                    })
                  }
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  نقاط كل إجابة صحيحة (الافتراضي 10)
                </label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={dbState.level2.pointsPerQuestion}
                  onChange={(e) =>
                    updateLevel2Config({
                      pointsPerQuestion: Math.max(
                        1,
                        Number(e.target.value) || 10
                      ),
                    })
                  }
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 tabular-nums">
                الأسئلة المعتمدة للجولة السريعة في مرحلة ({dbState.level2.grade}):{' '}
                <strong className="font-mono text-emerald-700 dark:text-emerald-400">
                  {
                    getApprovedLevel2Questions(
                      dbState.questions,
                      dbState.level2.grade
                    ).length
                  }{' '}
                  سؤال
                </strong>
                {' · '}
                الوقت المحدد:{' '}
                <strong className="font-mono">
                  {Math.floor((dbState.level2.durationSeconds || 240) / 60)} د و{' '}
                  {(dbState.level2.durationSeconds || 240) % 60} ث
                </strong>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleStartLevel2}
                  className="inline-flex items-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-400 px-5 py-2.5 text-sm font-extrabold text-slate-950 transition-colors cursor-pointer"
                >
                  <Zap className="h-4 w-4" />
                  <span>تشغيل المستوى الثاني (الجولة السريعة) الآن</span>
                </button>

                {dbState.level2.status !== 'idle' && (
                  <button
                    type="button"
                    onClick={() =>
                      resetLevel2ToIdle(dbState.level2).then(() =>
                        notify('تمت إعادة المستوى الثاني لوضع الاستعداد.')
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-2.5 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
                  >
                    <RotateCcw className="h-4 w-4" />
                    <span>إعادة تعيين المستوى 2</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* LEVEL 3 (5-RUNG LADDER) SETUP & LAUNCH */}
          <div className="rounded-2xl border border-indigo-300/70 dark:border-indigo-700/60 bg-white dark:bg-slate-900 p-6 space-y-5">
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
              <div>
                <div className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-700 dark:text-indigo-400">
                  <TrendingUp className="h-4 w-4" />
                  <span>المرحلة الثالثة والأخيرة بعد انتهاء الجولة السريعة</span>
                </div>
                <h2 className="mt-1 font-display text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-50">
                  إعدادات وتشغيل المستوى الثالث والأخير (سلم الخمس درجات)
                </h2>
                <p className="mt-0.5 text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                  يبدأ الفريق الأول (X) اللعب، وبكل إجابة صحيحة يصعد الفريق درجة واحدة ويحصل على نقاطها، وتنتهي المسابقة مباشرةً فور وصول أحد الفريقين إلى الدرجة الخامسة ليُجمع الرصيد التراكمي ويُعلن الفائز.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  المرحلة الدراسية للمستوى 3
                </label>
                <select
                  value={dbState.level3.grade}
                  onChange={(e) =>
                    updateLevel3Config({
                      grade: e.target.value as GradeLevel,
                    })
                  }
                  className={inputClass}
                >
                  {GRADE_LEVELS.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-blue-800 dark:text-blue-300 mb-1">
                  الفريق الأول (X — يبدأ أولاً)
                </label>
                <select
                  value={dbState.level3.teamXId || ''}
                  onChange={(e) =>
                    updateLevel3Config({
                      teamXId: e.target.value || null,
                    })
                  }
                  className={inputClass}
                >
                  <option value="">-- اختر الفريق الأول --</option>
                  {teamsList.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-rose-800 dark:text-rose-300 mb-1">
                  الفريق الثاني (O — الدور الثاني)
                </label>
                <select
                  value={dbState.level3.teamOId || ''}
                  onChange={(e) =>
                    updateLevel3Config({
                      teamOId: e.target.value || null,
                    })
                  }
                  className={inputClass}
                >
                  <option value="">-- اختر الفريق الثاني --</option>
                  {teamsList.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  وقت كل سؤال (بالثواني — الافتراضي 30 ثانية)
                </label>
                <input
                  type="number"
                  min={10}
                  max={180}
                  step={5}
                  value={dbState.level3.durationSeconds}
                  onChange={(e) =>
                    updateLevel3Config({
                      durationSeconds: Math.max(
                        10,
                        Number(e.target.value) || 30
                      ),
                    })
                  }
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </div>
            </div>

            {/* 5 Ladder Rung Point Values */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-4 space-y-3">
              <div className="text-xs font-bold text-slate-700 dark:text-slate-300">
                تحديد نقاط كل درجة من درجات السلم الخمس (الافتراضي: 5، 10، 15، 20، 25)
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                {[0, 1, 2, 3, 4].map((idx) => (
                  <div key={idx}>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      الدرجة {idx + 1}
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={200}
                      value={dbState.level3.stepPoints[idx] ?? (idx + 1) * 5}
                      onChange={(e) => {
                        const nextPoints = [...dbState.level3.stepPoints] as [
                          number,
                          number,
                          number,
                          number,
                          number,
                        ];
                        nextPoints[idx] = Math.max(
                          1,
                          Number(e.target.value) || (idx + 1) * 5
                        );
                        updateLevel3Config({ stepPoints: nextPoints });
                      }}
                      className={`${inputClass} font-mono tabular-nums`}
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 tabular-nums">
                الأسئلة المعتمدة للمستوى الثالث في مرحلة ({dbState.level3.grade}):{' '}
                <strong className="font-mono text-indigo-700 dark:text-indigo-400">
                  {
                    getApprovedLevel3Questions(
                      dbState.questions,
                      dbState.level3.grade
                    ).length
                  }{' '}
                  سؤال
                </strong>
                {' · '}
                وقت السؤال:{' '}
                <strong className="font-mono">
                  {dbState.level3.durationSeconds || 30} ثانية
                </strong>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleStartLevel3}
                  className="inline-flex items-center gap-2 rounded-xl bg-indigo-700 hover:bg-indigo-600 px-5 py-2.5 text-sm font-extrabold text-white transition-colors cursor-pointer"
                >
                  <TrendingUp className="h-4 w-4" />
                  <span>تشغيل المستوى الثالث (السلم) الآن</span>
                </button>

                {dbState.level3.status !== 'idle' && (
                  <button
                    type="button"
                    onClick={() =>
                      resetLevel3ToIdle(dbState.level3).then(() =>
                        notify('تمت إعادة المستوى الثالث لوضع الاستعداد.')
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-2.5 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
                  >
                    <RotateCcw className="h-4 w-4" />
                    <span>إعادة تعيين المستوى 3</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: INCOMING TEACHER SUBMISSIONS */}
      {activeTab === 'inbox' && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
            <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-50">
                  الأسئلة المرسلة من المدرسين مع أجوبتها
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-300">
                  راجع دفعات الأسئلة، عدّل أو احذف ما تشاء، ثم اعتمدها لإضافتها إلى بنك الأسئلة الخاص بالمرحلة.
                </p>
              </div>
              {submittedCount > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    approveAllSubmittedQuestions(
                      allQuestions.filter((q) => q.status === 'submitted')
                    ).then(() => notify('تم اعتماد جميع الأسئلة المرسلة بنجاح.'))
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-800 dark:bg-emerald-600 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-900 dark:hover:bg-emerald-500 cursor-pointer"
                >
                  <Check className="h-4 w-4" />
                  <span>اعتماد كل الأسئلة المرسلة ({submittedCount})</span>
                </button>
              )}
            </div>

            {batchesList.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                لا توجد دفعات أسئلة مرسلة من المدرسين حتى الآن.
              </div>
            ) : (
              <div className="space-y-6">
                {batchesList.map((batch: SubmissionBatch) => {
                  const batchQuestions = (batch.questionIds || [])
                    .map((id) => dbState.questions[id])
                    .filter(Boolean);

                  return (
                    <div
                      key={batch.id}
                      className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/50 p-5 space-y-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-700 pb-3">
                        <div className="space-y-1">
                          <div className="font-display text-base font-bold text-slate-900 dark:text-slate-50">
                            {batch.teacherName} · {batch.subject} · {batch.grade}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                            المستوى {batch.level} · {batchQuestions.length} سؤال · الحالة:{' '}
                            <span className="font-bold text-slate-800 dark:text-slate-200">
                              {batch.status === 'approved'
                                ? 'معتمدة في البنك'
                                : batch.status === 'returned'
                                  ? 'مُرجعة للتعديل'
                                  : 'بانتظار المراجعة'}
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              approveBatchQuestions(batch).then(() =>
                                notify(
                                  `تم اعتماد أسئلة ${batch.subject} (${batch.grade}).`
                                )
                              )
                            }
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-800 cursor-pointer"
                          >
                            <Check className="h-3.5 w-3.5" />
                            <span>اعتماد الدفعة</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              returnBatchToTeacher(
                                batch,
                                'يرجى مراجعة الأسئلة وإعادة الإرسال'
                              ).then(() =>
                                notify('تم إرجاع الدفعة إلى المدرس للتعديل.')
                              )
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/60 px-3 py-1.5 text-xs font-semibold text-amber-900 dark:text-amber-200 hover:bg-amber-100 cursor-pointer"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            <span>إرجاع للتعديل</span>
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {batchQuestions.map((q, qIdx) => (
                          <div
                            key={q.id}
                            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-2.5"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                                س{qIdx + 1} ·{' '}
                                {q.status === 'approved'
                                  ? 'معتمد'
                                  : q.status === 'rejected'
                                    ? 'مُرجع'
                                    : 'قيد المراجعة'}
                              </span>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() =>
                                    saveQuestion({
                                      ...q,
                                      status: 'approved',
                                    }).then(() => notify('تم اعتماد السؤال.'))
                                  }
                                  title="اعتماد السؤال"
                                  className="rounded p-1 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 cursor-pointer"
                                >
                                  <Check className="h-4 w-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingQuestion(q)}
                                  title="تعديل السؤال"
                                  className="rounded p-1 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                >
                                  <Edit3 className="h-4 w-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    deleteQuestion(q.id).then(() =>
                                      notify('تم حذف السؤال.')
                                    )
                                  }
                                  title="حذف السؤال"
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
                                        : 'border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-300'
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
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: ISOLATED QUESTION BANK BY GRADE */}
      {activeTab === 'bank' && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-50">
                بنك الأسئلة المعزول حسب المرحلة الدراسية
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300">
                كل مرحلة دراسية معزولة تماماً عن الأخرى لضمان دقة مستوى الأسئلة.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowAddQuestion((prev) => !prev)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-800 dark:bg-emerald-600 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-900 dark:hover:bg-emerald-500 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>إضافة سؤال مباشر</span>
            </button>
          </div>

          {showAddQuestion && (
            <form
              onSubmit={handleCreateAdminQuestion}
              className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/40 dark:bg-emerald-950/30 p-5 space-y-4"
            >
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-50">
                إضافة سؤال واعتماده مباشرة
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    المستوى
                  </label>
                  <select
                    value={newQLevel}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setNewQLevel(val === 3 ? 3 : val === 2 ? 2 : 1);
                    }}
                    className={inputClass}
                  >
                    <option value={1}>المستوى 1 (تقاطع المعلومات)</option>
                    <option value={2}>المستوى 2 (الجولة السريعة)</option>
                    <option value={3}>المستوى 3 (سلم الخمس درجات)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    المرحلة الدراسية
                  </label>
                  <select
                    value={newQGrade}
                    onChange={(e) => setNewQGrade(e.target.value as GradeLevel)}
                    className={inputClass}
                  >
                    {GRADE_LEVELS.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    المادة الدراسية
                  </label>
                  <select
                    value={newQSubject}
                    onChange={(e) => setNewQSubject(e.target.value)}
                    className={inputClass}
                  >
                    {dbState.subjects.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  نص السؤال
                </label>
                <input
                  type="text"
                  value={newQText}
                  onChange={(e) => setNewQText(e.target.value)}
                  placeholder="اكتب نص السؤال هنا..."
                  className={inputClass}
                />
              </div>

              {newQLevel === 2 || newQLevel === 3 ? (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    الجواب المختصر (عبارة واحدة)
                  </label>
                  <input
                    type="text"
                    value={newQShortAnswer}
                    onChange={(e) => setNewQShortAnswer(e.target.value)}
                    placeholder="اكتب الجواب المختصر..."
                    className={inputClass}
                  />
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {newQOptions.map((opt, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <input
                        type="radio"
                        name="newQCorrect"
                        checked={newQCorrect === idx}
                        onChange={() => setNewQCorrect(idx)}
                        className="h-4 w-4 text-emerald-700"
                      />
                      <input
                        type="text"
                        value={opt}
                        onChange={(e) => {
                          const copy = [...newQOptions] as [
                            string,
                            string,
                            string,
                            string,
                          ];
                          copy[idx] = e.target.value;
                          setNewQOptions(copy);
                        }}
                        placeholder={`الاختيار (${OPTION_LETTERS[idx]})`}
                        className={inputClass}
                      />
                    </div>
                  ))}
                </div>
              )}

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddQuestion(false)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-emerald-800 dark:bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-900 cursor-pointer"
                >
                  حفظ واعتماد
                </button>
              </div>
            </form>
          )}

          {/* Filters */}
          <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
            <div className="flex items-center gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
              {GRADE_LEVELS.map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setBankGrade(g)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                    bankGrade === g
                      ? 'bg-white dark:bg-slate-700 text-emerald-800 dark:text-emerald-300 shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {g}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
              {(['ALL', 1, 2, 3] as const).map((lvl) => (
                <button
                  key={String(lvl)}
                  type="button"
                  onClick={() => setBankLevel(lvl)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                    bankLevel === lvl
                      ? 'bg-white dark:bg-slate-700 text-emerald-800 dark:text-emerald-300 shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {lvl === 'ALL'
                    ? 'كل المستويات'
                    : lvl === 1
                      ? 'المستوى 1'
                      : lvl === 2
                        ? 'المستوى 2'
                        : 'المستوى 3'}
                </button>
              ))}
            </div>

            <select
              value={bankSubject}
              onChange={(e) => setBankSubject(e.target.value)}
              className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs sm:text-sm font-medium text-slate-800 dark:text-slate-100"
            >
              <option value="ALL">جميع المواد</option>
              {dbState.subjects.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>

            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              عدد الأسئلة: {filteredBankQuestions.length}
            </span>
          </div>

          {filteredBankQuestions.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              لا توجد أسئلة مسجلة في مرحلة ({bankGrade}) لهذا الفلتر.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredBankQuestions.map((q) => (
                <div
                  key={q.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/40 p-4 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span>
                      المستوى {q.level} · {q.subject} · {q.teacherName} ·{' '}
                      <strong
                        className={
                          q.status === 'approved'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }
                      >
                        {q.status === 'approved'
                          ? 'معتمد'
                          : q.status === 'submitted'
                            ? 'بانتظار الاعتماد'
                            : q.status === 'rejected'
                              ? 'مُرجع'
                              : 'مسودة'}
                      </strong>
                    </span>
                    <div className="flex items-center gap-1">
                      {q.status !== 'approved' && (
                        <button
                          type="button"
                          onClick={() =>
                            saveQuestion({ ...q, status: 'approved' }).then(
                              () => notify('تم اعتماد السؤال.')
                            )
                          }
                          title="اعتماد"
                          className="rounded p-1 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 cursor-pointer"
                        >
                          <Check className="h-4 w-4" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setEditingQuestion(q)}
                        title="تعديل"
                        className="rounded p-1 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                      >
                        <Edit3 className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          deleteQuestion(q.id).then(() =>
                            notify('تم حذف السؤال.')
                          )
                        }
                        title="حذف"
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
                      {q.options.map((opt, idx) => (
                        <div
                          key={idx}
                          className={`rounded-lg px-2.5 py-1.5 border ${
                            q.correctIndex === idx
                              ? 'border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/60 font-bold text-emerald-900 dark:text-emerald-200'
                              : 'border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {OPTION_LETTERS[idx]}) {opt}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: TEACHERS MANAGEMENT */}
      {activeTab === 'teachers' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleSaveTeacher}
            className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 h-fit"
          >
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-50">
              {editingTeacherId ? 'تعديل بيانات المدرس' : 'إضافة مدرس جديد'}
            </h2>

            <div>
              <label className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1">
                اسم المدرس
              </label>
              <input
                type="text"
                value={teacherName}
                onChange={(e) => setTeacherName(e.target.value)}
                placeholder="مثال: الأستاذ أحمد محمد"
                className={inputClass}
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1">
                الاختصاص (المادة التعليمية)
              </label>
              <select
                value={teacherSubject}
                onChange={(e) => setTeacherSubject(e.target.value)}
                className={inputClass}
              >
                {dbState.subjects.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1">
                المرحلة المخصصة
              </label>
              <select
                value={teacherGrade}
                onChange={(e) =>
                  setTeacherGrade(
                    e.target.value as GradeLevel | 'جميع المراحل'
                  )
                }
                className={inputClass}
              >
                {GRADE_LEVELS.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
                <option value="جميع المراحل">جميع المراحل</option>
              </select>
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1">
                رمز مرور دخول المدرس
              </label>
              <input
                type="text"
                dir="ltr"
                value={teacherPasscode}
                onChange={(e) => setTeacherPasscode(e.target.value)}
                placeholder="مثال: PHY101"
                className={`${inputClass} text-left font-mono`}
              />
            </div>

            <div className="flex items-center gap-2 pt-2">
              <button
                type="submit"
                className="flex-1 rounded-xl bg-emerald-800 dark:bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-900 dark:hover:bg-emerald-500 cursor-pointer"
              >
                {editingTeacherId ? 'حفظ التعديلات' : 'إضافة المدرس'}
              </button>
              {editingTeacherId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingTeacherId(null);
                    setTeacherName('');
                    setTeacherPasscode('');
                  }}
                  className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2.5 text-sm font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  إلغاء
                </button>
              )}
            </div>
          </form>

          <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-50">
              قائمة المدرسين المسجلين
            </h2>
            {teachersList.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                لا يوجد مدرسون مسجلون حالياً.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-right text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                      <th className="py-3 px-2 font-semibold">الاسم</th>
                      <th className="py-3 px-2 font-semibold">الاختصاص</th>
                      <th className="py-3 px-2 font-semibold">المرحلة</th>
                      <th className="py-3 px-2 font-semibold">رمز المرور</th>
                      <th className="py-3 px-2 font-semibold">إجراءات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {teachersList.map((t) => (
                      <tr key={t.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/50">
                        <td className="py-3 px-2 font-semibold text-slate-900 dark:text-slate-100">
                          {t.name}
                        </td>
                        <td className="py-3 px-2 text-slate-700 dark:text-slate-300">
                          {t.subject}
                        </td>
                        <td className="py-3 px-2 text-slate-600 dark:text-slate-400">
                          {t.grade}
                        </td>
                        <td className="py-3 px-2 font-mono text-xs font-bold text-emerald-800 dark:text-emerald-400">
                          {t.passcode}
                        </td>
                        <td className="py-3 px-2">
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingTeacherId(t.id);
                                setTeacherName(t.name);
                                setTeacherSubject(t.subject);
                                setTeacherGrade(t.grade);
                                setTeacherPasscode(t.passcode);
                              }}
                              className="rounded p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              <Edit3 className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                deleteTeacher(t.id).then(() =>
                                  notify('تم حذف المدرس.')
                                )
                              }
                              className="rounded p-1.5 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 cursor-pointer"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 5: TEAMS & SCORES MANAGEMENT */}
      {activeTab === 'teams' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleSaveTeam}
            className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 h-fit"
          >
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-50">
              {editingTeamId
                ? 'تعديل المجموعة المتنافسة'
                : 'إضافة مجموعة متسابقين جديدة'}
            </h2>

            <div>
              <label className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1">
                اسم المجموعة
              </label>
              <input
                type="text"
                value={teamName}
                onChange={(e) => setTeamName(e.target.value)}
                placeholder="مثال: فريق الأوائل (الأول أ)"
                className={inputClass}
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1">
                المرحلة الدراسية
              </label>
              <select
                value={teamGrade}
                onChange={(e) => setTeamGrade(e.target.value as GradeLevel)}
                className={inputClass}
              >
                {GRADE_LEVELS.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1">
                رمز مرور المجموعة (قابل للتغيير في أي وقت)
              </label>
              <input
                type="text"
                dir="ltr"
                value={teamPasscode}
                onChange={(e) => setTeamPasscode(e.target.value)}
                placeholder="مثال: T100"
                className={`${inputClass} text-left font-mono`}
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1">
                النقاط المحفوظة
              </label>
              <input
                type="number"
                min={0}
                value={teamPoints}
                onChange={(e) => setTeamPoints(Number(e.target.value))}
                className={`${inputClass} font-mono tabular-nums`}
              />
            </div>

            <div className="flex items-center gap-2 pt-2">
              <button
                type="submit"
                className="flex-1 rounded-xl bg-emerald-800 dark:bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-900 dark:hover:bg-emerald-500 cursor-pointer"
              >
                {editingTeamId ? 'حفظ التعديل' : 'إضافة المجموعة'}
              </button>
              {editingTeamId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingTeamId(null);
                    setTeamName('');
                    setTeamPasscode('');
                    setTeamPoints(0);
                  }}
                  className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2.5 text-sm font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  إلغاء
                </button>
              )}
            </div>
          </form>

          <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-50">
                  الفرق المسجلة ونقاطها المحفوظة
                </h2>
                <span className="inline-flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  <Award className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                  <span>محفوظة تلقائياً في السحابة</span>
                </span>
              </div>

              {teamsList.length > 0 && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setShowResetScoresConfirm(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 dark:border-rose-700 bg-rose-50 dark:bg-rose-950/50 px-3.5 py-2 text-xs font-bold text-rose-800 dark:text-rose-200 hover:bg-rose-100 dark:hover:bg-rose-900/60 cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>تصفير رصيد جميع المتسابقين (كل الجولات)</span>
                </button>
              )}
            </div>

            {teamsList.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                لا توجد مجموعات متنافسة مسجلة حالياً.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-right text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                      <th className="py-3 px-2 font-semibold">اسم المجموعة</th>
                      <th className="py-3 px-2 font-semibold">المرحلة</th>
                      <th className="py-3 px-2 font-semibold">رمز المرور</th>
                      <th className="py-3 px-2 font-semibold">النقاط</th>
                      <th className="py-3 px-2 font-semibold">فوز / تعادل</th>
                      <th className="py-3 px-2 font-semibold">إجراءات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {teamsList.map((team) => (
                      <tr key={team.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/50">
                        <td className="py-3 px-2 font-semibold text-slate-900 dark:text-slate-100">
                          {team.name}
                        </td>
                        <td className="py-3 px-2 text-slate-600 dark:text-slate-300">
                          {team.grade}
                        </td>
                        <td className="py-3 px-2 font-mono text-xs font-bold text-emerald-800 dark:text-emerald-400">
                          {team.passcode}
                        </td>
                        <td className="py-3 px-2 font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                          {team.points}
                        </td>
                        <td className="py-3 px-2 text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                          {team.wins} / {team.draws}
                        </td>
                        <td className="py-3 px-2">
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingTeamId(team.id);
                                setTeamName(team.name);
                                setTeamPasscode(team.passcode);
                                setTeamGrade(team.grade);
                                setTeamPoints(team.points);
                              }}
                              className="rounded p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              <Edit3 className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                deleteTeam(team.id).then(() =>
                                  notify('تم حذف المجموعة.')
                                )
                              }
                              className="rounded p-1.5 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 cursor-pointer"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* EDIT QUESTION MODAL */}
      {editingQuestion && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSaveEditedQuestion}
            className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-slate-50">
                تعديل السؤال وإعادة اعتماده
              </h3>
              <button
                type="button"
                onClick={() => setEditingQuestion(null)}
                className="rounded p-1 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  المرحلة
                </label>
                <select
                  value={editingQuestion.grade}
                  onChange={(e) =>
                    setEditingQuestion({
                      ...editingQuestion,
                      grade: e.target.value as GradeLevel,
                    })
                  }
                  className={inputClass}
                >
                  {GRADE_LEVELS.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  الحالة
                </label>
                <select
                  value={editingQuestion.status}
                  onChange={(e) =>
                    setEditingQuestion({
                      ...editingQuestion,
                      status: e.target.value as QuestionItem['status'],
                    })
                  }
                  className={inputClass}
                >
                  <option value="approved">معتمد</option>
                  <option value="submitted">قيد المراجعة</option>
                  <option value="rejected">مُرجع للتعديل</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                نص السؤال
              </label>
              <textarea
                rows={2}
                value={editingQuestion.text}
                onChange={(e) =>
                  setEditingQuestion({
                    ...editingQuestion,
                    text: e.target.value,
                  })
                }
                className={inputClass}
              />
            </div>

            {editingQuestion.level === 2 || editingQuestion.level === 3 ? (
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  الجواب المختصر (عبارة واحدة)
                </label>
                <input
                  type="text"
                  value={editingQuestion.shortAnswer || ''}
                  onChange={(e) =>
                    setEditingQuestion({
                      ...editingQuestion,
                      shortAnswer: e.target.value,
                    })
                  }
                  className={inputClass}
                />
              </div>
            ) : (
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  الاختيارات الأربعة (حدد الإجابة الصحيحة)
                </label>
                {editingQuestion.options.map((opt, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="editCorrect"
                      checked={editingQuestion.correctIndex === idx}
                      onChange={() =>
                        setEditingQuestion({
                          ...editingQuestion,
                          correctIndex: idx,
                        })
                      }
                      className="h-4 w-4 text-emerald-700"
                    />
                    <input
                      type="text"
                      value={opt}
                      onChange={(e) => {
                        const nextOpts = [...editingQuestion.options] as [
                          string,
                          string,
                          string,
                          string,
                        ];
                        nextOpts[idx] = e.target.value;
                        setEditingQuestion({
                          ...editingQuestion,
                          options: nextOpts,
                        });
                      }}
                      className={inputClass}
                    />
                  </div>
                ))}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingQuestion(null)}
                className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-sm font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                className="rounded-xl bg-emerald-800 dark:bg-emerald-600 px-5 py-2 text-sm font-bold text-white hover:bg-emerald-900 dark:hover:bg-emerald-500 cursor-pointer"
              >
                حفظ التغييرات
              </button>
            </div>
          </form>
        </div>
      )}

      {/* RESET ALL CONTESTANT SCORES CONFIRMATION MODAL */}
      {showResetScoresConfirm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 space-y-5 shadow-xl">
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300">
                <AlertTriangle className="h-6 w-6" />
              </div>
              <div className="space-y-1">
                <h3 className="font-display text-lg font-extrabold text-slate-900 dark:text-slate-50">
                  تأكيد تصفير الرصيد لجميع المتسابقين
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  سيتم تصفير رصيد النقاط وإحصائيات الفوز والتعادل لجميع المجموعات المتنافسة في جميع الجولات (المستوى الأول والثاني والثالث وسجل الجولات المكتملة)، مع الاحتفاظ بأسماء الفرق ورموز المرور والأسئلة.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                disabled={busy}
                onClick={() => setShowResetScoresConfirm(false)}
                className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-2 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleConfirmResetAllScores}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-700 hover:bg-rose-800 px-5 py-2 text-sm font-bold text-white cursor-pointer"
              >
                <RotateCcw className="h-4 w-4" />
                <span>{busy ? 'جاري التصفير...' : 'نعم، صفّر الرصيد للجميع'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
