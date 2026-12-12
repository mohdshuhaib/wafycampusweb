'use client';

import { useState, useMemo } from 'react';
import Link from 'next/link';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  BookOpen,
  Users,
  CalendarCheck,
  Brush,
  Coffee,
} from 'lucide-react';
import {
  DAY_NAMES,
  getScheduleRowsForDay,
  getTeacherColor,
} from '@/lib/timetable/constants';
import {
  DayCode,
  Subject,
  TimetableConfig,
  TimetableRecord,
  Usthad,
} from '@/lib/timetable/types';

type Props = {
  className: string;
  todayDayCode: DayCode;
  config: TimetableConfig;
  timetables: TimetableRecord[];
  subjects: Subject[];
  usthads: Usthad[];
};

export default function ClassLeaderDashboardClient({
  className,
  todayDayCode,
  config,
  timetables,
  subjects,
  usthads,
}: Props) {
  const daysOrder = useMemo(
    () =>
      config.days_order?.length
        ? config.days_order
        : (['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'] as DayCode[]),
    [config.days_order]
  );

  // Default to SEM-2 if active, else SEM-1
  const [sem, setSem] = useState<'SEM-1' | 'SEM-2'>(() =>
    timetables.some((t) => t.sem === 'SEM-2' && t.is_active)
      ? 'SEM-2'
      : 'SEM-1'
  );

  // Default to today's day if it's a working day, otherwise first working day
  const initialDayIdx = useMemo(() => {
    const idx = daysOrder.indexOf(todayDayCode);
    return idx >= 0 ? idx : 0;
  }, [daysOrder, todayDayCode]);

  const [dayIndex, setDayIndex] = useState<number>(initialDayIdx);
  const selectedDay = daysOrder[dayIndex] || daysOrder[0];

  const activeTimetable = useMemo(
    () => timetables.find((t) => t.sem === sem && t.is_active) || null,
    [timetables, sem]
  );

  const subjectByCode = useMemo(
    () => new Map(subjects.map((s) => [s.code, s])),
    [subjects]
  );
  const usthadByCode = useMemo(
    () => new Map(usthads.map((u) => [u.code, u])),
    [usthads]
  );

  const isTodayLeave = todayDayCode === config.leave_day;
  const rows = getScheduleRowsForDay(selectedDay);

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Header */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold text-foreground tracking-tight">
            {className} — Class Dashboard
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Today is {DAY_NAMES[todayDayCode]} • View your class schedule and
            quick actions.
          </p>
        </div>

        {/* Quick Links */}
        <div className="flex flex-wrap gap-2">
          <Link
            href="/classleader/day-attendance"
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-border bg-card hover:bg-accent text-xs font-semibold"
          >
            <CalendarCheck className="w-3.5 h-3.5 text-primary" /> Attendance
          </Link>
          <Link
            href="/classleader/subjects"
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-border bg-card hover:bg-accent text-xs font-semibold"
          >
            <BookOpen className="w-3.5 h-3.5 text-primary" /> Subjects
          </Link>
          <Link
            href="/classleader/manage"
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-border bg-card hover:bg-accent text-xs font-semibold"
          >
            <Users className="w-3.5 h-3.5 text-primary" /> Students
          </Link>
          <Link
            href="/classleader/cleaning"
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-border bg-card hover:bg-accent text-xs font-semibold"
          >
            <Brush className="w-3.5 h-3.5 text-primary" /> Cleaning
          </Link>
        </div>
      </div>

      {/* Leave Day Notice if today is leave day */}
      {isTodayLeave && (
        <div className="bg-amber-500/10 border border-amber-500/30 rounded-lg p-3.5 flex items-center gap-2.5 text-xs font-medium text-amber-800 dark:text-amber-200">
          <Coffee className="w-4 h-4 shrink-0" />
          <span>
            Today ({DAY_NAMES[todayDayCode]}) is the weekly leave day. Showing{' '}
            {DAY_NAMES[selectedDay]}&apos;s schedule below — select any day to
            view.
          </span>
        </div>
      )}

      {/* Controls Bar: Sem Toggle + Day Selector */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 bg-card border border-border rounded-lg p-3 shadow-xs">
        <div className="flex items-center gap-1 bg-muted p-1 rounded-md">
          {(['SEM-1', 'SEM-2'] as const).map((s) => (
            <button
              key={s}
              onClick={() => setSem(s)}
              className={`px-3 py-1.5 rounded text-xs font-semibold transition-colors ${
                sem === s
                  ? 'bg-primary text-primary-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {s === 'SEM-1' ? 'Sem 1' : 'Sem 2'}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            onClick={() =>
              setDayIndex(
                (prev) => (prev - 1 + daysOrder.length) % daysOrder.length
              )
            }
            className="p-1.5 rounded border border-border bg-background hover:bg-accent"
            title="Previous Day"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          {daysOrder.map((d, idx) => {
            const isToday = d === todayDayCode;
            return (
              <button
                key={d}
                onClick={() => setDayIndex(idx)}
                className={`px-2.5 py-1 rounded text-xs font-semibold border transition-colors ${
                  idx === dayIndex
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'bg-background text-muted-foreground border-border hover:text-foreground'
                }`}
              >
                {d}
                {isToday ? ' • Today' : ''}
              </button>
            );
          })}

          <button
            onClick={() =>
              setDayIndex((prev) => (prev + 1) % daysOrder.length)
            }
            className="p-1.5 rounded border border-border bg-background hover:bg-accent"
            title="Next Day"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Class Time Table */}
      {!activeTimetable ? (
        <div className="bg-card border border-dashed border-border rounded-lg p-10 text-center space-y-2">
          <CalendarDays className="w-9 h-9 text-muted-foreground mx-auto" />
          <h3 className="text-base font-semibold text-foreground">
            No Time Table Published for {sem}
          </h3>
          <p className="text-xs text-muted-foreground">
            The Academic Leader has not published the {sem} time table yet.
          </p>
        </div>
      ) : (
        <div className="bg-card border border-border rounded-lg shadow-xs overflow-hidden">
          <div className="px-4 py-2.5 bg-teal-700 text-white border-b border-teal-800 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CalendarDays className="w-4 h-4" />
              <span className="font-bold text-sm sm:text-base">
                {className} — {DAY_NAMES[selectedDay]}
              </span>
              {selectedDay === todayDayCode && (
                <span className="text-[10px] px-2 py-0.5 rounded bg-white/20 font-semibold uppercase">
                  Today
                </span>
              )}
            </div>
            <span className="text-xs px-2 py-0.5 rounded bg-white/15 font-semibold">
              {sem}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="bg-muted/60">
                  <th className="border border-border px-3 py-2 text-center font-bold w-28">
                    Time
                  </th>
                  <th className="border border-border px-3 py-2 text-center font-bold w-24">
                    Period
                  </th>
                  <th className="border border-border px-3 py-2 text-left font-bold">
                    Usthad
                  </th>
                  <th className="border border-border px-3 py-2 text-right font-bold">
                    Subject
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, idx) => {
                  if (row.kind === 'break') {
                    return (
                      <tr
                        key={`break-${idx}`}
                        className="bg-amber-50/70 dark:bg-amber-950/20"
                      >
                        <td className="border border-border px-3 py-2 text-center font-mono text-[11px] text-muted-foreground whitespace-nowrap">
                          {row.time}
                        </td>
                        <td
                          colSpan={3}
                          className="border border-border px-3 py-2 text-center font-bold tracking-wide text-amber-800 dark:text-amber-300 uppercase text-[11px]"
                        >
                          {row.label}
                        </td>
                      </tr>
                    );
                  }

                  const sk = `${selectedDay}-${row.period}`;
                  const cell = activeTimetable.grid[sk]?.[className] || null;
                  const subj = cell?.subjectCode
                    ? subjectByCode.get(cell.subjectCode)
                    : null;
                  const usthad = cell?.teacherCode
                    ? usthadByCode.get(cell.teacherCode) ||
                      (cell.teacherCode === 'UNQ'
                        ? usthadByCode.get('RIS')
                        : undefined)
                    : undefined;
                  const color = cell?.teacherCode
                    ? getTeacherColor(cell.teacherCode)
                    : null;

                  return (
                    <tr key={sk} className="hover:bg-muted/20">
                      <td className="border border-border px-3 py-2.5 text-center font-mono text-[11px] text-muted-foreground whitespace-nowrap">
                        {row.time}
                      </td>
                      <td className="border border-border px-3 py-2.5 text-center font-bold bg-muted/20 whitespace-nowrap">
                        {sk}
                      </td>
                      <td
                        className={`border border-border px-3 py-2.5 ${
                          color ? color.bg : ''
                        }`}
                      >
                        {cell && cell.teacherCode ? (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`font-bold text-xs ${
                                color?.text || 'text-foreground'
                              }`}
                            >
                              {cell.teacherCode}
                            </span>
                            {usthad && (
                              <span className="text-[11px] text-muted-foreground">
                                ({usthad.name})
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="border border-border px-3 py-2.5 text-right">
                        {cell && cell.subjectCode ? (
                          <div className="flex flex-col items-end gap-0.5">
                            <div
                              dir="rtl"
                              className="font-tajawal text-sm sm:text-base font-bold text-foreground"
                            >
                              {subj?.name || cell.subjectCode}
                              {subj?.short && (
                                <span className="text-xs font-normal text-muted-foreground mr-1.5">
                                  ({subj.short})
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
                              <span className="font-mono font-semibold text-primary">
                                {cell.subjectCode}
                              </span>
                              {subj && (
                                <span className="uppercase px-1.5 py-0.2 rounded bg-muted font-semibold">
                                  {subj.type}
                                </span>
                              )}
                            </div>
                          </div>
                        ) : (
                          <span className="text-muted-foreground">Free</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
