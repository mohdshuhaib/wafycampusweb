import { createClient } from '@/utils/supabase/server';
import { redirect } from 'next/navigation';
import CollegeLeaderAttendanceClient from './client-page';
import { getKeralaDateString } from '@/utils/kerala-time';

export const revalidate = 0;

export default async function CollegeLeaderAttendancePage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) redirect('/login');

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single();

  if (!profile || profile.role !== 'clgleader') redirect('/');

  // Calculate 45-day cutoff to minimize Supabase egress and load time
  const cutoffDate = new Date();
  cutoffDate.setDate(cutoffDate.getDate() - 45);
  const cutoffStr = getKeralaDateString(cutoffDate);

  // Run all queries in parallel
  const [
    studentsRes,
    calendarRes,
    schedulesRes,
    recordsRes,
    unlocksRes,
    specialRes,
    specialClassStatusRes,
    specialRecordsRes,
  ] = await Promise.all([
    supabase
      .from('students')
      .select('cicno, name, class, batch, number')
      .order('cicno', { ascending: true }),
    supabase
      .from('wafy_calendar')
      .select('month_name, day, status')
      .in('status', ['leave', 'wafy-leave']),
    supabase
      .from('day_attendance_schedules')
      .select('*')
      .gte('date', cutoffStr),
    supabase
      .from('day_attendance_records')
      .select('*')
      .gte('date', cutoffStr)
      .order('created_at', { ascending: false }),
    supabase
      .from('day_attendance_class_unlocks')
      .select('*')
      .gte('date', cutoffStr),
    supabase
      .from('special_attendances')
      .select('*')
      .order('date', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(30),
    supabase
      .from('special_attendance_class_status')
      .select('*')
      .limit(400),
    supabase
      .from('special_attendance_records')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(2000),
  ]);

  const students = studentsRes.data || [];
  const exceptionsMap = new Set<string>();
  (calendarRes.data || []).forEach(e => {
    exceptionsMap.add(`${e.month_name}_${e.day}`);
  });
  const schedules = schedulesRes.data || [];
  const dayRecords = recordsRes.data || [];
  const dayUnlocks = unlocksRes.data || [];
  const specialAttendances = specialRes.data || [];
  const specialClassStatuses = specialClassStatusRes.data || [];
  const specialRecords = specialRecordsRes.data || [];

  return (
    <CollegeLeaderAttendanceClient
      students={students}
      schedules={schedules}
      dayRecords={dayRecords}
      dayUnlocks={dayUnlocks}
      specialAttendances={specialAttendances}
      specialClassStatuses={specialClassStatuses}
      specialRecords={specialRecords}
      calendarLeaveKeys={Array.from(exceptionsMap)}
    />
  );
}
