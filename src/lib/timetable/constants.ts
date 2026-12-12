import { DayCode, Subject } from './types';

export const ALL_DAYS: DayCode[] = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];

export const DAY_NAMES: Record<DayCode, string> = {
  MON: 'Monday',
  TUE: 'Tuesday',
  WED: 'Wednesday',
  THU: 'Thursday',
  FRI: 'Friday',
  SAT: 'Saturday',
  SUN: 'Sunday',
};

export const PG1_CLASSES = ['KVS 1', 'AQD 1', 'MUL 1', 'USR 1', 'LUG 1', 'HLR 1'];
export const PG2_CLASSES = ['KVS 2', 'AQD 2', 'MUL 2', 'USR 2', 'LUG 2', 'HLR 2'];
export const DEFAULT_CLASSES = [...PG1_CLASSES, ...PG2_CLASSES];
export const PAIRED_CLASSES = [
  'KVS 1', 'KVS 2',
  'AQD 1', 'AQD 2',
  'MUL 1', 'MUL 2',
  'USR 1', 'USR 2',
  'LUG 1', 'LUG 2',
  'HLR 1', 'HLR 2',
];

export type ScheduleRow =
  | { kind: 'period'; period: number; time: string }
  | { kind: 'break'; label: string; time: string };

export const SCHEDULE_ROWS: ScheduleRow[] = [
  { kind: 'period', period: 1, time: '7:00 - 7:45' },
  { kind: 'period', period: 2, time: '7:45 - 8:30' },
  { kind: 'period', period: 3, time: '8:30 - 9:15' },
  { kind: 'break', label: 'Breakfast', time: '09:15 - 10:00' },
  { kind: 'period', period: 4, time: '10:00 - 10:45' },
  { kind: 'period', period: 5, time: '10:45 - 11:30' },
  { kind: 'break', label: 'Interval', time: '11:30 - 11:45' },
  { kind: 'period', period: 6, time: '11:45 - 12:30' },
  { kind: 'period', period: 7, time: '12:30 - 01:15' },
  { kind: 'break', label: 'Prayer & Lunch', time: '01:15 - 02:15' },
  { kind: 'period', period: 8, time: '02:15 - 03:00' },
];

export const FRIDAY_SCHEDULE_ROWS: ScheduleRow[] = [
  { kind: 'period', period: 1, time: '06:30 - 07:10' },
  { kind: 'period', period: 2, time: '07:10 - 07:50' },
  { kind: 'period', period: 3, time: '07:50 - 08:30' },
  { kind: 'period', period: 4, time: '08:30 - 09:10' },
  { kind: 'break', label: 'Breakfast', time: '09:10 - 10:00' },
  { kind: 'period', period: 5, time: '10:00 - 10:40' },
  { kind: 'break', label: 'Interval', time: '11:30 - 11:45' },
  { kind: 'period', period: 6, time: '10:40 - 11:20' },
  { kind: 'period', period: 7, time: '11:20 - 12:00' },
  { kind: 'break', label: 'Prayer & Lunch', time: '12:00 - 02:15' },
  { kind: 'period', period: 8, time: '02:15 - 03:00' },
];

export function getScheduleRowsForDay(day: DayCode): ScheduleRow[] {
  return day === 'FRI' ? FRIDAY_SCHEDULE_ROWS : SCHEDULE_ROWS;
}

/**
 * Common (COM) subjects that may be scheduled per-class / in split groups
 * rather than simultaneously across all 6 classes of a year, as long as
 * every class receives the full period_week count.
 */
export const FLEXIBLE_COM_CODES = new Set(['B4-PG18', 'B4-PG19']);

export function isFlexibleComSubject(subject: Subject): boolean {
  const t = (subject.teacher_short || '').trim().toUpperCase();
  return (
    FLEXIBLE_COM_CODES.has(subject.code.toUpperCase()) ||
    t === 'UNQ' ||
    t === 'RIS'
  );
}

/**
 * Returns true if consecutive periods p and p+1 are separated by a big break
 * (Breakfast / Lunch) or explicitly allowed (4->5 and 7->8, plus 3->4 on Mon-Thu/Sat).
 */
export function isConsecutiveAllowed(day: DayCode, period: number): boolean {
  if (period === 7) return true; // 7 -> 8 has Prayer & Lunch break on all days
  if (period === 4 && day === 'FRI') return true; // 4 -> 5 has Breakfast on Friday
  if (period === 3 && day !== 'FRI') return true; // 3 -> 4 has Breakfast on Mon-Thu & Sat
  return false;
}

export const PERIOD_NUMBERS = [1, 2, 3, 4, 5, 6, 7, 8];

