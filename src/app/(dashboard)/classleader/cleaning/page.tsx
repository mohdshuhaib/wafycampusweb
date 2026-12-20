import { createClient } from '@/utils/supabase/server';
import { redirect } from 'next/navigation';
import ClassCleaningClient from './client-page';

export const revalidate = 0; // Don't cache dashboards tightly

export default async function ClassCleaningPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) redirect('/login');

  const { data: profile } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .single();

  if (!profile || profile.role !== 'classleader') redirect('/');

  const userClass = profile.designation;

  // Get Latest Date
  const { data: latestDate } = await supabase
    .from('cleaning_dates')
    .select('*')
    .order('date', { ascending: false })
    .limit(1)
    .single();

  if (!latestDate) {
    return <ClassCleaningClient dateId="" dateStr="" userClass={userClass} students={[]} places={[]} assignments={[]} statuses={[]} allHistoricalAssignments={[]} allDates={[]} />;
  }

  // Get students of this class
  const { data: students } = await supabase
    .from('students')
    .select('cicno, name, class, is_exceptional')
    .eq('class', userClass)
    .order('name');

  // Get places assigned to this class for this date
  const { data: classAssignments } = await supabase
    .from('class_assignments')
    .select('place_id')
    .eq('date_id', latestDate.id)
    .eq('class_name', userClass);

  const placeIds = classAssignments?.map(ca => ca.place_id) || [];

  let places: any[] = [];
  if (placeIds.length > 0) {
    const { data: pData } = await supabase
      .from('cleaning_places')
      .select('id, name, count')
      .in('id', placeIds);
    places = pData || [];
  }

  // Get student statuses, current assignments, all historical assignments, and all dates for turn queue calculation
  const studentCicnos = students?.map(s => s.cicno) || [];
  let statuses: any[] = [];
  let assignments: any[] = [];
  let allHistoricalAssignments: any[] = [];
  let allDates: any[] = [];

  const [datesReq, statusReq, assignReq, historyReq] = await Promise.all([
    supabase.from('cleaning_dates').select('id, date').order('date', { ascending: false }),
    studentCicnos.length > 0
      ? supabase.from('student_statuses').select('*').eq('date_id', latestDate.id).in('student_cicno', studentCicnos)
      : Promise.resolve({ data: [] }),
    studentCicnos.length > 0
      ? supabase.from('student_cleaning_assignments').select('*').eq('date_id', latestDate.id).in('student_cicno', studentCicnos)
      : Promise.resolve({ data: [] }),
    studentCicnos.length > 0
      ? supabase.from('student_cleaning_assignments').select('student_cicno, date_id').in('student_cicno', studentCicnos)
      : Promise.resolve({ data: [] })
  ]);

  allDates = datesReq.data || [];
  statuses = statusReq.data || [];
  assignments = assignReq.data || [];
  allHistoricalAssignments = historyReq.data || [];

  return (
    <ClassCleaningClient 
      dateId={latestDate.id} 
      dateStr={new Date(latestDate.date).toLocaleDateString('en-GB')}
      userClass={userClass}
      students={students || []}
      places={places}
      assignments={assignments}
      statuses={statuses}
      allHistoricalAssignments={allHistoricalAssignments}
      allDates={allDates}
    />
  );
}
