'use client';

import { useState, useMemo } from 'react';
import {
  Sparkles,
  Save,
  AlertTriangle,
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Trash2,
  X,
  RefreshCw,
  ListChecks,
  Bot,
} from 'lucide-react';
import {
  DAY_NAMES,
  PG1_CLASSES,
  PG2_CLASSES,
  PERIOD_NUMBERS,
  getScheduleRowsForDay,
  getSubjectTargetClasses,
  getTeacherColor,
  isFlexibleComSubject,
  parseTeacherShort,
} from '@/lib/timetable/constants';
import { autoArrangeTimetableAsync } from '@/lib/timetable/solver';
import { validateTimetableGrid } from '@/lib/timetable/validator';
import { analyzeScheduleForAssistant } from '@/lib/timetable/assistant';
import {
  DayCode,
  Subject,
  TimetableConfig,
  TimetableGrid,
  TimetableRecord,
  Usthad,
} from '@/lib/timetable/types';
import { saveTimetable, upsertSubject, upsertUsthad } from '../actions';
import { useToast } from '@/components/ui/toast-provider';

type Props = {
  config: TimetableConfig;
  usthads: Usthad[];
  subjects: Subject[];
  timetables: TimetableRecord[];
  classes: string[];
  onTimetablesChange: (t: TimetableRecord[]) => void;
  onUsthadsChange: (u: Usthad[]) => void;
  onSubjectsChange: (s: Subject[]) => void;
};

function createEmptyGrid(daysOrder: DayCode[], allClasses: string[]): TimetableGrid {
  const g: TimetableGrid = {};
  for (const d of daysOrder) {
    for (const p of PERIOD_NUMBERS) {
      const sk = `${d}-${p}`;
      g[sk] = {};
      for (const c of allClasses) g[sk][c] = null;
    }
  }
  return g;
}

