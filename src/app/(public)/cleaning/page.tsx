import { createClient } from '@/utils/supabase/server';
import { getKeralaDateString } from '@/utils/kerala-time';
import ClientCleaningPage from './client-page';

export const revalidate = 0;

export default async function PublicCleaningPage({
  searchParams,
}: {
  searchParams: Promise<{ dateId?: string }>;
}) {
  const supabase = await createClient();
  const sp = await searchParams;
  const todayStr = getKeralaDateString();

  // 1. Fetch dates, places, and distinct student classes concurrently in parallel
  const [datesRes, placesRes, classesRes] = await Promise.all([
    supabase
      .from('cleaning_dates')
      .select('id, date')
      .order('date', { ascending: false }),
    supabase
      .from('cleaning_places')
      .select('id, name, block, count')
      .order('name'),
    supabase.from('students').select('class'),
  ]);

  const dates = datesRes.data || [];
  const placesData = placesRes.data || [];
  const allClasses = Array.from(
    new Set(classesRes.data?.map((s) => s.class).filter(Boolean) || [])
  ).sort();

  // Default to today's date; if not present, most recent date <= today; else first date
  const todayMatch = dates.find((d) => d.date === todayStr);
  const pastOrTodayMatch = dates.find((d) => d.date <= todayStr);
  const currentDateId =
    sp.dateId ||
    todayMatch?.id ||
    pastOrTodayMatch?.id ||
    (dates.length > 0 ? dates[0].id : null);
  const currentDate = dates.find((d) => d.id === currentDateId);

  let processedPlaces: any[] = [];

  if (placesData.length > 0) {
    if (currentDate) {
      // 2. Fetch assignments & statuses for this date concurrently in parallel
      const [
        classAssignmentsRes,
        studentAssignmentsRes,
        studentStatusesRes,
      ] = await Promise.all([
        supabase
          .from('class_assignments')
          .select('place_id, class_name')
          .eq('date_id', currentDate.id),
        supabase
          .from('student_cleaning_assignments')
          .select(
            'id, place_id, student_cicno, is_cleaned, cleaning_status, students(name, cicno)'
          )
          .eq('date_id', currentDate.id),
        supabase
          .from('student_statuses')
          .select('student_cicno, status')
          .eq('date_id', currentDate.id),
      ]);

      const classAssignments = classAssignmentsRes.data || [];
      const studentAssignments = studentAssignmentsRes.data || [];
      const statuses = studentStatusesRes.data || [];

      const classMap = new Map<string, string>();
      for (const ca of classAssignments) {
        classMap.set(ca.place_id, ca.class_name);
      }

      const statusMap = new Map<string, string>();
      for (const st of statuses) {
        statusMap.set(String(st.student_cicno), st.status);
      }

      const assignmentsByPlace = new Map<string, any[]>();
      for (const sa of studentAssignments) {
        const list = assignmentsByPlace.get(sa.place_id) || [];
        list.push(sa);
        assignmentsByPlace.set(sa.place_id, list);
      }

      processedPlaces = placesData.map((place) => {
        const classAssigned = classMap.get(place.id) || null;
        const sAssigns = assignmentsByPlace.get(place.id) || [];

        const assignedStudents = sAssigns.map((sa) => {
          const studentObj = Array.isArray(sa.students)
            ? sa.students[0]
            : sa.students;
          const studentName = studentObj?.name || 'Unknown';
          const cicnoStr = String(sa.student_cicno);
          const status = statusMap.get(cicnoStr) || 'present';
          const cleaningStatus:
            | 'pending'
            | 'requested'
            | 'accepted'
            | 'rejected' =
            sa.cleaning_status || (sa.is_cleaned ? 'accepted' : 'pending');

          return {
            assignmentId: sa.id,
            name: studentName,
            cicno: cicnoStr,
            status,
            is_cleaned: cleaningStatus === 'accepted',
            cleaning_status: cleaningStatus,
          };
        });

        const assignedCount = assignedStudents.length;
        const acceptedCount = assignedStudents.filter(
          (s) => s.cleaning_status === 'accepted'
        ).length;
        const anyRejected = assignedStudents.some(
          (s) => s.cleaning_status === 'rejected'
        );
        const isFullCleaned =
          assignedCount > 0 && acceptedCount === assignedCount;

        return {
          id: place.id,
          name: place.name,
          block: place.block,
          count: place.count,
          classAssigned,
          cleaned: isFullCleaned,
          anyRejected,
          assignedCount,
          cleanedCount: acceptedCount,
          isFullCleaned,
          students: assignedStudents,
        };
      });
    } else {
      processedPlaces = placesData.map((place) => ({
        id: place.id,
        name: place.name,
        block: place.block,
        count: place.count,
        classAssigned: null,
        cleaned: false,
        anyRejected: false,
        assignedCount: 0,
        cleanedCount: 0,
        isFullCleaned: false,
        students: [],
      }));
    }
  }

  return (
    <ClientCleaningPage
      places={processedPlaces}
      dates={dates}
      currentDateId={currentDateId || ''}
      allClasses={allClasses}
    />
  );
}