const TEACHER_PALETTE = [
  { bg: 'bg-amber-100/80 dark:bg-amber-950/50', text: 'text-amber-900 dark:text-amber-200', border: 'border-amber-300 dark:border-amber-800', hex: '#fef3c7' },
  { bg: 'bg-sky-100/80 dark:bg-sky-950/50', text: 'text-sky-900 dark:text-sky-200', border: 'border-sky-300 dark:border-sky-800', hex: '#e0f2fe' },
  { bg: 'bg-emerald-100/80 dark:bg-emerald-950/50', text: 'text-emerald-900 dark:text-emerald-200', border: 'border-emerald-300 dark:border-emerald-800', hex: '#d1fae5' },
  { bg: 'bg-violet-100/80 dark:bg-violet-950/50', text: 'text-violet-900 dark:text-violet-200', border: 'border-violet-300 dark:border-violet-800', hex: '#ede9fe' },
  { bg: 'bg-rose-100/80 dark:bg-rose-950/50', text: 'text-rose-900 dark:text-rose-200', border: 'border-rose-300 dark:border-rose-800', hex: '#ffe4e6' },
  { bg: 'bg-teal-100/80 dark:bg-teal-950/50', text: 'text-teal-900 dark:text-teal-200', border: 'border-teal-300 dark:border-teal-800', hex: '#ccfbf1' },
  { bg: 'bg-indigo-100/80 dark:bg-indigo-950/50', text: 'text-indigo-900 dark:text-indigo-200', border: 'border-indigo-300 dark:border-indigo-800', hex: '#e0e7ff' },
  { bg: 'bg-orange-100/80 dark:bg-orange-950/50', text: 'text-orange-900 dark:text-orange-200', border: 'border-orange-300 dark:border-orange-800', hex: '#ffedd5' },
  { bg: 'bg-pink-100/80 dark:bg-pink-950/50', text: 'text-pink-900 dark:text-pink-200', border: 'border-pink-300 dark:border-pink-800', hex: '#fce7f3' },
  { bg: 'bg-cyan-100/80 dark:bg-cyan-950/50', text: 'text-cyan-900 dark:text-cyan-200', border: 'border-cyan-300 dark:border-cyan-800', hex: '#cffafe' },
  { bg: 'bg-lime-100/80 dark:bg-lime-950/50', text: 'text-lime-900 dark:text-lime-200', border: 'border-lime-300 dark:border-lime-800', hex: '#ecfccb' },
  { bg: 'bg-fuchsia-100/80 dark:bg-fuchsia-950/50', text: 'text-fuchsia-900 dark:text-fuchsia-200', border: 'border-fuchsia-300 dark:border-fuchsia-800', hex: '#fae8ff' },
];

export function getTeacherColor(code: string) {
  if (!code) {
    return {
      bg: 'bg-muted/40',
      text: 'text-muted-foreground',
      border: 'border-border',
      hex: '#f3f4f6',
    };
  }
  let hash = 0;
  for (let i = 0; i < code.length; i++) {
    hash = code.charCodeAt(i) + ((hash << 5) - hash);
  }
  return TEACHER_PALETTE[Math.abs(hash) % TEACHER_PALETTE.length];
}

export function getSubjectTargetClasses(subject: Subject, allClasses: string[] = DEFAULT_CLASSES): string[] {
  const clsStr = subject.classes.trim().toUpperCase();
  if (clsStr === 'COM') {
    const suffix = subject.year === 'PG-1' ? ' 1' : ' 2';
    return allClasses.filter((c) => c.endsWith(suffix));
  }
  return subject.classes
    .split(',')
    .map((c) => c.trim())
    .filter(Boolean);
}

export type TeacherAllocation = {
  code: string;
  count: number; // 0 means auto-distribute
};

/**
 * Parses teacher_short strings such as:
 * - "" -> []
 * - "MN" -> [{ code: "MN", count: periodWeek }]
 * - "AM, ML, JL" -> [{ code: "AM", count: 0 }, ...]
 * - "JL-1, ML-3, IB-1" -> [{ code: "JL", count: 1 }, { code: "ML", count: 3 }, { code: "IB", count: 1 }]
 */
export function parseTeacherShort(teacherShort: string, periodWeek: number): TeacherAllocation[] {
  const raw = (teacherShort || '').trim();
  if (!raw) return [];

  const parts = raw
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);

  if (parts.length === 1 && !parts[0].includes('-')) {
    return [{ code: parts[0], count: periodWeek }];
  }

  return parts.map((part) => {
    const [codePart, countPart] = part.split('-').map((x) => x.trim());
    const count = countPart && !isNaN(Number(countPart)) ? Number(countPart) : 0;
    return { code: codePart, count };
  });
}

export function getSlotKeys(daysOrder: DayCode[]): string[] {
  const keys: string[] = [];
  for (const d of daysOrder) {
    for (const p of PERIOD_NUMBERS) {
      keys.push(`${d}-${p}`);
    }
  }
  return keys;
}
