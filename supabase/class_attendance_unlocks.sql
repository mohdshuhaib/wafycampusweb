-- ==============================================================================
-- CLASS ATTENDANCE UNLOCKS (Allowing Class Leaders to fill previous days)
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.tt_attendance_unlocks (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  date DATE NOT NULL,
  class_name TEXT NOT NULL, -- 'ALL' or specific class e.g. 'KVS 1'
  unlocked_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
  UNIQUE(date, class_name)
);

CREATE INDEX IF NOT EXISTS idx_tt_attendance_unlocks_date ON public.tt_attendance_unlocks(date, class_name);

ALTER TABLE public.tt_attendance_unlocks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Unlocks viewable by everyone" ON public.tt_attendance_unlocks;
CREATE POLICY "Unlocks viewable by everyone" ON public.tt_attendance_unlocks
FOR SELECT USING (true);

DROP POLICY IF EXISTS "Eduleader can insert unlocks" ON public.tt_attendance_unlocks;
CREATE POLICY "Eduleader can insert unlocks" ON public.tt_attendance_unlocks
FOR INSERT WITH CHECK (
  EXISTS (SELECT 1 FROM profiles WHERE profiles.id = auth.uid() AND profiles.role IN ('eduleader', 'clgleader'))
);

DROP POLICY IF EXISTS "Eduleader can delete unlocks" ON public.tt_attendance_unlocks;
CREATE POLICY "Eduleader can delete unlocks" ON public.tt_attendance_unlocks
FOR DELETE USING (
  EXISTS (SELECT 1 FROM profiles WHERE profiles.id = auth.uid() AND profiles.role IN ('eduleader', 'clgleader'))
);
