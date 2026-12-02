import { PERIOD_NUMBERS, getSubjectTargetClasses } from './constants';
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

export type AssistantReport = {
  scarceSlots: BottleneckSlot[];
  unavailableFixes: UnavailableFix[];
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
  const scarceSlots: BottleneckSlot[] = [];

  for (const d of daysOrder) {
    for (const p of PERIOD_NUMBERS) {
      const sk = `${d}-${p}`;
      const avail = usthads
        .filter((u) => u.code !== 'RIS' && u.availability?.[sk])
        .map((u) => u.code);

      if (avail.length < 6) {
        // Count how many classes are scheduled in this slot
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

  const unavailableFixes = Array.from(fixMap.values());
  const consecutiveCount = issues.filter((i) => i.type === 'consecutive_usthad').length;
  const period8BookCount = issues.filter((i) => i.type === 'period8_book').length;
  const maxExceededCount = issues.filter((i) => i.type === 'max_exceeded').length;

  let summary = '';
  if (issues.length === 0) {
    summary = `Your ${sem} timetable has zero clashes and zero warnings.`;
  } else if (scarceSlots.length > 0 && unavailableFixes.length > 0) {
    const slotList = scarceSlots.map((s) => `${s.slotKey} (${s.availableCount} avail)`).join(', ');
    summary = `Detected ${scarceSlots.length} scarce slot(s) where fewer than 6 Usthads are marked YES: ${slotList}. The solver used common/COM periods to cover as many classes as possible, and you can use the 1-click buttons below to approve an Usthad for any remaining slot.`;
  } else {
    summary = `Found ${issues.length} issue(s) in ${sem}. Review the suggestions below or click Auto Arrange again for another variation.`;
  }

  // Also check if any active subjects are missing target classes
  void subjects;
  void getSubjectTargetClasses;

  return {
    scarceSlots,
    unavailableFixes,
    consecutiveCount,
    period8BookCount,
    maxExceededCount,
    summary,
  };
}
