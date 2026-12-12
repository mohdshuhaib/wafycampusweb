export type DayCode = 'MON' | 'TUE' | 'WED' | 'THU' | 'FRI' | 'SAT' | 'SUN';

export type Usthad = {
  id: string;
  code: string;
  name: string;
  max_per_day: number | null;
  availability: Record<string, boolean>;
};

export type Subject = {
  id: string;
  code: string;
  name: string;
  short: string;
  classes: string;
  year: 'PG-1' | 'PG-2';
  sem: 'SEM-1' | 'SEM-2';
  period_week: number;
  teacher_short: string;
  type: 'book' | 'paper';
  status: 'active' | 'inactive';
  pages_by_teacher?: Record<string, number> | null;
};

export type TimetableConfig = {
  id: string;
  leave_day: DayCode;
  days_order: DayCode[];
};

export type TimetableCell = {
  subjectCode: string;
  teacherCode: string;
};

// grid[slotKey][className] = TimetableCell | null
// slotKey format: `${dayCode}-${periodNumber}` e.g. 'MON-1'
export type TimetableGrid = Record<string, Record<string, TimetableCell | null>>;

export type TimetableRecord = {
  id: string;
  sem: 'SEM-1' | 'SEM-2';
  name: string;
  is_active: boolean;
  grid: TimetableGrid;
  updated_at?: string;
};

export type ValidationIssueType =
  | 'clash'
  | 'common_mismatch'
  | 'consecutive_usthad'
  | 'period8_book'
  | 'unavailable'
  | 'max_exceeded'
  | 'empty_slot';

export type ValidationIssue = {
  type: ValidationIssueType;
  severity: 'error' | 'warning';
  slotKey: string;
  className?: string;
  message: string;
};
