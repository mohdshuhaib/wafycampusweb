'use client';

import { useState, useMemo } from 'react';
import { ClipboardCheck, Table2, CalendarRange } from 'lucide-react';
import {
  Subject,
  TimetableConfig,
  TimetableRecord,
  Usthad,
} from '@/lib/timetable/types';
import {
  CalendarDayRow,
  getSemFromMonthIndex,
  PeriodLogRow,
  StudentBasic,
  StudentPeriodAttRow,
} from '@/lib/timetable/attendance-reports';
import DailyAttendanceTab from './daily-tab';
import FullReportTab from './full-report-tab';
import AttendanceReportTab from './attendance-report-tab';

type Props = {
  className: string;
  userRole: string;
  todayDate: string;
  currentTime: string;
  unlockedDates: string[];
  students: StudentBasic[];
  config: TimetableConfig;
  timetables: TimetableRecord[];
  subjects: Subject[];
  usthads: Usthad[];
  calendarRows: CalendarDayRow[];
  initialLogs: PeriodLogRow[];
  initialAtts: StudentPeriodAttRow[];
};

export default function ClassAttendanceClient({
  className,
  userRole,
  todayDate,
  currentTime,
  unlockedDates,
  students,
  config,
  timetables,
  subjects,
  usthads,
  calendarRows,
  initialLogs,
  initialAtts,
}: Props) {
  const [activeTab, setActiveTab] = useState<
    'daily' | 'full-report' | 'attendance-report'
  >('daily');
  const [logs, setLogs] = useState<PeriodLogRow[]>(initialLogs);
  const [atts, setAtts] = useState<StudentPeriodAttRow[]>(initialAtts);

  const todayMonthIdx = Number(todayDate.split('-')[1]) - 1;
  const currentSem = getSemFromMonthIndex(todayMonthIdx);

  const activeGrid = useMemo(
    () =>
      timetables.find((t) => t.sem === currentSem && t.is_active)?.grid || null,
    [timetables, currentSem]
  );

  const handleSaved = (
    savedLog: PeriodLogRow | null,
    savedAtts: StudentPeriodAttRow[]
  ) => {
    if (savedLog) {
      setLogs((prev) => {
        const filtered = prev.filter(
          (l) =>
            !(
              l.date === savedLog.date &&
              l.class_name === savedLog.class_name &&
              l.period_num === savedLog.period_num
            )
        );
        return [...filtered, savedLog];
      });
    }
    if (savedAtts.length > 0) {
      const sample = savedAtts[0];
      setAtts((prev) => {
        const filtered = prev.filter(
          (a) =>
            !(
              a.date === sample.date &&
              a.class_name === sample.class_name &&
              a.period_num === sample.period_num
            )
        );
        return [...filtered, ...savedAtts];
      });
    }
  };

  const tabs = [
    {
      id: 'daily' as const,
      label: 'Daily Attendance & Portion',
      icon: ClipboardCheck,
    },
    {
      id: 'full-report' as const,
      label: 'Full Report',
      icon: Table2,
    },
    {
      id: 'attendance-report' as const,
      label: 'Attendance Report',
      icon: CalendarRange,
    },
  ];

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      <div>
        <h1 className="text-2xl md:text-3xl font-bold text-foreground tracking-tight">
          Class Attendance ({className})
        </h1>
        <p className="text-sm text-muted-foreground mt-0.5">
          Track period-by-period Usthad presence, book pages, student
          attendance, and semester reports.
        </p>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-border pb-2">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 px-4 py-2 rounded-md text-xs font-semibold transition-colors ${
                active
                  ? 'bg-primary text-primary-foreground shadow-xs'
                  : 'bg-card text-muted-foreground border border-border hover:text-foreground hover:bg-accent'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {activeTab === 'daily' && (
        <DailyAttendanceTab
          className={className}
          userRole={userRole}
          todayDate={todayDate}
          currentTime={currentTime}
          unlockedDates={unlockedDates}
          students={students}
          config={config}
          grid={activeGrid}
          subjects={subjects}
          usthads={usthads}
          calendarRows={calendarRows}
          logs={logs}
          atts={atts}
          onSaved={handleSaved}
        />
      )}

      {activeTab === 'full-report' && (
        <FullReportTab
          className={className}
          todayDate={todayDate}
          config={config}
          timetables={timetables}
          subjects={subjects}
          logs={logs}
          calendarRows={calendarRows}
        />
      )}

      {activeTab === 'attendance-report' && (
        <AttendanceReportTab
          className={className}
          todayDate={todayDate}
          students={students}
          logs={logs}
          atts={atts}
        />
      )}
    </div>
  );
}
