import { createClient } from '@/utils/supabase/server';
import { redirect } from 'next/navigation';
import { getSubjectTargetClasses } from '@/lib/timetable/constants';
import { Subject, Usthad } from '@/lib/timetable/types';
import ClassLeaderSubjectsClient from './client-page';

export const revalidate = 0;

export default async function ClassLeaderSubjectsPage() {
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

  const [subjRes, usthadRes] = await Promise.all([
    supabase.from('tt_subjects').select('*').order('code', { ascending: true }),
    supabase.from('tt_usthads').select('*').order('code', { ascending: true }),
  ]);

  const allSubjects = (subjRes.data || []) as Subject[];
  const usthads = (usthadRes.data || []) as Usthad[];

  // Filter subjects belonging to this classleader's class (including COM & shared classes)
  const classSubjects =
    profile.role === 'classleader'
      ? allSubjects.filter((s) =>
          getSubjectTargetClasses(s).includes(className)
        )
      : allSubjects;

  return (
    <ClassLeaderSubjectsClient
      className={className}
      initialSubjects={classSubjects}
      usthads={usthads}
    />
  );
}
