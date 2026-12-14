'use client';

import { useState, useMemo } from 'react';
import { FileDown } from 'lucide-react';
import { exportAttendanceReportPdf } from '@/lib/timetable/report-pdf-export';
import {
  buildMonthlyAttendanceReport,
  getSemFromMonthIndex,
  PeriodLogRow,
  SEM1_MONTHS,
  SEM2_MONTHS,
  StudentBasic,
  StudentPeriodAttRow,
} from '@/lib/timetable/attendance-reports';
import { PERIOD_NUMBERS } from '@/lib/timetable/constants';

type Props = {
  className: string;
  todayDate: string;
  students: StudentBasic[];
  logs: PeriodLogRow[];
  atts: StudentPeriodAttRow[];
};

export default function AttendanceReportTab({
  className,
  todayDate,
  students,
  logs,
  atts,
}: Props) {
  const todayMonthIdx = Number(todayDate.split('-')[1]) - 1;
  const defaultSem = getSemFromMonthIndex(todayMonthIdx);

  const [sem, setSem] = useState<'SEM-1' | 'SEM-2'>(defaultSem);
  const months = sem === 'SEM-1' ? SEM1_MONTHS : SEM2_MONTHS;
  const [selectedMonthIndex, setSelectedMonthIndex] = useState<number>(() => {
    const valid = months.some((m) => m.monthIndex === todayMonthIdx);
    return valid ? todayMonthIdx : months[0].monthIndex;
  });

  const handleSemChange = (newSem: 'SEM-1' | 'SEM-2') => {
    setSem(newSem);
    const list = newSem === 'SEM-1' ? SEM1_MONTHS : SEM2_MONTHS;
    if (!list.some((m) => m.monthIndex === selectedMonthIndex)) {
      setSelectedMonthIndex(list[0].monthIndex);
    }
  };

  const { workingDays, studentSummaries } = useMemo(
    () =>
      buildMonthlyAttendanceReport({
        className,
        sem,
        selectedMonthIndex,
        students,
        periodLogs: logs,
        studentAtts: atts,
      }),
    [className, sem, selectedMonthIndex, students, logs, atts]
  );

  return (
    <div className="space-y-6">
      {/* Sem & Month Selectors */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-3 bg-card border border-border rounded-lg p-3 shadow-xs">
        <div className="flex items-center gap-1 bg-muted p-1 rounded-md">
          {(['SEM-1', 'SEM-2'] as const).map((s) => (
            <button
              key={s}
              onClick={() => handleSemChange(s)}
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
          {months.map((m) => (
            <button
              key={m.monthIndex}
              onClick={() => setSelectedMonthIndex(m.monthIndex)}
              className={`px-2.5 py-1 rounded text-xs font-semibold border transition-colors ${
                selectedMonthIndex === m.monthIndex
                  ? 'bg-teal-700 text-white border-teal-700'
                  : 'bg-background text-muted-foreground border-border hover:text-foreground'
              }`}
            >
              {m.name}
            </button>
          ))}
          <button
            onClick={() => {
              const mName =
                months.find((m) => m.monthIndex === selectedMonthIndex)?.name ||
                'Month';
              exportAttendanceReportPdf({
                className,
                sem,
                monthName: mName,
                workingDays,
                studentSummaries,
              });
            }}
            className="ml-1 flex items-center gap-1.5 px-3 py-1 rounded bg-primary text-primary-foreground text-xs font-semibold hover:brightness-95"
          >
            <FileDown className="w-3.5 h-3.5" /> Export PDF
          </button>
        </div>
      </div>

      {/* 9-Column Daily Grid (WD + 1..8) */}
      <div className="bg-card border border-border rounded-lg shadow-xs overflow-hidden">
        <div className="px-4 py-2.5 bg-teal-700 text-white font-bold text-xs">
          Monthly Period-by-Period Log (Top: Usthad Status • Bottom: Absent Roll
          Nos)
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <thead className="bg-muted">
              <tr>
                <th className="border border-border px-2.5 py-2 text-center font-bold w-24">
                  WD
                </th>
                {PERIOD_NUMBERS.map((p) => (
                  <th
                    key={p}
                    className="border border-border px-2 py-2 text-center font-bold min-w-[85px]"
                  >
                    {p}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {workingDays.length === 0 ? (
                <tr>
                  <td
                    colSpan={9}
                    className="border border-border px-4 py-8 text-center text-muted-foreground"
                  >
                    No attendance records logged for this month yet.
                  </td>
                </tr>
              ) : (
                workingDays.map((wd) => (
                  <tr key={wd.date} className="hover:bg-muted/20">
                    <td className="border border-border px-2 py-2 text-center font-mono font-bold whitespace-nowrap bg-muted/20">
                      {wd.date}
                    </td>
                    {wd.periods.map((p) => (
                      <td
                        key={p.periodNum}
                        className="border border-border p-0 text-center align-top"
                      >
                        <div
                          className={`px-1.5 py-1 font-bold text-[11px] border-b border-border ${
                            p.status === 'present'
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : p.status === 'absent'
                                ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                                : p.status === 'replaced'
                                  ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                  : 'text-muted-foreground'
                          }`}
                        >
                          {p.usthadLabel}
                        </div>
                        <div className="px-1.5 py-1 text-[11px] font-medium text-rose-600 dark:text-rose-400 min-h-[22px]">
                          {p.absentRolls.length > 0
                            ? p.absentRolls.join(', ')
                            : '—'}
                        </div>
                      </td>
                    ))}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Student Monthly Summary with Half-Day Rule */}
      <div className="bg-card border border-border rounded-lg shadow-xs overflow-hidden">
        <div className="px-4 py-2.5 bg-muted/60 border-b border-border flex flex-col sm:flex-row sm:items-center justify-between gap-1">
          <span className="font-bold text-xs text-foreground">
            Student Monthly Attendance Summary
          </span>
          <span className="text-[11px] text-muted-foreground">
            Rule: 4–7 absent periods/day = 0.5 day deducted • 8/day = 1.0 day •
            Every 5 scattered periods = 0.5 day • Official &amp; Medical =
            Present
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <thead className="bg-muted">
              <tr>
                <th className="border border-border px-2.5 py-2 text-center font-bold w-14">
                  Roll
                </th>
                <th className="border border-border px-2.5 py-2 text-left font-bold w-24">
                  CIC No
                </th>
                <th className="border border-border px-2.5 py-2 text-left font-bold">
                  Student Name
                </th>
                <th className="border border-border px-2 py-2 text-center font-bold">
                  Working Days
                </th>
                <th className="border border-border px-2 py-2 text-center font-bold">
                  Absent Periods
                </th>
                <th className="border border-border px-2 py-2 text-center font-bold">
                  Official
                </th>
                <th className="border border-border px-2 py-2 text-center font-bold">
                  Medical
                </th>
                <th className="border border-border px-2 py-2 text-center font-bold">
                  Deducted Days
                </th>
                <th className="border border-border px-2 py-2 text-center font-bold">
                  Net Present Days
                </th>
              </tr>
            </thead>
            <tbody>
              {studentSummaries.map((st) => (
                <tr key={st.cicno} className="hover:bg-muted/20">
                  <td className="border border-border px-2.5 py-1.5 text-center font-bold text-muted-foreground">
                    {st.rollNo}
                  </td>
                  <td className="border border-border px-2.5 py-1.5 font-mono font-semibold">
                    {st.cicno}
                  </td>
                  <td className="border border-border px-2.5 py-1.5 font-medium">
                    {st.name}
                  </td>
                  <td className="border border-border px-2 py-1.5 text-center font-semibold">
                    {st.workingDaysCount}
                  </td>
                  <td className="border border-border px-2 py-1.5 text-center font-semibold text-rose-600 dark:text-rose-400">
                    {st.totalAbsentPeriods}
                  </td>
                  <td className="border border-border px-2 py-1.5 text-center font-semibold text-sky-600 dark:text-sky-400">
                    {st.officialPeriods}
                  </td>
                  <td className="border border-border px-2 py-1.5 text-center font-semibold text-violet-600 dark:text-violet-400">
                    {st.medicalPeriods}
                  </td>
                  <td className="border border-border px-2 py-1.5 text-center font-bold text-amber-700 dark:text-amber-300">
                    {st.deductedDays.toFixed(1)}
                  </td>
                  <td className="border border-border px-2 py-1.5 text-center font-bold text-emerald-700 dark:text-emerald-300">
                    {st.netPresentDays.toFixed(1)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
