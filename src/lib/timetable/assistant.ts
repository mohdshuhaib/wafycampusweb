import {
  PERIOD_NUMBERS,
  getSubjectTargetClasses,
  isConsecutiveAllowed,
  isFlexibleComSubject,
  parseTeacherShort,
} from './constants';
import { DayCode, Subject, TimetableGrid, Usthad, ValidationIssue } from './types';

export type BottleneckSlot = {
  slotKey: string;
  availableCount: number;
  availableUsthads: string[];
  neededClassesCount: number;
};

export type UnavailableFix = {
  slotKey: string;
  usthadCode: string;
  usthadName: string;
  classes: string[];
};

export type EmptySlotSolution = {
  slotKey: string;
  className: string;
  candidateUsthads: { code: string; name: string; subjectShort: string }[];
  reason: string;
};

export type ConsecutiveSolution = {
  slotKey: string;
  className: string;
  usthadCode: string;
  swapTargetSlotKey: string | null;
  swapTargetSubjectShort: string | null;
  reason: string;
};

export type SubjectReductionFix = {
  subjectId: string;
  code: string;
  short: string;
  classes: string;
  currentPeriodWeek: number;
  suggestedPeriodWeek: number;
  missingCount: number;
};

export type AssistantReport = {
  scarceSlots: BottleneckSlot[];
  unavailableFixes: UnavailableFix[];
  emptySlotSolutions: EmptySlotSolution[];
  consecutiveSolutions: ConsecutiveSolution[];
  subjectReductionFixes: SubjectReductionFix[];
  consecutiveCount: number;
  period8BookCount: number;
  maxExceededCount: number;
  summary: string;
};

