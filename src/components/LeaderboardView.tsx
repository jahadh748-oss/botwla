import React, { useState } from 'react';
import { Trophy, History } from 'lucide-react';
import { AppDatabaseState, GRADE_LEVELS, GradeLevel } from '../types/competition';

interface LeaderboardViewProps {
  dbState: AppDatabaseState;
}

export const LeaderboardView: React.FC<LeaderboardViewProps> = ({
  dbState,
}) => {
  const [gradeFilter, setGradeFilter] = useState<'ALL' | GradeLevel>('ALL');

  const teams = Object.values(dbState.teams)
    .filter((t) => gradeFilter === 'ALL' || t.grade === gradeFilter)
    .sort((a, b) => b.points - a.points || b.wins - a.wins);

  const history = Object.values(dbState.matchHistory).sort(
    (a, b) => b.date - a.date
  );

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 space-y-6">
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300">
              <Trophy className="h-6 w-6" />
            </div>
            <div>
              <h1 className="font-display text-2xl font-extrabold text-slate-900 dark:text-slate-50">
                لوحة النقاط والنتائج المحفوظة
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-300">
                ترتيب المجموعات المتنافسة في بطولة متوسطة الحمزة للبنين مع إمكانية استدعاء النقاط في أي وقت.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
            <button
              type="button"
              onClick={() => setGradeFilter('ALL')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                gradeFilter === 'ALL'
                  ? 'bg-white dark:bg-slate-700 text-emerald-800 dark:text-emerald-300 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              جميع المراحل
            </button>
            {GRADE_LEVELS.map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setGradeFilter(g)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                  gradeFilter === g
                    ? 'bg-white dark:bg-slate-700 text-emerald-800 dark:text-emerald-300 shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {g}
              </button>
            ))}
          </div>
        </div>

        {teams.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            لا توجد مجموعات مسجلة في هذه المرحلة بعد.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-3 font-semibold">الترتيب</th>
                  <th className="py-3 px-3 font-semibold">المجموعة المتنافسة</th>
                  <th className="py-3 px-3 font-semibold">المرحلة</th>
                  <th className="py-3 px-3 font-semibold">المباريات</th>
                  <th className="py-3 px-3 font-semibold">الفوز</th>
                  <th className="py-3 px-3 font-semibold">التعادل</th>
                  <th className="py-3 px-3 font-semibold">مجموع النقاط</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {teams.map((team, idx) => (
                  <tr key={team.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                    <td className="py-3.5 px-3 font-mono font-bold text-slate-700 dark:text-slate-300 tabular-nums">
                      #{idx + 1}
                    </td>
                    <td className="py-3.5 px-3 font-display font-bold text-slate-900 dark:text-slate-100">
                      {team.name}
                    </td>
                    <td className="py-3.5 px-3 text-slate-600 dark:text-slate-300">{team.grade}</td>
                    <td className="py-3.5 px-3 font-mono text-slate-700 dark:text-slate-300 tabular-nums">
                      {team.matchesPlayed || 0}
                    </td>
                    <td className="py-3.5 px-3 font-mono text-emerald-700 dark:text-emerald-400 font-semibold tabular-nums">
                      {team.wins || 0}
                    </td>
                    <td className="py-3.5 px-3 font-mono text-amber-700 dark:text-amber-400 font-semibold tabular-nums">
                      {team.draws || 0}
                    </td>
                    <td className="py-3.5 px-3 font-mono text-base font-extrabold text-slate-900 dark:text-white tabular-nums">
                      {team.points}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Match History */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
        <div className="flex items-center gap-2">
          <History className="h-5 w-5 text-emerald-800 dark:text-emerald-400" />
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-50">
            سجل الجولات المكتملة
          </h2>
        </div>

        {history.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            لم تُختتم أي جولة بعد.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {history.map((m) => (
              <div
                key={m.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/60 p-4 flex items-center justify-between gap-3"
              >
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {m.grade} · المستوى {m.level} ·{' '}
                    {new Date(m.date).toLocaleDateString('ar-IQ')}
                  </div>
                  <div className="mt-1 font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                    {m.teamXName} (X) مقابل {m.teamOName} (O)
                  </div>
                </div>
                <div className="text-left text-xs font-bold">
                  {m.level === 2 ? (
                    <span className="text-amber-800 dark:text-amber-300 tabular-nums">
                      {m.winner === 'DRAW'
                        ? `تعادل (${m.pointsAwardedX} - ${m.pointsAwardedO})`
                        : `تقدم ${
                            m.winner === 'X' ? m.teamXName : m.teamOName
                          } (${Math.max(m.pointsAwardedX, m.pointsAwardedO)} نقطة)`}
                    </span>
                  ) : m.level === 3 ? (
                    <span className="text-indigo-800 dark:text-indigo-300 tabular-nums">
                      {m.winner === 'DRAW'
                        ? `تعادل بالسلم (${m.pointsAwardedX} - ${m.pointsAwardedO})`
                        : `صعود ${
                            m.winner === 'X' ? m.teamXName : m.teamOName
                          } (${m.pointsAwardedX} مقابل ${m.pointsAwardedO} نقطة)`}
                    </span>
                  ) : m.winner === 'DRAW' ? (
                    <span className="text-amber-800 dark:text-amber-300">
                      تعادل (+50 لكل فريق)
                    </span>
                  ) : (
                    <span className="text-emerald-800 dark:text-emerald-300">
                      فوز {m.winner === 'X' ? m.teamXName : m.teamOName} (+100)
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
