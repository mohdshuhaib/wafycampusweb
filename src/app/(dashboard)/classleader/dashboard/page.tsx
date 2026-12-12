import { createClient } from '@/utils/supabase/server';
import { redirect } from 'next/navigation';
import {
  DayCode,
  Subject,
  TimetableConfig,
  TimetableRecord,
  Usthad,
} from '@/lib/timetable/types';
import ClassLeaderDashboardClient from './client-page';

export const revalidate = 0;

function getTodayKeralaDayCode(): DayCode {
  const shortDay = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    weekday: 'short',
  })
    .format(new Date())
    .toUpperCase();

  const valid: DayCode[] = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
  return valid.includes(shortDay as DayCode) ? (shortDay as DayCode) : 'MON';
}

export default async function ClassLeaderDashboard() {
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
  const todayDayCode = getTodayKeralaDayCode();

  const [configRes, ttRes, subjRes, usthadRes] = await Promise.all([
    supabase.from('tt_config').select('*').eq('id', 'default').maybeSingle(),
    supabase.from('tt_timetables').select('*').eq('is_active', true),
    supabase.from('tt_subjects').select('*').order('code', { ascending: true }),
    supabase.from('tt_usthads').select('*').order('code', { ascending: true }),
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

  return (
    <ClassLeaderDashboardClient
      className={className}
      todayDayCode={todayDayCode}
      config={config}
      timetables={(ttRes.data || []) as TimetableRecord[]}
      subjects={(subjRes.data || []) as Subject[]}
      usthads={(usthadRes.data || []) as Usthad[]}
    />
  );
}
