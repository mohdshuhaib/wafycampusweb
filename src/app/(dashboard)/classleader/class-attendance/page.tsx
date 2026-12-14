import { createClient } from '@/utils/supabase/server';
import { redirect } from 'next/navigation';
import { getKeralaDateString, getKeralaTimeString } from '@/utils/kerala-time';
import {
  DayCode,
  Subject,
  TimetableConfig,
  TimetableRecord,
  Usthad,
} from '@/lib/timetable/types';
import {
  CalendarDayRow,
  PeriodLogRow,
  StudentBasic,
  StudentPeriodAttRow,
} from '@/lib/timetable/attendance-reports';
import ClassAttendanceClient from './client-page';

export const revalidate = 0;

export default async function ClassAttendancePage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect('/login');

  const { data: profile } = await supabase
    .from('profiles')
    .select('role, designation')
    .eq('id', user.id)
    .single();

  if (
    !profile ||
    (profile.role !== 'classleader' &&
      profile.role !== 'eduleader' &&
      profile.role !== 'clgleader')
  ) {
    redirect('/');
  }

  const className = (profile.designation || '').trim();
  const todayDate = getKeralaDateString();
  const currentTime = getKeralaTimeString();

  const [
    studentsRes,
    configRes,
    ttRes,
    subjRes,
    usthadRes,
    calRes,
    logsRes,
    attsRes,
    unlocksRes,
  ] = await Promise.all([
    supabase
      .from('students')
      .select('cicno, name, class')
      .eq('class', className)
      .order('cicno', { ascending: true }),
    supabase.from('tt_config').select('*').eq('id', 'default').maybeSingle(),
    supabase.from('tt_timetables').select('*').eq('is_active', true),
    supabase.from('tt_subjects').select('*').order('code', { ascending: true }),
    supabase.from('tt_usthads').select('*').order('code', { ascending: true }),
    supabase.from('wafy_calendar').select('*'),
    supabase
      .from('tt_period_logs')
      .select('*')
      .eq('class_name', className)
      .order('date', { ascending: true }),
    supabase
      .from('tt_student_period_attendance')
      .select('*')
      .eq('class_name', className)
      .order('date', { ascending: true }),
    supabase
      .from('tt_attendance_unlocks')
      .select('date')
      .in('class_name', [className, 'ALL'])
      .order('date', { ascending: false }),
  ]);

  const config: TimetableConfig = configRes.data
    ? {
        id: configRes.data.id,
        leave_day: configRes.data.leave_day as DayCode,
        days_order: configRes.data.days_order as DayCode[],
      }
    : {
        id: 'default',
        leave_day: 'SUN',
        days_order: ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'],
      };

  const studentsSorted = ((studentsRes.data || []) as StudentBasic[]).sort(
    (a, b) => a.cicno.localeCompare(b.cicno, undefined, { numeric: true })
  );

  const unlockedDates = Array.from(
    new Set((unlocksRes.data || []).map((u: any) => String(u.date)))
  ).filter((d) => d !== todayDate);

  return (
    <ClassAttendanceClient
      className={className}
      userRole={profile.role}
      todayDate={todayDate}
      currentTime={currentTime}
      unlockedDates={unlockedDates}
      students={studentsSorted}
      config={config}
      timetables={(ttRes.data || []) as TimetableRecord[]}
      subjects={(subjRes.data || []) as Subject[]}
      usthads={(usthadRes.data || []) as Usthad[]}
      calendarRows={(calRes.data || []) as CalendarDayRow[]}
      initialLogs={(logsRes.data || []) as PeriodLogRow[]}
      initialAtts={(attsRes.data || []) as StudentPeriodAttRow[]}
    />
  );
}
