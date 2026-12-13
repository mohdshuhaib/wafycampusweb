-- ==============================================================================
-- CLASS ATTENDANCE & PORTION TRACKING SYSTEM
-- ==============================================================================

-- 1. Period Logs (Usthad status, replacement, subject, pages taken)
CREATE TABLE IF NOT EXISTS public.tt_period_logs (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  date DATE NOT NULL,
  sem TEXT NOT NULL CHECK (sem IN ('SEM-1', 'SEM-2')),
  period_num INTEGER NOT NULL CHECK (period_num BETWEEN 1 AND 8),
  class_name TEXT NOT NULL,
  subject_code TEXT NOT NULL,
  scheduled_usthad TEXT NOT NULL DEFAULT '',
  usthad_status TEXT NOT NULL DEFAULT 'present' CHECK (usthad_status IN ('present', 'absent', 'replaced')),
  actual_usthad TEXT NOT NULL DEFAULT '',
  pages_taken INTEGER NOT NULL DEFAULT 0,
  updated_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
  UNIQUE(date, class_name, period_num)
);

-- 2. Student Period Attendance (per class, per period)
CREATE TABLE IF NOT EXISTS public.tt_student_period_attendance (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  date DATE NOT NULL,
  sem TEXT NOT NULL CHECK (sem IN ('SEM-1', 'SEM-2')),
  period_num INTEGER NOT NULL CHECK (period_num BETWEEN 1 AND 8),
  class_name TEXT NOT NULL,
  student_cicno TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'present' CHECK (status IN ('present', 'official', 'medical', 'leave', 'truant')),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
  UNIQUE(date, class_name, period_num, student_cicno)
);

-- Indexes for fast monthly & semester report queries
CREATE INDEX IF NOT EXISTS idx_tt_period_logs_class_sem_date ON public.tt_period_logs(class_name, sem, date);
CREATE INDEX IF NOT EXISTS idx_tt_student_period_att_class_sem_date ON public.tt_student_period_attendance(class_name, sem, date);

-- Enable RLS
ALTER TABLE public.tt_period_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tt_student_period_attendance ENABLE ROW LEVEL SECURITY;

-- Policies
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOR tbl IN SELECT unnest(ARRAY['tt_period_logs', 'tt_student_period_attendance'])
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS "Viewable by everyone" ON public.%I', tbl);
    EXECUTE format('CREATE POLICY "Viewable by everyone" ON public.%I FOR SELECT USING (true)', tbl);
    EXECUTE format('DROP POLICY IF EXISTS "Leaders can insert" ON public.%I', tbl);
    EXECUTE format('CREATE POLICY "Leaders can insert" ON public.%I FOR INSERT WITH CHECK (EXISTS (SELECT 1 FROM profiles WHERE profiles.id = auth.uid() AND profiles.role IN (''classleader'', ''eduleader'', ''clgleader'')))', tbl);
    EXECUTE format('DROP POLICY IF EXISTS "Leaders can update" ON public.%I', tbl);
    EXECUTE format('CREATE POLICY "Leaders can update" ON public.%I FOR UPDATE USING (EXISTS (SELECT 1 FROM profiles WHERE profiles.id = auth.uid() AND profiles.role IN (''classleader'', ''eduleader'', ''clgleader'')))', tbl);
    EXECUTE format('DROP POLICY IF EXISTS "Leaders can delete" ON public.%I', tbl);
    EXECUTE format('CREATE POLICY "Leaders can delete" ON public.%I FOR DELETE USING (EXISTS (SELECT 1 FROM profiles WHERE profiles.id = auth.uid() AND profiles.role IN (''classleader'', ''eduleader'', ''clgleader'')))', tbl);
  END LOOP;
END $$;
