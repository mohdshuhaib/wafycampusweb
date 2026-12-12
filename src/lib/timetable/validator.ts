import {
  DEFAULT_CLASSES,
  PERIOD_NUMBERS,
  getSubjectTargetClasses,
  isConsecutiveAllowed,
  isFlexibleComSubject,
} from './constants';
import {
  DayCode,
  Subject,
  TimetableGrid,
  Usthad,
  ValidationIssue,
} from './types';

export type SubjectScheduleCount = {
  subject: Subject;
  scheduled: number;
  required: number;
};

export type ValidationResult = {
  issues: ValidationIssue[];
  cellIssues: Record<string, Record<string, ValidationIssue[]>>;
  subjectCounts: SubjectScheduleCount[];
  errorCount: number;
  warningCount: number;
};

export function validateTimetableGrid(
  grid: TimetableGrid,
  subjects: Subject[],
  usthads: Usthad[],
  daysOrder: DayCode[],
  sem: 'SEM-1' | 'SEM-2',
  allClasses: string[] = DEFAULT_CLASSES
): ValidationResult {
  const issues: ValidationIssue[] = [];
  const cellIssues: Record<string, Record<string, ValidationIssue[]>> = {};

  const addIssue = (issue: ValidationIssue) => {
    issues.push(issue);
    if (issue.className) {
      if (!cellIssues[issue.slotKey]) cellIssues[issue.slotKey] = {};
      if (!cellIssues[issue.slotKey][issue.className]) {
        cellIssues[issue.slotKey][issue.className] = [];
      }
      cellIssues[issue.slotKey][issue.className].push(issue);
    }
  };

  const semSubjects = subjects.filter(
    (s) => s.sem === sem && s.status === 'active'
  );
  const subjectByCode = new Map(subjects.map((s) => [s.code, s]));
  const usthadByCode = new Map(usthads.map((u) => [u.code, u]));

  // Check if the grid has any scheduled period yet (skip empty_slot warnings on a completely blank grid)
  const hasAnyScheduled = daysOrder.some((d) =>
    PERIOD_NUMBERS.some((p) => {
      const r = grid[`${d}-${p}`];
      return r && allClasses.some((c) => Boolean(r[c]?.subjectCode));
    })
  );

  // Track scheduled counts per subject
  // For normal COM/mixed subjects: count once per slot.
  // For flexible COM subjects (e.g. B4-PG18, B4-PG19): count per-class occurrences / targetClasses.length.
  const scheduledMap = new Map<string, number>();
  const flexibleClassCounts = new Map<string, number>();

  for (const day of daysOrder) {
    // Track distinct slots taught by each usthad on this day
    const teacherDaySlots = new Map<string, Set<string>>();

    for (const period of PERIOD_NUMBERS) {
      const slotKey = `${day}-${period}`;
      const row = grid[slotKey] || {};

      // 1. Check Usthad clashes in this slot
      // Map teacherCode -> array of { className, subjectCode }
      const teacherOccupants = new Map<
        string,
        { className: string; subjectCode: string }[]
      >();

      // Track shared subjects in this slot to check common/mixed completeness
      const subjectsInSlot = new Map<string, string[]>();

      for (const cls of allClasses) {
        const cell = row[cls];
        if (!cell || !cell.subjectCode) {
          if (hasAnyScheduled) {
            addIssue({
              type: 'empty_slot',
              severity: 'warning',
              slotKey,
              className: cls,
              message: `${cls} (${slotKey}): Empty period (no subject/usthad assigned).`,
            });
          }
          continue;
        }

        const subj = subjectByCode.get(cell.subjectCode);
        if (!subjectsInSlot.has(cell.subjectCode)) {
          subjectsInSlot.set(cell.subjectCode, []);
        }
        subjectsInSlot.get(cell.subjectCode)!.push(cls);

        // Period 8 Book rule
        if (period === 8 && subj && subj.type === 'book') {
          addIssue({
            type: 'period8_book',
            severity: 'warning',
            slotKey,
            className: cls,
            message: `${cls} (${slotKey}): Book subject "${subj.short}" is in Period 8 (only Paper subjects allowed in 8th period).`,
          });
        }

        const tCode = (cell.teacherCode || '').trim();
        if (tCode) {
          if (!teacherOccupants.has(tCode)) {
            teacherOccupants.set(tCode, []);
          }
          teacherOccupants.get(tCode)!.push({
            className: cls,
            subjectCode: cell.subjectCode,
          });

          if (!teacherDaySlots.has(tCode)) {
            teacherDaySlots.set(tCode, new Set());
          }
          teacherDaySlots.get(tCode)!.add(slotKey);

          // Usthad availability check
          const usthad =
            usthadByCode.get(tCode) ||
            (tCode === 'UNQ' ? usthadByCode.get('RIS') : undefined);
          if (usthad && usthad.availability[slotKey] === false) {
            addIssue({
              type: 'unavailable',
              severity: 'error',
              slotKey,
              className: cls,
              message: `${cls} (${slotKey}): Usthad ${tCode} is NOT available (NO) at ${slotKey}.`,
            });
          }
        }
      }

      // Check Usthad Clash: same teacher in different subjects or non-shared classes
      for (const [tCode, occupants] of teacherOccupants.entries()) {
        if (occupants.length <= 1) continue;
        // Allowed only if ALL occupants share the SAME subjectCode AND that subject targets multiple classes
        const uniqueSubjs = new Set(occupants.map((o) => o.subjectCode));
        const singleSubjCode = uniqueSubjs.size === 1 ? occupants[0].subjectCode : null;
        const subj = singleSubjCode ? subjectByCode.get(singleSubjCode) : null;
        const targetClasses = subj ? getSubjectTargetClasses(subj, allClasses) : [];
        const isShared =
          subj &&
          targetClasses.length > 1 &&
          occupants.every((o) => targetClasses.includes(o.className));

        if (!isShared) {
          const classList = occupants.map((o) => `${o.className} (${o.subjectCode})`).join(', ');
          for (const o of occupants) {
            addIssue({
              type: 'clash',
              severity: 'error',
              slotKey,
              className: o.className,
              message: `Clash at ${slotKey}: Usthad ${tCode} is assigned to ${classList}.`,
            });
          }
        }
      }

      // Check Common / Mixed subject completeness
      for (const [subjCode, presentClasses] of subjectsInSlot.entries()) {
        const subj = subjectByCode.get(subjCode);
        if (!subj) {
          scheduledMap.set(subjCode, (scheduledMap.get(subjCode) || 0) + 1);
          continue;
        }
        const targetClasses = getSubjectTargetClasses(subj, allClasses);
        if (isFlexibleComSubject(subj) && targetClasses.length > 1) {
          flexibleClassCounts.set(
            subjCode,
            (flexibleClassCounts.get(subjCode) || 0) + presentClasses.length
          );
          continue;
        }
        scheduledMap.set(subjCode, (scheduledMap.get(subjCode) || 0) + 1);
        if (targetClasses.length > 1) {
          const missing = targetClasses.filter((c) => !presentClasses.includes(c));
          if (missing.length > 0) {
            for (const cls of presentClasses) {
              addIssue({
                type: 'common_mismatch',
                severity: 'error',
                slotKey,
                className: cls,
                message: `${slotKey}: "${subj.short}" (${subj.classes}) is missing in: ${missing.join(', ')}.`,
              });
            }
          }
        }
      }
    }

    // Check Consecutive Usthad in each class on this day (ignoring big-break transitions)
    for (const cls of allClasses) {
      for (let p = 1; p < 8; p++) {
        if (isConsecutiveAllowed(day, p)) continue;
        const slotA = `${day}-${p}`;
        const slotB = `${day}-${p + 1}`;
        const cellA = grid[slotA]?.[cls];
        const cellB = grid[slotB]?.[cls];
        if (
          cellA?.teacherCode &&
          cellB?.teacherCode &&
          cellA.teacherCode === cellB.teacherCode &&
          cellA.teacherCode !== 'RIS' &&
          cellA.teacherCode !== 'UNQ'
        ) {
          addIssue({
            type: 'consecutive_usthad',
            severity: 'warning',
            slotKey: slotB,
            className: cls,
            message: `${cls} (${slotA} → ${slotB}): Usthad ${cellA.teacherCode} has consecutive periods.`,
          });
        }
      }
    }

    // Check Max Per Day for each Usthad
    for (const [tCode, slotsSet] of teacherDaySlots.entries()) {
      const usthad = usthadByCode.get(tCode);
      if (usthad && usthad.max_per_day !== null && slotsSet.size > usthad.max_per_day) {
        const lastSlot = Array.from(slotsSet).pop()!;
        addIssue({
          type: 'max_exceeded',
          severity: 'warning',
          slotKey: lastSlot,
          message: `${day}: Usthad ${tCode} has ${slotsSet.size} periods (max ${usthad.max_per_day}/day).`,
        });
      }
    }
  }

  const subjectCounts: SubjectScheduleCount[] = semSubjects.map((s) => {
    const targetClasses = getSubjectTargetClasses(s, allClasses);
    let scheduled = scheduledMap.get(s.code) || 0;
    if (isFlexibleComSubject(s) && targetClasses.length > 1) {
      const totalClassPeriods = flexibleClassCounts.get(s.code) || 0;
      scheduled = Math.round((totalClassPeriods / targetClasses.length) * 10) / 10;
    }
    return {
      subject: s,
      scheduled,
      required: s.period_week,
    };
  });

  return {
    issues,
    cellIssues,
    subjectCounts,
    errorCount: issues.filter((i) => i.severity === 'error').length,
    warningCount: issues.filter((i) => i.severity === 'warning').length,
  };
}
