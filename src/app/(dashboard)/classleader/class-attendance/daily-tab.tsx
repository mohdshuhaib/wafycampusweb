'use client';

import { useState, useMemo, useEffect } from 'react';
import {
  CheckCircle2,
  XCircle,
  RefreshCw,
  Save,
  Clock,
  Coffee,
  BookOpen,
  Users,
} from 'lucide-react';
import {
  DAY_NAMES,
  getScheduleRowsForDay,
  getSubjectTargetClasses,
  parseTeacherShort,
  PERIOD_NUMBERS,
} from '@/lib/timetable/constants';
import {
  Subject,
  TimetableConfig,
  TimetableGrid,
  Usthad,
} from '@/lib/timetable/types';
import {
  CalendarDayRow,
  getDayCodeFromDateStr,
  getSemFromMonthIndex,
  isWithinAttendanceHours,
  isWorkingDay,
  PeriodLogRow,
  StudentBasic,
  StudentPeriodAttRow,
} from '@/lib/timetable/attendance-reports';
import { savePeriodAttendanceAndPortion } from './actions';
import { useToast } from '@/components/ui/toast-provider';

type StudentStatus = 'present' | 'official' | 'medical' | 'leave' | 'truant';

type Props = {
  className: string;
  userRole: string;
  todayDate: string;
  currentTime: string;
  unlockedDates: string[];
  students: StudentBasic[];
  config: TimetableConfig;
  grid: TimetableGrid | null;
  subjects: Subject[];
  usthads: Usthad[];
  calendarRows: CalendarDayRow[];
  logs: PeriodLogRow[];
  atts: StudentPeriodAttRow[];
  onSaved: (log: PeriodLogRow | null, atts: StudentPeriodAttRow[]) => void;
};

