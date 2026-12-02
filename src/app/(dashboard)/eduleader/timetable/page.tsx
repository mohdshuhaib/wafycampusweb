import { createClient } from '@/utils/supabase/server';
import { redirect } from 'next/navigation';
import { getTimetableInitialData } from './actions';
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

  const initialData = await getTimetableInitialData();

  return (
    <TimetableViewClient
      config={initialData.config}
      usthads={initialData.usthads}
      subjects={initialData.subjects}
      timetables={initialData.timetables}
      classes={initialData.classes}
    />
  );
}
