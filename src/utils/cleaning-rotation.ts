export type StudentDutyInfo = {
  cicno: string;
  name: string;
  class: string;
  is_exceptional?: boolean;
  historyCount: number; // times cleaned before current date
  lastCleanedDate: string | null; // e.g. '2026-11-05' or null
  turnStatus: 'due' | 'completed' | 'exempt';
  turnOrder: number; // 1, 2, 3... in fair rotation queue
  isAssignedToday: boolean;
  todayStatus: 'present' | 'leave' | 'medical';
};

export type ClassRotationSummary = {
  className: string;
  totalStudents: number;
  eligibleStudents: number;
  currentCycle: number;
  minDuties: number;
  maxDuties: number;
  pendingInCycle: number;
  completedInCycle: number;
  turnQueue: StudentDutyInfo[]; // Sorted strictly by fair turn priority
};

export type RawStudent = {
  cicno: string;
  name: string;
  class: string;
  is_exceptional?: boolean;
};

export type RawAssignment = {
  student_cicno: string;
  date_id?: string;
  place_id?: string;
};

export type RawDate = {
  id: string;
  date: string;
};

export type RawStatus = {
  student_cicno: string;
  status: string;
};

/**
 * Computes fair round-robin turn/cycle rotation metrics for all students and classes.
 * 
 * Rules of Option 1 (Turn / Cycle System):
 * 1. An eligible student's turn priority is based on total past cleaning duties completed.
 * 2. Students with fewer past duties (e.g. 0 cleans) are strictly queued BEFORE students with more duties (e.g. 1 clean).
 * 3. Among students with equal duties, those who have not cleaned for the longest time (or never cleaned) come first.
 * 4. A cycle completes when every eligible student in the class has completed the minimum duties, advancing to Cycle N+1.
 * 5. Students absent today (leave/medical) or already assigned today are skipped for today's assignment but preserve their queue priority.
 */
