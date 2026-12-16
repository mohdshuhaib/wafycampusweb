import {
  DEFAULT_CLASSES,
  PERIOD_NUMBERS,
  getSubjectTargetClasses,
  isConsecutiveAllowed,
  isFlexibleComSubject,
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

    // Flexible COM subjects (e.g. B4-PG18, B4-PG19) are expanded per-class
    // so they can be scheduled in subsets (e.g. 3 classes at a time) while keeping exact per-class counts.
    const classGroups =
      isFlexibleComSubject(subj) && targetClasses.length > 1
        ? targetClasses.map((c) => [c])
        : [targetClasses];

    const allocs = parseTeacherShort(subj.teacher_short, subj.period_week);

    for (const grp of classGroups) {
      const groupKey = [...grp].sort().join('|');
      if (allocs.length === 0) {
        for (let i = 0; i < subj.period_week; i++) {
          tasks.push({
            id: nextId++,
            subject: subj,
            targetClasses: grp,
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
            targetClasses: grp,
            teacherCode: finalTeachers[i] ?? allocs[0]?.code ?? '',
            groupKey,
            slotIdx: -1,
          });
        }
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
      if (!isSlotOpenForTask(s, task)) continue;
      // STRICT: Never place a task in a slot where its Usthad is marked NO or already clashing
      if (task.teacherCode) {
        const u = getUsthad(task.teacherCode);
        if (u && u.availability[slotKeys[s]] === false) continue;
        if (task.teacherCode !== 'RIS' && task.teacherCode !== 'UNQ') {
          let clash = false;
          for (const c of allClasses) {
            if (occ[s][c]?.teacherCode === task.teacherCode) {
              clash = true;
              break;
            }
          }
          if (clash) continue;
        }
      }
      candidates.push(s);
    }
    if (candidates.length === 0) continue;

    // Pick best candidate among available open slots
    let bestS = candidates[0];
    let bestScore = Infinity;
    for (const s of shuffle(candidates, rng)) {
      const period = (s % 8) + 1;
      let sc = rng() * 2;
      if (period === 8 && task.subject.type === 'book') sc += 300;
      if (task.subject.type === 'paper' && period === 8) {
        // Count how many times this subject is already in Period 8 for its target classes
        let maxP8SoFar = 0;
        for (const c of task.targetClasses) {
          let cCnt = 0;
          for (let d = 0; d < numDays; d++) {
            if (occ[d * 8 + 7][c]?.subject.code === task.subject.code) cCnt++;
          }
          if (cCnt > maxP8SoFar) maxP8SoFar = cCnt;
        }
        if (maxP8SoFar >= 2) sc += 2000;
        else if (maxP8SoFar === 1) sc += 150;
        else sc -= 10;
      }

      // Smart scarcity routing:
      const isMulti = task.targetClasses.length > 1;
      if (isMulti) {
        sc += slotScarcity[s] * 3;
      } else {
        sc -= slotScarcity[s] * 1.5;
      }

      if (task.teacherCode) {
        for (const c of allClasses) {
          const other = occ[s][c];
          if (other && other.teacherCode === task.teacherCode && task.teacherCode !== 'RIS' && task.teacherCode !== 'UNQ') {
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

    // Unplaced tasks (must be 0 — low period count is not acceptable)
    for (const t of tasks) {
      if (t.slotIdx === -1) cost += 100000;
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
          cost += 300;
        }
        if (t.teacherCode) {
          if (!teacherTasks.has(t.teacherCode)) {
            teacherTasks.set(t.teacherCode, new Set());
          }
          teacherTasks.get(t.teacherCode)!.add(t.id);
        }
      }

      for (const [tCode, idSet] of teacherTasks.entries()) {
        if (idSet.size > 1 && tCode !== 'RIS' && tCode !== 'UNQ') {
          cost += (idSet.size - 1) * 10000;
        }
        const u = getUsthad(tCode);
        if (u && u.availability[sk] === false) {
          cost += 20000 * idSet.size;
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
          if (p < 7 && !isConsecutiveAllowed(daysOrder[d], p + 1)) {
            const next = occ[dayBase + p + 1][c];
            if (
              next &&
              t.teacherCode &&
              next.teacherCode === t.teacherCode &&
              t.teacherCode !== 'RIS' &&
              t.teacherCode !== 'UNQ'
            ) {
              cost += 150;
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

    // Period 8 diversity: avoid putting the exact same paper subject in Period 8 every day of the week
    for (const c of allClasses) {
      const p8Counts = new Map<string, number>();
      for (let d = 0; d < numDays; d++) {
        const t8 = occ[d * 8 + 7][c];
        if (!t8) continue;
        p8Counts.set(t8.subject.code, (p8Counts.get(t8.subject.code) || 0) + 1);
      }
      for (const [, cnt] of p8Counts.entries()) {
        if (cnt > 2) {
          cost += (cnt - 2) * 1500;
        } else if (cnt === 2) {
          cost += 80;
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

  const isTeacherAvailableAt = (t: Task, s: number): boolean => {
    if (!t.teacherCode) return true;
    const u = getUsthad(t.teacherCode);
    if (u && u.availability[slotKeys[s]] === false) return false;
    return true;
  };

  const isTeacherFreeAt = (t: Task, s: number, ignoreId?: number): boolean => {
    if (!t.teacherCode || t.teacherCode === 'RIS' || t.teacherCode === 'UNQ') return true;
    for (const c of allClasses) {
      const other = occ[s][c];
      if (other && other.id !== t.id && other.id !== ignoreId && other.teacherCode === t.teacherCode) {
        return false;
      }
    }
    return true;
  };

  for (let iter = 0; iter < maxIterations; iter++) {
    if (bestCost === 0) break;

    const progress = iter / maxIterations;
    const temp = startTemp * Math.pow(endTemp / startTemp, progress);

    const task = tasks[Math.floor(rng() * tasks.length)];
    const oldSlot = task.slotIdx;
    const newSlot = Math.floor(rng() * totalSlots);
    if (oldSlot === newSlot) continue;

    // HARD GUARD: Never move any task into a slot where its Usthad is NO or already clashing
    if (!isTeacherAvailableAt(task, newSlot)) continue;

    // Move type 1: Move task to an empty slot
    if (isSlotOpenForTask(newSlot, task) && isTeacherFreeAt(task, newSlot)) {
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
      oldSlot !== -1 &&
      isTeacherAvailableAt(occupant, oldSlot) &&
      isTeacherFreeAt(task, newSlot, occupant.id) &&
      isTeacherFreeAt(occupant, oldSlot, task.id)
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
    if ((task.targetClasses.length > 1 || oldSlot === -1) && isTeacherFreeAt(task, newSlot)) {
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
          if (
            oldSlot !== -1 &&
            isSlotOpenForTask(oldSlot, d.t) &&
            isTeacherAvailableAt(d.t, oldSlot)
          ) {
            assignTask(d.t, oldSlot);
            placedDisplaced.push(d.t);
          } else {
            let found = -1;
            for (let s = 0; s < totalSlots; s++) {
              if (
                isSlotOpenForTask(s, d.t) &&
                isTeacherAvailableAt(d.t, s) &&
                isTeacherFreeAt(d.t, s)
              ) {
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

  // Restore bestSlots into occ/tasks so we can run an exact Augmenting-Path Rescue Pass
  for (let s = 0; s < totalSlots; s++) {
    for (const c of allClasses) occ[s][c] = null;
  }
  for (let i = 0; i < tasks.length; i++) {
    tasks[i].slotIdx = bestSlots[i];
    if (bestSlots[i] !== -1) {
      for (const c of tasks[i].targetClasses) {
        occ[bestSlots[i]][c] = tasks[i];
      }
    }
  }

  // Helper: check if task T can be placed at slot s without violating availability, clash, or max_per_day
  const isCleanForTask = (t: Task, s: number, ignoreTaskIds?: Set<number>): boolean => {
    const sk = slotKeys[s];
    const dayIdx = Math.floor(s / 8);
    if (t.teacherCode) {
      const u = getUsthad(t.teacherCode);
      if (u && u.availability[sk] === false) return false;
      if (t.teacherCode !== 'RIS' && t.teacherCode !== 'UNQ') {
        for (const c of allClasses) {
          const other = occ[s][c];
          if (other && !ignoreTaskIds?.has(other.id) && other.teacherCode === t.teacherCode) {
            return false;
          }
        }
      }
      if (u && u.max_per_day !== null) {
        const dayTasks = new Set<number>();
        for (let p = 0; p < 8; p++) {
          for (const c of allClasses) {
            const other = occ[dayIdx * 8 + p][c];
            if (other && !ignoreTaskIds?.has(other.id) && other.teacherCode === t.teacherCode) {
              dayTasks.add(other.id);
            }
          }
        }
        if (dayTasks.size >= u.max_per_day) return false;
      }
    }
    return true;
  };

  // Augmenting-Path Rescue Pass (iterative rounds so cascading rescues unlock new slots)
  for (let rescueRound = 0; rescueRound < 4; rescueRound++) {
    const stillUnplaced = tasks.filter((t) => t.slotIdx === -1);
    if (stillUnplaced.length === 0) break;
    let rescuedAny = false;

    for (const t of stillUnplaced) {
      let rescued = false;
      // Try slots ordered by paper/book preference
      const candidateSlots = shuffle(
        Array.from({ length: totalSlots }, (_, idx) => idx),
        rng
      ).sort((a, b) => {
        const pa = (a % 8) + 1;
        const pb = (b % 8) + 1;
        if (t.subject.type === 'book') {
          if (pa === 8 && pb !== 8) return 1;
          if (pb === 8 && pa !== 8) return -1;
        }
        return 0;
      });

    // 1. Direct clean open slot
    for (const s of candidateSlots) {
      if (isSlotOpenForTask(s, t) && isCleanForTask(t, s)) {
        assignTask(t, s);
        rescued = true;
        break;
      }
    }
    if (rescued) continue;

    // 2. 1-step displacement: move all blockers in slot s (even multi-class blockers!) to another clean open slot
    for (const s of candidateSlots) {
      if (!isCleanForTask(t, s)) continue;
      const blockerMap = new Map<number, Task>();
      for (const c of t.targetClasses) {
        const o = occ[s][c];
        if (o) blockerMap.set(o.id, o);
      }
      const blockers = Array.from(blockerMap.values());
      if (blockers.length === 0 || blockers.length > 3) continue;

      const blockerOldSlots = blockers.map((b) => ({ b, oldS: b.slotIdx }));
      for (const b of blockers) unassignTask(b);

      const rehomed: Task[] = [];
      let allOk = true;
      for (const b of blockers) {
        let dest = -1;
        for (const s2 of candidateSlots) {
          if (s2 === s) continue;
          if (isSlotOpenForTask(s2, b) && isCleanForTask(b, s2)) {
            dest = s2;
            break;
          }
        }
        if (dest !== -1) {
          assignTask(b, dest);
          rehomed.push(b);
        } else {
          allOk = false;
          break;
        }
      }

      if (allOk && isSlotOpenForTask(s, t) && isCleanForTask(t, s)) {
        assignTask(t, s);
        rescued = true;
        break;
      } else {
        // Revert
        for (const r of rehomed) unassignTask(r);
        for (const { b, oldS } of blockerOldSlots) assignTask(b, oldS);
      }
    }
    if (rescued) continue;

    // 3. 2-step chain: move single-class blocker b in s to s2 by moving s2's single-class blocker c to an open slot s3
    if (t.targetClasses.length === 1) {
      for (const s of candidateSlots) {
        if (!isCleanForTask(t, s)) continue;
        const b = occ[s][t.targetClasses[0]];
        if (!b || b.targetClasses.length !== 1) continue;

        const bOld = b.slotIdx;
        unassignTask(b);

        let chainDone = false;
        for (const s2 of candidateSlots) {
          if (s2 === s || !isCleanForTask(b, s2)) continue;
          const c = occ[s2][b.targetClasses[0]];
          if (!c || c.targetClasses.length !== 1) continue;

          const cOld = c.slotIdx;
          unassignTask(c);

          for (const s3 of candidateSlots) {
            if (s3 === s || s3 === s2) continue;
            if (isSlotOpenForTask(s3, c) && isCleanForTask(c, s3)) {
              assignTask(c, s3);
              if (isSlotOpenForTask(s2, b) && isCleanForTask(b, s2)) {
                assignTask(b, s2);
                if (isSlotOpenForTask(s, t) && isCleanForTask(t, s)) {
                  assignTask(t, s);
                  chainDone = true;
                  break;
                }
                unassignTask(b);
              }
              unassignTask(c);
            }
          }

          if (chainDone) break;
          assignTask(c, cOld);
        }

        if (chainDone) {
          rescued = true;
          break;
        }
        assignTask(b, bOld);
      }
    }
    if (rescued) rescuedAny = true;
  }
  if (!rescuedAny) break;
  }

  // Final Guarantee Pass: only place remaining tasks if a strictly clean (YES-available,
  // non-clashing, within max_per_day) open slot exists. Never force an unavailable Usthad.
  const finalUnplaced = tasks.filter((t) => t.slotIdx === -1);
  for (const t of finalUnplaced) {
    for (let s = 0; s < totalSlots; s++) {
      if (isSlotOpenForTask(s, t) && isCleanForTask(t, s)) {
        assignTask(t, s);
        break;
      }
    }
  }

  bestSlots = tasks.map((t) => t.slotIdx);

  // Build final grid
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

  // Post-solve fill: if a class has empty slots (e.g. 45/48) AND an available (YES) Usthad
  // teaching a subject for that class is free, fill with an extra period (preferring 'paper',
  // then 'book' if no paper Usthad is free) so no period is left empty.
  const activeFillSubjects = subjects.filter(
    (s) => s.sem === sem && s.status === 'active'
  );
  for (const d of daysOrder) {
    for (const p of PERIOD_NUMBERS) {
      const sk = `${d}-${p}`;
      for (const cls of allClasses) {
        if (grid[sk][cls] !== null) continue;

        const isEligibleFill = (s: Subject) => {
          const targets = getSubjectTargetClasses(s, allClasses);
          if (!targets.includes(cls)) return false;
          if (targets.length > 1 && !isFlexibleComSubject(s)) return false;
          const allocs = parseTeacherShort(s.teacher_short, s.period_week);
          const tCode = allocs[0]?.code || '';
          if (!tCode) return true;
          const u = getUsthad(tCode);
          if (u && u.availability[sk] === false) return false;
          if (tCode !== 'RIS' && tCode !== 'UNQ') {
            for (const otherCls of allClasses) {
              if (grid[sk][otherCls]?.teacherCode === tCode) return false;
            }
          }
          if (u && u.max_per_day !== null) {
            let dayCnt = 0;
            for (const dp of PERIOD_NUMBERS) {
              const row = grid[`${d}-${dp}`];
              if (Object.values(row).some((cell) => cell?.teacherCode === tCode)) {
                dayCnt++;
              }
            }
            if (dayCnt >= u.max_per_day) return false;
          }
          if (
            tCode !== 'RIS' &&
            tCode !== 'UNQ' &&
            !isConsecutiveAllowed(d, p) &&
            p < 8 &&
            grid[`${d}-${p + 1}`]?.[cls]?.teacherCode === tCode
          ) {
            return false;
          }
          if (
            tCode !== 'RIS' &&
            tCode !== 'UNQ' &&
            p > 1 &&
            !isConsecutiveAllowed(d, p - 1) &&
            grid[`${d}-${p - 1}`]?.[cls]?.teacherCode === tCode
          ) {
            return false;
          }
          return true;
        };

        // Prefer 'paper' subjects first (especially in Period 8), then fallback to 'book' subjects
        const eligiblePapers = activeFillSubjects.filter(
          (s) => s.type === 'paper' && isEligibleFill(s)
        );
        const eligibleBooks = activeFillSubjects.filter(
          (s) => s.type === 'book' && isEligibleFill(s)
        );
        const pool = eligiblePapers.length > 0 ? eligiblePapers : eligibleBooks;

        if (pool.length > 0) {
          // Prefer subjects that appear fewest times in Period 8 (or across the week) for this class
          const p8CountsForCls = new Map<string, number>();
          for (const dd of daysOrder) {
            const c8 = grid[`${dd}-8`]?.[cls];
            if (c8?.subjectCode) {
              p8CountsForCls.set(
                c8.subjectCode,
                (p8CountsForCls.get(c8.subjectCode) || 0) + 1
              );
            }
          }
          const sortedPool = [...pool].sort((a, b) => {
            if (p === 8) {
              return (p8CountsForCls.get(a.code) || 0) - (p8CountsForCls.get(b.code) || 0);
            }
            return 0;
          });
          const pick = sortedPool[0];
          const tCode =
            parseTeacherShort(pick.teacher_short, pick.period_week)[0]?.code ||
            '';
          grid[sk][cls] = { subjectCode: pick.code, teacherCode: tCode };
        }
      }
    }
  }

  // Post-solve Consecutive-Period Polish Pass:
  // Try swapping any consecutive single-class cell with another single-class cell in the same class
  // if it strictly reduces consecutive-Usthad occurrences without introducing clashes/unavailability/P8-book.
  const subjectByCodeLocal = new Map(subjects.map((s) => [s.code, s]));
  const isCellConsecutive = (d: DayCode, p: number, cls: string, tCode: string): boolean => {
    if (!tCode || tCode === 'RIS' || tCode === 'UNQ') return false;
    if (p > 1 && !isConsecutiveAllowed(d, p - 1)) {
      if (grid[`${d}-${p - 1}`]?.[cls]?.teacherCode === tCode) return true;
    }
    if (p < 8 && !isConsecutiveAllowed(d, p)) {
      if (grid[`${d}-${p + 1}`]?.[cls]?.teacherCode === tCode) return true;
    }
    return false;
  };
  const canPlaceCellCleanly = (
    d: DayCode,
    p: number,
    cls: string,
    cell: { subjectCode: string; teacherCode: string },
    ignoreSlot?: string
  ): boolean => {
    const sk = `${d}-${p}`;
    const subj = subjectByCodeLocal.get(cell.subjectCode);
    if (p === 8 && subj?.type === 'book') return false;
    const tCode = cell.teacherCode;
    if (tCode) {
      const u = getUsthad(tCode);
      if (u && u.availability[sk] === false) return false;
      if (tCode !== 'RIS' && tCode !== 'UNQ') {
        for (const otherCls of allClasses) {
          if (otherCls === cls) continue;
          if (grid[sk]?.[otherCls]?.teacherCode === tCode) return false;
        }
        if (u && u.max_per_day !== null) {
          let cnt = 0;
          for (const dp of PERIOD_NUMBERS) {
            const checkSk = `${d}-${dp}`;
            if (checkSk === ignoreSlot) continue;
            if (Object.values(grid[checkSk] || {}).some((c) => c?.teacherCode === tCode)) {
              cnt++;
            }
          }
          if (cnt >= u.max_per_day) return false;
        }
      }
    }
    return true;
  };

  for (let pass = 0; pass < 3; pass++) {
    let improved = false;
    for (const d1 of daysOrder) {
      for (const p1 of PERIOD_NUMBERS) {
        const sk1 = `${d1}-${p1}`;
        for (const cls of allClasses) {
          const c1 = grid[sk1]?.[cls];
          if (!c1 || !c1.subjectCode) continue;
          const s1 = subjectByCodeLocal.get(c1.subjectCode);
          if (s1 && getSubjectTargetClasses(s1, allClasses).length > 1 && !isFlexibleComSubject(s1)) {
            continue;
          }
          if (!isCellConsecutive(d1, p1, cls, c1.teacherCode)) continue;

          // Look for a clean swap partner (d2, p2) in the same class
          for (const d2 of daysOrder) {
            let swapped = false;
            for (const p2 of PERIOD_NUMBERS) {
              const sk2 = `${d2}-${p2}`;
              if (sk1 === sk2) continue;
              const c2 = grid[sk2]?.[cls];
              if (!c2 || !c2.subjectCode) continue;
              const s2 = subjectByCodeLocal.get(c2.subjectCode);
              if (s2 && getSubjectTargetClasses(s2, allClasses).length > 1 && !isFlexibleComSubject(s2)) {
                continue;
              }
              if (c1.teacherCode === c2.teacherCode) continue;

              // Temporarily swap
              grid[sk1][cls] = c2;
              grid[sk2][cls] = c1;

              const ok1 = canPlaceCellCleanly(d1, p1, cls, c2) && !isCellConsecutive(d1, p1, cls, c2.teacherCode);
              const ok2 = canPlaceCellCleanly(d2, p2, cls, c1) && !isCellConsecutive(d2, p2, cls, c1.teacherCode);

              if (ok1 && ok2) {
                improved = true;
                swapped = true;
                break;
              } else {
                // Revert
                grid[sk1][cls] = c1;
                grid[sk2][cls] = c2;
              }
            }
            if (swapped) break;
          }
        }
      }
    }
    if (!improved) break;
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
  attempts = 15,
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
      100000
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
