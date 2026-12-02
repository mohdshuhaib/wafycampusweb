import {
  DEFAULT_CLASSES,
  PERIOD_NUMBERS,
  getSubjectTargetClasses,
  parseTeacherShort,
} from './constants';
import { DayCode, Subject, TimetableGrid, Usthad } from './types';
import { validateTimetableGrid, ValidationResult } from './validator';

type Task = {
  id: number;
  subject: Subject;
  targetClasses: string[];
  teacherCode: string;
  groupKey: string; // e.g. "KVS 1" or "USR 1,MUL 1" or "COM-PG-1"
  slotIdx: number; // -1 if unplaced, else 0..(days.length*8 - 1)
};

function createRng(seed: number) {
  let a = seed >>> 0;
  return function () {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(arr: T[], rng: () => number): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export type SolveResult = {
  grid: TimetableGrid;
  validation: ValidationResult;
  unplacedCount: number;
  unplacedSubjects: { code: string; short: string; classes: string }[];
};

function buildTasks(
  subjects: Subject[],
  sem: 'SEM-1' | 'SEM-2',
  allClasses: string[],
  rng: () => number
): Task[] {
  const activeSubjects = subjects.filter(
    (s) => s.sem === sem && s.status === 'active'
  );
  const tasks: Task[] = [];
  let nextId = 0;

  for (const subj of activeSubjects) {
    const targetClasses = getSubjectTargetClasses(subj, allClasses);
    if (targetClasses.length === 0) continue;
    const groupKey = [...targetClasses].sort().join('|');

    const allocs = parseTeacherShort(subj.teacher_short, subj.period_week);
    if (allocs.length === 0) {
      for (let i = 0; i < subj.period_week; i++) {
        tasks.push({
          id: nextId++,
          subject: subj,
          targetClasses,
          teacherCode: '',
          groupKey,
          slotIdx: -1,
        });
      }
    } else {
      const expanded: string[] = [];
      const flexible: string[] = [];
      for (const a of allocs) {
        if (a.count > 0) {
          for (let i = 0; i < a.count; i++) expanded.push(a.code);
        } else {
          flexible.push(a.code);
        }
      }
      let idx = 0;
      while (expanded.length < subj.period_week && flexible.length > 0) {
        expanded.push(flexible[idx % flexible.length]);
        idx++;
      }
      const finalTeachers = shuffle(expanded.slice(0, subj.period_week), rng);
      for (let i = 0; i < subj.period_week; i++) {
        tasks.push({
          id: nextId++,
          subject: subj,
          targetClasses,
          teacherCode: finalTeachers[i] ?? allocs[0]?.code ?? '',
          groupKey,
          slotIdx: -1,
        });
      }
    }
  }

  return tasks;
}

function solveWithAnnealing(
  subjects: Subject[],
  usthads: Usthad[],
  daysOrder: DayCode[],
  sem: 'SEM-1' | 'SEM-2',
  allClasses: string[],
  seed: number,
  maxIterations: number
): { grid: TimetableGrid; cost: number; unplaced: Task[] } {
  const rng = createRng(seed);
  const numDays = daysOrder.length;
  const totalSlots = numDays * 8;
  const slotKeys: string[] = [];
  for (let d = 0; d < numDays; d++) {
    for (let p = 1; p <= 8; p++) {
      slotKeys.push(`${daysOrder[d]}-${p}`);
    }
  }

  const usthadByCode = new Map(usthads.map((u) => [u.code, u]));
  const tasks = buildTasks(subjects, sem, allClasses, rng);

  // Class occupancy: occ[slotIdx][className] = task | null
  const occ: Record<string, Task | null>[] = Array.from(
    { length: totalSlots },
    () => {
      const m: Record<string, Task | null> = {};
      for (const c of allClasses) m[c] = null;
      return m;
    }
  );

  // Group tasks by groupKey for swaps
  const tasksByGroup = new Map<string, Task[]>();
  for (const t of tasks) {
    if (!tasksByGroup.has(t.groupKey)) tasksByGroup.set(t.groupKey, []);
    tasksByGroup.get(t.groupKey)!.push(t);
  }

  // Initial placement: place largest groups first into any open slot (preferring valid ones)
  const orderedTasks = [...tasks].sort((a, b) => {
    if (b.targetClasses.length !== a.targetClasses.length) {
      return b.targetClasses.length - a.targetClasses.length;
    }
    if (a.subject.type !== b.subject.type) {
      return a.subject.type === 'book' ? -1 : 1;
    }
    return rng() - 0.5;
  });

  const getUsthad = (tCode: string) =>
    usthadByCode.get(tCode) ||
    (tCode === 'UNQ' ? usthadByCode.get('RIS') : undefined);

  const isSlotOpenForTask = (slotIdx: number, task: Task) => {
    for (const c of task.targetClasses) {
      if (occ[slotIdx][c] !== null) return false;
    }
    return true;
  };

  const assignTask = (task: Task, slotIdx: number) => {
    task.slotIdx = slotIdx;
    for (const c of task.targetClasses) {
      occ[slotIdx][c] = task;
    }
  };

  const unassignTask = (task: Task) => {
    if (task.slotIdx === -1) return;
    for (const c of task.targetClasses) {
      if (occ[task.slotIdx][c]?.id === task.id) {
        occ[task.slotIdx][c] = null;
      }
    }
    task.slotIdx = -1;
  };

  // Compute slot scarcity: fewer available usthads = higher scarcity
  const slotScarcity = slotKeys.map((sk) => {
    const availCount = usthads.filter(
      (u) => u.code !== 'RIS' && u.availability?.[sk]
    ).length;
    return availCount;
  });

  for (const task of orderedTasks) {
    const candidates: number[] = [];
    for (let s = 0; s < totalSlots; s++) {
      if (isSlotOpenForTask(s, task)) candidates.push(s);
    }
    if (candidates.length === 0) continue;

    // Pick best candidate among open slots
    let bestS = candidates[0];
    let bestScore = Infinity;
    for (const s of shuffle(candidates, rng)) {
      const period = (s % 8) + 1;
      const sk = slotKeys[s];
      let sc = rng() * 2;
      if (period === 8 && task.subject.type === 'book') sc += 800;
      if (task.subject.type === 'paper' && period === 8) sc -= 10;

      // Smart scarcity routing:
      // Multi-class / COM tasks (especially UNQ/RIS or those with available teachers)
      // should prefer scarce slots (e.g. MON-1..3) so they cover 2-6 classes at once!
      const isMulti = task.targetClasses.length > 1;
      if (isMulti) {
        sc += slotScarcity[s] * 3;
      } else {
        // Single-class tasks prefer abundant slots first, leaving scarce slots for COM/multi-class
        sc -= slotScarcity[s] * 1.5;
      }

      if (task.teacherCode) {
        const u = getUsthad(task.teacherCode);
        if (u && u.availability[sk] === false) sc += 500;
        // Check if teacher already busy in slot s
        for (const c of allClasses) {
          const other = occ[s][c];
          if (other && other.teacherCode === task.teacherCode) {
            sc += 1000;
            break;
          }
        }
      }
      if (sc < bestScore) {
        bestScore = sc;
        bestS = s;
      }
    }
    assignTask(task, bestS);
  }

  // Cost evaluation function (fast)
  const evaluateCost = (): number => {
    let cost = 0;

    // Unplaced tasks
    for (const t of tasks) {
      if (t.slotIdx === -1) cost += 10000;
    }

    // Per-slot checks: clashes, period 8 book, teacher availability
    for (let s = 0; s < totalSlots; s++) {
      const period = (s % 8) + 1;
      const sk = slotKeys[s];
      const teacherTasks = new Map<string, Set<number>>();

      for (const c of allClasses) {
        const t = occ[s][c];
        if (!t) continue;
        if (period === 8 && t.subject.type === 'book') {
          cost += 800;
        }
        if (t.teacherCode) {
          if (!teacherTasks.has(t.teacherCode)) {
            teacherTasks.set(t.teacherCode, new Set());
          }
          teacherTasks.get(t.teacherCode)!.add(t.id);
        }
      }

      for (const [tCode, idSet] of teacherTasks.entries()) {
        if (idSet.size > 1) {
          cost += (idSet.size - 1) * 1000;
        }
        const u = getUsthad(tCode);
        if (u && u.availability[sk] === false) {
          cost += 500 * idSet.size;
        }
      }
    }

    // Per-day checks: max_per_day, consecutive teacher, same subject spread
    for (let d = 0; d < numDays; d++) {
      const dayBase = d * 8;
      const teacherDayTaskIds = new Map<string, Set<number>>();

      for (let p = 0; p < 8; p++) {
        const s = dayBase + p;
        for (const c of allClasses) {
          const t = occ[s][c];
          if (!t || !t.teacherCode) continue;
          if (!teacherDayTaskIds.has(t.teacherCode)) {
            teacherDayTaskIds.set(t.teacherCode, new Set());
          }
          teacherDayTaskIds.get(t.teacherCode)!.add(t.id);
        }
      }

      for (const [tCode, idSet] of teacherDayTaskIds.entries()) {
        const u = getUsthad(tCode);
        if (u && u.max_per_day !== null && idSet.size > u.max_per_day) {
          cost += (idSet.size - u.max_per_day) * 400;
        }
      }

      // Consecutive teacher in each class
      for (const c of allClasses) {
        const subjDayCount = new Map<string, number>();
        for (let p = 0; p < 8; p++) {
          const t = occ[dayBase + p][c];
          if (!t) continue;
          subjDayCount.set(
            t.subject.code,
            (subjDayCount.get(t.subject.code) || 0) + 1
          );
          if (p < 7) {
            const next = occ[dayBase + p + 1][c];
            if (
              next &&
              t.teacherCode &&
              next.teacherCode === t.teacherCode &&
              t.teacherCode !== 'RIS' &&
              t.teacherCode !== 'UNQ'
            ) {
              cost += 50;
            }
          }
        }
        // Soft penalty for repeating same subject on same day (if period_week <= 6)
        for (const [, cnt] of subjDayCount.entries()) {
          if (cnt > 1) {
            cost += (cnt - 1) * 5;
          }
        }
      }
    }

    return cost;
  };

  let currentCost = evaluateCost();
  let bestCost = currentCost;

  // Save best snapshot as slotIdx array
  let bestSlots = tasks.map((t) => t.slotIdx);

  const startTemp = 450;
  const endTemp = 0.5;

  for (let iter = 0; iter < maxIterations; iter++) {
    if (bestCost === 0) break;

    const progress = iter / maxIterations;
    const temp = startTemp * Math.pow(endTemp / startTemp, progress);

    const task = tasks[Math.floor(rng() * tasks.length)];
    const oldSlot = task.slotIdx;
    const newSlot = Math.floor(rng() * totalSlots);
    if (oldSlot === newSlot) continue;

    // Move type 1: Move task to an empty slot
    if (isSlotOpenForTask(newSlot, task)) {
      unassignTask(task);
      assignTask(task, newSlot);

      const newCost = evaluateCost();
      const delta = newCost - currentCost;

      if (delta <= 0 || rng() < Math.exp(-delta / temp)) {
        currentCost = newCost;
        if (currentCost < bestCost) {
          bestCost = currentCost;
          bestSlots = tasks.map((t) => t.slotIdx);
        }
      } else {
        // Revert
        unassignTask(task);
        if (oldSlot !== -1) assignTask(task, oldSlot);
      }
      continue;
    }

    // Move type 2: Swap with another task of the exact same groupKey
    const firstCls = task.targetClasses[0];
    const occupant = occ[newSlot][firstCls];
    if (
      occupant &&
      occupant.id !== task.id &&
      occupant.groupKey === task.groupKey &&
      oldSlot !== -1
    ) {
      unassignTask(task);
      unassignTask(occupant);
      assignTask(task, newSlot);
      assignTask(occupant, oldSlot);

      const newCost = evaluateCost();
      const delta = newCost - currentCost;

      if (delta <= 0 || rng() < Math.exp(-delta / temp)) {
        currentCost = newCost;
        if (currentCost < bestCost) {
          bestCost = currentCost;
          bestSlots = tasks.map((t) => t.slotIdx);
        }
      } else {
        // Revert
        unassignTask(task);
        unassignTask(occupant);
        assignTask(task, oldSlot);
        assignTask(occupant, newSlot);
      }
      continue;
    }

    // Move type 3: If task is unplaced or multi-class, try displacing single-class occupants if there are open slots for them
    if (task.targetClasses.length > 1 || oldSlot === -1) {
      const displaced: { t: Task; s: number }[] = [];
      let canDisplace = true;
      for (const c of task.targetClasses) {
        const o = occ[newSlot][c];
        if (o && !displaced.some((d) => d.t.id === o.id)) {
          if (o.targetClasses.length > 1) {
            canDisplace = false;
            break;
          }
          displaced.push({ t: o, s: newSlot });
        }
      }
      if (canDisplace && displaced.length > 0 && displaced.length <= 6) {
        for (const d of displaced) unassignTask(d.t);
        if (oldSlot !== -1) unassignTask(task);
        assignTask(task, newSlot);

        // Try placing displaced tasks into oldSlot or any open slot
        const placedDisplaced: Task[] = [];
        let allRehomed = true;
        for (const d of displaced) {
          if (oldSlot !== -1 && isSlotOpenForTask(oldSlot, d.t)) {
            assignTask(d.t, oldSlot);
            placedDisplaced.push(d.t);
          } else {
            let found = -1;
            for (let s = 0; s < totalSlots; s++) {
              if (isSlotOpenForTask(s, d.t)) {
                found = s;
                break;
              }
            }
            if (found !== -1) {
              assignTask(d.t, found);
              placedDisplaced.push(d.t);
            } else {
              allRehomed = false;
              break;
            }
          }
        }

        if (allRehomed) {
          const newCost = evaluateCost();
          const delta = newCost - currentCost;
          if (delta <= 0 || rng() < Math.exp(-delta / temp)) {
            currentCost = newCost;
            if (currentCost < bestCost) {
              bestCost = currentCost;
              bestSlots = tasks.map((t) => t.slotIdx);
            }
            continue;
          }
        }

        // Revert
        unassignTask(task);
        for (const d of placedDisplaced) unassignTask(d);
        if (oldSlot !== -1) assignTask(task, oldSlot);
        for (const d of displaced) assignTask(d.t, d.s);
      }
    }
  }

  // Restore bestSlots to build final grid
  const grid: TimetableGrid = {};
  for (const d of daysOrder) {
    for (const p of PERIOD_NUMBERS) {
      grid[`${d}-${p}`] = {};
      for (const c of allClasses) grid[`${d}-${p}`][c] = null;
    }
  }

  const unplaced: Task[] = [];
  for (let i = 0; i < tasks.length; i++) {
    const sIdx = bestSlots[i];
    const t = tasks[i];
    if (sIdx === -1) {
      unplaced.push(t);
      continue;
    }
    const sk = slotKeys[sIdx];
    for (const c of t.targetClasses) {
      grid[sk][c] = {
        subjectCode: t.subject.code,
        teacherCode: t.teacherCode,
      };
    }
  }

  return { grid, cost: bestCost, unplaced };
}

export function autoArrangeTimetable({
  subjects,
  usthads,
  daysOrder,
  sem,
  allClasses = DEFAULT_CLASSES,
  seed = Date.now(),
  attempts = 6,
}: {
  subjects: Subject[];
  usthads: Usthad[];
  daysOrder: DayCode[];
  sem: 'SEM-1' | 'SEM-2';
  allClasses?: string[];
  seed?: number;
  attempts?: number;
}): SolveResult {
  let bestResult: SolveResult | null = null;
  let bestCost = Infinity;

  for (let i = 0; i < attempts; i++) {
    const res = solveWithAnnealing(
      subjects,
      usthads,
      daysOrder,
      sem,
      allClasses,
      seed + i * 9973,
      60000
    );

    const validation = validateTimetableGrid(
      res.grid,
      subjects,
      usthads,
      daysOrder,
      sem,
      allClasses
    );

    const solveRes: SolveResult = {
      grid: res.grid,
      validation,
      unplacedCount: res.unplaced.length,
      unplacedSubjects: res.unplaced.map((u) => ({
        code: u.subject.code,
        short: u.subject.short,
        classes: u.subject.classes,
      })),
    };

    const hardScore =
      solveRes.unplacedCount * 10000 +
      validation.errorCount * 1000 +
      validation.warningCount * 100;

    if (
      !bestResult ||
      hardScore < bestCost ||
      (hardScore === bestCost && res.cost < bestCost)
    ) {
      bestResult = solveRes;
      bestCost = hardScore;
    }

    if (
      solveRes.unplacedCount === 0 &&
      validation.errorCount === 0 &&
      validation.warningCount === 0
    ) {
      return solveRes;
    }
  }

  return bestResult!;
}

export async function autoArrangeTimetableAsync({
  subjects,
  usthads,
  daysOrder,
  sem,
  allClasses = DEFAULT_CLASSES,
  seed = Date.now(),
  attempts = 6,
  onProgress,
}: {
  subjects: Subject[];
  usthads: Usthad[];
  daysOrder: DayCode[];
  sem: 'SEM-1' | 'SEM-2';
  allClasses?: string[];
  seed?: number;
  attempts?: number;
  onProgress?: (attempt: number, total: number, best: SolveResult) => void;
}): Promise<SolveResult> {
  let bestResult: SolveResult | null = null;
  let bestCost = Infinity;

  for (let i = 0; i < attempts; i++) {
    // Yield to UI thread so progress indicator updates smoothly
    await new Promise((r) => setTimeout(r, 15));

    const res = solveWithAnnealing(
      subjects,
      usthads,
      daysOrder,
      sem,
      allClasses,
      seed + i * 9973,
      60000
    );

    const validation = validateTimetableGrid(
      res.grid,
      subjects,
      usthads,
      daysOrder,
      sem,
      allClasses
    );

    const solveRes: SolveResult = {
      grid: res.grid,
      validation,
      unplacedCount: res.unplaced.length,
      unplacedSubjects: res.unplaced.map((u) => ({
        code: u.subject.code,
        short: u.subject.short,
        classes: u.subject.classes,
      })),
    };

    const hardScore =
      solveRes.unplacedCount * 10000 +
      validation.errorCount * 1000 +
      validation.warningCount * 100;

    if (
      !bestResult ||
      hardScore < bestCost ||
      (hardScore === bestCost && res.cost < bestCost)
    ) {
      bestResult = solveRes;
      bestCost = hardScore;
    }

    if (onProgress && bestResult) {
      onProgress(i + 1, attempts, bestResult);
    }

    if (
      solveRes.unplacedCount === 0 &&
      validation.errorCount === 0 &&
      validation.warningCount === 0
    ) {
      return solveRes;
    }
  }

  return bestResult!;
}