export function analyzeScheduleForAssistant(
  grid: TimetableGrid,
  issues: ValidationIssue[],
  subjects: Subject[],
  usthads: Usthad[],
  daysOrder: DayCode[],
  sem: 'SEM-1' | 'SEM-2',
  allClasses: string[]
): AssistantReport {
  const usthadByCode = new Map(usthads.map((u) => [u.code, u]));
  const subjectByCode = new Map(subjects.map((s) => [s.code, s]));
  const scarceSlots: BottleneckSlot[] = [];

  for (const d of daysOrder) {
    for (const p of PERIOD_NUMBERS) {
      const sk = `${d}-${p}`;
      const avail = usthads
        .filter((u) => u.code !== 'RIS' && u.availability?.[sk])
        .map((u) => u.code);

      if (avail.length < 6) {
        const row = grid[sk] || {};
        const occupied = allClasses.filter((c) => Boolean(row[c]?.subjectCode)).length;
        scarceSlots.push({
          slotKey: sk,
          availableCount: avail.length,
          availableUsthads: avail,
          neededClassesCount: occupied,
        });
      }
    }
  }

  // Group unavailable issues by (slotKey, usthadCode)
  const fixMap = new Map<string, UnavailableFix>();
  for (const iss of issues) {
    if (iss.type !== 'unavailable' || !iss.className) continue;
    const cell = grid[iss.slotKey]?.[iss.className];
    if (!cell?.teacherCode) continue;
    const key = `${iss.slotKey}::${cell.teacherCode}`;
    if (!fixMap.has(key)) {
      const u = usthadByCode.get(cell.teacherCode);
      fixMap.set(key, {
        slotKey: iss.slotKey,
        usthadCode: cell.teacherCode,
        usthadName: u?.name || cell.teacherCode,
        classes: [],
      });
    }
    const entry = fixMap.get(key)!;
    if (!entry.classes.includes(iss.className)) {
      entry.classes.push(iss.className);
    }
  }

  // Empty slot solutions
  const emptySlotSolutions: EmptySlotSolution[] = [];
  for (const iss of issues) {
    if (iss.type !== 'empty_slot' || !iss.className) continue;
    const cls = iss.className;
    const sk = iss.slotKey;
    const candidates: { code: string; name: string; subjectShort: string }[] = [];
    const seen = new Set<string>();

    for (const s of subjects) {
      if (s.sem !== sem || s.status !== 'active') continue;
      const targets = getSubjectTargetClasses(s, allClasses);
      if (!targets.includes(cls)) continue;
      if (targets.length > 1 && !isFlexibleComSubject(s)) continue;
      const allocs = parseTeacherShort(s.teacher_short, s.period_week);
      for (const a of allocs) {
        if (!a.code || seen.has(a.code)) continue;
        // Check if this Usthad is free (not teaching another class at sk)
        const busyElsewhere =
          a.code !== 'RIS' &&
          a.code !== 'UNQ' &&
          allClasses.some((c) => grid[sk]?.[c]?.teacherCode === a.code);
        if (busyElsewhere) continue;
        seen.add(a.code);
        const u = usthadByCode.get(a.code);
        candidates.push({
          code: a.code,
          name: u?.name || a.code,
          subjectShort: s.short,
        });
      }
    }

    emptySlotSolutions.push({
      slotKey: sk,
      className: cls,
      candidateUsthads: candidates.slice(0, 5),
      reason:
        candidates.length > 0
          ? `No Usthad for ${cls} is marked YES (and free) at ${sk}. Mark one of these Usthads as YES for ${sk} to allow filling this period.`
          : `All Usthads teaching ${cls} are either NO or busy in other classes at ${sk}. Mark an Usthad YES at ${sk} in Usthad Details.`,
    });
  }

  // Consecutive Usthad solutions (find 1-click swap if possible, otherwise explain Usthad constraint)
  const consecutiveSolutions: ConsecutiveSolution[] = [];
  const isCellConsec = (d: DayCode, p: number, cls: string, tCode: string) => {
    if (!tCode || tCode === 'RIS' || tCode === 'UNQ') return false;
    if (p > 1 && !isConsecutiveAllowed(d, p - 1) && grid[`${d}-${p - 1}`]?.[cls]?.teacherCode === tCode) {
      return true;
    }
    if (p < 8 && !isConsecutiveAllowed(d, p) && grid[`${d}-${p + 1}`]?.[cls]?.teacherCode === tCode) {
      return true;
    }
    return false;
  };

  for (const iss of issues) {
    if (iss.type !== 'consecutive_usthad' || !iss.className) continue;
    const cls = iss.className;
    const sk1 = iss.slotKey;
    const [dStr, pStr] = sk1.split('-');
    const d1 = dStr as DayCode;
    const p1 = Number(pStr);
    const c1 = grid[sk1]?.[cls];
    if (!c1 || !c1.teacherCode) continue;

    const s1 = subjectByCode.get(c1.subjectCode);
    const isSyncCom1 =
      s1 && getSubjectTargetClasses(s1, allClasses).length > 1 && !isFlexibleComSubject(s1);

    let swapTargetSlotKey: string | null = null;
    let swapTargetSubjectShort: string | null = null;

    if (!isSyncCom1) {
      outer: for (const d2 of daysOrder) {
        for (const p2 of PERIOD_NUMBERS) {
          const sk2 = `${d2}-${p2}`;
          if (sk2 === sk1) continue;
          const c2 = grid[sk2]?.[cls];
          if (!c2 || !c2.subjectCode || c2.teacherCode === c1.teacherCode) continue;
          const s2 = subjectByCode.get(c2.subjectCode);
          if (s2 && getSubjectTargetClasses(s2, allClasses).length > 1 && !isFlexibleComSubject(s2)) {
            continue;
          }
          // Check Period 8 book rule
          if (p1 === 8 && s2?.type === 'book') continue;
          if (p2 === 8 && s1?.type === 'book') continue;
          // Check availability
          const u1 = usthadByCode.get(c1.teacherCode);
          const u2 = c2.teacherCode ? usthadByCode.get(c2.teacherCode) : undefined;
          if (u1 && u1.availability[sk2] === false) continue;
          if (u2 && u2.availability[sk1] === false) continue;
          // Check clashes
          const clash1 =
            c1.teacherCode !== 'RIS' &&
            c1.teacherCode !== 'UNQ' &&
            allClasses.some((o) => o !== cls && grid[sk2]?.[o]?.teacherCode === c1.teacherCode);
          const clash2 =
            c2.teacherCode &&
            c2.teacherCode !== 'RIS' &&
            c2.teacherCode !== 'UNQ' &&
            allClasses.some((o) => o !== cls && grid[sk1]?.[o]?.teacherCode === c2.teacherCode);
          if (clash1 || clash2) continue;

          // Check neither becomes consecutive after swap
          grid[sk1][cls] = c2;
          grid[sk2][cls] = c1;
          const bad1 = isCellConsec(d1, p1, cls, c2.teacherCode);
          const bad2 = isCellConsec(d2, p2, cls, c1.teacherCode);
          grid[sk1][cls] = c1;
          grid[sk2][cls] = c2;

          if (!bad1 && !bad2) {
            swapTargetSlotKey = sk2;
            swapTargetSubjectShort = s2?.short || c2.subjectCode;
            break outer;
          }
        }
      }
    }

    const u1 = usthadByCode.get(c1.teacherCode);
    const yesCount = u1 ? Object.values(u1.availability).filter(Boolean).length : 48;

    consecutiveSolutions.push({
      slotKey: sk1,
      className: cls,
      usthadCode: c1.teacherCode,
      swapTargetSlotKey,
      swapTargetSubjectShort,
      reason: swapTargetSlotKey
        ? `Can swap ${cls} (${sk1}) with ${swapTargetSlotKey} cleanly.`
        : isSyncCom1
          ? `${c1.subjectCode} is a common (COM) subject; move the entire ${sk1} COM slot or split periods.`
          : `Usthad ${c1.teacherCode} (${yesCount} YES slots/week) has no free non-consecutive swap in ${cls}. Add more YES slots for ${c1.teacherCode} or split this subject with another Usthad.`,
    });
  }

  const unavailableFixes = Array.from(fixMap.values());
  const consecutiveCount = issues.filter((i) => i.type === 'consecutive_usthad').length;
  const period8BookCount = issues.filter((i) => i.type === 'period8_book').length;
  const maxExceededCount = issues.filter((i) => i.type === 'max_exceeded').length;

  // Check active subjects in this sem whose scheduled count < period_week
  const subjectReductionFixes: SubjectReductionFix[] = [];
  for (const s of subjects) {
    if (s.sem !== sem || s.status !== 'active') continue;
    const targets = getSubjectTargetClasses(s, allClasses);
    if (targets.length === 0) continue;
    let scheduled = 0;
    if (isFlexibleComSubject(s) && targets.length > 1) {
      let totalCells = 0;
      for (const d of daysOrder) {
        for (const p of PERIOD_NUMBERS) {
          const sk = `${d}-${p}`;
          for (const cls of targets) {
            if (grid[sk]?.[cls]?.subjectCode === s.code) totalCells++;
          }
        }
      }
      scheduled = Math.floor(totalCells / targets.length);
    } else {
      for (const d of daysOrder) {
        for (const p of PERIOD_NUMBERS) {
          const sk = `${d}-${p}`;
          if (grid[sk]?.[targets[0]]?.subjectCode === s.code) scheduled++;
        }
      }
    }
    if (scheduled < s.period_week) {
      subjectReductionFixes.push({
        subjectId: s.id,
        code: s.code,
        short: s.short,
        classes: s.classes,
        currentPeriodWeek: s.period_week,
        suggestedPeriodWeek: Math.max(1, scheduled),
        missingCount: s.period_week - scheduled,
      });
    }
  }

  let summary = '';
  if (issues.length === 0 && subjectReductionFixes.length === 0) {
    summary = `Your ${sem} timetable has zero clashes and zero warnings.`;
  } else {
    summary = `Found ${issues.length} issue(s) and ${subjectReductionFixes.length} unplaced subject(s) in ${sem}. Use the 1-click fixes below (mark Usthad YES, swap periods, or lower subject Period/Week).`;
  }

  return {
    scarceSlots,
    unavailableFixes,
    emptySlotSolutions,
    consecutiveSolutions,
    subjectReductionFixes,
    consecutiveCount,
    period8BookCount,
    maxExceededCount,
    summary,
  };
}
