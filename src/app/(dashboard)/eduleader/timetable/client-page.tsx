'use client';

import { useState, useMemo, useRef, useEffect } from 'react';
import Link from 'next/link';
import {
  Settings,
  FileDown,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  CalendarDays,
  BookOpen,
  User,
  Info,
  X,
  FileText,
  FolderArchive,
  Users,
} from 'lucide-react';
import {
  exportEachClassZip,
  exportEachUsthadZip,
  exportGeneralTimetablePdf,
} from '@/lib/timetable/pdf-export';
import { useToast } from '@/components/ui/toast-provider';
import {
  DAY_NAMES,
  PAIRED_CLASSES,
  PG1_CLASSES,
  PG2_CLASSES,
  getScheduleRowsForDay,
  getTeacherColor,
} from '@/lib/timetable/constants';
import {
  DayCode,
  Subject,
  TimetableCell,
  TimetableConfig,
  TimetableRecord,
  Usthad,
} from '@/lib/timetable/types';

type Props = {
  config: TimetableConfig;
  usthads: Usthad[];
  subjects: Subject[];
  timetables: TimetableRecord[];
  classes: string[];
};

export default function TimetableViewClient({
  config,
  usthads,
  subjects,
  timetables,
  classes,
}: Props) {
  const [sem, setSem] = useState<'SEM-1' | 'SEM-2'>('SEM-2');
  const daysOrder = useMemo(
    () =>
      config.days_order?.length
        ? config.days_order
        : (['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'] as DayCode[]),
    [config.days_order]
  );

  const [dayIndex, setDayIndex] = useState(0);
  const [viewMode, setViewMode] = useState<'single' | 'all'>('single');
  const [classLayout, setClassLayout] = useState<'paired' | 'grouped'>('paired');
  const [selectedInfo, setSelectedInfo] = useState<{
    day: DayCode;
    period: number;
    className: string;
    cell: TimetableCell;
    subject?: Subject;
    usthad?: Usthad;
  } | null>(null);

  const pg1Classes = useMemo(
    () => classes.filter((c) => c.endsWith(' 1')).length > 0
      ? classes.filter((c) => c.endsWith(' 1'))
      : PG1_CLASSES,
    [classes]
  );
  const pg2Classes = useMemo(
    () => classes.filter((c) => c.endsWith(' 2')).length > 0
      ? classes.filter((c) => c.endsWith(' 2'))
      : PG2_CLASSES,
    [classes]
  );
  const orderedClasses = useMemo(() => {
    if (classLayout === 'paired') {
      const paired = PAIRED_CLASSES.filter((c) => classes.includes(c));
      const extras = classes.filter((c) => !paired.includes(c));
      return paired.length > 0 ? [...paired, ...extras] : PAIRED_CLASSES;
    }
    return [...pg1Classes, ...pg2Classes];
  }, [classLayout, classes, pg1Classes, pg2Classes]);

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

  const currentDay = daysOrder[dayIndex] || daysOrder[0];
  const daysToRender = viewMode === 'all' ? daysOrder : [currentDay];

  const toast = useToast();
  const [pdfMenuOpen, setPdfMenuOpen] = useState(false);
  const [exportingPdf, setExportingPdf] = useState<string | null>(null);
  const pdfMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (pdfMenuRef.current && !pdfMenuRef.current.contains(e.target as Node)) {
        setPdfMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const handleDownloadPdf = async (kind: 'general' | 'classes' | 'usthads') => {
    if (!activeTimetable) return;
    setPdfMenuOpen(false);
    setExportingPdf(kind);
    try {
      const payload = {
        sem,
        daysOrder,
        orderedClasses,
        grid: activeTimetable.grid,
        subjects,
        usthads,
      };
      if (kind === 'general') {
        await exportGeneralTimetablePdf(payload);
        toast.success(`Downloaded General Time Table PDF (${sem})`);
      } else if (kind === 'classes') {
        await exportEachClassZip(payload);
        toast.success(`Downloaded Each Class PDF ZIP (${sem})`);
      } else {
        await exportEachUsthadZip(payload);
        toast.success(`Downloaded Each Usthad PDF ZIP (${sem})`);
      }
    } catch (err: any) {
      toast.error(err?.message || 'Failed to generate PDF');
    } finally {
      setExportingPdf(null);
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Header */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 no-print">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold text-foreground tracking-tight">
            Campus Time Table
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            View daily &amp; weekly schedules across all PG-1 and PG-2 classes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative" ref={pdfMenuRef}>
            <button
              onClick={() => setPdfMenuOpen((v) => !v)}
              disabled={!activeTimetable || Boolean(exportingPdf)}
              className="flex items-center gap-1.5 px-3.5 py-2 bg-secondary hover:bg-secondary/80 text-secondary-foreground rounded-md text-xs font-semibold border border-border transition-colors disabled:opacity-50"
            >
              <FileDown className="w-4 h-4" />
              <span>
                {exportingPdf ? 'Generating PDF...' : 'Time Table PDF'}
              </span>
              <ChevronDown className="w-3.5 h-3.5 opacity-70" />
            </button>

            {pdfMenuOpen && (
              <div className="absolute right-0 mt-1.5 w-56 bg-popover text-popover-foreground border border-border rounded-lg shadow-lg z-30 py-1 animate-in fade-in zoom-in-95 duration-100">
                <button
                  onClick={() => handleDownloadPdf('general')}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-left text-xs font-medium hover:bg-accent transition-colors"
                >
                  <FileText className="w-4 h-4 text-teal-600" />
                  <div>
                    <div className="font-semibold">General PDF</div>
                    <div className="text-[10px] text-muted-foreground">
                      All 6 days + clickable Codes pages
                    </div>
                  </div>
                </button>
                <button
                  onClick={() => handleDownloadPdf('classes')}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-left text-xs font-medium hover:bg-accent transition-colors"
                >
                  <FolderArchive className="w-4 h-4 text-amber-600" />
                  <div>
                    <div className="font-semibold">Each Class (ZIP)</div>
                    <div className="text-[10px] text-muted-foreground">
                      12 class PDFs with their codes
                    </div>
                  </div>
                </button>
                <button
                  onClick={() => handleDownloadPdf('usthads')}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-left text-xs font-medium hover:bg-accent transition-colors"
                >
                  <Users className="w-4 h-4 text-sky-600" />
                  <div>
                    <div className="font-semibold">Each Usthad (ZIP)</div>
                    <div className="text-[10px] text-muted-foreground">
                      Individual Usthad schedules
                    </div>
                  </div>
                </button>
              </div>
            )}
          </div>

          <Link
            href="/eduleader/timetable/settings"
            className="flex items-center gap-1.5 px-3.5 py-2 bg-primary hover:brightness-95 text-primary-foreground rounded-md text-xs font-semibold shadow-xs transition-all"
          >
            <Settings className="w-4 h-4" /> Time Table Settings
          </Link>
        </div>
      </div>

      {/* Controls Bar */}
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-3 bg-card border border-border rounded-lg p-3 shadow-xs no-print">
        {/* Semester Tabs */}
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
              {s}
            </button>
          ))}
        </div>

        {/* Day Navigator */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            onClick={() =>
              setDayIndex((prev) => (prev - 1 + daysOrder.length) % daysOrder.length)
            }
            disabled={viewMode === 'all'}
            className="p-1.5 rounded border border-border bg-background hover:bg-accent disabled:opacity-40"
            title="Previous Day"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          {daysOrder.map((d, idx) => (
            <button
              key={d}
              onClick={() => {
                setViewMode('single');
                setDayIndex(idx);
              }}
              className={`px-2.5 py-1 rounded text-xs font-medium border transition-colors ${
                viewMode === 'single' && idx === dayIndex
                  ? 'bg-primary text-primary-foreground border-primary font-semibold'
                  : 'bg-background text-muted-foreground border-border hover:text-foreground'
              }`}
            >
              {d}
            </button>
          ))}

          <button
            onClick={() =>
              setDayIndex((prev) => (prev + 1) % daysOrder.length)
            }
            disabled={viewMode === 'all'}
            className="p-1.5 rounded border border-border bg-background hover:bg-accent disabled:opacity-40"
            title="Next Day"
          >
            <ChevronRight className="w-4 h-4" />
          </button>

          <button
            onClick={() =>
              setViewMode((m) => (m === 'single' ? 'all' : 'single'))
            }
            className={`ml-1 flex items-center gap-1 px-2.5 py-1 rounded text-xs font-semibold border transition-colors ${
              viewMode === 'all'
                ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40'
                : 'bg-background text-muted-foreground border-border hover:text-foreground'
            }`}
          >
            <CalendarDays className="w-3.5 h-3.5" />
            {viewMode === 'all' ? 'All Days' : 'Single Day'}
          </button>

          <button
            onClick={() =>
              setClassLayout((l) => (l === 'paired' ? 'grouped' : 'paired'))
            }
            className="flex items-center gap-1 px-2.5 py-1 rounded text-xs font-semibold border border-border bg-background text-muted-foreground hover:text-foreground transition-colors"
            title="Switch between Department-Paired (KVS 1, KVS 2...) and Year-Grouped (PG-1 | PG-2)"
          >
            {classLayout === 'paired' ? 'Paired (1 & 2)' : 'Grouped (PG-1 | PG-2)'}
          </button>
        </div>
      </div>

      {/* Empty State */}
      {!activeTimetable ? (
        <div className="bg-card border border-dashed border-border rounded-lg p-10 text-center space-y-3">
          <CalendarDays className="w-10 h-10 text-muted-foreground mx-auto" />
          <h3 className="text-lg font-semibold text-foreground">
            No Saved Time Table for {sem}
          </h3>
          <p className="text-sm text-muted-foreground max-w-md mx-auto">
            Go to Time Table Settings to auto-arrange or manually create and save
            the {sem} schedule.
          </p>
          <Link
            href="/eduleader/timetable/settings"
            className="inline-flex items-center gap-2 px-4 py-2 bg-primary text-primary-foreground rounded-md text-xs font-semibold shadow-xs"
          >
            <Settings className="w-4 h-4" /> Open Time Table Settings
          </Link>
        </div>
      ) : (
        <div className="space-y-8">
          {daysToRender.map((day) => (
            <div
              key={day}
              className="bg-card border border-border rounded-lg shadow-xs overflow-hidden break-after-page"
            >
              {/* Day Heading */}
              <div className="px-4 py-2 bg-teal-700 text-white border-b border-teal-800 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="text-base font-bold tracking-wide">
                    {DAY_NAMES[day]}
                  </span>
                  <span className="text-[11px] px-2 py-0.5 rounded bg-white/20 text-white font-semibold">
                    {sem}
                  </span>
                </div>
              </div>

              {/* Timetable Grid */}
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-xs">
                  <thead>
                    {classLayout === 'grouped' && (
                      <tr className="bg-muted/40">
                        <th
                          colSpan={2}
                          className="border border-border px-2 py-1 text-center font-semibold text-muted-foreground"
                        >
                          Schedule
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
                    )}
                    <tr className="bg-teal-600/15 dark:bg-teal-900/30">
                      <th className="border border-border px-2 py-1.5 text-center font-bold text-foreground whitespace-nowrap w-24">
                        Time
                      </th>
                      <th className="border border-border px-2 py-1.5 text-center font-bold text-foreground whitespace-nowrap w-20">
                        Period
                      </th>
                      {orderedClasses.map((cls) => (
                        <th
                          key={cls}
                          className="border border-border px-1.5 py-1.5 text-center font-bold text-foreground whitespace-nowrap min-w-[78px]"
                        >
                          {cls}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {getScheduleRowsForDay(day).map((row, rIdx) => {
                      if (row.kind === 'break') {
                        return (
                          <tr
                            key={`break-${rIdx}`}
                            className="bg-amber-50/70 dark:bg-amber-950/20"
                          >
                            <td className="border border-border px-2 py-1.5 text-center font-medium text-muted-foreground whitespace-nowrap">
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

                      const slotKey = `${day}-${row.period}`;
                      const slotRow = activeTimetable.grid[slotKey] || {};

                      return (
                        <tr key={slotKey} className="hover:bg-muted/20">
                          <td className="border border-border px-2 py-2 text-center font-mono text-[11px] text-muted-foreground whitespace-nowrap">
                            {row.time}
                          </td>
                          <td className="border border-border px-2 py-2 text-center font-bold text-foreground whitespace-nowrap bg-muted/20">
                            {slotKey}
                          </td>
                          {orderedClasses.map((cls) => {
                            const cell = slotRow[cls];
                            if (!cell || !cell.subjectCode) {
                              return (
                                <td
                                  key={cls}
                                  className="border border-border px-1.5 py-2 text-center text-muted-foreground/40"
                                >
                                  —
                                </td>
                              );
                            }

                            const subj = subjectByCode.get(cell.subjectCode);
                            const usthad =
                              usthadByCode.get(cell.teacherCode) ||
                              (cell.teacherCode === 'UNQ'
                                ? usthadByCode.get('RIS')
                                : undefined);
                            const color = getTeacherColor(cell.teacherCode);

                            return (
                              <td
                                key={cls}
                                onClick={() =>
                                  setSelectedInfo({
                                    day,
                                    period: row.period,
                                    className: cls,
                                    cell,
                                    subject: subj,
                                    usthad,
                                  })
                                }
                                title={`${usthad ? `${usthad.code}: ${usthad.name}` : cell.teacherCode || 'No Usthad'} | ${subj ? `${subj.code}: ${subj.name}` : cell.subjectCode}`}
                                className={`border border-border px-1.5 py-1.5 text-center cursor-pointer transition-all hover:brightness-95 ${color.bg}`}
                              >
                                <div
                                  className={`font-bold text-[11px] leading-tight ${color.text}`}
                                >
                                  {cell.teacherCode || '—'}
                                </div>
                                <div
                                  dir="rtl"
                                  className="font-tajawal text-[13px] font-medium text-foreground leading-snug mt-0.5"
                                >
                                  {subj?.short || cell.subjectCode}
                                </div>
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
          ))}
        </div>
      )}

      {/* Cell Detail Modal / Popover */}
      {selectedInfo && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 no-print"
          onClick={() => setSelectedInfo(null)}
        >
          <div
            className="bg-card text-card-foreground border border-border rounded-xl shadow-lg max-w-md w-full p-5 space-y-4 animate-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div className="flex items-center gap-2">
                <Info className="w-4 h-4 text-primary" />
                <h3 className="font-bold text-base">
                  {selectedInfo.className} • {selectedInfo.day}-
                  {selectedInfo.period}
                </h3>
              </div>
              <button
                onClick={() => setSelectedInfo(null)}
                className="p-1 rounded hover:bg-muted text-muted-foreground"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-sm">
              <div className="p-3 rounded-lg bg-muted/50 border border-border space-y-1">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                  <BookOpen className="w-3.5 h-3.5" /> Subject Details
                </div>
                <div
                  dir="rtl"
                  className="font-tajawal text-lg font-bold text-foreground"
                >
                  {selectedInfo.subject?.name || selectedInfo.cell.subjectCode}
                </div>
                <div className="flex flex-wrap gap-2 text-xs text-muted-foreground pt-1">
                  <span className="px-2 py-0.5 rounded bg-background border border-border font-mono">
                    {selectedInfo.cell.subjectCode}
                  </span>
                  {selectedInfo.subject && (
                    <>
                      <span className="px-2 py-0.5 rounded bg-background border border-border capitalize">
                        Type: {selectedInfo.subject.type}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-background border border-border">
                        Classes: {selectedInfo.subject.classes}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-background border border-border">
                        {selectedInfo.subject.period_week}/week
                      </span>
                    </>
                  )}
                </div>
              </div>

              <div className="p-3 rounded-lg bg-muted/50 border border-border space-y-1">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                  <User className="w-3.5 h-3.5" /> Usthad Details
                </div>
                <div className="font-semibold text-foreground">
                  {selectedInfo.usthad?.name ||
                    (selectedInfo.cell.teacherCode
                      ? selectedInfo.cell.teacherCode
                      : 'No Usthad Assigned')}
                </div>
                {selectedInfo.cell.teacherCode && (
                  <div className="text-xs text-muted-foreground">
                    Short Code:{' '}
                    <span className="font-bold text-foreground">
                      {selectedInfo.cell.teacherCode}
                    </span>
                    {selectedInfo.usthad?.max_per_day
                      ? ` • Max ${selectedInfo.usthad.max_per_day}/day`
                      : ''}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
