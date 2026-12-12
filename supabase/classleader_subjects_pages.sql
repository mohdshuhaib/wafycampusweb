-- ==============================================================================
-- CLASS LEADER SUBJECT PAGES SUPPORT
-- ==============================================================================

-- 1. Add pages_by_teacher JSONB column to tt_subjects
-- Keys are Usthad short codes (e.g. 'MN', 'AM', 'ML') or 'DEFAULT' when no Usthad is assigned.
ALTER TABLE public.tt_subjects
ADD COLUMN IF NOT EXISTS pages_by_teacher JSONB NOT NULL DEFAULT '{}'::jsonb;

-- 2. Allow classleaders to update tt_subjects (server action restricts updates strictly to pages_by_teacher)
DROP POLICY IF EXISTS "Classleaders can update subject pages" ON public.tt_subjects;
CREATE POLICY "Classleaders can update subject pages" ON public.tt_subjects
FOR UPDATE USING (
  EXISTS (
    SELECT 1 FROM profiles
    WHERE profiles.id = auth.uid()
      AND profiles.role = 'classleader'
  )
);
