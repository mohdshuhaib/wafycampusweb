'use client';

import { useState, useMemo } from 'react';
import {
  Table2,
  CalendarRange,
  Unlock,
  Lock,
  School,
} from 'lucide-react';
import {
  Subject,
  TimetableConfig,
  TimetableRecord,
} from '@/lib/timetable/types';
import {
  CalendarDayRow,
  PeriodLogRow,
  StudentBasic,
  StudentPeriodAttRow,
} from '@/lib/timetable/attendance-reports';
import FullReportTab from '@/app/(dashboard)/classleader/class-attendance/full-report-tab';
import AttendanceReportTab from '@/app/(dashboard)/classleader/class-attendance/attendance-report-tab';
import {
  revokeAttendanceUnlock,
  unlockAttendanceDate,
} from './actions';
import { useToast } from '@/components/ui/toast-provider';

type UnlockRow = {
  id: string;
  date: string;
  class_name: string;
};

type Props = {
  todayDate: string;
  classes: string[];
  students: StudentBasic[];
  config: TimetableConfig;
  timetables: TimetableRecord[];
  subjects: Subject[];
  calendarRows: CalendarDayRow[];
  logs: PeriodLogRow[];
  atts: StudentPeriodAttRow[];
  initialUnlocks: UnlockRow[];
};

