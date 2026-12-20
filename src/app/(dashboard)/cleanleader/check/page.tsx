import { createClient } from '@/utils/supabase/server';
import { redirect } from 'next/navigation';
import { getKeralaDateString } from '@/utils/kerala-time';
import CheckClient from './client-page';

export const revalidate = 0;

export default async function CheckPage({
  searchParams,
}: {
  searchParams: Promise<{ dateId?: string }>;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect('/login');

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single();
  if (!profile || profile.role !== 'cleanleader') redirect('/');

  const sp = await searchParams;
  const todayStr = getKeralaDateString();

  // Fetch available cleaning dates
  const { data: datesData } = await supabase
    .from('cleaning_dates')
    .select('id, date')
    .order('date', { ascending: false })
    .limit(30);

  const dates = datesData || [];
  const todayMatch = dates.find((d) => d.date === todayStr);
  const pastOrTodayMatch = dates.find((d) => d.date <= todayStr);
  const currentDateId =
    sp.dateId ||
    todayMatch?.id ||
    pastOrTodayMatch?.id ||
    (dates.length > 0 ? dates[0].id : '');
  const currentDate = dates.find((d) => d.id === currentDateId) || null;

  let placesData: any[] = [];

  if (currentDate) {
    const { data: assignments } = await supabase
      .from('student_cleaning_assignments')
      .select(
        'id, place_id, is_cleaned, cleaning_status, requested_at, student_cicno, students(name, class)'
      )
      .eq('date_id', currentDate.id);

    const placeIds = Array.from(
      new Set(assignments?.map((a) => a.place_id) || [])
    );

    if (placeIds.length > 0) {
      const { data: places } = await supabase
        .from('cleaning_places')
        .select('id, name, block, floor')
        .in('id', placeIds);

      if (places && assignments) {
        placesData = places.map((p) => {
          const pAssigns = assignments.filter((a) => a.place_id === p.id);
          const mappedAssignments = pAssigns.map((a: any) => {
            const studentObj = Array.isArray(a.students)
              ? a.students[0]
              : a.students;
            const cStatus =
              a.cleaning_status || (a.is_cleaned ? 'accepted' : 'pending');
            return {
              id: a.id,
              student_cicno: a.student_cicno,
              is_cleaned: cStatus === 'accepted',
              cleaning_status: cStatus,
              requested_at: a.requested_at || null,
              students: {
                name: studentObj?.name || 'Unknown',
                class: studentObj?.class || 'Unknown',
              },
            };
          });
          const assignedCount = mappedAssignments.length;
          const acceptedCount = mappedAssignments.filter(
            (a) => a.cleaning_status === 'accepted'
          ).length;
          const isFullCleaned =
            assignedCount > 0 && acceptedCount === assignedCount;

          return {
            id: p.id,
            name: p.name,
            block: p.block,
            floor: p.floor,
            assignments: mappedAssignments,
            assignedCount,
            cleanedCount: acceptedCount,
            isFullCleaned,
            cleaned: isFullCleaned,
          };
        });
      }
    }
  }

  return (
    <CheckClient
      placesData={placesData}
      dates={dates}
      dateId={currentDate?.id || ''}
      dateStr={
        currentDate
          ? new Date(currentDate.date).toLocaleDateString('en-GB')
          : ''
      }
    />
  );
}