export default function DailyAttendanceTab({
  className,
  userRole,
  todayDate,
  currentTime,
  unlockedDates,
  students,
  config,
  grid,
  subjects,
  usthads,
  calendarRows,
  logs,
  atts,
  onSaved,
}: Props) {
  const toast = useToast();
  const [selectedDate, setSelectedDate] = useState<string>(todayDate);
  const isUnlockedPastDate = selectedDate !== todayDate;

  const monthIdx = Number(selectedDate.split('-')[1]) - 1;
  const currentSem = getSemFromMonthIndex(monthIdx);
  const dayCode = getDayCodeFromDateStr(selectedDate);

  const workingCheck = useMemo(
    () => isWorkingDay(selectedDate, calendarRows, config),
    [selectedDate, calendarRows, config]
  );
  const withinHours = useMemo(
    () =>
      isUnlockedPastDate ||
      userRole !== 'classleader' ||
      isWithinAttendanceHours(currentTime),
    [isUnlockedPastDate, userRole, currentTime]
  );

  const canEdit = workingCheck.working && withinHours;

  const subjectByCode = useMemo(
    () => new Map(subjects.map((s) => [s.code, s])),
    [subjects]
  );
  const usthadByCode = useMemo(
    () => new Map(usthads.map((u) => [u.code, u])),
    [usthads]
  );

  const classSubjects = useMemo(
    () =>
      subjects.filter(
        (s) =>
          s.sem === currentSem &&
          s.status === 'active' &&
          getSubjectTargetClasses(s).includes(className)
      ),
    [subjects, currentSem, className]
  );

  const [selectedPeriod, setSelectedPeriod] = useState<number>(1);
  const [usthadStatus, setUsthadStatus] = useState<
    'present' | 'absent' | 'replaced'
  >('present');
  const [actualUsthad, setActualUsthad] = useState<string>('');
  const [selectedSubjectCode, setSelectedSubjectCode] = useState<string>('');
  const [pagesTaken, setPagesTaken] = useState<number>(0);
  const [studentStatuses, setStudentStatuses] = useState<
    Record<string, StudentStatus>
  >({});
  const [saving, setSaving] = useState(false);

  const slotKey = `${dayCode}-${selectedPeriod}`;
  const scheduledCell = grid?.[slotKey]?.[className] || null;
  const scheduledUsthad = scheduledCell?.teacherCode || '';
  const scheduledSubjectCode = scheduledCell?.subjectCode || '';

  // Load saved state (or defaults) whenever selectedPeriod or selectedDate changes
  useEffect(() => {
    const existingLog = logs.find(
      (l) => l.date === selectedDate && l.period_num === selectedPeriod
    );

    if (existingLog) {
      setUsthadStatus(existingLog.usthad_status);
      setActualUsthad(existingLog.actual_usthad);
      setSelectedSubjectCode(existingLog.subject_code);
      setPagesTaken(existingLog.pages_taken || 0);
    } else {
      setUsthadStatus('present');
      setActualUsthad(scheduledUsthad);
      setSelectedSubjectCode(scheduledSubjectCode);
      setPagesTaken(0);
    }

    const nextMap: Record<string, StudentStatus> = {};
    for (const s of students) {
      const existingAtt = atts.find(
        (a) =>
          a.date === selectedDate &&
          a.period_num === selectedPeriod &&
          a.student_cicno === s.cicno
      );
      nextMap[s.cicno] = existingAtt ? existingAtt.status : 'present';
    }
    setStudentStatuses(nextMap);
  }, [
    selectedPeriod,
    selectedDate,
    logs,
    atts,
    students,
    scheduledUsthad,
    scheduledSubjectCode,
  ]);

  // Subjects taught by replacement Usthad for this class
  const replacementSubjects = useMemo(() => {
    if (usthadStatus !== 'replaced' || !actualUsthad) return classSubjects;
    const matching = classSubjects.filter((s) =>
      parseTeacherShort(s.teacher_short, s.period_week).some(
        (a) => a.code === actualUsthad
      )
    );
    return matching.length > 0 ? matching : classSubjects;
  }, [usthadStatus, actualUsthad, classSubjects]);

  const handleReplacementTeacherChange = (newTeacher: string) => {
    setActualUsthad(newTeacher);
    const matching = classSubjects.filter((s) =>
      parseTeacherShort(s.teacher_short, s.period_week).some(
        (a) => a.code === newTeacher
      )
    );
    if (matching.length === 1) {
      setSelectedSubjectCode(matching[0].code);
    } else if (matching.length > 1) {
      setSelectedSubjectCode(matching[0].code);
    }
  };

  const activeSubject = subjectByCode.get(selectedSubjectCode) || null;
  const isBook = activeSubject?.type === 'book';

  const summary = useMemo(() => {
    let present = 0;
    let official = 0;
    let medical = 0;
    let leave = 0;
    let truant = 0;
    for (const s of students) {
      const st = studentStatuses[s.cicno] || 'present';
      if (st === 'present') present++;
      else if (st === 'official') {
        official++;
        present++;
      } else if (st === 'medical') {
        medical++;
        present++;
      } else if (st === 'leave') leave++;
      else if (st === 'truant') truant++;
    }
    return {
      total: students.length,
      present,
      official,
      medical,
      leave,
      truant,
      absent: leave + truant,
    };
  }, [students, studentStatuses]);

  const handleSave = async () => {
    if (!selectedSubjectCode) {
      toast.error('No subject assigned for this period.');
      return;
    }
    if (usthadStatus === 'replaced' && !actualUsthad) {
      toast.error('Please select the replacement Usthad.');
      return;
    }
    setSaving(true);
    const res = await savePeriodAttendanceAndPortion({
      date: selectedDate,
      sem: currentSem,
      periodNum: selectedPeriod,
      className,
      subjectCode: selectedSubjectCode,
      scheduledUsthad,
      usthadStatus,
      actualUsthad:
        usthadStatus === 'present'
          ? scheduledUsthad
          : usthadStatus === 'absent'
            ? ''
            : actualUsthad,
      pagesTaken: isBook && usthadStatus !== 'absent' ? pagesTaken : 0,
      studentStatuses: students.map((s) => ({
        cicno: s.cicno,
        status: studentStatuses[s.cicno] || 'present',
      })),
    });
    setSaving(false);

    if (res.success) {
      onSaved(res.savedLog || null, res.savedAtts || []);
      const syncNote =
        res.syncedClasses && res.syncedClasses.length > 1
          ? ` (synced portion to ${res.syncedClasses.join(', ')})`
          : '';
      toast.success(`Saved Period ${selectedPeriod}${syncNote}`);
    } else {
      toast.error(res.error || 'Failed to save attendance');
    }
  };

  if (!workingCheck.working) {
    return (
      <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-8 text-center space-y-2">
        <Coffee className="w-10 h-10 text-amber-600 dark:text-amber-400 mx-auto" />
        <h3 className="text-lg font-bold text-foreground">
          Today is Not a Working Day
        </h3>
        <p className="text-sm text-muted-foreground">
          {todayDate} ({DAY_NAMES[dayCode]}) — {workingCheck.reason}. Class
          attendance is closed today. You can still view reports in the Full
          Report and Attendance Report tabs.
        </p>
      </div>
    );
  }

  const scheduleRows = getScheduleRowsForDay(dayCode).filter(
    (r) => r.kind === 'period'
  ) as { kind: 'period'; period: number; time: string }[];

  return (
    <div className="space-y-4">
      {unlockedDates.length > 0 && (
        <div className="bg-sky-500/10 border border-sky-500/30 rounded-lg p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-sky-800 dark:text-sky-200">
            Select Date (Today or Unlocked Previous Day):
          </span>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedDate(todayDate)}
              className={`px-2.5 py-1 rounded border font-semibold ${
                selectedDate === todayDate
                  ? 'bg-primary text-primary-foreground border-primary'
                  : 'bg-background border-border hover:bg-accent'
              }`}
            >
              Today ({todayDate})
            </button>
            {unlockedDates.map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setSelectedDate(d)}
                className={`px-2.5 py-1 rounded border font-semibold ${
                  selectedDate === d
                    ? 'bg-sky-600 text-white border-sky-600'
                    : 'bg-background border-border hover:bg-accent'
                }`}
              >
                {d} (Unlocked)
              </button>
            ))}
          </div>
        </div>
      )}

      {!withinHours && (
        <div className="bg-rose-500/10 border border-rose-500/30 rounded-lg p-3 flex items-center gap-2 text-xs text-rose-700 dark:text-rose-300 font-semibold">
          <Clock className="w-4 h-4 shrink-0" />
          <span>
            Attendance entry is only active from 6:30 AM to 10:15 PM IST
            (Current IST: {currentTime.slice(0, 5)}). Read-only mode.
          </span>
        </div>
      )}

      {/* 8-Period Selector Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
        {PERIOD_NUMBERS.map((p) => {
          const sk = `${dayCode}-${p}`;
          const cell = grid?.[sk]?.[className];
          const subj = cell?.subjectCode
            ? subjectByCode.get(cell.subjectCode)
            : null;
          const savedLog = logs.find(
            (l) => l.date === selectedDate && l.period_num === p
          );
          const isSelected = selectedPeriod === p;
          const timeStr =
            scheduleRows.find((r) => r.period === p)?.time || '';

          return (
            <button
              key={p}
              onClick={() => setSelectedPeriod(p)}
              className={`p-2.5 rounded-lg border text-left transition-all ${
                isSelected
                  ? 'bg-primary text-primary-foreground border-primary shadow-sm'
                  : savedLog
                    ? 'bg-emerald-500/10 border-emerald-500/40 hover:bg-emerald-500/20'
                    : 'bg-card border-border hover:bg-accent'
              }`}
            >
              <div className="flex items-center justify-between text-[11px] font-bold">
                <span>P{p}</span>
                {savedLog && (
                  <CheckCircle2
                    className={`w-3.5 h-3.5 ${
                      isSelected ? 'text-primary-foreground' : 'text-emerald-600'
                    }`}
                  />
                )}
              </div>
              <div className="text-[10px] opacity-80">{timeStr}</div>
              <div className="mt-1 font-bold text-xs truncate">
                {savedLog
                  ? savedLog.usthad_status === 'absent'
                    ? `${savedLog.scheduled_usthad}-❌`
                    : savedLog.usthad_status === 'replaced'
                      ? `${savedLog.scheduled_usthad}-${savedLog.actual_usthad}`
                      : savedLog.scheduled_usthad || '—'
                  : cell?.teacherCode || '—'}
              </div>
              <div dir="rtl" className="font-tajawal text-xs truncate">
                {subj?.short || cell?.subjectCode || 'Free'}
              </div>
            </button>
          );
        })}
      </div>

      {/* Period Entry Card */}
      <div className="bg-card border border-border rounded-xl p-4 sm:p-5 space-y-5 shadow-xs">
        {/* Usthad & Portion Controls */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 border-b border-border pb-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Period {selectedPeriod} ({slotKey}) • Scheduled
            </label>
            <div className="p-2.5 rounded-md bg-muted/40 border border-border text-xs space-y-1">
              <div className="font-bold text-foreground">
                Usthad: {scheduledUsthad || '—'}{' '}
                {scheduledUsthad && usthadByCode.get(scheduledUsthad)
                  ? `(${usthadByCode.get(scheduledUsthad)!.name})`
                  : ''}
              </div>
              <div dir="rtl" className="font-tajawal text-sm font-bold">
                {activeSubject?.name || selectedSubjectCode || 'No Subject'}
              </div>
              {activeSubject && (
                <div className="text-[11px] text-muted-foreground">
                  {activeSubject.code} •{' '}
                  <span className="uppercase font-semibold">
                    {activeSubject.type}
                  </span>{' '}
                  • {activeSubject.classes}
                </div>
              )}
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Usthad Status
            </label>
            <div className="flex gap-1.5">
              <button
                type="button"
                disabled={!canEdit}
                onClick={() => {
                  setUsthadStatus('present');
                  setActualUsthad(scheduledUsthad);
                  setSelectedSubjectCode(scheduledSubjectCode);
                }}
                className={`flex-1 flex items-center justify-center gap-1 py-2 rounded-md border text-xs font-bold transition-colors ${
                  usthadStatus === 'present'
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-background border-border hover:bg-accent'
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5" /> Present
              </button>
              <button
                type="button"
                disabled={!canEdit}
                onClick={() => {
                  setUsthadStatus('absent');
                  setActualUsthad('');
                }}
                className={`flex-1 flex items-center justify-center gap-1 py-2 rounded-md border text-xs font-bold transition-colors ${
                  usthadStatus === 'absent'
                    ? 'bg-rose-600 text-white border-rose-600'
                    : 'bg-background border-border hover:bg-accent'
                }`}
              >
                <XCircle className="w-3.5 h-3.5" /> Absent
              </button>
              <button
                type="button"
                disabled={!canEdit}
                onClick={() => setUsthadStatus('replaced')}
                className={`flex-1 flex items-center justify-center gap-1 py-2 rounded-md border text-xs font-bold transition-colors ${
                  usthadStatus === 'replaced'
                    ? 'bg-amber-600 text-white border-amber-600'
                    : 'bg-background border-border hover:bg-accent'
                }`}
              >
                <RefreshCw className="w-3.5 h-3.5" /> Replace
              </button>
            </div>

            {usthadStatus === 'replaced' && (
              <div className="space-y-2 pt-1">
                <select
                  disabled={!canEdit}
                  value={actualUsthad}
                  onChange={(e) =>
                    handleReplacementTeacherChange(e.target.value)
                  }
                  className="w-full px-2.5 py-1.5 rounded-md border border-border bg-background text-xs font-semibold"
                >
                  <option value="">Select Replacement Usthad...</option>
                  {usthads.map((u) => (
                    <option key={u.id} value={u.code}>
                      {u.code} — {u.name}
                    </option>
                  ))}
                </select>
                <select
                  disabled={!canEdit}
                  value={selectedSubjectCode}
                  onChange={(e) => setSelectedSubjectCode(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-md border border-border bg-background text-xs"
                >
                  <option value="">Select Subject Taken...</option>
                  {replacementSubjects.map((s) => (
                    <option key={s.id} value={s.code}>
                      {s.code} — {s.short} ({s.name}) [{s.type}]
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Pages Taken (Book Only)
            </label>
            {isBook && usthadStatus !== 'absent' ? (
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-primary shrink-0" />
                  <input
                    type="number"
                    min={0}
                    disabled={!canEdit}
                    value={pagesTaken}
                    onChange={(e) => setPagesTaken(Number(e.target.value) || 0)}
                    className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm font-bold"
                  />
                </div>
                <p className="text-[11px] text-muted-foreground">
                  Compulsory (default 0 is valid).
                </p>
              </div>
            ) : (
              <div className="p-2.5 rounded-md bg-muted/40 border border-border text-xs text-muted-foreground">
                {usthadStatus === 'absent'
                  ? 'Usthad marked Absent — no pages taken.'
                  : 'Paper subject — page count not required.'}
              </div>
            )}
          </div>
        </div>

        {/* Student Attendance Table */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
              <Users className="w-4 h-4 text-primary" />
              <span>Students ({students.length})</span>
              <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                Total Present: {summary.present}/{summary.total}
              </span>
              {summary.official > 0 && (
                <span className="px-2 py-0.5 rounded bg-sky-500/15 text-sky-700 dark:text-sky-300">
                  Official: {summary.official}
                </span>
              )}
              {summary.medical > 0 && (
                <span className="px-2 py-0.5 rounded bg-violet-500/15 text-violet-700 dark:text-violet-300">
                  Medical: {summary.medical}
                </span>
              )}
              {summary.absent > 0 && (
                <span className="px-2 py-0.5 rounded bg-rose-500/15 text-rose-700 dark:text-rose-300">
                  Not Present: {summary.absent} (L:{summary.leave}, T:
                  {summary.truant})
                </span>
              )}
            </div>

            {canEdit && (
              <button
                type="button"
                onClick={() => {
                  const allP: Record<string, StudentStatus> = {};
                  for (const s of students) allP[s.cicno] = 'present';
                  setStudentStatuses(allP);
                }}
                className="px-2.5 py-1 rounded border border-border text-xs font-semibold hover:bg-accent"
              >
                Mark All Present
              </button>
            )}
          </div>

          <div className="overflow-x-auto border border-border rounded-lg">
            <table className="w-full border-collapse text-xs">
              <thead className="bg-muted">
                <tr>
                  <th className="border-b border-border px-2.5 py-2 text-center font-bold w-12">
                    Roll
                  </th>
                  <th className="border-b border-border px-2.5 py-2 text-left font-bold w-24">
                    CIC No
                  </th>
                  <th className="border-b border-border px-2.5 py-2 text-left font-bold">
                    Student Name
                  </th>
                  <th className="border-b border-border px-2.5 py-2 text-center font-bold">
                    Status
                  </th>
                </tr>
              </thead>
              <tbody>
                {students.map((stu, idx) => {
                  const st = studentStatuses[stu.cicno] || 'present';
                  const opts: {
                    val: StudentStatus;
                    label: string;
                    activeCls: string;
                  }[] = [
                    {
                      val: 'present',
                      label: 'Present',
                      activeCls: 'bg-emerald-600 text-white border-emerald-600',
                    },
                    {
                      val: 'official',
                      label: 'Official',
                      activeCls: 'bg-sky-600 text-white border-sky-600',
                    },
                    {
                      val: 'medical',
                      label: 'Medical',
                      activeCls: 'bg-violet-600 text-white border-violet-600',
                    },
                    {
                      val: 'leave',
                      label: 'Leave',
                      activeCls: 'bg-amber-600 text-white border-amber-600',
                    },
                    {
                      val: 'truant',
                      label: 'Truant',
                      activeCls: 'bg-rose-600 text-white border-rose-600',
                    },
                  ];

                  return (
                    <tr key={stu.cicno} className="hover:bg-muted/20">
                      <td className="border-b border-border px-2.5 py-1.5 text-center font-bold text-muted-foreground">
                        {idx + 1}
                      </td>
                      <td className="border-b border-border px-2.5 py-1.5 font-mono font-semibold">
                        {stu.cicno}
                      </td>
                      <td className="border-b border-border px-2.5 py-1.5 font-medium">
                        {stu.name}
                      </td>
                      <td className="border-b border-border px-2.5 py-1.5">
                        <div className="flex flex-wrap justify-center gap-1">
                          {opts.map((o) => (
                            <button
                              key={o.val}
                              type="button"
                              disabled={!canEdit}
                              onClick={() =>
                                setStudentStatuses((prev) => ({
                                  ...prev,
                                  [stu.cicno]: o.val,
                                }))
                              }
                              className={`px-2 py-1 rounded border text-[11px] font-semibold transition-colors ${
                                st === o.val
                                  ? o.activeCls
                                  : 'bg-background border-border text-muted-foreground hover:text-foreground'
                              }`}
                            >
                              {o.label}
                            </button>
                          ))}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {canEdit && (
            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={handleSave}
                disabled={saving}
                className="flex items-center gap-1.5 px-5 py-2.5 rounded-md bg-primary text-primary-foreground text-xs font-bold shadow-xs hover:brightness-95 disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                {saving
                  ? 'Saving...'
                  : `Save Period ${selectedPeriod} Attendance & Portion`}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
