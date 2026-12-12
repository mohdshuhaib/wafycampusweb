'use server';

import { createClient } from '@/utils/supabase/server';
import { getSubjectTargetClasses } from '@/lib/timetable/constants';
import { Subject } from '@/lib/timetable/types';
import { revalidatePath } from 'next/cache';

export async function updateSubjectPages({
  subjectId,
  teacherKey,
  pages,
}: {
  subjectId: string;
  teacherKey: string;
  pages: number | null;
}) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return { success: false, data: null, error: 'Unauthorized' };

    const { data: profile } = await supabase
      .from('profiles')
      .select('role, designation')
      .eq('id', user.id)
      .single();

    const allowed =
      profile?.role === 'classleader' ||
      profile?.role === 'eduleader' ||
      profile?.role === 'clgleader';
    if (!profile || !allowed) {
      return { success: false, data: null, error: 'Unauthorized role' };
    }

    const { data: subj, error: fetchErr } = await supabase
      .from('tt_subjects')
      .select('*')
      .eq('id', subjectId)
      .single();

    if (fetchErr || !subj) {
      return { success: false, data: null, error: 'Subject not found' };
    }

    if (subj.type !== 'book') {
      return {
        success: false,
        data: null,
        error: 'Pages cannot be edited for paper subjects.',
      };
    }

    if (profile.role === 'classleader') {
      const clsName = (profile.designation || '').trim();
      const targets = getSubjectTargetClasses(subj as Subject);
      if (!targets.includes(clsName)) {
        return {
          success: false,
          data: null,
          error: 'This subject does not belong to your class.',
        };
      }
    }

    const currentMap: Record<string, number> = {
      ...(subj.pages_by_teacher || {}),
    };
    const key = teacherKey.trim() || 'DEFAULT';
    if (pages === null || isNaN(pages) || pages < 0) {
      delete currentMap[key];
    } else {
      currentMap[key] = Math.floor(pages);
    }

    const { data: updated, error: updateErr } = await supabase
      .from('tt_subjects')
      .update({
        pages_by_teacher: currentMap,
        updated_at: new Date().toISOString(),
      })
      .eq('id', subjectId)
      .select()
      .single();

    if (updateErr) {
      return { success: false, data: null, error: updateErr.message };
    }

    revalidatePath('/classleader/subjects');
    return { success: true, data: updated as Subject, error: null };
  } catch (err: any) {
    return {
      success: false,
      data: null,
      error: err.message || 'Failed to update subject pages',
    };
  }
}