export default function CreationTab({
  config,
  usthads,
  subjects,
  timetables,
  classes,
  onTimetablesChange,
  onUsthadsChange,
  onSubjectsChange,
}: Props) {
  const toast = useToast();
  const showToast = (msg: string, type: 'success' | 'error') =>
    type === 'success' ? toast.success(msg) : toast.error(msg);
  const [sem, setSem] = useState<'SEM-1' | 'SEM-2'>('SEM-2');
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [fixingKey, setFixingKey] = useState<string | null>(null);

  const daysOrder = useMemo(
    () =>
      config.days_order?.length
        ? config.days_order
        : (['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'] as DayCode[]),
    [config.days_order]
  );

  const pg1Classes = useMemo(
    () =>
      classes.filter((c) => c.endsWith(' 1')).length > 0
        ? classes.filter((c) => c.endsWith(' 1'))
        : PG1_CLASSES,
    [classes]
  );
  const pg2Classes = useMemo(
    () =>
      classes.filter((c) => c.endsWith(' 2')).length > 0
        ? classes.filter((c) => c.endsWith(' 2'))
        : PG2_CLASSES,
    [classes]
  );
  const orderedClasses = useMemo(
    () => [...pg1Classes, ...pg2Classes],
    [pg1Classes, pg2Classes]
  );

  const [gridsBySem, setGridsBySem] = useState<
    Record<'SEM-1' | 'SEM-2', TimetableGrid>
  >(() => {
    const sem1 = timetables.find((t) => t.sem === 'SEM-1' && t.is_active);
    const sem2 = timetables.find((t) => t.sem === 'SEM-2' && t.is_active);
    return {
      'SEM-1': sem1?.grid || createEmptyGrid(daysOrder, orderedClasses),
      'SEM-2': sem2?.grid || createEmptyGrid(daysOrder, orderedClasses),
    };
  });

  const [dayIndex, setDayIndex] = useState(0);
  const [confirmAutoOpen, setConfirmAutoOpen] = useState(false);
  const [optionCounter, setOptionCounter] = useState(0);
  const [unplacedInfo, setUnplacedInfo] = useState<
    { code: string; short: string; classes: string }[]
  >([]);
  const [saving, setSaving] = useState(false);
  const [arranging, setArranging] = useState(false);
  const [arrangeProgress, setArrangeProgress] = useState<{
    attempt: number;
    total: number;
    unplaced: number;
    errors: number;
    warnings: number;
  } | null>(null);
  const [showCoverage, setShowCoverage] = useState(false);

  // Cell editor state
  const [editingCell, setEditingCell] = useState<{
    slotKey: string;
    className: string;
    subjectCode: string;
    teacherCode: string;
  } | null>(null);

  // Drag-and-drop state
  const [dragSource, setDragSource] = useState<{
    slotKey: string;
    className: string;
  } | null>(null);
  const [dragOverTarget, setDragOverTarget] = useState<{
    slotKey: string;
    className: string;
  } | null>(null);

  const currentGrid = gridsBySem[sem];
  const currentDay = daysOrder[dayIndex] || daysOrder[0];

  const subjectByCode = useMemo(
    () => new Map(subjects.map((s) => [s.code, s])),
    [subjects]
  );

  const validation = useMemo(
    () =>
      validateTimetableGrid(
        currentGrid,
        subjects,
        usthads,
        daysOrder,
        sem,
        orderedClasses
      ),
    [currentGrid, subjects, usthads, daysOrder, sem, orderedClasses]
  );

  const runAutoArrange = async () => {
    setConfirmAutoOpen(false);
    const nextOption = optionCounter + 1;
    setOptionCounter(nextOption);
    setArranging(true);
    setArrangeProgress({
      attempt: 0,
      total: 15,
      unplaced: 0,
      errors: 0,
      warnings: 0,
    });

    try {
      const res = await autoArrangeTimetableAsync({
        subjects,
        usthads,
        daysOrder,
        sem,
        allClasses: orderedClasses,
        seed: Date.now() + nextOption * 1337,
        attempts: 15,
        onProgress: (attempt, total, best) => {
          setArrangeProgress({
            attempt,
            total,
            unplaced: best.unplacedCount,
            errors: best.validation.errorCount,
            warnings: best.validation.warningCount,
          });
        },
      });

      setGridsBySem((prev) => ({ ...prev, [sem]: res.grid }));
      setUnplacedInfo(res.unplacedSubjects);

      if (res.unplacedCount === 0 && res.validation.errorCount === 0) {
        if (res.validation.warningCount === 0) {
          showToast(
            `Option #${nextOption} arranged cleanly with 0 warnings!`,
            'success'
          );
        } else {
          showToast(
            `Option #${nextOption} filled 100% with 0 clashes (${res.validation.warningCount} availability/soft warnings).`,
            'success'
          );
        }
      } else {
        showToast(
          `Option #${nextOption} generated: ${res.unplacedCount} unplaced, ${res.validation.errorCount} errors.`,
          'error'
        );
      }
    } finally {
      setArranging(false);
      setArrangeProgress(null);
    }
  };

  const handleSaveTimetable = async () => {
    setSaving(true);
    const existing = timetables.find((t) => t.sem === sem && t.is_active);
    const res = await saveTimetable({
      id: existing?.id,
      sem,
      name: `${sem} Active Timetable`,
      grid: currentGrid,
    });
    setSaving(false);

    if (res.success && res.data) {
      const updated = timetables.some((t) => t.id === res.data!.id)
        ? timetables.map((t) => (t.id === res.data!.id ? res.data! : t))
        : [res.data, ...timetables];
      onTimetablesChange(updated);
      showToast(`${sem} Time Table saved and published!`, 'success');
    } else {
      showToast(res.error || 'Failed to save Time Table', 'error');
    }
  };

  // Subjects eligible for a given class in current sem
  const getClassSubjects = (className: string) => {
    return subjects.filter((s) => {
      if (s.sem !== sem || s.status !== 'active') return false;
      const targets = getSubjectTargetClasses(s, orderedClasses);
      return targets.includes(className);
    });
  };

  const openCellEditor = (slotKey: string, className: string) => {
    const cell = currentGrid[slotKey]?.[className];
    setEditingCell({
      slotKey,
      className,
      subjectCode: cell?.subjectCode || '',
      teacherCode: cell?.teacherCode || '',
    });
  };

  const handleSubjectPick = (subjectCode: string) => {
    if (!editingCell) return;
    if (!subjectCode) {
      setEditingCell({ ...editingCell, subjectCode: '', teacherCode: '' });
      return;
    }
    const subj = subjectByCode.get(subjectCode);
    const allocs = subj
      ? parseTeacherShort(subj.teacher_short, subj.period_week)
      : [];
    const defaultTeacher = allocs[0]?.code || '';
    setEditingCell({
      ...editingCell,
      subjectCode,
      teacherCode: defaultTeacher,
    });
  };

  const applyCellEdit = () => {
    if (!editingCell) return;
    const { slotKey, className, subjectCode, teacherCode } = editingCell;
    const nextGrid: TimetableGrid = {
      ...currentGrid,
      [slotKey]: {
        ...(currentGrid[slotKey] || {}),
        [className]: subjectCode
          ? { subjectCode, teacherCode }
          : null,
      },
    };
    setGridsBySem((prev) => ({ ...prev, [sem]: nextGrid }));
    setEditingCell(null);
  };

  const handleDropCell = (targetSlotKey: string, targetClass: string) => {
    if (!dragSource) return;
    const { slotKey: srcSlotKey, className: srcClass } = dragSource;
    setDragSource(null);
    setDragOverTarget(null);

    if (srcSlotKey === targetSlotKey && srcClass === targetClass) return;

    const srcCell = currentGrid[srcSlotKey]?.[srcClass] || null;
    const tgtCell = currentGrid[targetSlotKey]?.[targetClass] || null;

    if (!srcCell && !tgtCell) return;

    const srcSubj = srcCell ? subjectByCode.get(srcCell.subjectCode) : null;
    const tgtSubj = tgtCell ? subjectByCode.get(tgtCell.subjectCode) : null;

    // Rule check: class compatibility when dragging across columns
    if (srcClass !== targetClass) {
      if (srcSubj) {
        const srcTargets = getSubjectTargetClasses(srcSubj, orderedClasses);
        if (!srcTargets.includes(targetClass)) {
          showToast(
            `Cannot move ${srcSubj.code} to ${targetClass} — it belongs to ${srcSubj.classes}.`,
            'error'
          );
          return;
        }
      }
      if (tgtSubj) {
        const tgtTargets = getSubjectTargetClasses(tgtSubj, orderedClasses);
        if (!tgtTargets.includes(srcClass)) {
          showToast(
            `Cannot swap ${tgtSubj.code} into ${srcClass} — it belongs to ${tgtSubj.classes}.`,
            'error'
          );
          return;
        }
      }
    }

    const nextGrid: TimetableGrid = {
      ...currentGrid,
      [srcSlotKey]: { ...(currentGrid[srcSlotKey] || {}) },
      [targetSlotKey]: { ...(currentGrid[targetSlotKey] || {}) },
    };

    // Synchronized COM / multi-class group swap
    const srcTargets =
      srcSubj && !isFlexibleComSubject(srcSubj)
        ? getSubjectTargetClasses(srcSubj, orderedClasses)
        : [srcClass];

    if (srcTargets.length > 1 && srcSlotKey !== targetSlotKey) {
      for (const cls of srcTargets) {
        const sVal = nextGrid[srcSlotKey][cls] || null;
        const tVal = nextGrid[targetSlotKey][cls] || null;
        nextGrid[targetSlotKey][cls] = sVal;
        nextGrid[srcSlotKey][cls] = tVal;
      }
      showToast(
        `Swapped ${srcSubj?.code} (${srcTargets.join(', ')}) between ${srcSlotKey} and ${targetSlotKey}.`,
        'success'
      );
    } else {
      nextGrid[targetSlotKey][targetClass] = srcCell;
      nextGrid[srcSlotKey][srcClass] = tgtCell;
      showToast(
        `Swapped ${srcClass} (${srcSlotKey}) ↔ ${targetClass} (${targetSlotKey}).`,
        'success'
      );
    }

    setGridsBySem((prev) => ({ ...prev, [sem]: nextGrid }));
  };

  const teacherOptions = useMemo(() => {
    const list = usthads.map((u) => ({ code: u.code, name: u.name }));
    if (!list.some((x) => x.code === 'UNQ')) {
      list.push({ code: 'UNQ', name: 'UNQ (Special / Risala)' });
    }
    return list;
  }, [usthads]);

  return (
    <div className="space-y-4">
      {/* Top Action Bar */}
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-3 bg-card border border-border rounded-lg p-3.5 shadow-xs">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 bg-muted p-1 rounded-md">
            {(['SEM-1', 'SEM-2'] as const).map((s) => (
              <button
                key={s}
                onClick={() => {
                  setSem(s);
                  setUnplacedInfo([]);
                }}
                className={`px-3 py-1.5 rounded text-xs font-semibold transition-colors ${
                  sem === s
                    ? 'bg-primary text-primary-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {s}
              </button>
            ))}
          </div>

          {optionCounter > 0 && (
            <span className="text-xs px-2.5 py-1 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 font-semibold">
              Generated Option #{optionCounter}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setShowCoverage((v) => !v)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-border bg-background hover:bg-accent text-xs font-semibold"
          >
            <ListChecks className="w-4 h-4" />
            Subject Counts
          </button>
          <button
            onClick={() => setAssistantOpen(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-sky-500/40 bg-sky-500/10 hover:bg-sky-500/20 text-sky-700 dark:text-sky-300 text-xs font-semibold"
          >
            <Bot className="w-4 h-4" />
            Smart Assistant
          </button>
          <button
            onClick={() => setConfirmAutoOpen(true)}
            disabled={arranging}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-amber-500/15 hover:bg-amber-500/25 text-amber-800 dark:text-amber-200 border border-amber-500/40 text-xs font-bold transition-colors disabled:opacity-50"
          >
            {arranging ? (
              <RefreshCw className="w-4 h-4 animate-spin" />
            ) : optionCounter > 0 ? (
              <RefreshCw className="w-4 h-4" />
            ) : (
              <Sparkles className="w-4 h-4" />
            )}
            {arranging
              ? `Arranging (${arrangeProgress?.attempt || 0}/${arrangeProgress?.total || 6})...`
              : optionCounter > 0
                ? 'Auto Arrange (Another Option)'
                : 'Auto Arrange Time Table'}
          </button>
          <button
            onClick={handleSaveTimetable}
            disabled={saving}
            className="flex items-center gap-1.5 px-4 py-1.5 rounded-md bg-primary hover:brightness-95 text-primary-foreground text-xs font-semibold shadow-xs disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Saving...' : `Save ${sem} Time Table`}
          </button>
        </div>
      </div>

      {/* Optimization Progress Banner */}
      {arranging && arrangeProgress && (
        <div className="bg-amber-500/10 border border-amber-500/30 rounded-lg p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 font-semibold text-amber-800 dark:text-amber-200">
            <RefreshCw className="w-4 h-4 animate-spin" />
            <span>
              Searching optimal schedule (Pass {arrangeProgress.attempt} of{' '}
              {arrangeProgress.total})...
            </span>
          </div>
          {arrangeProgress.attempt > 0 && (
            <span className="text-muted-foreground font-medium">
              Best so far: {arrangeProgress.unplaced} unplaced •{' '}
              {arrangeProgress.errors} errors • {arrangeProgress.warnings}{' '}
              warnings
            </span>
          )}
        </div>
      )}

      {/* Validation Summary Banner */}
      <div className="bg-card border border-border rounded-lg p-3.5 shadow-xs space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-3 text-xs font-semibold">
            {validation.errorCount === 0 && validation.warningCount === 0 ? (
              <span className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="w-4 h-4" /> All checks passed — zero
                clashes or rule violations!
              </span>
            ) : (
              <>
                <span
                  className={`flex items-center gap-1 ${
                    validation.errorCount > 0
                      ? 'text-destructive'
                      : 'text-muted-foreground'
                  }`}
                >
                  <AlertCircle className="w-4 h-4" /> {validation.errorCount}{' '}
                  Errors (Clashes / Common Mismatch)
                </span>
                <span
                  className={`flex items-center gap-1 ${
                    validation.warningCount > 0
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-muted-foreground'
                  }`}
                >
                  <AlertTriangle className="w-4 h-4" />{' '}
                  {validation.warningCount} Warnings (Consecutive / P8 Book /
                  Availability)
                </span>
              </>
            )}
          </div>
          <span className="text-[11px] text-muted-foreground">
            Click any cell below to manually assign or edit Subject &amp; Usthad
          </span>
        </div>

        {(validation.issues.length > 0 || unplacedInfo.length > 0) && (
          <div className="max-h-36 overflow-y-auto space-y-1 pt-1 border-t border-border text-xs">
            {unplacedInfo.length > 0 && (
              <div className="text-destructive font-semibold">
                Unplaced periods ({unplacedInfo.length}):{' '}
                {unplacedInfo
                  .map((u) => `${u.code} (${u.classes})`)
                  .join(', ')}
              </div>
            )}
            {validation.issues.map((issue, idx) => (
              <div
                key={idx}
                className={`flex items-start gap-1.5 ${
                  issue.severity === 'error'
                    ? 'text-destructive font-medium'
                    : 'text-amber-700 dark:text-amber-300'
                }`}
              >
                <span className="mt-0.5">•</span>
                <span>{issue.message}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Subject Weekly Coverage Drawer */}
      {showCoverage && (
        <div className="bg-card border border-border rounded-lg p-3.5 shadow-xs space-y-2">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Active {sem} Subject Weekly Coverage
            </h4>
            <button
              onClick={() => setShowCoverage(false)}
              className="text-xs text-muted-foreground hover:text-foreground"
            >
              Close
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2 max-h-56 overflow-y-auto text-[11px]">
            {validation.subjectCounts.map(({ subject, scheduled, required }) => {
              const ok = scheduled === required;
              return (
                <div
                  key={subject.id}
                  className={`p-2 rounded border ${
                    ok
                      ? 'bg-emerald-500/10 border-emerald-500/30'
                      : 'bg-rose-500/10 border-rose-500/30'
                  }`}
                >
                  <div className="flex justify-between font-bold">
                    <span>{subject.code}</span>
                    <span>
                      {scheduled}/{required}
                    </span>
                  </div>
                  <div dir="rtl" className="font-tajawal truncate">
                    {subject.short}
                  </div>
                  <div className="text-[10px] text-muted-foreground truncate">
                    {subject.classes} ({subject.year})
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Day Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-card border border-border rounded-lg p-2.5 shadow-xs">
        <div className="flex items-center gap-1.5">
          <button
            onClick={() =>
              setDayIndex(
                (prev) => (prev - 1 + daysOrder.length) % daysOrder.length
              )
            }
            className="p-1.5 rounded border border-border hover:bg-accent"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          {daysOrder.map((d, idx) => (
            <button
              key={d}
              onClick={() => setDayIndex(idx)}
              className={`px-3 py-1 rounded text-xs font-semibold border transition-colors ${
                idx === dayIndex
                  ? 'bg-primary text-primary-foreground border-primary'
                  : 'bg-background text-muted-foreground border-border hover:text-foreground'
              }`}
            >
              {DAY_NAMES[d]} ({d})
            </button>
          ))}
          <button
            onClick={() =>
              setDayIndex((prev) => (prev + 1) % daysOrder.length)
            }
            className="p-1.5 rounded border border-border hover:bg-accent"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Interactive Timetable Creation Grid */}
      <div className="bg-card border border-border rounded-lg shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="bg-muted/40">
                <th
                  rowSpan={2}
                  className="border border-border px-2 py-2 text-center font-semibold text-muted-foreground w-24"
                >
                  Time
                </th>
                <th
                  rowSpan={2}
                  className="border border-border px-2 py-2 text-center font-semibold text-muted-foreground w-20"
                >
                  Period
                </th>
                <th
                  colSpan={pg1Classes.length}
                  className="border border-border px-2 py-1 text-center font-bold text-amber-700 dark:text-amber-300 bg-amber-500/10"
                >
                  PG-1 (First Year)
                </th>
                <th
                  colSpan={pg2Classes.length}
                  className="border border-border px-2 py-1 text-center font-bold text-sky-700 dark:text-sky-300 bg-sky-500/10"
                >
                  PG-2 (Second Year)
                </th>
              </tr>
              <tr className="bg-muted/30">
                {orderedClasses.map((cls) => (
                  <th
                    key={cls}
                    className="border border-border px-1.5 py-1.5 text-center font-bold whitespace-nowrap min-w-[80px]"
                  >
                    {cls}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {getScheduleRowsForDay(currentDay).map((row, rIdx) => {
                if (row.kind === 'break') {
                  return (
                    <tr
                      key={`break-${rIdx}`}
                      className="bg-amber-50/70 dark:bg-amber-950/20"
                    >
                      <td className="border border-border px-2 py-1.5 text-center font-mono text-[11px] text-muted-foreground">
                        {row.time}
                      </td>
                      <td
                        colSpan={orderedClasses.length + 1}
                        className="border border-border px-3 py-1.5 text-center font-semibold tracking-wide text-amber-800 dark:text-amber-300 uppercase text-[11px]"
                      >
                        {row.label}
                      </td>
                    </tr>
                  );
                }

                const slotKey = `${currentDay}-${row.period}`;
                const slotRow = currentGrid[slotKey] || {};

                return (
                  <tr key={slotKey}>
                    <td className="border border-border px-2 py-2 text-center font-mono text-[11px] text-muted-foreground whitespace-nowrap">
                      {row.time}
                    </td>
                    <td className="border border-border px-2 py-2 text-center font-bold bg-muted/20 whitespace-nowrap">
                      {slotKey}
                    </td>
                    {orderedClasses.map((cls) => {
                      const cell = slotRow[cls];
                      const issues =
                        validation.cellIssues[slotKey]?.[cls] || [];
                      const hasError = issues.some(
                        (i) => i.severity === 'error'
                      );
                      const hasWarn =
                        !hasError &&
                        issues.some((i) => i.severity === 'warning');

                      const subj = cell?.subjectCode
                        ? subjectByCode.get(cell.subjectCode)
                        : null;
                      const color = cell?.teacherCode
                        ? getTeacherColor(cell.teacherCode)
                        : null;

                      const isDraggingThis =
                        dragSource?.slotKey === slotKey &&
                        dragSource?.className === cls;
                      const isDragOverThis =
                        dragOverTarget?.slotKey === slotKey &&
                        dragOverTarget?.className === cls;

                      return (
                        <td
                          key={cls}
                          draggable={Boolean(cell?.subjectCode)}
                          onDragStart={() =>
                            setDragSource({ slotKey, className: cls })
                          }
                          onDragOver={(e) => {
                            e.preventDefault();
                            if (
                              dragOverTarget?.slotKey !== slotKey ||
                              dragOverTarget?.className !== cls
                            ) {
                              setDragOverTarget({ slotKey, className: cls });
                            }
                          }}
                          onDragLeave={() => {
                            if (
                              dragOverTarget?.slotKey === slotKey &&
                              dragOverTarget?.className === cls
                            ) {
                              setDragOverTarget(null);
                            }
                          }}
                          onDrop={(e) => {
                            e.preventDefault();
                            handleDropCell(slotKey, cls);
                          }}
                          onDragEnd={() => {
                            setDragSource(null);
                            setDragOverTarget(null);
                          }}
                          onClick={() => openCellEditor(slotKey, cls)}
                          title={
                            issues.length > 0
                              ? issues.map((i) => i.message).join('\n')
                              : 'Click to edit or drag to swap'
                          }
                          className={`border border-border px-1.5 py-1.5 text-center cursor-pointer transition-all hover:brightness-95 relative select-none ${
                            color ? color.bg : 'bg-background hover:bg-muted/40'
                          } ${isDraggingThis ? 'opacity-40' : ''} ${
                            isDragOverThis
                              ? 'ring-2 ring-inset ring-primary bg-primary/15'
                              : hasError
                                ? 'ring-2 ring-inset ring-destructive'
                                : hasWarn
                                  ? 'ring-2 ring-inset ring-amber-500'
                                  : ''
                          }`}
                        >
                          {cell && cell.subjectCode ? (
                            <>
                              <div
                                className={`font-bold text-[11px] leading-tight ${
                                  color?.text || 'text-foreground'
                                }`}
                              >
                                {cell.teacherCode || '—'}
                              </div>
                              <div
                                dir="rtl"
                                className="font-tajawal text-[13px] font-medium text-foreground leading-snug mt-0.5"
                              >
                                {subj?.short || cell.subjectCode}
                              </div>
                            </>
                          ) : (
                            <span className="text-muted-foreground/40 text-xs">
                              +
                            </span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Auto-Arrange Confirmation Modal */}
      {confirmAutoOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setConfirmAutoOpen(false)}
        >
          <div
            className="bg-card text-card-foreground border border-border rounded-xl shadow-xl max-w-md w-full p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2.5">
              <Sparkles className="w-5 h-5 text-primary" />
              <h3 className="font-bold text-base">
                Auto Arrange {sem} Time Table?
              </h3>
            </div>
            <p className="text-sm text-muted-foreground">
              Are you sure you want to auto-arrange the {sem} Time Table using
              the Usthad availability, max/day limits, Period 8 paper-only rule,
              and no-consecutive-Usthad rules? This will replace the current
              unsaved grid for {sem}.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setConfirmAutoOpen(false)}
                className="px-3.5 py-1.5 rounded-md border border-border text-xs font-semibold hover:bg-muted"
              >
                Cancel
              </button>
              <button
                onClick={runAutoArrange}
                className="px-4 py-1.5 rounded-md bg-primary text-primary-foreground text-xs font-semibold hover:brightness-95"
              >
                OK, Auto Arrange
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Manual Cell Editor Modal */}
      {editingCell && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setEditingCell(null)}
        >
          <div
            className="bg-card text-card-foreground border border-border rounded-xl shadow-xl max-w-md w-full p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h3 className="font-bold text-base">
                Edit {editingCell.className} • {editingCell.slotKey}
              </h3>
              <button
                onClick={() => setEditingCell(null)}
                className="p-1 rounded hover:bg-muted"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">
                  Subject (filtered for {editingCell.className} • {sem})
                </label>
                <select
                  value={editingCell.subjectCode}
                  onChange={(e) => handleSubjectPick(e.target.value)}
                  className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm"
                >
                  <option value="">-- Empty / Clear Cell --</option>
                  {getClassSubjects(editingCell.className).map((s) => (
                    <option key={s.id} value={s.code}>
                      {s.code} — {s.short} ({s.name}) [{s.type}]
                      {s.classes === 'COM' ? ' [COM]' : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold mb-1">
                  Usthad Short Code
                </label>
                <select
                  value={editingCell.teacherCode}
                  onChange={(e) =>
                    setEditingCell({
                      ...editingCell,
                      teacherCode: e.target.value,
                    })
                  }
                  disabled={!editingCell.subjectCode}
                  className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm disabled:opacity-50"
                >
                  <option value="">-- Blank --</option>
                  {teacherOptions.map((t) => (
                    <option key={t.code} value={t.code}>
                      {t.code} — {t.name}
                    </option>
                  ))}
                </select>
              </div>

              {(
                validation.cellIssues[editingCell.slotKey]?.[
                  editingCell.className
                ] || []
              ).length > 0 && (
                <div className="p-2.5 rounded bg-rose-500/10 border border-rose-500/30 space-y-1 text-destructive">
                  {validation.cellIssues[editingCell.slotKey][
                    editingCell.className
                  ].map((iss, i) => (
                    <div key={i}>• {iss.message}</div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex justify-between items-center pt-2 border-t border-border">
              <button
                onClick={() => {
                  setEditingCell({
                    ...editingCell,
                    subjectCode: '',
                    teacherCode: '',
                  });
                }}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded text-xs text-destructive hover:bg-destructive/10 font-semibold"
              >
                <Trash2 className="w-3.5 h-3.5" /> Clear
              </button>
              <div className="flex gap-2">
                <button
                  onClick={() => setEditingCell(null)}
                  className="px-3.5 py-1.5 rounded-md border border-border text-xs font-semibold hover:bg-muted"
                >
                  Cancel
                </button>
                <button
                  onClick={applyCellEdit}
                  className="px-4 py-1.5 rounded-md bg-primary text-primary-foreground text-xs font-semibold hover:brightness-95"
                >
                  Apply
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Smart Schedule Assistant Modal */}
      {assistantOpen && (() => {
        const report = analyzeScheduleForAssistant(
          currentGrid,
          validation.issues,
          subjects,
          usthads,
          daysOrder,
          sem,
          orderedClasses
        );

        const handleApproveUsthadSlot = async (
          usthadCode: string,
          slotKey: string
        ) => {
          const u = usthads.find((x) => x.code === usthadCode);
          if (!u) return;
          const k = `${slotKey}::${usthadCode}`;
          setFixingKey(k);
          const updatedAvail = { ...u.availability, [slotKey]: true };
          const res = await upsertUsthad({
            id: u.id,
            code: u.code,
            name: u.name,
            max_per_day: u.max_per_day,
            availability: updatedAvail,
          });
          setFixingKey(null);
          if (res.success && res.data) {
            onUsthadsChange(
              usthads.map((x) => (x.id === res.data!.id ? res.data! : x))
            );
            showToast(
              `Marked ${usthadCode} as YES for ${slotKey}`,
              'success'
            );
          } else {
            showToast(res.error || 'Failed to update Usthad', 'error');
          }
        };

        const handleSwapConsecutiveFix = (
          className: string,
          slotA: string,
          slotB: string
        ) => {
          const cellA = currentGrid[slotA]?.[className] || null;
          const cellB = currentGrid[slotB]?.[className] || null;
          const nextGrid: TimetableGrid = {
            ...currentGrid,
            [slotA]: { ...(currentGrid[slotA] || {}), [className]: cellB },
            [slotB]: { ...(currentGrid[slotB] || {}), [className]: cellA },
          };
          setGridsBySem((prev) => ({ ...prev, [sem]: nextGrid }));
          showToast(
            `Swapped ${className} (${slotA} ↔ ${slotB}) to fix consecutive period.`,
            'success'
          );
        };

        const handleLowerSubjectPeriods = async (
          subjectId: string,
          newPeriodWeek: number
        ) => {
          const s = subjects.find((x) => x.id === subjectId);
          if (!s) return;
          const k = `subj::${subjectId}`;
          setFixingKey(k);
          const res = await upsertSubject({
            id: s.id,
            code: s.code,
            name: s.name,
            short: s.short,
            classes: s.classes,
            year: s.year,
            sem: s.sem,
            period_week: newPeriodWeek,
            teacher_short: s.teacher_short,
            type: s.type,
            status: s.status,
          });
          setFixingKey(null);
          if (res.success && res.data) {
            onSubjectsChange(
              subjects.map((x) => (x.id === res.data!.id ? res.data! : x))
            );
            showToast(
              `Updated ${s.code} to ${newPeriodWeek} periods/week.`,
              'success'
            );
          } else {
            showToast(res.error || 'Failed to update subject', 'error');
          }
        };

        return (
          <div
            className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={() => setAssistantOpen(false)}
          >
            <div
              className="bg-card text-card-foreground border border-border rounded-xl shadow-xl max-w-2xl w-full max-h-[88vh] flex flex-col"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between px-5 py-3.5 border-b border-border">
                <div className="flex items-center gap-2">
                  <Bot className="w-5 h-5 text-sky-600 dark:text-sky-400" />
                  <h3 className="font-bold text-base">
                    Smart Schedule Assistant ({sem})
                  </h3>
                </div>
                <button
                  onClick={() => setAssistantOpen(false)}
                  className="p-1 rounded hover:bg-muted"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 overflow-y-auto space-y-4 text-xs">
                <div className="p-3 rounded-lg bg-sky-500/10 border border-sky-500/30 text-foreground leading-relaxed">
                  {report.summary}
                </div>

                {report.subjectReductionFixes.length > 0 && (
                  <div className="space-y-1.5">
                    <h4 className="font-bold uppercase tracking-wider text-muted-foreground">
                      Subject Period Adjustments (Lower P/Wk to Fix Unplaced)
                    </h4>
                    <div className="space-y-1.5 max-h-48 overflow-y-auto">
                      {report.subjectReductionFixes.map((fix) => {
                        const k = `subj::${fix.subjectId}`;
                        return (
                          <div
                            key={k}
                            className="flex items-center justify-between gap-2 p-2.5 rounded border border-rose-500/30 bg-rose-500/5"
                          >
                            <div>
                              <span className="font-mono font-bold text-primary">
                                {fix.code}
                              </span>{' '}
                              <span dir="rtl" className="font-tajawal font-bold">
                                ({fix.short})
                              </span>{' '}
                              <span className="text-muted-foreground">
                                • {fix.classes} • Missing {fix.missingCount}{' '}
                                period(s) ({fix.currentPeriodWeek} →{' '}
                                {fix.suggestedPeriodWeek}/wk)
                              </span>
                            </div>
                            <button
                              onClick={() =>
                                handleLowerSubjectPeriods(
                                  fix.subjectId,
                                  fix.suggestedPeriodWeek
                                )
                              }
                              disabled={fixingKey === k}
                              className="px-2.5 py-1 rounded bg-primary text-primary-foreground font-semibold whitespace-nowrap disabled:opacity-50"
                            >
                              {fixingKey === k
                                ? 'Saving...'
                                : `Lower to ${fix.suggestedPeriodWeek}/wk`}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {report.scarceSlots.length > 0 && (
                  <div className="space-y-1.5">
                    <h4 className="font-bold uppercase tracking-wider text-muted-foreground">
                      Scarce Time Slots (&lt; 6 Usthads Available)
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {report.scarceSlots.map((s) => (
                        <div
                          key={s.slotKey}
                          className="p-2.5 rounded border border-border bg-muted/30"
                        >
                          <div className="flex justify-between font-bold">
                            <span>{s.slotKey}</span>
                            <span className="text-amber-600 dark:text-amber-400">
                              {s.availableCount} avail / {s.neededClassesCount} classes
                            </span>
                          </div>
                          <div className="text-[11px] text-muted-foreground mt-0.5">
                            Available: {s.availableUsthads.join(', ') || 'None'}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {report.unavailableFixes.length > 0 && (
                  <div className="space-y-1.5">
                    <h4 className="font-bold uppercase tracking-wider text-muted-foreground">
                      1-Click Usthad Availability Approvals
                    </h4>
                    <div className="space-y-1.5 max-h-56 overflow-y-auto">
                      {report.unavailableFixes.map((fix) => {
                        const k = `${fix.slotKey}::${fix.usthadCode}`;
                        return (
                          <div
                            key={k}
                            className="flex items-center justify-between gap-2 p-2.5 rounded border border-border bg-background"
                          >
                            <div>
                              <span className="font-bold text-primary">
                                {fix.usthadCode}
                              </span>{' '}
                              <span className="text-muted-foreground">
                                at {fix.slotKey} for {fix.classes.join(', ')}
                              </span>
                            </div>
                            <button
                              onClick={() =>
                                handleApproveUsthadSlot(
                                  fix.usthadCode,
                                  fix.slotKey
                                )
                              }
                              disabled={fixingKey === k}
                              className="px-2.5 py-1 rounded bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 font-semibold whitespace-nowrap disabled:opacity-50"
                            >
                              {fixingKey === k ? 'Saving...' : 'Mark YES'}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {report.emptySlotSolutions.length > 0 && (
                  <div className="space-y-1.5">
                    <h4 className="font-bold uppercase tracking-wider text-muted-foreground">
                      Empty Period Solutions
                    </h4>
                    <div className="space-y-2 max-h-52 overflow-y-auto">
                      {report.emptySlotSolutions.map((sol) => (
                        <div
                          key={`${sol.slotKey}::${sol.className}`}
                          className="p-2.5 rounded border border-amber-500/30 bg-amber-500/5 space-y-1.5"
                        >
                          <div className="font-bold text-foreground">
                            {sol.className} • {sol.slotKey}
                          </div>
                          <div className="text-[11px] text-muted-foreground">
                            {sol.reason}
                          </div>
                          {sol.candidateUsthads.length > 0 && (
                            <div className="flex flex-wrap gap-1.5 pt-0.5">
                              {sol.candidateUsthads.map((cand) => {
                                const k = `${sol.slotKey}::${cand.code}`;
                                return (
                                  <button
                                    key={cand.code}
                                    onClick={() =>
                                      handleApproveUsthadSlot(
                                        cand.code,
                                        sol.slotKey
                                      )
                                    }
                                    disabled={fixingKey === k}
                                    className="px-2 py-1 rounded bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 font-semibold text-[11px]"
                                  >
                                    {fixingKey === k
                                      ? 'Saving...'
                                      : `Mark ${cand.code} YES (${cand.subjectShort})`}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {report.consecutiveSolutions.length > 0 && (
                  <div className="space-y-1.5">
                    <h4 className="font-bold uppercase tracking-wider text-muted-foreground">
                      Consecutive Usthad Solutions
                    </h4>
                    <div className="space-y-1.5 max-h-56 overflow-y-auto">
                      {report.consecutiveSolutions.map((sol, idx) => (
                        <div
                          key={`${sol.slotKey}::${sol.className}::${idx}`}
                          className="flex items-center justify-between gap-2 p-2.5 rounded border border-border bg-background"
                        >
                          <div className="space-y-0.5">
                            <div className="font-bold text-foreground">
                              {sol.className} • {sol.slotKey} (Usthad{' '}
                              {sol.usthadCode})
                            </div>
                            <div className="text-[11px] text-muted-foreground">
                              {sol.reason}
                            </div>
                          </div>
                          {sol.swapTargetSlotKey && (
                            <button
                              onClick={() =>
                                handleSwapConsecutiveFix(
                                  sol.className,
                                  sol.slotKey,
                                  sol.swapTargetSlotKey!
                                )
                              }
                              className="px-2.5 py-1 rounded bg-sky-500/15 hover:bg-sky-500/25 text-sky-700 dark:text-sky-300 font-semibold whitespace-nowrap"
                            >
                              Swap with {sol.swapTargetSlotKey}
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {(report.period8BookCount > 0 ||
                  report.maxExceededCount > 0) && (
                  <div className="p-3 rounded border border-border bg-muted/30 space-y-1">
                    <div className="font-bold">Other Soft Warnings</div>
                    <div>
                      • Period 8 Book: {report.period8BookCount} | Max/Day
                      Exceeded: {report.maxExceededCount}
                    </div>
                  </div>
                )}
              </div>

              <div className="flex justify-end px-5 py-3 border-t border-border bg-muted/30">
                <button
                  onClick={() => setAssistantOpen(false)}
                  className="px-4 py-1.5 rounded-md bg-primary text-primary-foreground text-xs font-semibold"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
