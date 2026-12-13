import {
  getSubjectTargetClasses,
  parseTeacherShort,
  PERIOD_NUMBERS,
} from './constants';
import {
  DayCode,
  Subject,
  TimetableConfig,
  TimetableGrid,
} from './types';

export type PeriodLogRow = {
  id?: string;
  date: string; // YYYY-MM-DD
  sem: 'SEM-1' | 'SEM-2';
  period_num: number;
  class_name: string;
  subject_code: string;
  scheduled_usthad: string;
  usthad_status: 'present' | 'absent' | 'replaced';
  actual_usthad: string;
  pages_taken: number;
};

export type StudentPeriodAttRow = {
  id?: string;
  date: string;
  sem: 'SEM-1' | 'SEM-2';
  period_num: number;
  class_name: string;
  student_cicno: string;
  status: 'present' | 'official' | 'medical' | 'leave' | 'truant';
};

export type StudentBasic = {
  cicno: string;
  name: string;
  class: string;
};

export type CalendarDayRow = {
  semester: 'sem1' | 'sem2';
  month_name: string;
  month_index: number; // 0..11
  day: number;
  status: 'period' | 'leave' | 'exam' | 'wafy-leave';
};

export const SEM1_MONTHS = [
  { name: 'June', monthIndex: 5, days: 30 },
  { name: 'July', monthIndex: 6, days: 31 },
  { name: 'August', monthIndex: 7, days: 31 },
  { name: 'September', monthIndex: 8, days: 30 },
  { name: 'October', monthIndex: 9, days: 31 },
];

export const SEM2_MONTHS = [
  { name: 'November', monthIndex: 10, days: 30 },
  { name: 'December', monthIndex: 11, days: 31 },
  { name: 'January', monthIndex: 0, days: 31 },
  { name: 'February', monthIndex: 1, days: 29 },
  { name: 'March', monthIndex: 2, days: 31 },
  { name: 'April', monthIndex: 3, days: 30 },
  { name: 'May', monthIndex: 4, days: 31 },
];

export function getSemFromMonthIndex(monthIndex: number): 'SEM-1' | 'SEM-2' {
  // June(5)..October(9) -> SEM-1, Nov(10)..May(4) -> SEM-2
  return monthIndex >= 5 && monthIndex <= 9 ? 'SEM-1' : 'SEM-2';
}

export function getDayCodeFromDateStr(dateStr: string): DayCode {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const map: DayCode[] = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
  return map[dt.getUTCDay()];
}

export function isWorkingDay(
  dateStr: string,
  calendarRows: CalendarDayRow[],
  config: TimetableConfig
): { working: boolean; reason?: string } {
  const dayCode = getDayCodeFromDateStr(dateStr);
  if (dayCode === config.leave_day) {
    return { working: false, reason: `Weekly Leave Day (${dayCode})` };
  }

  const [, mStr, dStr] = dateStr.split('-');
  const monthIdx = Number(mStr) - 1;
  const dayNum = Number(dStr);
  const semKey = getSemFromMonthIndex(monthIdx) === 'SEM-1' ? 'sem1' : 'sem2';

  const calEntry = calendarRows.find(
    (c) =>
      c.semester === semKey &&
      c.month_index === monthIdx &&
      c.day === dayNum
  );

  if (calEntry && calEntry.status !== 'period') {
    const labels: Record<string, string> = {
      leave: 'Campus Leave Day',
      'wafy-leave': 'Wafy Leave Day',
      exam: 'Exam Day',
    };
    return {
      working: false,
      reason: labels[calEntry.status] || 'Non-Working Day',
    };
  }

  return { working: true };
}

export function isWithinAttendanceHours(istTimeStr: string): boolean {
  // istTimeStr: 'HH:mm:ss' or 'HH:mm'
  const [hh, mm] = istTimeStr.split(':').map(Number);
  const mins = hh * 60 + mm;
  // 6:30 AM (390) to 10:15 PM (1335)
  return mins >= 390 && mins <= 1335;
}

