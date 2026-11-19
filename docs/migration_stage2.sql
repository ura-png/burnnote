-- ============================================================
-- BurnNote — Supabase Database Migration (Stage 2)
-- Run this in Supabase SQL Editor: https://supabase.com/dashboard
-- ============================================================

-- 1. Add missing columns to notes table (if not exists)
ALTER TABLE public.notes
  ADD COLUMN IF NOT EXISTS file_path TEXT DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS file_size_bytes BIGINT DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS organization_id TEXT DEFAULT NULL;

-- 2. Create admin_audit_logs table
CREATE TABLE IF NOT EXISTS public.admin_audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    admin_id TEXT NOT NULL,
    action TEXT NOT NULL,
    target_id TEXT DEFAULT NULL,
    ip_address TEXT DEFAULT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Enable RLS on admin_audit_logs
ALTER TABLE public.admin_audit_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Only service role can read audit logs" ON public.admin_audit_logs;
CREATE POLICY "Only service role can read audit logs"
  ON public.admin_audit_logs FOR SELECT
  USING (auth.role() = 'service_role');

-- 3. Drop old non-atomic consume function if exists
DROP FUNCTION IF EXISTS consume_note(TEXT);

-- 4. Create atomic consume_note RPC (race-condition safe via FOR UPDATE lock)
CREATE OR REPLACE FUNCTION consume_note(target_id TEXT)
RETURNS TABLE (
    out_ciphertext TEXT,
    out_file_path TEXT,
    out_password_hash TEXT,
    out_views_count SMALLINT,
    out_max_views SMALLINT,
    out_status TEXT
) AS $$
DECLARE
    note_rec RECORD;
BEGIN
    -- Lock the row to prevent concurrent reads (race condition protection)
    SELECT * INTO note_rec FROM public.notes WHERE id = target_id FOR UPDATE;

    IF NOT FOUND THEN
        RETURN QUERY SELECT NULL::TEXT, NULL::TEXT, NULL::TEXT, 0::SMALLINT, 0::SMALLINT, 'NOT_FOUND'::TEXT;
        RETURN;
    END IF;

    -- Check expiry
    IF note_rec.expires_at <= NOW() THEN
        DELETE FROM public.notes WHERE id = target_id;
        RETURN QUERY SELECT NULL::TEXT, NULL::TEXT, NULL::TEXT, 0::SMALLINT, 0::SMALLINT, 'EXPIRED'::TEXT;
        RETURN;
    END IF;

    -- Burn on last view
    IF note_rec.views_count + 1 >= note_rec.max_views THEN
        DELETE FROM public.notes WHERE id = target_id;
        RETURN QUERY SELECT
            note_rec.ciphertext,
            note_rec.file_path,
            note_rec.password_hash,
            (note_rec.views_count + 1)::SMALLINT,
            note_rec.max_views::SMALLINT,
            'BURNED'::TEXT;
    ELSE
        -- Increment view count (not last view — multi-view Enterprise notes)
        UPDATE public.notes
        SET views_count = views_count + 1
        WHERE id = target_id;

        RETURN QUERY SELECT
            note_rec.ciphertext,
            note_rec.file_path,
            note_rec.password_hash,
            (note_rec.views_count + 1)::SMALLINT,
            note_rec.max_views::SMALLINT,
            'READ'::TEXT;
    END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Grant execute ONLY to service_role and explicitly revoke from public/anon/authenticated
REVOKE EXECUTE ON FUNCTION consume_note(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION consume_note(TEXT) TO service_role;

-- 5. Index for expiry cleanup (optional performance)
CREATE INDEX IF NOT EXISTS idx_notes_expires_at ON public.notes(expires_at);
CREATE INDEX IF NOT EXISTS idx_notes_created_at ON public.notes(created_at DESC);

-- ============================================================
-- Verification query (run after migration):
-- SELECT routine_name FROM information_schema.routines
-- WHERE routine_name = 'consume_note';
-- ============================================================
