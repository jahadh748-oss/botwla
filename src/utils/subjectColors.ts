export interface SubjectPalette {
  card: string;
  subtle: string;
}

const VIBRANT_PALETTES: SubjectPalette[] = [
  {
    card: 'bg-blue-600 hover:bg-blue-700 border-blue-700 dark:bg-blue-700 dark:hover:bg-blue-600 dark:border-blue-500 text-white',
    subtle: 'bg-blue-600 text-white border-blue-700 dark:bg-blue-700 dark:border-blue-500',
  },
  {
    card: 'bg-emerald-600 hover:bg-emerald-700 border-emerald-700 dark:bg-emerald-700 dark:hover:bg-emerald-600 dark:border-emerald-500 text-white',
    subtle: 'bg-emerald-600 text-white border-emerald-700 dark:bg-emerald-700 dark:border-emerald-500',
  },
  {
    card: 'bg-rose-600 hover:bg-rose-700 border-rose-700 dark:bg-rose-700 dark:hover:bg-rose-600 dark:border-rose-500 text-white',
    subtle: 'bg-rose-600 text-white border-rose-700 dark:bg-rose-700 dark:border-rose-500',
  },
  {
    card: 'bg-amber-700 hover:bg-amber-800 border-amber-800 dark:bg-amber-600 dark:hover:bg-amber-500 dark:border-amber-400 text-white',
    subtle: 'bg-amber-700 text-white border-amber-800 dark:bg-amber-600 dark:border-amber-400',
  },
  {
    card: 'bg-violet-600 hover:bg-violet-700 border-violet-700 dark:bg-violet-700 dark:hover:bg-violet-600 dark:border-violet-500 text-white',
    subtle: 'bg-violet-600 text-white border-violet-700 dark:bg-violet-700 dark:border-violet-500',
  },
  {
    card: 'bg-cyan-700 hover:bg-cyan-800 border-cyan-800 dark:bg-cyan-700 dark:hover:bg-cyan-600 dark:border-cyan-500 text-white',
    subtle: 'bg-cyan-700 text-white border-cyan-800 dark:bg-cyan-700 dark:border-cyan-500',
  },
  {
    card: 'bg-fuchsia-700 hover:bg-fuchsia-800 border-fuchsia-800 dark:bg-fuchsia-700 dark:hover:bg-fuchsia-600 dark:border-fuchsia-500 text-white',
    subtle: 'bg-fuchsia-700 text-white border-fuchsia-800 dark:bg-fuchsia-700 dark:border-fuchsia-500',
  },
  {
    card: 'bg-teal-700 hover:bg-teal-800 border-teal-800 dark:bg-teal-700 dark:hover:bg-teal-600 dark:border-teal-500 text-white',
    subtle: 'bg-teal-700 text-white border-teal-800 dark:bg-teal-700 dark:border-teal-500',
  },
  {
    card: 'bg-orange-700 hover:bg-orange-800 border-orange-800 dark:bg-orange-600 dark:hover:bg-orange-500 dark:border-orange-400 text-white',
    subtle: 'bg-orange-700 text-white border-orange-800 dark:bg-orange-600 dark:border-orange-400',
  },
];

export function getSubjectCellPalette(index: number): SubjectPalette {
  return VIBRANT_PALETTES[index % VIBRANT_PALETTES.length];
}
