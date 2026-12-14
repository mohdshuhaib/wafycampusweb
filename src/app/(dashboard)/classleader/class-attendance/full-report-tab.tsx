'use client';

import { useState, useMemo } from 'react';
import { FileDown } from 'lucide-react';
import { exportFullReportPdf } from '@/lib/timetable/report-pdf-export';
import {
  buildFullReportRows,
  CalendarDayRow,
  getSemFromMonthIndex,
  PeriodLogRow,
  SEM1_MONTHS,
  SEM2_MONTHS,
} from '@/lib/timetable/attendance-reports';
import {
  Subject,
  TimetableConfig,
  TimetableRecord,
} from '@/lib/timetable/types';

type Props = {
  className: string;
  todayDate: string;
  config: TimetableConfig;
  timetables: TimetableRecord[];
  subjects: Subject[];
  logs: PeriodLogRow[];
  calendarRows: CalendarDayRow[];
};

export default function FullReportTab({
  className,
  todayDate,
  config,
  timetables,
  subjects,
  logs,
  calendarRows,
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

  const activeGrid = useMemo(
    () => timetables.find((t) => t.sem === sem && t.is_active)?.grid || null,
    [timetables, sem]
  );

  const reportRows = useMemo(
    () =>
      buildFullReportRows({
        className,
        sem,
        selectedMonthIndex,
        subjects,
        grid: activeGrid,
        periodLogs: logs,
        calendarRows,
        config,
      }),
    [
      className,
      sem,
      selectedMonthIndex,
      subjects,
      activeGrid,
      logs,
      calendarRows,
      config,
    ]
  );

  const rotatedCols = ['TR', 'SB', 'TPgS', 'TLP/W', 'TPg/W'];

  return (
    <div className="space-y-4">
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
              exportFullReportPdf({
                className,
                sem,
                monthName: mName,
                rows: reportRows,
              });
            }}
            disabled={reportRows.length === 0}
            className="ml-1 flex items-center gap-1.5 px-3 py-1 rounded bg-primary text-primary-foreground text-xs font-semibold hover:brightness-95 disabled:opacity-50"
          >
            <FileDown className="w-3.5 h-3.5" /> Export PDF
          </button>
        </div>
      </div>

      {/* 12-Main-Heading Portion & Period Matrix */}
      <div className="bg-card border border-border rounded-lg shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-[11px]">
            <thead>
              {/* Row 1: 12 Main Headings */}
              <tr className="bg-teal-700 text-white">
                {rotatedCols.map((col) => (
                  <th
                    key={col}
                    rowSpan={3}
                    className="border border-teal-800 px-1 py-2 text-center font-bold align-bottom w-9"
                  >
                    <div
                      className="mx-auto flex items-center justify-center h-16"
                      style={{
                        writingMode: 'vertical-rl',
                        transform: 'rotate(180deg)',
                      }}
                    >
                      {col}
                    </div>
                  </th>
                ))}

                {['WK-1', 'WK-2', 'WK-3', 'WK-4', 'WK-5'].map((wk) => (
                  <th
                    key={wk}
                    colSpan={2}
                    rowSpan={2}
                    className="border border-teal-800 px-1.5 py-1.5 text-center font-bold"
                  >
                    {wk}
                  </th>
                ))}

                <th
                  colSpan={4}
                  className="border border-teal-800 px-2 py-1.5 text-center font-bold bg-amber-600 text-white"
                >
                  Period
                </th>
                <th
                  colSpan={4}
                  className="border border-teal-800 px-2 py-1.5 text-center font-bold bg-sky-700 text-white"
                >
                  Page
                </th>
              </tr>

              {/* Row 2: Month / Semester subheadings for Period & Page */}
              <tr className="bg-teal-600/20 dark:bg-teal-950/40 text-foreground">
                <th
                  colSpan={2}
                  className="border border-border px-1.5 py-1 text-center font-bold"
                >
                  Month
                </th>
                <th
                  colSpan={2}
                  className="border border-border px-1.5 py-1 text-center font-bold"
                >
                  Semester
                </th>
                <th
                  colSpan={2}
                  className="border border-border px-1.5 py-1 text-center font-bold"
                >
                  Month
                </th>
                <th
                  colSpan={2}
                  className="border border-border px-1.5 py-1 text-center font-bold"
                >
                  Semester
                </th>
              </tr>

              {/* Row 3: P.STS / Pg.STS & TL / STS */}
              <tr className="bg-muted text-muted-foreground">
                {[1, 2, 3, 4, 5].map((wk) => (
                  <FragmentWeekSubHeaders key={wk} />
                ))}
                <th className="border border-border px-1.5 py-1 text-center font-bold">
                  TL
                </th>
                <th className="border border-border px-1.5 py-1 text-center font-bold">
                  STS
                </th>
                <th className="border border-border px-1.5 py-1 text-center font-bold">
                  TL
                </th>
                <th className="border border-border px-1.5 py-1 text-center font-bold">
                  STS
                </th>
                <th className="border border-border px-1.5 py-1 text-center font-bold">
                  TL
                </th>
                <th className="border border-border px-1.5 py-1 text-center font-bold">
                  STS
                </th>
                <th className="border border-border px-1.5 py-1 text-center font-bold">
                  TL
                </th>
                <th className="border border-border px-1.5 py-1 text-center font-bold">
                  STS
                </th>
              </tr>
            </thead>
            <tbody>
              {reportRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={23}
                    className="border border-border px-4 py-8 text-center text-muted-foreground"
                  >
                    No active subjects found for {className} ({sem}).
                  </td>
                </tr>
              ) : (
                reportRows.map((r) => (
                  <tr
                    key={r.rowKey}
                    className={`hover:bg-muted/20 ${
                      r.type === 'paper' ? 'bg-muted/15' : ''
                    }`}
                  >
                    <td className="border border-border px-1.5 py-1.5 text-center font-bold text-primary whitespace-nowrap">
                      {r.tr}
                    </td>
                    <td
                      dir="rtl"
                      className="border border-border px-2 py-1.5 text-right font-tajawal text-xs font-bold whitespace-nowrap"
                    >
                      {r.sb}
                    </td>
                    <td className="border border-border px-1.5 py-1.5 text-center font-semibold">
                      {r.type === 'paper' ? '-' : (r.tpgs ?? '-')}
                    </td>
                    <td className="border border-border px-1.5 py-1.5 text-center font-semibold">
                      {r.tlpw}
                    </td>
                    <td className="border border-border px-1.5 py-1.5 text-center font-semibold">
                      {r.type === 'paper' ? '-' : (r.tpgw ?? '-')}
                    </td>

                    {r.weeks.map((w, idx) => (
                      <FragmentWeekCells
                        key={idx}
                        pSts={w.pSts}
                        pgSts={r.type === 'paper' ? null : w.pgSts}
                        isPaper={r.type === 'paper'}
                      />
                    ))}

                    <td className="border border-border px-1.5 py-1.5 text-center font-medium">
                      {r.periodMonthTl}
                    </td>
                    <td className="border border-border px-1.5 py-1.5 text-center font-bold text-emerald-700 dark:text-emerald-400">
                      {r.periodMonthSts}
                    </td>
                    <td className="border border-border px-1.5 py-1.5 text-center font-medium">
                      {r.periodSemTl}
                    </td>
                    <td className="border border-border px-1.5 py-1.5 text-center font-bold text-emerald-700 dark:text-emerald-400">
                      {r.periodSemSts}
                    </td>

                    <td className="border border-border px-1.5 py-1.5 text-center font-medium">
                      {r.type === 'paper' ? '-' : (r.pageMonthTl ?? '-')}
                    </td>
                    <td className="border border-border px-1.5 py-1.5 text-center font-bold text-sky-700 dark:text-sky-400">
                      {r.type === 'paper' ? '-' : (r.pageMonthSts ?? '-')}
                    </td>
                    <td className="border border-border px-1.5 py-1.5 text-center font-medium">
                      {r.type === 'paper' ? '-' : (r.pageSemTl ?? '-')}
                    </td>
                    <td className="border border-border px-1.5 py-1.5 text-center font-bold text-sky-700 dark:text-sky-400">
                      {r.type === 'paper' ? '-' : (r.pageSemSts ?? '-')}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function FragmentWeekSubHeaders() {
  return (
    <>
      <th className="border border-border px-1 py-1 text-center font-semibold whitespace-nowrap">
        P.STS
      </th>
      <th className="border border-border px-1 py-1 text-center font-semibold whitespace-nowrap">
        Pg.STS
      </th>
    </>
  );
}

function FragmentWeekCells({
  pSts,
  pgSts,
  isPaper,
}: {
  pSts: number;
  pgSts: number | null;
  isPaper: boolean;
}) {
  return (
    <>
      <td className="border border-border px-1 py-1.5 text-center font-semibold">
        {pSts}
      </td>
      <td className="border border-border px-1 py-1.5 text-center font-semibold text-muted-foreground">
        {isPaper ? '-' : (pgSts ?? 0)}
      </td>
    </>
  );
}
