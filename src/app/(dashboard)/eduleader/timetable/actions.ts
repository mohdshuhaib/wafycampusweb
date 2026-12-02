'use server';

import { createClient } from '@/utils/supabase/server';
import { DEFAULT_CLASSES } from '@/lib/timetable/constants';
import {
  DayCode,
  Subject,
  TimetableConfig,
  TimetableGrid,
  TimetableRecord,
  Usthad,
} from '@/lib/timetable/types';
import { revalidatePath } from 'next/cache';

async function requireEduLeader() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { supabase: null, error: 'Unauthorized' };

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
    return { supabase: null, error: 'Unauthorized role' };
  }

  return { supabase, error: null };
}

export async function getTimetableInitialData() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return {
        config: {
          id: 'default',
          leave_day: 'SUN' as DayCode,
          days_order: ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'] as DayCode[],
        },
        usthads: [] as Usthad[],
        subjects: [] as Subject[],
        timetables: [] as TimetableRecord[],
        classes: DEFAULT_CLASSES,
        error: 'Unauthorized',
      };
    }

    const [configRes, usthadRes, subjectRes, ttRes, profilesRes] =
      await Promise.all([
        supabase.from('tt_config').select('*').eq('id', 'default').maybeSingle(),
        supabase.from('tt_usthads').select('*').order('code', { ascending: true }),
        supabase.from('tt_subjects').select('*').order('code', { ascending: true }),
        supabase
          .from('tt_timetables')
          .select('*')
          .order('updated_at', { ascending: false }),
        supabase
          .from('profiles')
          .select('designation')
          .eq('role', 'classleader'),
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

    // Merge DB classleader designations while preserving canonical order
    const dbClasses = (profilesRes.data || [])
      .map((p: any) => (p.designation || '').trim())
      .filter(Boolean);
    const mergedClasses = [...DEFAULT_CLASSES];
    for (const c of dbClasses) {
      if (!mergedClasses.includes(c)) {
        mergedClasses.push(c);
      }
    }

    return {
      config,
      usthads: (usthadRes.data || []) as Usthad[],
      subjects: (subjectRes.data || []) as Subject[],
      timetables: (ttRes.data || []) as TimetableRecord[],
      classes: mergedClasses,
      error: null,
    };
  } catch (err: any) {
    return {
      config: {
        id: 'default',
        leave_day: 'SUN' as DayCode,
        days_order: ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'] as DayCode[],
      },
      usthads: [] as Usthad[],
      subjects: [] as Subject[],
      timetables: [] as TimetableRecord[],
      classes: DEFAULT_CLASSES,
      error: err.message || 'Failed to load timetable data',
    };
  }
}

export async function saveTimetableConfig(
  leaveDay: DayCode,
  daysOrder: DayCode[]
) {
  const { supabase, error } = await requireEduLeader();
  if (!supabase) return { success: false, error };

  const { error: dbError } = await supabase.from('tt_config').upsert(
    {
      id: 'default',
      leave_day: leaveDay,
      days_order: daysOrder,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'id' }
  );

  if (dbError) return { success: false, error: dbError.message };
  revalidatePath('/eduleader/timetable');
  revalidatePath('/eduleader/timetable/settings');
  return { success: true, error: null };
}

export async function upsertUsthad(payload: {
  id?: string;
  code: string;
  name: string;
  max_per_day: number | null;
  availability: Record<string, boolean>;
}) {
  const { supabase, error } = await requireEduLeader();
  if (!supabase) return { success: false, data: null, error };

  const cleanCode = payload.code.trim().toUpperCase();
  const cleanName = payload.name.trim();
  if (!cleanCode || !cleanName) {
    return { success: false, data: null, error: 'Code and Name are required.' };
  }

  // Check unique code
  const { data: existing } = await supabase
    .from('tt_usthads')
    .select('id')
    .eq('code', cleanCode)
    .maybeSingle();

  if (existing && existing.id !== payload.id) {
    return {
      success: false,
      data: null,
      error: `Usthad code "${cleanCode}" already exists.`,
    };
  }

  if (payload.id) {
    const { data, error: dbError } = await supabase
      .from('tt_usthads')
      .update({
        code: cleanCode,
        name: cleanName,
        max_per_day: payload.max_per_day,
        availability: payload.availability,
        updated_at: new Date().toISOString(),
      })
      .eq('id', payload.id)
      .select()
      .single();

    if (dbError) return { success: false, data: null, error: dbError.message };
    revalidatePath('/eduleader/timetable/settings');
    return { success: true, data: data as Usthad, error: null };
  } else {
    const { data, error: dbError } = await supabase
      .from('tt_usthads')
      .insert({
        code: cleanCode,
        name: cleanName,
        max_per_day: payload.max_per_day,
        availability: payload.availability,
      })
      .select()
      .single();

    if (dbError) return { success: false, data: null, error: dbError.message };
    revalidatePath('/eduleader/timetable/settings');
    return { success: true, data: data as Usthad, error: null };
  }
}