export type FullReportRow = {
  rowKey: string;
  tr: string;
  sb: string;
  subjectCode: string;
  type: 'book' | 'paper';
  tpgs: number | null;
  tlpw: number;
  tpgw: number | null;
  weeks: { pSts: number; pgSts: number | null }[]; // length 5 (WK-1..WK-5)
  periodMonthTl: number;
  periodMonthSts: number;
  periodSemTl: number;
  periodSemSts: number;
  pageMonthTl: number | null;
  pageMonthSts: number | null;
  pageSemTl: number | null;
  pageSemSts: number | null;
};

export function buildFullReportRows({
  className,
  sem,
  selectedMonthIndex,
  subjects,
  grid,
  periodLogs,
  calendarRows,
  config,
}: {
  className: string;
  sem: 'SEM-1' | 'SEM-2';
  selectedMonthIndex: number;
  subjects: Subject[];
  grid: TimetableGrid | null;
  periodLogs: PeriodLogRow[];
  calendarRows: CalendarDayRow[];
  config: TimetableConfig;
}): FullReportRow[] {
  const classSubjects = subjects.filter(
    (s) =>
      s.sem === sem &&
      s.status === 'active' &&
      getSubjectTargetClasses(s).includes(className)
  );

  // Expand by Usthad
  type Entry = {
    subject: Subject;
    tr: string;
    tlpw: number;
    tpgs: number | null;
  };
  const entries: Entry[] = [];
  for (const s of classSubjects) {
    const allocs = parseTeacherShort(s.teacher_short, s.period_week);
    const pagesMap = s.pages_by_teacher || {};
    if (allocs.length === 0) {
      entries.push({
        subject: s,
        tr: '—',
        tlpw: s.period_week,
        tpgs:
          s.type === 'book' && typeof pagesMap['DEFAULT'] === 'number'
            ? pagesMap['DEFAULT']
            : null,
      });
    } else {
      for (const a of allocs) {
        entries.push({
          subject: s,
          tr: a.code,
          tlpw: a.count > 0 ? a.count : s.period_week,
          tpgs:
            s.type === 'book' && typeof pagesMap[a.code] === 'number'
              ? pagesMap[a.code]
              : null,
        });
      }
    }
  }

  // Order: all 'book' first, then 'paper'; within each type group same TR near to near
  entries.sort((a, b) => {
    if (a.subject.type !== b.subject.type) {
      return a.subject.type === 'book' ? -1 : 1;
    }
    const trCmp = a.tr.localeCompare(b.tr);
    if (trCmp !== 0) return trCmp;
    return a.subject.code.localeCompare(b.subject.code);
  });

  // Estimate semester weeks from wafy_calendar (default ~20 weeks if not populated)
  const semMonths = sem === 'SEM-1' ? SEM1_MONTHS : SEM2_MONTHS;
  const totalSemCalWorkingDays = semMonths.reduce((acc, m) => {
    let w = 0;
    for (let d = 1; d <= m.days; d++) {
      // Approximate using 6 working days / 7 if no year-specific weekday
      const semKey = sem === 'SEM-1' ? 'sem1' : 'sem2';
      const entry = calendarRows.find(
        (c) => c.semester === semKey && c.month_index === m.monthIndex && c.day === d
      );
      if (!entry || entry.status === 'period') w++;
    }
    return acc + Math.round((w * 6) / 7);
  }, 0);
  const approxSemWeeks = Math.max(1, Math.round(totalSemCalWorkingDays / 6));

  // Filter logs for this class & sem
  const semLogs = periodLogs.filter(
    (l) => l.class_name === className && l.sem === sem
  );

  // Selected month logs
  const monthLogs = semLogs.filter((l) => {
    const mIdx = Number(l.date.split('-')[1]) - 1;
    return mIdx === selectedMonthIndex;
  });

  // Helper to get week index 0..4 from day of month (1..7 -> 0, 8..14 -> 1, 15..21 -> 2, 22..28 -> 3, 29..31 -> 4)
  const getWeekIdx = (dateStr: string) => {
    const day = Number(dateStr.split('-')[2]);
    return Math.min(4, Math.floor((day - 1) / 7));
  };

  // Count scheduled periods in selected month from timetable + logs
  // If logs exist for a date, use logs; we can also count scheduled slots on working days in the month
  void grid;
  void config;

  return entries.map((e) => {
    const isBook = e.subject.type === 'book';
    const weeks = [0, 1, 2, 3, 4].map(() => ({
      pSts: 0,
      pgSts: isBook ? 0 : (null as number | null),
    }));

    const matchLog = (l: PeriodLogRow) => {
      if (l.subject_code !== e.subject.code) return false;
      if (e.tr === '—') return true;
      // Count if scheduled_usthad matches OR actual_usthad matches
      return l.scheduled_usthad === e.tr || l.actual_usthad === e.tr;
    };

    let monthTl = 0;
    let monthSts = 0;
    let monthPgSts = 0;

    for (const l of monthLogs) {
      if (!matchLog(l)) continue;
      monthTl++;
      const wIdx = getWeekIdx(l.date);
      if (l.usthad_status !== 'absent') {
        weeks[wIdx].pSts++;
        monthSts++;
        if (isBook) {
          weeks[wIdx].pgSts = (weeks[wIdx].pgSts || 0) + (l.pages_taken || 0);
          monthPgSts += l.pages_taken || 0;
        }
      }
    }

    let semTl = 0;
    let semSts = 0;
    let semPgSts = 0;

    for (const l of semLogs) {
      if (!matchLog(l)) continue;
      semTl++;
      if (l.usthad_status !== 'absent') {
        semSts++;
        if (isBook) {
          semPgSts += l.pages_taken || 0;
        }
      }
    }

    const tpgw =
      isBook && e.tpgs !== null
        ? Math.round((e.tpgs / approxSemWeeks) * 10) / 10
        : null;

    const avgPagesPerPeriod =
      isBook && e.tpgs !== null && e.tlpw > 0
        ? e.tpgs / (approxSemWeeks * e.tlpw)
        : 0;

    const pageMonthTl =
      isBook && e.tpgs !== null ? Math.round(monthTl * avgPagesPerPeriod) : null;
    const pageSemTl =
      isBook && e.tpgs !== null ? Math.round(semTl * avgPagesPerPeriod) : null;

    return {
      rowKey: `${e.subject.id}::${e.tr}`,
      tr: e.tr,
      sb: e.subject.short,
      subjectCode: e.subject.code,
      type: e.subject.type,
      tpgs: isBook ? e.tpgs : null,
      tlpw: e.tlpw,
      tpgw,
      weeks,
      periodMonthTl: monthTl,
      periodMonthSts: monthSts,
      periodSemTl: semTl,
      periodSemSts: semSts,
      pageMonthTl,
      pageMonthSts: isBook ? monthPgSts : null,
      pageSemTl,
      pageSemSts: isBook ? semPgSts : null,
    };
  });
}

