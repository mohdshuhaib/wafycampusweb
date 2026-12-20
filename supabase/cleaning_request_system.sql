-- ==============================================================================
-- CLEANING REQUEST & APPROVAL WORKFLOW
-- ==============================================================================

-- 1. Add cleaning_status and requested_at to student_cleaning_assignments
ALTER TABLE public.student_cleaning_assignments
ADD COLUMN IF NOT EXISTS cleaning_status TEXT NOT NULL DEFAULT 'pending'
  CHECK (cleaning_status IN ('pending', 'requested', 'accepted', 'rejected'));

ALTER TABLE public.student_cleaning_assignments
ADD COLUMN IF NOT EXISTS requested_at TIMESTAMP WITH TIME ZONE;

-- Backfill existing cleaned rows as 'accepted'
UPDATE public.student_cleaning_assignments
SET cleaning_status = 'accepted'
WHERE is_cleaned = true AND cleaning_status = 'pending';

CREATE INDEX IF NOT EXISTS idx_student_cleaning_status
ON public.student_cleaning_assignments(date_id, cleaning_status);

-- 2. Safe RPC for students on public /cleaning page to submit/resubmit a cleaning request
CREATE OR REPLACE FUNCTION public.submit_cleaning_request(p_assignment_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  UPDATE public.student_cleaning_assignments
  SET cleaning_status = 'requested',
      requested_at = timezone('utc'::text, now())
  WHERE id = p_assignment_id
    AND cleaning_status IN ('pending', 'rejected');

  RETURN FOUND;
END;
$$;

GRANT EXECUTE ON FUNCTION public.submit_cleaning_request(UUID) TO anon, authenticated;