export async function deleteUsthad(id: string) {
  const { supabase, error } = await requireEduLeader();
  if (!supabase) return { success: false, error };

  const { error: dbError } = await supabase
    .from('tt_usthads')
    .delete()
    .eq('id', id);

  if (dbError) return { success: false, error: dbError.message };
  revalidatePath('/eduleader/timetable/settings');
  return { success: true, error: null };
}

export async function upsertSubject(payload: {
  id?: string;
  code: string;
  name: string;
  short: string;
  classes: string;
  year: 'PG-1' | 'PG-2';
  sem: 'SEM-1' | 'SEM-2';
  period_week: number;
  teacher_short: string;
  type: 'book' | 'paper';
  status: 'active' | 'inactive';
}) {
  const { supabase, error } = await requireEduLeader();
  if (!supabase) return { success: false, data: null, error };

  const cleanCode = payload.code.trim().toUpperCase();
  if (!cleanCode || !payload.name.trim() || !payload.short.trim()) {
    return {
      success: false,
      data: null,
      error: 'Code, Name, and Short Name are required.',
    };
  }

  const { data: existing } = await supabase
    .from('tt_subjects')
    .select('id')
    .eq('code', cleanCode)
    .maybeSingle();

  if (existing && existing.id !== payload.id) {
    return {
      success: false,
      data: null,
      error: `Subject code "${cleanCode}" already exists.`,
    };
  }

  const record = {
    code: cleanCode,
    name: payload.name.trim(),
    short: payload.short.trim(),
    classes: payload.classes.trim(),
    year: payload.year,
    sem: payload.sem,
    period_week: Number(payload.period_week) || 1,
    teacher_short: (payload.teacher_short || '').trim(),
    type: payload.type,
    status: payload.status,
    updated_at: new Date().toISOString(),
  };

  if (payload.id) {
    const { data, error: dbError } = await supabase
      .from('tt_subjects')
      .update(record)
      .eq('id', payload.id)
      .select()
      .single();

    if (dbError) return { success: false, data: null, error: dbError.message };
    revalidatePath('/eduleader/timetable/settings');
    return { success: true, data: data as Subject, error: null };
  } else {
    const { data, error: dbError } = await supabase
      .from('tt_subjects')
      .insert(record)
      .select()
      .single();

    if (dbError) return { success: false, data: null, error: dbError.message };
    revalidatePath('/eduleader/timetable/settings');
    return { success: true, data: data as Subject, error: null };
  }
}

export async function deleteSubject(id: string) {
  const { supabase, error } = await requireEduLeader();
  if (!supabase) return { success: false, error };

  const { error: dbError } = await supabase
    .from('tt_subjects')
    .delete()
    .eq('id', id);

  if (dbError) return { success: false, error: dbError.message };
  revalidatePath('/eduleader/timetable/settings');
  return { success: true, error: null };
}

export async function saveTimetable(payload: {
  id?: string;
  sem: 'SEM-1' | 'SEM-2';
  name?: string;
  grid: TimetableGrid;
}) {
  const { supabase, error } = await requireEduLeader();
  if (!supabase) return { success: false, data: null, error };

  // Check if an active timetable exists for this sem
  const { data: existing } = await supabase
    .from('tt_timetables')
    .select('id')
    .eq('sem', payload.sem)
    .eq('is_active', true)
    .maybeSingle();

  const targetId = payload.id || existing?.id;

  if (targetId) {
    const { data, error: dbError } = await supabase
      .from('tt_timetables')
      .update({
        grid: payload.grid,
        name: payload.name || `${payload.sem} Active Timetable`,
        is_active: true,
        updated_at: new Date().toISOString(),
      })
      .eq('id', targetId)
      .select()
      .single();

    if (dbError) return { success: false, data: null, error: dbError.message };
    revalidatePath('/eduleader/timetable');
    revalidatePath('/eduleader/timetable/settings');
    return { success: true, data: data as TimetableRecord, error: null };
  } else {
    const { data, error: dbError } = await supabase
      .from('tt_timetables')
      .insert({
        sem: payload.sem,
        name: payload.name || `${payload.sem} Active Timetable`,
        is_active: true,
        grid: payload.grid,
      })
      .select()
      .single();

    if (dbError) return { success: false, data: null, error: dbError.message };
    revalidatePath('/eduleader/timetable');
    revalidatePath('/eduleader/timetable/settings');
    return { success: true, data: data as TimetableRecord, error: null };
  }
}