export type AttendanceGridDayRow = {
  date: string;
  periods: {
    periodNum: number;
    usthadLabel: string; // e.g. 'RB-✅', 'RB-❌', 'RB-IB', or '—'
    status: 'present' | 'absent' | 'replaced' | 'none';
    absentRolls: number[];
  }[];
};

export type StudentMonthlySummary = {
  rollNo: number;
  cicno: string;
  name: string;
  workingDaysCount: number;
  totalAbsentPeriods: number;
  officialPeriods: number;
  medicalPeriods: number;
  deductedDays: number;
  netPresentDays: number;
};

export function buildMonthlyAttendanceReport({
  className,
  sem,
  selectedMonthIndex,
  students,
  periodLogs,
  studentAtts,
}: {
  className: string;
  sem: 'SEM-1' | 'SEM-2';
  selectedMonthIndex: number;
  students: StudentBasic[];
  periodLogs: PeriodLogRow[];
  studentAtts: StudentPeriodAttRow[];
}): {
  workingDays: AttendanceGridDayRow[];
  studentSummaries: StudentMonthlySummary[];
} {
  // Students sorted by lowest cicno first
  const sortedStudents = [...students].sort((a, b) =>
    a.cicno.localeCompare(b.cicno, undefined, { numeric: true })
  );
  const rollByCic = new Map(
    sortedStudents.map((s, idx) => [s.cicno, idx + 1])
  );

  const monthLogs = periodLogs.filter(
    (l) =>
      l.class_name === className &&
      l.sem === sem &&
      Number(l.date.split('-')[1]) - 1 === selectedMonthIndex
  );
  const monthAtts = studentAtts.filter(
    (a) =>
      a.class_name === className &&
      a.sem === sem &&
      Number(a.date.split('-')[1]) - 1 === selectedMonthIndex
  );

  // Collect distinct working dates that have logs or attendance
  const dateSet = new Set<string>();
  for (const l of monthLogs) dateSet.add(l.date);
  for (const a of monthAtts) dateSet.add(a.date);
  const dates = Array.from(dateSet).sort();

  const workingDays: AttendanceGridDayRow[] = dates.map((date) => {
    const periods = PERIOD_NUMBERS.map((p) => {
      const log = monthLogs.find(
        (l) => l.date === date && l.period_num === p
      );
      let usthadLabel = '—';
      let status: 'present' | 'absent' | 'replaced' | 'none' = 'none';

      if (log) {
        const sched = log.scheduled_usthad || '—';
        if (log.usthad_status === 'present') {
          usthadLabel = `${sched}-✅`;
          status = 'present';
        } else if (log.usthad_status === 'absent') {
          usthadLabel = `${sched}-❌`;
          status = 'absent';
        } else {
          usthadLabel = `${sched}-${log.actual_usthad || '?'}`;
          status = 'replaced';
        }
      }

      const absentRolls = monthAtts
        .filter(
          (a) =>
            a.date === date &&
            a.period_num === p &&
            (a.status === 'leave' || a.status === 'truant')
        )
        .map((a) => rollByCic.get(a.student_cicno) || 0)
        .filter((r) => r > 0)
        .sort((a, b) => a - b);

      return {
        periodNum: p,
        usthadLabel,
        status,
        absentRolls,
      };
    });

    return { date, periods };
  });

  // Student monthly summary with exact half-day rule:
  // - On a single day: 4..7 absent periods -> 0.5 day deducted; 8 absent periods -> 1.0 day deducted;
  //   1..3 absent periods -> 0 daily deduction, accumulated into scatteredAbsentPeriods (every 5 = 0.5 day deducted).
  // - Official & Medical count as present.
  const studentSummaries: StudentMonthlySummary[] = sortedStudents.map(
    (stu, idx) => {
      let totalAbsentPeriods = 0;
      let officialPeriods = 0;
      let medicalPeriods = 0;
      let dailyDeductions = 0;
      let scatteredAbsentPeriods = 0;

      for (const date of dates) {
        const dayRecords = monthAtts.filter(
          (a) => a.date === date && a.student_cicno === stu.cicno
        );
        let dayAbsent = 0;
        for (const r of dayRecords) {
          if (r.status === 'leave' || r.status === 'truant') {
            dayAbsent++;
            totalAbsentPeriods++;
          } else if (r.status === 'official') {
            officialPeriods++;
          } else if (r.status === 'medical') {
            medicalPeriods++;
          }
        }

        if (dayAbsent >= 8) {
          dailyDeductions += 1.0;
        } else if (dayAbsent >= 4) {
          dailyDeductions += 0.5;
        } else if (dayAbsent > 0) {
          scatteredAbsentPeriods += dayAbsent;
        }
      }

      const scatteredDeductions = Math.floor(scatteredAbsentPeriods / 5) * 0.5;
      const deductedDays = dailyDeductions + scatteredDeductions;
      const netPresentDays = Math.max(0, dates.length - deductedDays);

      return {
        rollNo: idx + 1,
        cicno: stu.cicno,
        name: stu.name,
        workingDaysCount: dates.length,
        totalAbsentPeriods,
        officialPeriods,
        medicalPeriods,
        deductedDays,
        netPresentDays,
      };
    }
  );

  return { workingDays, studentSummaries };
}
