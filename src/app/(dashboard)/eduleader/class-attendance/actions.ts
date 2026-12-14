'use server';

import { createClient } from '@/utils/supabase/server';
import { revalidatePath } from 'next/cache';

async function requireEduLeader() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { supabase: null, user: null, error: 'Unauthorized' };

  const { data: profile } = await supabase
    .from('profiles')
    .select('role, designation')
    .eq('id', user.id)
    .single();

  const isEdu =
    profile?.role === 'eduleader' ||
    profile?.designation?.toLowerCase().includes('academic') ||
    profile?.role === 'clgleader';

  if (!profile || !isEdu) {
    return { supabase: null, user: null, error: 'Unauthorized role' };
  }

  return { supabase, user, error: null };
}

export async function unlockAttendanceDate({
  date,
  className,
}: {
  date: string;
  className: string; // 'ALL' or specific class
}) {
  const { supabase, user, error } = await requireEduLeader();
  if (!supabase || !user) return { success: false, data: null, error };

  if (!date) return { success: false, data: null, error: 'Date is required' };

  const { data, error: dbError } = await supabase
    .from('tt_attendance_unlocks')
    .upsert(
      {
        date,
        class_name: className,
        unlocked_by: user.id,
      },
      { onConflict: 'date,class_name' }
    )
    .select()
    .single();

  if (dbError) return { success: false, data: null, error: dbError.message };

  revalidatePath('/eduleader/class-attendance');
  revalidatePath('/classleader/class-attendance');
  return { success: true, data, error: null };
}

export async function revokeAttendanceUnlock(id: string) {
  const { supabase, error } = await requireEduLeader();
  if (!supabase) return { success: false, error };

  const { error: dbError } = await supabase
    .from('tt_attendance_unlocks')
    .delete()
    .eq('id', id);

  if (dbError) return { success: false, error: dbError.message };

  revalidatePath('/eduleader/class-attendance');
  revalidatePath('/classleader/class-attendance');
  return { success: true, error: null };
}
