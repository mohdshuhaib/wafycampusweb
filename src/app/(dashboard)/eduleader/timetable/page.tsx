import { createClient } from '@/utils/supabase/server';
import { redirect } from 'next/navigation';
import { DEFAULT_CLASSES } from '@/lib/timetable/constants';
import {
  DayCode,
  Subject,
  TimetableConfig,
  TimetableRecord,
  Usthad,
} from '@/lib/timetable/types';
import TimetableViewClient from './client-page';

export const revalidate = 0;

export default async function TimetablePage() {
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

  // Single parallel batch without duplicate auth.getUser() roundtrip
  const [configRes, usthadRes, subjectRes, ttRes, profilesRes] =
    await Promise.all([
      supabase.from('tt_config').select('id, leave_day, days_order').eq('id', 'default').maybeSingle(),
      supabase.from('tt_usthads').select('id, code, name, max_per_day').order('code', { ascending: true }),
      supabase.from('tt_subjects').select('id, code, name, short, classes, year, sem, period_week, teacher_short, type, status').order('code', { ascending: true }),
      supabase.from('tt_timetables').select('*').eq('is_active', true),
      supabase.from('profiles').select('designation').eq('role', 'classleader'),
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

  const dbClasses = (profilesRes.data || [])
    .map((p: any) => (p.designation || '').trim())
    .filter(Boolean);
  const mergedClasses = [...DEFAULT_CLASSES];
  for (const c of dbClasses) {
    if (!mergedClasses.includes(c)) mergedClasses.push(c);
  }

  return (
    <TimetableViewClient
      config={config}
      usthads={(usthadRes.data || []).map((u: any) => ({ ...u, availability: {} })) as Usthad[]}
      subjects={(subjectRes.data || []) as Subject[]}
      timetables={(ttRes.data || []) as TimetableRecord[]}
      classes={mergedClasses}
    />
  );
}
