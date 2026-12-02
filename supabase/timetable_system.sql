-- ==============================================================================
-- WAFY CAMPUS TIME TABLE SYSTEM SCHEMA & SEED DATA
-- ==============================================================================

-- 1. Config Table
CREATE TABLE IF NOT EXISTS public.tt_config (
  id TEXT PRIMARY KEY DEFAULT 'default',
  leave_day TEXT NOT NULL DEFAULT 'SUN',
  days_order JSONB NOT NULL DEFAULT '["MON","TUE","WED","THU","FRI","SAT"]'::jsonb,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

INSERT INTO public.tt_config (id, leave_day, days_order)
VALUES ('default', 'SUN', '["MON","TUE","WED","THU","FRI","SAT"]'::jsonb)
ON CONFLICT (id) DO NOTHING;

-- 2. Usthads Table
CREATE TABLE IF NOT EXISTS public.tt_usthads (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  max_per_day INTEGER,
  availability JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 3. Subjects Table
CREATE TABLE IF NOT EXISTS public.tt_subjects (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  short TEXT NOT NULL,
  classes TEXT NOT NULL,
  year TEXT NOT NULL CHECK (year IN ('PG-1', 'PG-2')),
  sem TEXT NOT NULL CHECK (sem IN ('SEM-1', 'SEM-2')),
  period_week INTEGER NOT NULL DEFAULT 1,
  teacher_short TEXT NOT NULL DEFAULT '',
  type TEXT NOT NULL CHECK (type IN ('book', 'paper')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 4. Timetables Table
CREATE TABLE IF NOT EXISTS public.tt_timetables (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  sem TEXT NOT NULL CHECK (sem IN ('SEM-1', 'SEM-2')),
  name TEXT NOT NULL DEFAULT 'Active Timetable',
  is_active BOOLEAN NOT NULL DEFAULT true,
  grid JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_tt_subjects_sem_year ON public.tt_subjects(sem, year, status);
CREATE INDEX IF NOT EXISTS idx_tt_timetables_sem_active ON public.tt_timetables(sem, is_active);

-- Enable RLS
ALTER TABLE public.tt_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tt_usthads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tt_subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tt_timetables ENABLE ROW LEVEL SECURITY;

-- Policies (Viewable by authenticated users, editable by eduleader/clgleader)
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOR tbl IN SELECT unnest(ARRAY['tt_config', 'tt_usthads', 'tt_subjects', 'tt_timetables'])
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS "Viewable by everyone" ON public.%I', tbl);
    EXECUTE format('CREATE POLICY "Viewable by everyone" ON public.%I FOR SELECT USING (true)', tbl);
    EXECUTE format('DROP POLICY IF EXISTS "Eduleader can insert" ON public.%I', tbl);
    EXECUTE format('CREATE POLICY "Eduleader can insert" ON public.%I FOR INSERT WITH CHECK (EXISTS (SELECT 1 FROM profiles WHERE profiles.id = auth.uid() AND (profiles.role = ''eduleader'' OR profiles.role = ''clgleader'')))', tbl);
    EXECUTE format('DROP POLICY IF EXISTS "Eduleader can update" ON public.%I', tbl);
    EXECUTE format('CREATE POLICY "Eduleader can update" ON public.%I FOR UPDATE USING (EXISTS (SELECT 1 FROM profiles WHERE profiles.id = auth.uid() AND (profiles.role = ''eduleader'' OR profiles.role = ''clgleader'')))', tbl);
    EXECUTE format('DROP POLICY IF EXISTS "Eduleader can delete" ON public.%I', tbl);
    EXECUTE format('CREATE POLICY "Eduleader can delete" ON public.%I FOR DELETE USING (EXISTS (SELECT 1 FROM profiles WHERE profiles.id = auth.uid() AND (profiles.role = ''eduleader'' OR profiles.role = ''clgleader'')))', tbl);
  END LOOP;
END $$;

-- ==============================================================================
-- SEED DATA: USTHADS (23 rows)
-- ==============================================================================
INSERT INTO public.tt_usthads (code, name, max_per_day, availability) VALUES
('AM', 'USTHAD AMANATH ABDULLA FAIZY', NULL, '{"MON-1":true,"MON-2":true,"MON-3":true,"MON-4":false,"MON-5":false,"MON-6":false,"MON-7":false,"MON-8":false,"TUE-1":true,"TUE-2":true,"TUE-3":false,"TUE-4":false,"TUE-5":false,"TUE-6":false,"TUE-7":false,"TUE-8":false,"WED-1":false,"WED-2":false,"WED-3":false,"WED-4":false,"WED-5":false,"WED-6":false,"WED-7":false,"WED-8":false,"THU-1":false,"THU-2":false,"THU-3":false,"THU-4":false,"THU-5":false,"THU-6":false,"THU-7":false,"THU-8":false,"FRI-1":false,"FRI-2":false,"FRI-3":false,"FRI-4":false,"FRI-5":false,"FRI-6":false,"FRI-7":false,"FRI-8":false,"SAT-1":false,"SAT-2":false,"SAT-3":false,"SAT-4":false,"SAT-5":false,"SAT-6":false,"SAT-7":false,"SAT-8":false}'::jsonb),
('AR', 'USTHAD ABDURAHMAN FAIZY', NULL, '{"MON-1":false,"MON-2":false,"MON-3":false,"MON-4":true,"MON-5":true,"MON-6":true,"MON-7":true,"MON-8":true,"TUE-1":true,"TUE-2":true,"TUE-3":true,"TUE-4":true,"TUE-5":true,"TUE-6":true,"TUE-7":true,"TUE-8":true,"WED-1":true,"WED-2":true,"WED-3":true,"WED-4":true,"WED-5":true,"WED-6":true,"WED-7":true,"WED-8":true,"THU-1":true,"THU-2":true,"THU-3":true,"THU-4":true,"THU-5":true,"THU-6":true,"THU-7":true,"THU-8":true,"FRI-1":true,"FRI-2":true,"FRI-3":true,"FRI-4":true,"FRI-5":true,"FRI-6":true,"FRI-7":true,"FRI-8":true,"SAT-1":true,"SAT-2":true,"SAT-3":true,"SAT-4":false,"SAT-5":false,"SAT-6":false,"SAT-7":false,"SAT-8":false}'::jsonb),
('AV', 'USTHAD ABDUL VAHAB WAFY', NULL, '{"MON-1":false,"MON-2":false,"MON-3":false,"MON-4":false,"MON-5":false,"MON-6":false,"MON-7":false,"MON-8":false,"TUE-1":false,"TUE-2":false,"TUE-3":false,"TUE-4":false,"TUE-5":false,"TUE-6":false,"TUE-7":false,"TUE-8":false,"WED-1":true,"WED-2":true,"WED-3":true,"WED-4":true,"WED-5":true,"WED-6":false,"WED-7":false,"WED-8":false,"THU-1":true,"THU-2":true,"THU-3":true,"THU-4":true,"THU-5":true,"THU-6":false,"THU-7":false,"THU-8":false,"FRI-1":true,"FRI-2":true,"FRI-3":true,"FRI-4":true,"FRI-5":true,"FRI-6":false,"FRI-7":false,"FRI-8":false,"SAT-1":false,"SAT-2":false,"SAT-3":false,"SAT-4":false,"SAT-5":false,"SAT-6":false,"SAT-7":false,"SAT-8":false}'::jsonb),
('AY', 'USTHAD DR. AYYOOB WAFY', NULL, '{"MON-1":false,"MON-2":false,"MON-3":false,"MON-4":true,"MON-5":true,"MON-6":true,"MON-7":true,"MON-8":true,"TUE-1":true,"TUE-2":true,"TUE-3":true,"TUE-4":true,"TUE-5":true,"TUE-6":true,"TUE-7":true,"TUE-8":true,"WED-1":true,"WED-2":true,"WED-3":true,"WED-4":true,"WED-5":true,"WED-6":true,"WED-7":true,"WED-8":true,"THU-1":true,"THU-2":true,"THU-3":true,"THU-4":true,"THU-5":true,"THU-6":true,"THU-7":true,"THU-8":true,"FRI-1":true,"FRI-2":true,"FRI-3":true,"FRI-4":true,"FRI-5":true,"FRI-6":true,"FRI-7":true,"FRI-8":true,"SAT-1":true,"SAT-2":true,"SAT-3":true,"SAT-4":true,"SAT-5":true,"SAT-6":true,"SAT-7":true,"SAT-8":true}'::jsonb),
('GF', 'USTHAD ABDUL GAFOOR HUDAWI', NULL, '{"MON-1":true,"MON-2":false,"MON-3":false,"MON-4":false,"MON-5":false,"MON-6":false,"MON-7":false,"MON-8":false,"TUE-1":true,"TUE-2":false,"TUE-3":false,"TUE-4":false,"TUE-5":false,"TUE-6":false,"TUE-7":false,"TUE-8":false,"WED-1":true,"WED-2":false,"WED-3":false,"WED-4":false,"WED-5":false,"WED-6":false,"WED-7":false,"WED-8":false,"THU-1":true,"THU-2":false,"THU-3":false,"THU-4":false,"THU-5":false,"THU-6":false,"THU-7":false,"THU-8":false,"FRI-1":true,"FRI-2":false,"FRI-3":false,"FRI-4":false,"FRI-5":false,"FRI-6":false,"FRI-7":false,"FRI-8":false,"SAT-1":false,"SAT-2":false,"SAT-3":false,"SAT-4":false,"SAT-5":false,"SAT-6":false,"SAT-7":false,"SAT-8":false}'::jsonb),
('HK', 'USTHAD ABDUL HAKEEM WAFY', NULL, '{"MON-1":false,"MON-2":true,"MON-3":false,"MON-4":false,"MON-5":false,"MON-6":false,"MON-7":false,"MON-8":false,"TUE-1":false,"TUE-2":true,"TUE-3":false,"TUE-4":false,"TUE-5":false,"TUE-6":false,"TUE-7":false,"TUE-8":false,"WED-1":false,"WED-2":false,"WED-3":false,"WED-4":false,"WED-5":false,"WED-6":false,"WED-7":false,"WED-8":false,"THU-1":false,"THU-2":true,"THU-3":false,"THU-4":false,"THU-5":false,"THU-6":false,"THU-7":false,"THU-8":false,"FRI-1":false,"FRI-2":false,"FRI-3":false,"FRI-4":false,"FRI-5":false,"FRI-6":false,"FRI-7":false,"FRI-8":false,"SAT-1":false,"SAT-2":false,"SAT-3":false,"SAT-4":false,"SAT-5":false,"SAT-6":false,"SAT-7":false,"SAT-8":false}'::jsonb),
('RB', 'USTHAD RABEEH WAFY', NULL, '{"MON-1":false,"MON-2":false,"MON-3":false,"MON-4":true,"MON-5":true,"MON-6":true,"MON-7":true,"MON-8":true,"TUE-1":true,"TUE-2":true,"TUE-3":true,"TUE-4":true,"TUE-5":true,"TUE-6":true,"TUE-7":true,"TUE-8":true,"WED-1":true,"WED-2":true,"WED-3":true,"WED-4":true,"WED-5":true,"WED-6":true,"WED-7":true,"WED-8":true,"THU-1":true,"THU-2":true,"THU-3":true,"THU-4":true,"THU-5":true,"THU-6":true,"THU-7":true,"THU-8":true,"FRI-1":true,"FRI-2":true,"FRI-3":true,"FRI-4":true,"FRI-5":true,"FRI-6":true,"FRI-7":true,"FRI-8":true,"SAT-1":true,"SAT-2":true,"SAT-3":true,"SAT-4":true,"SAT-5":true,"SAT-6":true,"SAT-7":true,"SAT-8":true}'::jsonb),
('IS', 'USTHAD ISMAIL HUDAWI', NULL, '{"MON-1":false,"MON-2":false,"MON-3":false,"MON-4":false,"MON-5":false,"MON-6":false,"MON-7":false,"MON-8":false,"TUE-1":false,"TUE-2":true,"TUE-3":false,"TUE-4":false,"TUE-5":false,"TUE-6":false,"TUE-7":false,"TUE-8":false,"WED-1":false,"WED-2":true,"WED-3":false,"WED-4":false,"WED-5":false,"WED-6":false,"WED-7":false,"WED-8":false,"THU-1":false,"THU-2":true,"THU-3":false,"THU-4":false,"THU-5":false,"THU-6":false,"THU-7":false,"THU-8":false,"FRI-1":false,"FRI-2":false,"FRI-3":false,"FRI-4":false,"FRI-5":false,"FRI-6":false,"FRI-7":false,"FRI-8":false,"SAT-1":false,"SAT-2":false,"SAT-3":false,"SAT-4":false,"SAT-5":false,"SAT-6":false,"SAT-7":false,"SAT-8":false}'::jsonb),
('JL', 'USTHAD DR. JALEEL WAFY ALAZHARI', NULL, '{"MON-1":false,"MON-2":false,"MON-3":false,"MON-4":false,"MON-5":false,"MON-6":false,"MON-7":false,"MON-8":false,"TUE-1":true,"TUE-2":true,"TUE-3":true,"TUE-4":true,"TUE-5":true,"TUE-6":true,"TUE-7":true,"TUE-8":false,"WED-1":true,"WED-2":true,"WED-3":true,"WED-4":true,"WED-5":true,"WED-6":true,"WED-7":true,"WED-8":false,"THU-1":true,"THU-2":true,"THU-3":true,"THU-4":true,"THU-5":true,"THU-6":true,"THU-7":true,"THU-8":false,"FRI-1":true,"FRI-2":true,"FRI-3":true,"FRI-4":true,"FRI-5":true,"FRI-6":true,"FRI-7":true,"FRI-8":false,"SAT-1":true,"SAT-2":true,"SAT-3":true,"SAT-4":true,"SAT-5":true,"SAT-6":true,"SAT-7":true,"SAT-8":false}'::jsonb),
('KT', 'USTHAD KUTTY FAIZY', NULL, '{"MON-1":false,"MON-2":false,"MON-3":false,"MON-4":true,"MON-5":true,"MON-6":true,"MON-7":true,"MON-8":true,"TUE-1":false,"TUE-2":false,"TUE-3":false,"TUE-4":true,"TUE-5":true,"TUE-6":true,"TUE-7":true,"TUE-8":true,"WED-1":false,"WED-2":false,"WED-3":false,"WED-4":true,"WED-5":true,"WED-6":true,"WED-7":true,"WED-8":true,"THU-1":false,"THU-2":false,"THU-3":false,"THU-4":true,"THU-5":true,"THU-6":true,"THU-7":true,"THU-8":true,"FRI-1":false,"FRI-2":false,"FRI-3":false,"FRI-4":false,"FRI-5":false,"FRI-6":false,"FRI-7":false,"FRI-8":false,"SAT-1":false,"SAT-2":false,"SAT-3":false,"SAT-4":true,"SAT-5":true,"SAT-6":true,"SAT-7":true,"SAT-8":true}'::jsonb),
('ML', 'USTHAD DR. MUHAMMED ALI WAFY', NULL, '{"MON-1":true,"MON-2":true,"MON-3":true,"MON-4":true,"MON-5":true,"MON-6":true,"MON-7":true,"MON-8":true,"TUE-1":true,"TUE-2":true,"TUE-3":true,"TUE-4":true,"TUE-5":true,"TUE-6":true,"TUE-7":true,"TUE-8":true,"WED-1":true,"WED-2":true,"WED-3":true,"WED-4":true,"WED-5":true,"WED-6":true,"WED-7":true,"WED-8":true,"THU-1":false,"THU-2":false,"THU-3":true,"THU-4":false,"THU-5":false,"THU-6":false,"THU-7":false,"THU-8":false,"FRI-1":false,"FRI-2":false,"FRI-3":false,"FRI-4":false,"FRI-5":false,"FRI-6":false,"FRI-7":false,"FRI-8":false,"SAT-1":false,"SAT-2":false,"SAT-3":false,"SAT-4":false,"SAT-5":false,"SAT-6":false,"SAT-7":false,"SAT-8":false}'::jsonb),
('MN', 'USTHAD MUEENUDHEEN BAQAVI', NULL, '{"MON-1":false,"MON-2":false,"MON-3":false,"MON-4":true,"MON-5":true,"MON-6":true,"MON-7":true,"MON-8":true,"TUE-1":true,"TUE-2":true,"TUE-3":true,"TUE-4":true,"TUE-5":true,"TUE-6":true,"TUE-7":true,"TUE-8":true,"WED-1":true,"WED-2":true,"WED-3":true,"WED-4":true,"WED-5":true,"WED-6":true,"WED-7":true,"WED-8":true,"THU-1":true,"THU-2":true,"THU-3":true,"THU-4":true,"THU-5":true,"THU-6":true,"THU-7":true,"THU-8":true,"FRI-1":true,"FRI-2":true,"FRI-3":true,"FRI-4":true,"FRI-5":true,"FRI-6":true,"FRI-7":true,"FRI-8":true,"SAT-1":true,"SAT-2":true,"SAT-3":true,"SAT-4":true,"SAT-5":true,"SAT-6":true,"SAT-7":true,"SAT-8":true}'::jsonb),
('RF', 'USTHAD DR. RAFEEQ WAFY AZHARI', NULL, '{"MON-1":false,"MON-2":false,"MON-3":false,"MON-4":true,"MON-5":true,"MON-6":true,"MON-7":true,"MON-8":true,"TUE-1":true,"TUE-2":true,"TUE-3":true,"TUE-4":true,"TUE-5":true,"TUE-6":true,"TUE-7":true,"TUE-8":true,"WED-1":true,"WED-2":true,"WED-3":true,"WED-4":true,"WED-5":true,"WED-6":true,"WED-7":true,"WED-8":true,"THU-1":true,"THU-2":true,"THU-3":true,"THU-4":true,"THU-5":true,"THU-6":true,"THU-7":true,"THU-8":true,"FRI-1":true,"FRI-2":true,"FRI-3":true,"FRI-4":true,"FRI-5":true,"FRI-6":true,"FRI-7":true,"FRI-8":true,"SAT-1":true,"SAT-2":true,"SAT-3":true,"SAT-4":true,"SAT-5":true,"SAT-6":true,"SAT-7":true,"SAT-8":true}'::jsonb),
('SH', 'USTHAD SAHL WAFY', NULL, '{"MON-1":false,"MON-2":false,"MON-3":false,"MON-4":false,"MON-5":false,"MON-6":false,"MON-7":false,"MON-8":false,"TUE-1":true,"TUE-2":true,"TUE-3":true,"TUE-4":false,"TUE-5":false,"TUE-6":false,"TUE-7":false,"TUE-8":false,"WED-1":true,"WED-2":true,"WED-3":true,"WED-4":false,"WED-5":false,"WED-6":false,"WED-7":false,"WED-8":false,"THU-1":true,"THU-2":true,"THU-3":true,"THU-4":false,"THU-5":false,"THU-6":false,"THU-7":false,"THU-8":false,"FRI-1":false,"FRI-2":false,"FRI-3":false,"FRI-4":false,"FRI-5":false,"FRI-6":false,"FRI-7":false,"FRI-8":false,"SAT-1":true,"SAT-2":true,"SAT-3":true,"SAT-4":true,"SAT-5":true,"SAT-6":true,"SAT-7":true,"SAT-8":true}'::jsonb),
('SM', 'USTHAD SHAMEER WAFY', NULL, '{"MON-1":false,"MON-2":false,"MON-3":false,"MON-4":false,"MON-5":false,"MON-6":false,"MON-7":false,"MON-8":false,"TUE-1":false,"TUE-2":false,"TUE-3":false,"TUE-4":false,"TUE-5":false,"TUE-6":false,"TUE-7":false,"TUE-8":false,"WED-1":false,"WED-2":false,"WED-3":false,"WED-4":false,"WED-5":false,"WED-6":false,"WED-7":false,"WED-8":false,"THU-1":false,"THU-2":false,"THU-3":false,"THU-4":false,"THU-5":false,"THU-6":false,"THU-7":false,"THU-8":false,"FRI-1":false,"FRI-2":false,"FRI-3":false,"FRI-4":false,"FRI-5":false,"FRI-6":false,"FRI-7":false,"FRI-8":false,"SAT-1":false,"SAT-2":false,"SAT-3":false,"SAT-4":false,"SAT-5":false,"SAT-6":true,"SAT-7":true,"SAT-8":false}'::jsonb),
('YS', 'USTHAD YUSUF AL AZHARI', 4, '{"MON-1":false,"MON-2":true,"MON-3":true,"MON-4":true,"MON-5":true,"MON-6":true,"MON-7":true,"MON-8":true,"TUE-1":false,"TUE-2":true,"TUE-3":true,"TUE-4":true,"TUE-5":true,"TUE-6":true,"TUE-7":true,"TUE-8":true,"WED-1":false,"WED-2":true,"WED-3":true,"WED-4":true,"WED-5":true,"WED-6":true,"WED-7":true,"WED-8":true,"THU-1":false,"THU-2":true,"THU-3":true,"THU-4":true,"THU-5":true,"THU-6":true,"THU-7":true,"THU-8":true,"FRI-1":false,"FRI-2":true,"FRI-3":true,"FRI-4":true,"FRI-5":true,"FRI-6":true,"FRI-7":true,"FRI-8":true,"SAT-1":false,"SAT-2":true,"SAT-3":true,"SAT-4":true,"SAT-5":true,"SAT-6":true,"SAT-7":true,"SAT-8":true}'::jsonb),
('NR', 'USTHAD NOOR FAIZY', NULL, '{"MON-1":false,"MON-2":false,"MON-3":false,"MON-4":true,"MON-5":true,"MON-6":true,"MON-7":true,"MON-8":true,"TUE-1":true,"TUE-2":true,"TUE-3":true,"TUE-4":true,"TUE-5":true,"TUE-6":true,"TUE-7":true,"TUE-8":true,"WED-1":true,"WED-2":true,"WED-3":true,"WED-4":true,"WED-5":true,"WED-6":true,"WED-7":true,"WED-8":true,"THU-1":true,"THU-2":true,"THU-3":true,"THU-4":true,"THU-5":true,"THU-6":true,"THU-7":true,"THU-8":true,"FRI-1":true,"FRI-2":true,"FRI-3":true,"FRI-4":true,"FRI-5":true,"FRI-6":true,"FRI-7":true,"FRI-8":true,"SAT-1":true,"SAT-2":true,"SAT-3":true,"SAT-4":false,"SAT-5":false,"SAT-6":false,"SAT-7":false,"SAT-8":false}'::jsonb),
('AD', 'USTHAD ADNAN WAFY', NULL, '{"MON-1":false,"MON-2":false,"MON-3":false,"MON-4":false,"MON-5":false,"MON-6":false,"MON-7":false,"MON-8":false,"TUE-1":false,"TUE-2":false,"TUE-3":false,"TUE-4":false,"TUE-5":false,"TUE-6":false,"TUE-7":false,"TUE-8":false,"WED-1":false,"WED-2":false,"WED-3":false,"WED-4":false,"WED-5":false,"WED-6":false,"WED-7":false,"WED-8":false,"THU-1":false,"THU-2":false,"THU-3":false,"THU-4":false,"THU-5":false,"THU-6":false,"THU-7":false,"THU-8":false,"FRI-1":false,"FRI-2":false,"FRI-3":false,"FRI-4":false,"FRI-5":false,"FRI-6":false,"FRI-7":false,"FRI-8":true,"SAT-1":false,"SAT-2":false,"SAT-3":false,"SAT-4":true,"SAT-5":true,"SAT-6":true,"SAT-7":true,"SAT-8":true}'::jsonb),
('IB', 'USTHAD IBRAHIM FAIZY', NULL, '{"MON-1":false,"MON-2":false,"MON-3":false,"MON-4":true,"MON-5":true,"MON-6":true,"MON-7":true,"MON-8":true,"TUE-1":true,"TUE-2":true,"TUE-3":true,"TUE-4":true,"TUE-5":true,"TUE-6":true,"TUE-7":true,"TUE-8":true,"WED-1":true,"WED-2":true,"WED-3":true,"WED-4":true,"WED-5":true,"WED-6":true,"WED-7":true,"WED-8":true,"THU-1":true,"THU-2":true,"THU-3":true,"THU-4":true,"THU-5":true,"THU-6":true,"THU-7":true,"THU-8":true,"FRI-1":true,"FRI-2":true,"FRI-3":true,"FRI-4":true,"FRI-5":true,"FRI-6":true,"FRI-7":true,"FRI-8":true,"SAT-1":true,"SAT-2":true,"SAT-3":true,"SAT-4":true,"SAT-5":true,"SAT-6":true,"SAT-7":true,"SAT-8":true}'::jsonb),
('HB', 'USTHAD HASEEB WAFY', NULL, '{"MON-1":false,"MON-2":false,"MON-3":false,"MON-4":true,"MON-5":true,"MON-6":true,"MON-7":true,"MON-8":true,"TUE-1":true,"TUE-2":true,"TUE-3":true,"TUE-4":true,"TUE-5":true,"TUE-6":true,"TUE-7":true,"TUE-8":true,"WED-1":true,"WED-2":true,"WED-3":true,"WED-4":true,"WED-5":true,"WED-6":true,"WED-7":true,"WED-8":true,"THU-1":true,"THU-2":true,"THU-3":true,"THU-4":true,"THU-5":true,"THU-6":true,"THU-7":true,"THU-8":true,"FRI-1":true,"FRI-2":true,"FRI-3":true,"FRI-4":true,"FRI-5":true,"FRI-6":true,"FRI-7":true,"FRI-8":true,"SAT-1":true,"SAT-2":true,"SAT-3":true,"SAT-4":true,"SAT-5":true,"SAT-6":true,"SAT-7":true,"SAT-8":true}'::jsonb),
('FS', 'USTHAD FAISAL WAFY', NULL, '{"MON-1":false,"MON-2":false,"MON-3":false,"MON-4":false,"MON-5":false,"MON-6":false,"MON-7":false,"MON-8":false,"TUE-1":false,"TUE-2":false,"TUE-3":false,"TUE-4":false,"TUE-5":false,"TUE-6":false,"TUE-7":false,"TUE-8":false,"WED-1":false,"WED-2":true,"WED-3":false,"WED-4":false,"WED-5":false,"WED-6":false,"WED-7":false,"WED-8":false,"THU-1":false,"THU-2":false,"THU-3":false,"THU-4":false,"THU-5":false,"THU-6":false,"THU-7":false,"THU-8":false,"FRI-1":false,"FRI-2":false,"FRI-3":false,"FRI-4":false,"FRI-5":false,"FRI-6":false,"FRI-7":false,"FRI-8":false,"SAT-1":false,"SAT-2":false,"SAT-3":false,"SAT-4":false,"SAT-5":false,"SAT-6":false,"SAT-7":false,"SAT-8":false}'::jsonb),
('SY', 'USTHAD SAFIYULLAH WAFY', NULL, '{"MON-1":false,"MON-2":false,"MON-3":false,"MON-4":true,"MON-5":true,"MON-6":true,"MON-7":true,"MON-8":true,"TUE-1":true,"TUE-2":true,"TUE-3":true,"TUE-4":true,"TUE-5":true,"TUE-6":true,"TUE-7":true,"TUE-8":true,"WED-1":true,"WED-2":true,"WED-3":true,"WED-4":true,"WED-5":true,"WED-6":true,"WED-7":true,"WED-8":true,"THU-1":true,"THU-2":true,"THU-3":true,"THU-4":true,"THU-5":true,"THU-6":true,"THU-7":true,"THU-8":true,"FRI-1":true,"FRI-2":true,"FRI-3":true,"FRI-4":true,"FRI-5":true,"FRI-6":true,"FRI-7":true,"FRI-8":true,"SAT-1":true,"SAT-2":true,"SAT-3":true,"SAT-4":true,"SAT-5":true,"SAT-6":true,"SAT-7":true,"SAT-8":true}'::jsonb),
('RIS', 'SPECIAL FOR RISALA', NULL, '{"MON-1":true,"MON-2":true,"MON-3":true,"MON-4":true,"MON-5":true,"MON-6":true,"MON-7":true,"MON-8":true,"TUE-1":true,"TUE-2":true,"TUE-3":true,"TUE-4":true,"TUE-5":true,"TUE-6":true,"TUE-7":true,"TUE-8":true,"WED-1":true,"WED-2":true,"WED-3":true,"WED-4":true,"WED-5":true,"WED-6":true,"WED-7":true,"WED-8":true,"THU-1":true,"THU-2":true,"THU-3":true,"THU-4":true,"THU-5":true,"THU-6":true,"THU-7":true,"THU-8":true,"FRI-1":true,"FRI-2":true,"FRI-3":true,"FRI-4":true,"FRI-5":true,"FRI-6":true,"FRI-7":true,"FRI-8":true,"SAT-1":true,"SAT-2":true,"SAT-3":true,"SAT-4":true,"SAT-5":true,"SAT-6":true,"SAT-7":true,"SAT-8":true}'::jsonb)
ON CONFLICT (code) DO NOTHING;

-- ==============================================================================
-- SEED DATA: SUBJECTS (172 rows)
-- ==============================================================================
INSERT INTO public.tt_subjects (code, name, short, classes, year, sem, period_week, teacher_short, type, status) VALUES
('B1-PK01', 'تفسير ١', 'ت ف ١', 'KVS 1', 'PG-1', 'SEM-1', 4, '', 'book', 'active'),
('B1-PK02', 'التفسير ٢', 'ت ف ٢', 'KVS 1', 'PG-1', 'SEM-1', 3, '', 'book', 'active'),
('B1-PK03', 'الحديث ١ (البخاري)', 'ح ب ١', 'KVS 1', 'PG-1', 'SEM-1', 4, '', 'book', 'active'),
('B1-PK04', 'الحديث ٢ (ترمذي)', 'ح ت ٢', 'KVS 1', 'PG-1', 'SEM-1', 3, '', 'book', 'active'),
('B1-PK05', 'تفسير موضوعي', 'ت م و', 'KVS 1', 'PG-1', 'SEM-1', 3, '', 'book', 'active'),
('B1-PK06', 'علوم القرأن', 'ع ق ر', 'KVS 1', 'PG-1', 'SEM-1', 3, '', 'book', 'active'),
('B1-PK07', 'مصطلح الحديث', 'م ط ح', 'KVS 1', 'PG-1', 'SEM-1', 2, '', 'book', 'active'),
('B1-PK14', 'دراسات حول الأصول', 'د ح أ', 'KVS 1', 'PG-1', 'SEM-1', 4, '', 'paper', 'active'),
('B1-PK11', 'إعجاز القرأن والحديث', 'إ ق ح', 'KVS 1', 'PG-1', 'SEM-1', 3, '', 'book', 'active'),
('B1-PG03', 'نقد الأفكار', 'ن أ ف', 'KVS 1, AQD 1', 'PG-1', 'SEM-1', 2, '', 'paper', 'active'),
('B1-PG02', 'رد الشبهات', 'ر ش ب', 'KVS 1, AQD 1', 'PG-1', 'SEM-1', 5, '', 'paper', 'active'),
('B1-PG10', 'تقوية العربية', 'ت ق ع', 'KVS 1, AQD 1', 'PG-1', 'SEM-1', 3, '', 'book', 'active'),
('B1-PQ01', 'عقيدة ١', 'ع ق ١', 'AQD 1', 'PG-1', 'SEM-1', 6, '', 'book', 'active'),
('B1-PQ02', 'عقيدة ٢', 'ع ق ٢', 'AQD 1', 'PG-1', 'SEM-1', 5, '', 'book', 'active'),
('B1-PQ05', 'الفلسفة', 'ف ل س', 'AQD 1', 'PG-1', 'SEM-1', 4, '', 'paper', 'active'),
('B1-PQ07', 'مقارنة الأديان', 'م ق د', 'AQD 1', 'PG-1', 'SEM-1', 5, '', 'paper', 'active'),
('B1-PQ08', 'تيارات فكرية', 'ت ي ف', 'AQD 1', 'PG-1', 'SEM-1', 5, '', 'paper', 'active'),
('B1-PQ09', 'حركات اسلامية', 'ح ر إ', 'AQD 1', 'PG-1', 'SEM-1', 4, '', 'paper', 'active'),
('B1-PU01', 'فقه الأسرة المقارن', 'ف أ م', 'USR 1', 'PG-1', 'SEM-1', 6, '', 'book', 'active'),
('B1-PU03', 'الأحوال الشخصية', 'أ ح ش', 'USR 1', 'PG-1', 'SEM-1', 3, '', 'paper', 'active'),
('B1-PG04', 'فقه الجنايات والسير', 'ف ج س', 'USR 1, MUL 1', 'PG-1', 'SEM-1', 4, '', 'book', 'active'),
('B1-PG05', 'أصول الفقه', 'أ ص ف', 'USR 1, MUL 1', 'PG-1', 'SEM-1', 6, '', 'book', 'active'),
('B1-PU02', 'القضايا المعاصرة', 'ق ض م', 'USR 1, MUL 1', 'PG-1', 'SEM-1', 3, '', 'paper', 'active'),
('B1-PG06', 'القواعد الفقهية', 'ق و ف', 'USR 1, MUL 1', 'PG-1', 'SEM-1', 6, '', 'book', 'active'),
('B1-PG07', 'مقاصد الشريعة', 'م ق ش', 'USR 1, MUL 1', 'PG-1', 'SEM-1', 6, '', 'book', 'active'),
('B1-PG08', 'مدخل الشريعة', 'م د ش', 'USR 1, MUL 1', 'PG-1', 'SEM-1', 5, '', 'paper', 'active'),
('B1-PM01', 'فقه المعاملات المقارن', 'ف م م', 'MUL 1', 'PG-1', 'SEM-1', 6, '', 'book', 'active'),
('B1-PM03', 'البنك الاسلامي', 'ب ن إ', 'MUL 1', 'PG-1', 'SEM-1', 3, '', 'paper', 'active'),
('B1-PL01', 'تاريخ الادب', 'ت أ د', 'LUG 1', 'PG-1', 'SEM-1', 3, '', 'book', 'active'),
('B1-PL02', 'الأدب القرأني', 'أ د ق', 'LUG 1', 'PG-1', 'SEM-1', 4, '', 'book', 'active'),
('B1-PL03', 'الأدب النبوي', 'أ د ن', 'LUG 1', 'PG-1', 'SEM-1', 4, '', 'book', 'active'),
('B1-PL04', 'الأدب الفقهي', 'أ د ف', 'LUG 1', 'PG-1', 'SEM-1', 4, '', 'book', 'active'),
('B1-PL07', 'النصوص', 'ن ص ص', 'LUG 1', 'PG-1', 'SEM-1', 6, '', 'book', 'active'),
('B1-PL09', 'الترجمة النصية', 'ت ر ن', 'LUG 1', 'PG-1', 'SEM-1', 5, '', 'book', 'active'),
('B1-PL10', 'الترجمة الشفوية', 'ت ر ش', 'LUG 1', 'PG-1', 'SEM-1', 5, '', 'book', 'active'),
('B1-PL12', 'البلاغة', 'ب ل غ', 'LUG 1', 'PG-1', 'SEM-1', 4, '', 'book', 'active'),
('B1-PL15', 'العروض والقوافي', 'ع ر ق', 'LUG 1', 'PG-1', 'SEM-1', 2, '', 'book', 'active'),
('B1-PL14', 'علم الأصوات', 'ع ص و', 'LUG 1', 'PG-1', 'SEM-1', 2, '', 'book', 'active'),
('B1-PT01', 'تاريخ التأريخ', 'ت ت أ', 'HLR 1', 'PG-1', 'SEM-1', 3, '', 'book', 'active'),
('B1-PT03', 'العصر الإسلامي', 'ع ص إ', 'HLR 1', 'PG-1', 'SEM-1', 5, '', 'book', 'active'),
('B1-PT04', 'الدولة الأموية', 'د و أ', 'HLR 1', 'PG-1', 'SEM-1', 3, '', 'book', 'active'),
('B1-PT05', 'الدولة العباسية', 'د و ع', 'HLR 1', 'PG-1', 'SEM-1', 4, '', 'book', 'active'),
('B1-PT08', 'الدولة العثمانية', 'د و ث', 'HLR 1', 'PG-1', 'SEM-1', 4, '', 'book', 'active'),
('B1-PT09', 'الحضارة الإسلامية', 'ح ض إ', 'HLR 1', 'PG-1', 'SEM-1', 5, '', 'book', 'active'),
('B1-PT10', 'التاريخ الهندي', 'ت هـ ن', 'HLR 1', 'PG-1', 'SEM-1', 5, '', 'book', 'active'),
('B1-PT12', 'أمجادنا', 'أ م ج', 'HLR 1', 'PG-1', 'SEM-1', 5, '', 'paper', 'active'),
('B1-PT13', 'رد الشبهات', 'ر ش ب', 'HLR 1', 'PG-1', 'SEM-1', 5, '', 'book', 'active'),
('B1-PG13', 'مناهج البحث والإستدلال', 'م ب إ', 'COM', 'PG-1', 'SEM-1', 5, '', 'paper', 'active'),
('B1-PG12', 'الدراسات', 'د ر س', 'COM', 'PG-1', 'SEM-1', 4, '', 'paper', 'active'),
('B2-PK01', 'تفسير1 - القرطبي', 'ت ق ط', 'KVS 1, LUG 1', 'PG-1', 'SEM-2', 4, 'MN', 'book', 'active'),
('B2-PK02', 'تفسير2 - الشعراوي', 'ت ش ع', 'KVS 1', 'PG-1', 'SEM-2', 3, 'IS', 'book', 'active'),
('B2-PK03', 'الحديث 1 - البخاري', 'ح ب ١', 'KVS 1, LUG 1', 'PG-1', 'SEM-2', 4, 'AR', 'book', 'active'),
('B2-PK04', 'الحديث 2 - نسائي', 'ح ن س', 'KVS 1', 'PG-1', 'SEM-2', 3, 'IB', 'book', 'active'),
('B2-PK10', 'مناهج المفسرين والمحدثين', 'م م ح', 'KVS 1', 'PG-1', 'SEM-2', 2, '', 'paper', 'inactive'),
('B2-PK06', 'علوم القرآن', 'ع ق ر', 'KVS 1', 'PG-1', 'SEM-2', 3, 'IB', 'book', 'active'),
('B2-PK08', 'فقه القران', 'ف ق ر', 'KVS 1', 'PG-1', 'SEM-2', 3, '', 'book', 'inactive'),
('B2-PK11', 'إعجاز القرآن والحديث', 'إ ق ح', 'KVS 1', 'PG-1', 'SEM-2', 3, '', 'book', 'inactive'),
('B2-PK14', 'دراسات حول الأصول', 'د ح أ', 'KVS 1', 'PG-1', 'SEM-2', 6, 'NR', 'paper', 'active'),
('B2-PG02', 'رد الشبهات', 'ر ش ب', 'KVS 1, AQD 1, HLR 1', 'PG-1', 'SEM-2', 5, 'SY', 'paper', 'active'),
('B2-PG03', 'نقد الأفكار', 'ن أ ف', 'KVS 1, AQD 1', 'PG-1', 'SEM-2', 4, 'AY', 'paper', 'active'),
('B2-PG10', 'تقوية العربية', 'ت ق ع', 'KVS 1, AQD 1', 'PG-1', 'SEM-2', 3, 'RB', 'book', 'active'),
('B2-PG12', 'الدراسات', 'د ر س', 'COM', 'PG-1', 'SEM-2', 5, 'RB', 'paper', 'active'),
('B2-PQ01', 'العقيدة ١', 'ع ق ١', 'AQD 1', 'PG-1', 'SEM-2', 6, 'MN', 'book', 'active'),
('B2-PQ02', 'العقيدة ٢', 'ع ق ٢', 'AQD 1', 'PG-1', 'SEM-2', 5, 'AY', 'book', 'active'),
('B2-PQ03', 'المنطق', 'م ن ط', 'AQD 1', 'PG-1', 'SEM-2', 3, 'JL', 'paper', 'active'),
('B2-PQ05', 'الفلسفة', 'ف ل س', 'AQD 1', 'PG-1', 'SEM-2', 4, 'AD', 'paper', 'active'),
('B2-PQ07', 'مقارنة الاديان', 'م ق د', 'AQD 1', 'PG-1', 'SEM-2', 4, 'IB', 'paper', 'active'),
('B2-PQ08', 'التيارات الفكرية', 'ت ي ف', 'AQD 1', 'PG-1', 'SEM-2', 5, 'HB', 'paper', 'active'),
('B2-PQ09', 'الحركات الإسلامية', 'ح ر إ', 'AQD 1', 'PG-1', 'SEM-2', 4, 'NR', 'paper', 'active'),
('B2-PU01', 'فقه الأسرة المقارن', 'ف أ م', 'USR 1', 'PG-1', 'SEM-2', 6, 'AR', 'book', 'active'),
('B2-PG04', 'فقه الجنايات والسير', 'ف ج س', 'USR 1, MUL 1', 'PG-1', 'SEM-2', 3, 'MN', 'book', 'active'),
('B2-PG05', 'أصول الفقه', 'أ ص ف', 'USR 1, MUL 1', 'PG-1', 'SEM-2', 6, 'RF', 'book', 'active'),
('B2-PG06', 'القواعد الفقهية', 'ق و ف', 'USR 1, MUL 1', 'PG-1', 'SEM-2', 6, 'YS', 'book', 'active'),
('B2-PG07', 'مقاصد الشريعة', 'م ق ش', 'USR 1, MUL 1', 'PG-1', 'SEM-2', 6, 'YS', 'book', 'active'),
('B2-PG08', 'مدخل الشريعة', 'م د ش', 'USR 1, MUL 1', 'PG-1', 'SEM-2', 4, 'RF', 'paper', 'active'),
('B2-PU02', 'القضايا المعاصرة', 'ق ض م', 'USR 1, MUL 1', 'PG-1', 'SEM-2', 4, 'NR', 'paper', 'active'),
('B2-PG09', 'فقه الأقليات', 'ف ق ل', 'USR 1, MUL 1', 'PG-1', 'SEM-2', 4, 'YS', 'paper', 'active'),
('B2-PU03', 'الأحوال الشخصية', 'أ ح ش', 'USR 1', 'PG-1', 'SEM-2', 4, 'AV', 'paper', 'active'),
('B2-PM01', 'فقه المعاملات المقارن', 'ف م ١', 'MUL 1', 'PG-1', 'SEM-2', 6, 'SH', 'book', 'active'),
('B2-PM03', 'البنك الاسلامي', 'ب ن إ', 'MUL 1', 'PG-1', 'SEM-2', 4, 'SH', 'paper', 'active'),
('B2-PL01', 'تاريخ الادب', 'ت أ د', 'LUG 1', 'PG-1', 'SEM-2', 3, 'ML', 'paper', 'active'),
('B2-PL04', 'الأدب الفقهي', 'أ د ف', 'LUG 1', 'PG-1', 'SEM-2', 3, 'MN', 'book', 'active'),
('B2-PL06', 'قواعد اللغة', 'ق و ل', 'LUG 1', 'PG-1', 'SEM-2', 4, 'AR', 'paper', 'active'),
('B2-PL07', 'النصوص', 'ن ص ص', 'LUG 1', 'PG-1', 'SEM-2', 6, 'AM, ML, JL', 'book', 'active'),
('B2-PL09', 'الترجمة النصية', 'ت ر ن', 'LUG 1', 'PG-1', 'SEM-2', 5, 'NO', 'paper', 'active'),
('B2-PL10', 'الترجمة الشفوية', 'ت ر ش', 'LUG 1', 'PG-1', 'SEM-2', 5, 'AY', 'book', 'active'),
('B2-PL12', 'البلاغة', 'ب ل غ', 'LUG 1', 'PG-1', 'SEM-2', 4, 'RB', 'book', 'active'),
('B2-PL13', 'فقه اللغة', 'ف ق لـ', 'LUG 1', 'PG-1', 'SEM-2', 3, 'IB', 'paper', 'active'),
('B2-PL14', 'علم الأصوات', 'ع ص و', 'LUG 1', 'PG-1', 'SEM-2', 2, 'ML, AM', 'book', 'active'),
('B2-PT01', 'تاريخ التاريخ', 'ت ت أ', 'HLR 1', 'PG-1', 'SEM-2', 3, 'HB', 'paper', 'active'),
('B2-PT02', 'قصص الانبياء', 'ق ص ن', 'HLR 1', 'PG-1', 'SEM-2', 3, 'AR', 'book', 'active'),
('B2-PT03', 'العصر الإسلامي', 'ع ص إ', 'HLR 1', 'PG-1', 'SEM-2', 6, 'KT', 'book', 'active'),
('B2-PT04', 'الدولة الأموية', 'د و أ', 'HLR 1', 'PG-1', 'SEM-2', 3, 'RB', 'book', 'active'),
('B2-PT05', 'الدولة العباسية', 'د و ع', 'HLR 1', 'PG-1', 'SEM-2', 2, 'RB', 'book', 'active'),
('B2-PT06', 'تاريخ الأندلس', 'ت أ ن', 'HLR 1', 'PG-1', 'SEM-2', 4, 'KT', 'book', 'active'),
('B2-PT07', 'الدويلات المستقلة', 'د م س', 'HLR 1', 'PG-1', 'SEM-2', 5, '', 'paper', 'inactive'),
('B2-PT08', 'الدولة العثمانية', 'د و ث', 'HLR 1', 'PG-1', 'SEM-2', 2, 'HB', 'book', 'active'),
('B2-PT09', 'الحضارة الإسلامية', 'ح ض إ', 'HLR 1', 'PG-1', 'SEM-2', 4, 'NR', 'book', 'active'),
('B2-PT10', 'تاريخ الهند', 'ت هـ ن', 'HLR 1', 'PG-1', 'SEM-2', 3, 'ML', 'book', 'active'),
('B2-PT11', 'تاريخ العالم', 'ت ع ا', 'HLR 1', 'PG-1', 'SEM-2', 3, 'IB', 'book', 'active'),
('B2-PT13', 'رد الشبهات', 'ر ش ب', 'HLR 1, KVS 1', 'PG-1', 'SEM-2', 5, 'HB', 'paper', 'active'),
('B3-PK01', 'تفسير ١(الرازي)', 'ت ر ا', 'KVS 2', 'PG-2', 'SEM-1', 5, '', 'book', 'active'),
('B3-PK02', 'تفسير ٢', 'ت ف ٢', 'KVS 2', 'PG-2', 'SEM-1', 4, '', 'book', 'active'),
('B3-PK03', 'حديث ١', 'ح د ١', 'KVS 2', 'PG-2', 'SEM-1', 4, '', 'book', 'active'),
('B3-PK04', 'حديث ٢', 'ح د ٢', 'KVS 2', 'PG-2', 'SEM-1', 3, '', 'book', 'active'),
('B3-PK09', 'فقه الحديث', 'ف ق ح', 'KVS 2', 'PG-2', 'SEM-1', 4, '', 'book', 'active'),
('B3-PK12', 'نقد الحيث', 'ن ق ح', 'KVS 2', 'PG-2', 'SEM-1', 3, '', 'book', 'active'),
('B3-PK14', 'دراسات حول الأصول', 'د ح أ', 'KVS 2', 'PG-2', 'SEM-1', 3, '', 'paper', 'active'),
('B3-PK13', 'علم التخريج', 'ع ت خ', 'KVS 2', 'PG-2', 'SEM-1', 3, '', 'book', 'active'),
('B3-PG02', 'رد الشبهات', 'ر ش ب', 'KVS 2, AQD 2', 'PG-2', 'SEM-1', 5, '', 'paper', 'active'),
('B3-PG03', 'نقد الأفكار', 'ن أ ف', 'KVS 2, AQD 2', 'PG-2', 'SEM-1', 5, '', 'paper', 'active'),
('B3-PQ01', 'عقيدة ١', 'ع ق ١', 'AQD 2', 'PG-2', 'SEM-1', 5, '', 'book', 'active'),
('B3-PQ02', 'عقيدة ٢', 'ع ق ٢', 'AQD 2', 'PG-2', 'SEM-1', 3, '', 'book', 'active'),
('B3-PQ03', 'المنطق', 'م ن ط', 'AQD 2', 'PG-2', 'SEM-1', 3, '', 'book', 'active'),
('B3-PQ04', 'علم المناظرة', 'ع م ن', 'AQD 2', 'PG-2', 'SEM-1', 3, '', 'book', 'active'),
('B3-PQ06', 'التصوف', 'ت ص و', 'AQD 2', 'PG-2', 'SEM-1', 5, '', 'paper', 'active'),
('B3-PQ07', 'مقارنة الأديان', 'م ق د', 'AQD 2', 'PG-2', 'SEM-1', 4, '', 'paper', 'active'),
('B3-PQ08', 'تيارات فكرية', 'ت ي ف', 'AQD 2', 'PG-2', 'SEM-1', 6, '', 'paper', 'active'),
('B3-PU01', 'فقه الأسرة المقارن', 'ف أ م', 'USR 2', 'PG-2', 'SEM-1', 6, '', 'book', 'active'),
('B3-PU03', 'الأحوال الشخصية', 'أ ح ش', 'USR 2', 'PG-2', 'SEM-1', 4, '', 'paper', 'active'),
('B3-PG04', 'فقه الجنايات والسير', 'ف ج س', 'USR 2, MUL 2', 'PG-2', 'SEM-1', 3, '', 'book', 'active'),
('B3-PG05', 'أصول الفقه', 'أ ص ف', 'USR 2, MUL 2', 'PG-2', 'SEM-1', 6, '', 'book', 'active'),
('B3-PG06', 'القواعد الفقهية', 'ق و ف', 'USR 2, MUL 2', 'PG-2', 'SEM-1', 6, '', 'book', 'active'),
('B3-PU02', 'القضايا المعاصرة', 'ق ض م', 'USR 2, MUL 2', 'PG-2', 'SEM-1', 5, '', 'paper', 'active'),
('B3-PG07', 'مقاصد الشريعة', 'م ق ش', 'USR 2, MUL 2', 'PG-2', 'SEM-1', 6, '', 'book', 'active'),
('B3-PG09', 'فقه الأقليات', 'ف ق ل', 'USR 2, MUL 2', 'PG-2', 'SEM-1', 3, '', 'paper', 'active'),
('B3-PM01', 'فقه المعاملات المقارن', 'ف م م', 'MUL 2', 'PG-2', 'SEM-1', 6, '', 'book', 'active'),
('B3-PM03', 'البنك الاسلامي', 'ب ن إ', 'MUL 2', 'PG-2', 'SEM-1', 4, '', 'paper', 'active'),
('B3-PL05', 'الأدب الصوفي', 'أ د ص', 'LUG 2', 'PG-2', 'SEM-1', 5, '', 'paper', 'active'),
('B3-PL06', 'قواعد اللغة', 'ق و ل', 'LUG 2', 'PG-2', 'SEM-1', 2, '', 'book', 'active'),
('B3-PL07', 'النصوص', 'ن ص ص', 'LUG 2', 'PG-2', 'SEM-1', 6, '', 'book', 'active'),
('B3-PL08', 'النقد الأدبي', 'ن ق أ', 'LUG 2', 'PG-2', 'SEM-1', 5, '', 'paper', 'active'),
('B3-PL09', 'الترجمة النصية', 'ت ر ن', 'LUG 2', 'PG-2', 'SEM-1', 5, '', 'book', 'active'),
('B3-PL11', 'الترجمة الشفوية', 'ت ر ش', 'LUG 2', 'PG-2', 'SEM-1', 5, '', 'book', 'active'),
('B3-PL12', 'البلاغة', 'ب ل غ', 'LUG 2', 'PG-2', 'SEM-1', 4, '', 'book', 'active'),
('B3-PL16', 'المشروع الأدبي', 'م ش أ', 'LUG 2', 'PG-2', 'SEM-1', 4, '', 'book', 'active'),
('B3-PL13', 'فقه اللغة', 'ف ق لـ', 'LUG 2', 'PG-2', 'SEM-1', 3, '', 'book', 'active'),
('B3-PT02', 'قصص الأنبياء', 'ق ص ن', 'HLR 2', 'PG-2', 'SEM-1', 5, '', 'book', 'active'),
('B3-PT03', 'عصر إسلامي', 'ع ص إ', 'HLR 2', 'PG-2', 'SEM-1', 4, '', 'book', 'active'),
('B3-PT05', 'دولة عباسية', 'د و ع', 'HLR 2', 'PG-2', 'SEM-1', 3, '', 'book', 'active'),
('B3-PT06', 'تاريخ الأندلس', 'ت أ ن', 'HLR 2', 'PG-2', 'SEM-1', 4, '', 'book', 'active'),
('B3-PT07', 'دويلات مستقلة', 'د م س', 'HLR 2', 'PG-2', 'SEM-1', 5, '', 'paper', 'active'),
('B3-PT09', 'حضارة إسلامية', 'ح ض إ', 'HLR 2', 'PG-2', 'SEM-1', 4, '', 'book', 'active'),
('B3-PT10', 'تاريخ الهند', 'ت هـ ن', 'HLR 2', 'PG-2', 'SEM-1', 5, '', 'paper', 'active'),
('B3-PT11', 'تاريخ العالم', 'ت ع ا', 'HLR 2', 'PG-2', 'SEM-1', 4, '', 'book', 'active'),
('B3-PT13', 'رد الشبهات', 'ر ش ب', 'HLR 2', 'PG-2', 'SEM-1', 5, '', 'paper', 'active'),
('B3-PG15', 'علم السلوك', 'ع س ل', 'COM', 'PG-2', 'SEM-1', 4, '', 'paper', 'active'),
('B3-PG12', 'الدراسات', 'د ر س', 'COM', 'PG-2', 'SEM-1', 5, '', 'paper', 'active'),
('B4-PK01', 'التفسير 1 - الوسي', 'ت و س', 'KVS 2', 'PG-2', 'SEM-2', 4, '', 'book', 'inactive'),
('B4-PK02', 'التفسير 2 - الوسيط', 'ت و ص', 'KVS 2', 'PG-2', 'SEM-2', 3, 'HK', 'book', 'active'),
('B4-PK03', 'الحديث 1 - المسلم', 'ح م س', 'KVS 2', 'PG-2', 'SEM-2', 4, 'AR', 'book', 'active'),
('B4-PK04', 'الحديث 2 - ابن ماجه', 'ح م ج', 'KVS 2', 'PG-2', 'SEM-2', 3, 'NR', 'book', 'active'),
('B4-PG11', 'تقوية الانجليزية', 'ت ق إ', 'COM', 'PG-2', 'SEM-2', 3, 'AY', 'book', 'active'),
('B4-PG14', 'اساليب الدعوة', 'أ س د', 'COM', 'PG-2', 'SEM-2', 4, 'IB', 'paper', 'active'),
('B4-PG15', 'علم السلوك', 'ع س ل', 'COM', 'PG-2', 'SEM-2', 4, 'AY', 'paper', 'active'),
('B4-PG16', 'علم التربية والتدريب', 'ع ت ت', 'COM', 'PG-2', 'SEM-2', 5, 'RF', 'paper', 'active'),
('B4-PG18', 'التشطيب', 'ت ش ط', 'COM', 'PG-2', 'SEM-2', 3, 'JL, ML', 'book', 'active'),
('B4-PG19', 'الرسالة', 'ر س ل', 'COM', 'PG-2', 'SEM-2', 15, 'UNQ', 'paper', 'active'),
('B4-PQ01', 'العقيدة ١', 'ع ق ١', 'AQD 2', 'PG-2', 'SEM-2', 5, 'SY', 'book', 'active'),
('B4-PQ02', 'العقيدة ٢', 'ع ق ٢', 'AQD 2', 'PG-2', 'SEM-2', 3, 'JL', 'book', 'active'),
('B4-PQ07', 'مقارنة الاديان', 'م ق د', 'AQD 2', 'PG-2', 'SEM-2', 3, 'SY', 'paper', 'active'),
('B4-PQ08', 'التيارات الفكرية', 'ت ي ف', 'AQD 2', 'PG-2', 'SEM-2', 3, 'SY', 'paper', 'active'),
('B4-PU01', 'فقه الأسرة المقارن', 'ف أ م', 'USR 2', 'PG-2', 'SEM-2', 6, 'RF', 'book', 'active'),
('B4-PG05', 'أصول الفقه', 'أ ص ف', 'USR 2, MUL 2', 'PG-2', 'SEM-2', 6, 'MN', 'book', 'active'),
('B4-PG09', 'فقه الأقليات', 'ف ق ل', 'USR 2, MUL 2', 'PG-2', 'SEM-2', 2, 'SH', 'paper', 'active'),
('B4-PM01', 'فقه المعاملات المقارن', 'ف م م', 'MUL 2', 'PG-2', 'SEM-2', 6, 'YS', 'book', 'active'),
('B4-PL07', 'النصوص', 'ن ص ص', 'LUG 2', 'PG-2', 'SEM-2', 2, 'RF', 'book', 'active'),
('B4-PL09', 'الترجمة النصية', 'ت ر ن', 'LUG 2', 'PG-2', 'SEM-2', 5, 'GF', 'book', 'active'),
('B4-PL11', 'الترجمة الشفوية', 'ت ر ش', 'LUG 2', 'PG-2', 'SEM-2', 3, '', 'book', 'inactive'),
('B4-PT03', 'العصر الإسلامي', 'ع ص إ', 'HLR 2, LUG 2', 'PG-2', 'SEM-2', 4, 'KT', 'book', 'active'),
('B4-PT09', 'الحضارة الإسلامية', 'ح ض إ', 'HLR 2', 'PG-2', 'SEM-2', 5, 'RB', 'book', 'active'),
('B4-PT13', 'رد الشبهات', 'ر ش ب', 'HLR 2', 'PG-2', 'SEM-2', 5, 'HB', 'paper', 'active')
ON CONFLICT (code) DO NOTHING;
