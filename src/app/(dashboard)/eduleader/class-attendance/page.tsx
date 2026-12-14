import { createClient } from '@/utils/supabase/server';
import { redirect } from 'next/navigation';
import { getKeralaDateString } from '@/utils/kerala-time';
import { DEFAULT_CLASSES } from '@/lib/timetable/constants';
import {
  DayCode,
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
import EduLeaderClassAttendanceClient from './client-page';

export const revalidate = 0;

export default async function EduLeaderClassAttendancePage() {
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

  const isEdu =
    profile?.role === 'eduleader' ||
    profile?.designation?.toLowerCase().includes('academic') ||
    profile?.role === 'clgleader';
  if (!profile || !isEdu) redirect('/');

  const todayDate = getKeralaDateString();

  const [
    studentsRes,
    configRes,
    ttRes,
    subjRes,
    calRes,
    logsRes,
    attsRes,
    unlocksRes,
  ] = await Promise.all([
    supabase
      .from('students')
      .select('cicno, name, class')
      .order('cicno', { ascending: true }),
    supabase.from('tt_config').select('*').eq('id', 'default').maybeSingle(),
    supabase.from('tt_timetables').select('*').eq('is_active', true),
    supabase.from('tt_subjects').select('*').order('code', { ascending: true }),
    supabase.from('wafy_calendar').select('*'),
    supabase.from('tt_period_logs').select('*').order('date', { ascending: true }),
    supabase
      .from('tt_student_period_attendance')
      .select('*')
      .order('date', { ascending: true }),
    supabase
      .from('tt_attendance_unlocks')
      .select('*')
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

  const students = ((studentsRes.data || []) as StudentBasic[]).sort((a, b) =>
    a.cicno.localeCompare(b.cicno, undefined, { numeric: true })
  );

  return (
    <EduLeaderClassAttendanceClient
      todayDate={todayDate}
      classes={DEFAULT_CLASSES}
      students={students}
      config={config}
      timetables={(ttRes.data || []) as TimetableRecord[]}
      subjects={(subjRes.data || []) as Subject[]}
      calendarRows={(calRes.data || []) as CalendarDayRow[]}
      logs={(logsRes.data || []) as PeriodLogRow[]}
      atts={(attsRes.data || []) as StudentPeriodAttRow[]}
      initialUnlocks={(unlocksRes.data || []) as any[]}
    />
  );
}