export default function EduLeaderClassAttendanceClient({
  todayDate,
  classes,
  students,
  config,
  timetables,
  subjects,
  calendarRows,
  logs,
  atts,
  initialUnlocks,
}: Props) {
  const toast = useToast();
  const [selectedClass, setSelectedClass] = useState<string>(classes[0] || 'KVS 1');
  const [activeTab, setActiveTab] = useState<'full-report' | 'attendance-report'>(
    'full-report'
  );

  const [unlocks, setUnlocks] = useState<UnlockRow[]>(initialUnlocks);
  const [unlockDate, setUnlockDate] = useState<string>(todayDate);
  const [unlockClass, setUnlockClass] = useState<string>('ALL');
  const [unlocking, setUnlocking] = useState(false);

  const classStudents = useMemo(
    () => students.filter((s) => s.class === selectedClass),
    [students, selectedClass]
  );
  const classLogs = useMemo(
    () => logs.filter((l) => l.class_name === selectedClass),
    [logs, selectedClass]
  );
  const classAtts = useMemo(
    () => atts.filter((a) => a.class_name === selectedClass),
    [atts, selectedClass]
  );

  const handleUnlock = async () => {
    if (!unlockDate) {
      toast.error('Please select a date to unlock.');
      return;
    }
    setUnlocking(true);
    const res = await unlockAttendanceDate({
      date: unlockDate,
      className: unlockClass,
    });
    setUnlocking(false);

    if (res.success && res.data) {
      setUnlocks((prev) => {
        const filtered = prev.filter(
          (u) =>
            !(u.date === res.data.date && u.class_name === res.data.class_name)
        );
        return [res.data, ...filtered];
      });
      toast.success(
        `Unlocked ${unlockDate} for ${unlockClass === 'ALL' ? 'All Classes' : unlockClass}`
      );
    } else {
      toast.error(res.error || 'Failed to unlock date');
    }
  };

  const handleRevoke = async (u: UnlockRow) => {
    const res = await revokeAttendanceUnlock(u.id);
    if (res.success) {
      setUnlocks((prev) => prev.filter((x) => x.id !== u.id));
      toast.success(`Locked ${u.date} (${u.class_name})`);
    } else {
      toast.error(res.error || 'Failed to revoke unlock');
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      <div>
        <h1 className="text-2xl md:text-3xl font-bold text-foreground tracking-tight">
          Class Attendance &amp; Reports
        </h1>
        <p className="text-sm text-muted-foreground mt-0.5">
          View each class&apos;s Portion &amp; Attendance reports, export PDFs,
          and unlock previous working days for Class Leaders.
        </p>
      </div>

      {/* Unlock Previous Day Panel */}
      <div className="bg-card border border-border rounded-lg p-4 shadow-xs space-y-3">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">
          <Unlock className="w-4 h-4 text-primary" />
          <span>Unlock Previous Day Attendance for Class Leaders</span>
        </div>

        <div className="flex flex-wrap items-end gap-3 text-xs">
          <div>
            <label className="block font-semibold mb-1">Date</label>
            <input
              type="date"
              max={todayDate}
              value={unlockDate}
              onChange={(e) => setUnlockDate(e.target.value)}
              className="px-3 py-1.5 rounded-md border border-border bg-background"
            />
          </div>

          <div>
            <label className="block font-semibold mb-1">Target Class</label>
            <select
              value={unlockClass}
              onChange={(e) => setUnlockClass(e.target.value)}
              className="px-3 py-1.5 rounded-md border border-border bg-background font-semibold"
            >
              <option value="ALL">All Classes (Whole Campus)</option>
              {classes.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <button
            onClick={handleUnlock}
            disabled={unlocking}
            className="flex items-center gap-1.5 px-4 py-1.5 rounded-md bg-primary text-primary-foreground font-semibold hover:brightness-95 disabled:opacity-50"
          >
            <Unlock className="w-3.5 h-3.5" />
            {unlocking ? 'Unlocking...' : 'Unlock Day'}
          </button>
        </div>

        {unlocks.length > 0 && (
          <div className="flex flex-wrap gap-2 pt-2 border-t border-border">
            {unlocks.map((u) => (
              <div
                key={u.id}
                className="flex items-center gap-2 px-2.5 py-1 rounded-md bg-sky-500/10 border border-sky-500/30 text-xs"
              >
                <span className="font-mono font-bold">{u.date}</span>
                <span className="font-semibold text-sky-700 dark:text-sky-300">
                  {u.class_name === 'ALL' ? 'All Classes' : u.class_name}
                </span>
                <button
                  onClick={() => handleRevoke(u)}
                  className="p-0.5 rounded hover:bg-rose-500/20 text-rose-600"
                  title="Lock / Revoke"
                >
                  <Lock className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Class Selector */}
      <div className="bg-card border border-border rounded-lg p-3 shadow-xs space-y-2">
        <div className="flex items-center gap-1.5 text-xs font-bold text-muted-foreground">
          <School className="w-4 h-4 text-primary" />
          <span>Select Class to View Reports:</span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {classes.map((cls) => (
            <button
              key={cls}
              onClick={() => setSelectedClass(cls)}
              className={`px-3 py-1.5 rounded-md text-xs font-bold border transition-colors ${
                selectedClass === cls
                  ? 'bg-primary text-primary-foreground border-primary shadow-xs'
                  : 'bg-background text-muted-foreground border-border hover:text-foreground hover:bg-accent'
              }`}
            >
              {cls}
            </button>
          ))}
        </div>
      </div>

      {/* Report Tabs (Full Report & Attendance Report) */}
      <div className="flex flex-wrap gap-1.5 border-b border-border pb-2">
        <button
          onClick={() => setActiveTab('full-report')}
          className={`flex items-center gap-2 px-4 py-2 rounded-md text-xs font-semibold transition-colors ${
            activeTab === 'full-report'
              ? 'bg-primary text-primary-foreground shadow-xs'
              : 'bg-card text-muted-foreground border border-border hover:text-foreground hover:bg-accent'
          }`}
        >
          <Table2 className="w-4 h-4" />
          <span>Full Report ({selectedClass})</span>
        </button>
        <button
          onClick={() => setActiveTab('attendance-report')}
          className={`flex items-center gap-2 px-4 py-2 rounded-md text-xs font-semibold transition-colors ${
            activeTab === 'attendance-report'
              ? 'bg-primary text-primary-foreground shadow-xs'
              : 'bg-card text-muted-foreground border border-border hover:text-foreground hover:bg-accent'
          }`}
        >
          <CalendarRange className="w-4 h-4" />
          <span>Attendance Report ({selectedClass})</span>
        </button>
      </div>

      {activeTab === 'full-report' && (
        <FullReportTab
          className={selectedClass}
          todayDate={todayDate}
          config={config}
          timetables={timetables}
          subjects={subjects}
          logs={classLogs}
          calendarRows={calendarRows}
        />
      )}

      {activeTab === 'attendance-report' && (
        <AttendanceReportTab
          className={selectedClass}
          todayDate={todayDate}
          students={classStudents}
          logs={classLogs}
          atts={classAtts}
        />
      )}
    </div>
  );
}