export function computeClassRotations({
  students,
  allAssignments,
  allDates,
  currentDateId,
  currentAssignments = [],
  currentStatuses = []
}: {
  students: RawStudent[];
  allAssignments: RawAssignment[];
  allDates: RawDate[];
  currentDateId?: string;
  currentAssignments?: RawAssignment[];
  currentStatuses?: RawStatus[];
}): {
  studentDutyMap: Map<string, StudentDutyInfo>;
  classSummaries: Map<string, ClassRotationSummary>;
  getClassSummary: (className: string) => ClassRotationSummary | undefined;
  getNextInTurnStudents: (className: string, countNeeded: number) => StudentDutyInfo[];
} {
  // Map date_id -> date string (YYYY-MM-DD)
  const dateMap = new Map<string, string>();
  allDates.forEach(d => {
    dateMap.set(d.id, d.date);
  });

  // Track distinct past dates each student was assigned to (excluding currentDateId)
  const studentPastDates = new Map<string, Set<string>>();
  allAssignments.forEach(a => {
    if (!a.date_id) return;
    if (currentDateId && a.date_id === currentDateId) return; // Exclude current date from past history
    const dStr = dateMap.get(a.date_id);
    if (!studentPastDates.has(a.student_cicno)) {
      studentPastDates.set(a.student_cicno, new Set());
    }
    if (dStr) {
      studentPastDates.get(a.student_cicno)!.add(dStr);
    } else {
      studentPastDates.get(a.student_cicno)!.add(a.date_id);
    }
  });

  // Set of students assigned today
  const assignedTodaySet = new Set<string>();
  currentAssignments.forEach(a => {
    assignedTodaySet.add(a.student_cicno);
  });

  // Map of student today attendance status
  const todayStatusMap = new Map<string, 'present' | 'leave' | 'medical'>();
  currentStatuses.forEach(s => {
    const st = s.status === 'leave' || s.status === 'medical' ? s.status : 'present';
    todayStatusMap.set(s.student_cicno, st);
  });

  // Intermediate student calculation
  const studentDutyMap = new Map<string, StudentDutyInfo>();
  const studentsByClass = new Map<string, RawStudent[]>();

  students.forEach(s => {
    const pastDatesSet = studentPastDates.get(s.cicno) || new Set<string>();
    const historyCount = pastDatesSet.size;

    // Find the latest past cleaned date
    let lastCleanedDate: string | null = null;
    if (pastDatesSet.size > 0) {
      const sortedDates = Array.from(pastDatesSet).sort();
      lastCleanedDate = sortedDates[sortedDates.length - 1];
    }

    const info: StudentDutyInfo = {
      cicno: s.cicno,
      name: s.name.toUpperCase(),
      class: s.class,
      is_exceptional: !!s.is_exceptional,
      historyCount,
      lastCleanedDate,
      turnStatus: s.is_exceptional ? 'exempt' : 'due',
      turnOrder: 0,
      isAssignedToday: assignedTodaySet.has(s.cicno),
      todayStatus: todayStatusMap.get(s.cicno) || 'present'
    };

    studentDutyMap.set(s.cicno, info);

    if (!studentsByClass.has(s.class)) {
      studentsByClass.set(s.class, []);
    }
    studentsByClass.get(s.class)!.push(s);
  });

  // Compute rotation per class
  const classSummaries = new Map<string, ClassRotationSummary>();

  studentsByClass.forEach((classList, className) => {
    const eligibleList = classList
      .filter(s => !s.is_exceptional)
      .map(s => studentDutyMap.get(s.cicno)!);

    if (eligibleList.length === 0) {
      classSummaries.set(className, {
        className,
        totalStudents: classList.length,
        eligibleStudents: 0,
        currentCycle: 1,
        minDuties: 0,
        maxDuties: 0,
        pendingInCycle: 0,
        completedInCycle: 0,
        turnQueue: []
      });
      return;
    }

    const minDuties = Math.min(...eligibleList.map(s => s.historyCount));
    const maxDuties = Math.max(...eligibleList.map(s => s.historyCount));
    const currentCycle = minDuties + 1;

    // Strict fair turn queue sort:
    // 1. Lowest past duties first (e.g. 0 cleans before 1 clean)
    // 2. Oldest last-cleaned date first (never cleaned / null first, then earliest date)
    // 3. Ascending CIC number as tie-breaker
    const sortedQueue = [...eligibleList].sort((a, b) => {
      if (a.historyCount !== b.historyCount) {
        return a.historyCount - b.historyCount;
      }
      if (a.lastCleanedDate === null && b.lastCleanedDate !== null) return -1;
      if (a.lastCleanedDate !== null && b.lastCleanedDate === null) return 1;
      if (a.lastCleanedDate && b.lastCleanedDate && a.lastCleanedDate !== b.lastCleanedDate) {
        return a.lastCleanedDate.localeCompare(b.lastCleanedDate);
      }
      return a.cicno.localeCompare(b.cicno, undefined, { numeric: true });
    });

    let pendingInCycle = 0;
    let completedInCycle = 0;

    sortedQueue.forEach((s, idx) => {
      s.turnOrder = idx + 1;
      if (s.historyCount === minDuties) {
        s.turnStatus = 'due';
        pendingInCycle++;
      } else {
        s.turnStatus = 'completed';
        completedInCycle++;
      }
    });

    classSummaries.set(className, {
      className,
      totalStudents: classList.length,
      eligibleStudents: eligibleList.length,
      currentCycle,
      minDuties,
      maxDuties,
      pendingInCycle,
      completedInCycle,
      turnQueue: sortedQueue
    });
  });

  const getClassSummary = (className: string) => classSummaries.get(className);

  /**
   * Retrieves the next eligible students for duty based on fair turn order.
   * Only includes students who are:
   * - Not exceptional
   * - Present today (todayStatus === 'present')
   * - Not already assigned to another place today
   */
  const getNextInTurnStudents = (className: string, countNeeded: number): StudentDutyInfo[] => {
    const summary = classSummaries.get(className);
    if (!summary || countNeeded <= 0) return [];

    const availableTurnQueue = summary.turnQueue.filter(s => 
      !s.is_exceptional &&
      s.todayStatus === 'present' &&
      !s.isAssignedToday
    );

    return availableTurnQueue.slice(0, countNeeded);
  };

  return {
    studentDutyMap,
    classSummaries,
    getClassSummary,
    getNextInTurnStudents
  };
}
