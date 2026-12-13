'use server';

import { createClient } from '@/utils/supabase/server';
import {
  getSubjectTargetClasses,
  isFlexibleComSubject,
} from '@/lib/timetable/constants';
import { Subject } from '@/lib/timetable/types';
import {
  PeriodLogRow,
  StudentPeriodAttRow,
} from '@/lib/timetable/attendance-reports';
import { revalidatePath } from 'next/cache';

export async function savePeriodAttendanceAndPortion({
  date,
  sem,
  periodNum,
  className,
  subjectCode,
  scheduledUsthad,
  usthadStatus,
  actualUsthad,
  pagesTaken,
  studentStatuses,
}: {
  date: string;
  sem: 'SEM-1' | 'SEM-2';
  periodNum: number;
  className: string;
  subjectCode: string;
  scheduledUsthad: string;
  usthadStatus: 'present' | 'absent' | 'replaced';
  actualUsthad: string;
  pagesTaken: number;
  studentStatuses: {
    cicno: string;
    status: 'present' | 'official' | 'medical' | 'leave' | 'truant';
  }[];
}) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return { success: false, error: 'Unauthorized' };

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
      return { success: false, error: 'Unauthorized role' };
    }

    if (
      profile.role === 'classleader' &&
      (profile.designation || '').trim() !== className
    ) {
      return { success: false, error: 'Class mismatch' };
    }

    // Fetch subject to check type & whether it is a synchronized common/shared subject
    const { data: subjData } = await supabase
      .from('tt_subjects')
      .select('*')
      .eq('code', subjectCode)
      .maybeSingle();

    const subj = subjData as Subject | null;
    const isBook = subj?.type === 'book';
    const finalPages =
      usthadStatus === 'absent' || !isBook ? 0 : Math.max(0, Math.floor(pagesTaken || 0));

    // Determine all classes to sync period log for (shared COM / multi-class subjects)
    let syncClasses = [className];
    if (subj && !isFlexibleComSubject(subj)) {
      const targets = getSubjectTargetClasses(subj);
      if (targets.length > 1 && targets.includes(className)) {
        syncClasses = targets;
      }
    }

    const nowIso = new Date().toISOString();
    const logRecords = syncClasses.map((cls) => ({
      date,
      sem,
      period_num: periodNum,
      class_name: cls,
      subject_code: subjectCode,
      scheduled_usthad: scheduledUsthad,
      usthad_status: usthadStatus,
      actual_usthad:
        usthadStatus === 'absent'
          ? ''
          : usthadStatus === 'present'
            ? scheduledUsthad
            : actualUsthad,
      pages_taken: finalPages,
      updated_by: user.id,
      updated_at: nowIso,
    }));

    const { data: savedLogs, error: logErr } = await supabase
      .from('tt_period_logs')
      .upsert(logRecords, { onConflict: 'date,class_name,period_num' })
      .select();

    if (logErr) {
      return { success: false, error: logErr.message };
    }

    // Upsert student attendance strictly for this class only
    const attRecords = studentStatuses.map((st) => ({
      date,
      sem,
      period_num: periodNum,
      class_name: className,
      student_cicno: st.cicno,
      status: st.status,
      updated_at: nowIso,
    }));

    const { data: savedAtts, error: attErr } = await supabase
      .from('tt_student_period_attendance')
      .upsert(attRecords, {
        onConflict: 'date,class_name,period_num,student_cicno',
      })
      .select();

    if (attErr) {
      return { success: false, error: attErr.message };
    }

    revalidatePath('/classleader/class-attendance');

    const myLog = (savedLogs || []).find(
      (l: any) => l.class_name === className
    ) as PeriodLogRow | undefined;

    return {
      success: true,
      savedLog: myLog || null,
      savedAtts: (savedAtts || []) as StudentPeriodAttRow[],
      syncedClasses: syncClasses,
      error: null,
    };
  } catch (err: any) {
    return {
      success: false,
      error: err.message || 'Failed to save period attendance',
    };
  }
}
