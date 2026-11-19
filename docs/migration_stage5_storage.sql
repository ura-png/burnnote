-- ============================================================
-- BurnNote — Supabase Storage & Atomic Cleanup Migration (Stage 5 - Step 1)
-- Run this in Supabase SQL Editor:
-- https://supabase.com/dashboard/project/uisshrdvkcgywdeeajdi/sql/new
-- ============================================================

-- 1. Create private bucket `burnnote-files` (max 250 MB + BNF3 encryption overhead, strictly private)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'burnnote-files',
    'burnnote-files',
    false,
    262200000, -- 250 MB (262,144,000 B) + BNF3 magic/IV/GCM tag overhead (matches fileUploadUrlSchema)
    ARRAY['application/octet-stream']
)
ON CONFLICT (id) DO UPDATE SET
    public = false,
    file_size_limit = 262200000,
    allowed_mime_types = ARRAY['application/octet-stream'];

-- 2. Strict RLS policies on storage.objects for `burnnote-files`
-- Block all direct anon/authenticated access; only service_role (and server-issued signed URLs) can access objects
DROP POLICY IF EXISTS "burnnote_files_service_role_all" ON storage.objects;
CREATE POLICY "burnnote_files_service_role_all"
    ON storage.objects
    FOR ALL
    USING (bucket_id = 'burnnote-files' AND auth.role() = 'service_role')
    WITH CHECK (bucket_id = 'burnnote-files' AND auth.role() = 'service_role');

-- 3. Ensure file columns exist on public.notes
ALTER TABLE public.notes
    ADD COLUMN IF NOT EXISTS file_path TEXT DEFAULT NULL,
    ADD COLUMN IF NOT EXISTS file_size_bytes BIGINT DEFAULT NULL,
    ADD COLUMN IF NOT EXISTS organization_id TEXT DEFAULT NULL;

-- 4. Update atomic RPC consume_note to ALWAYS return out_file_path on EXPIRED, BURNED, and READ
--    so the application server can immediately purge expired/burned blobs from `burnnote-files`
DROP FUNCTION IF EXISTS consume_note(TEXT);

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
    SELECT * INTO note_rec FROM public.notes WHERE id = target_id FOR UPDATE;

    IF NOT FOUND THEN
        RETURN QUERY SELECT NULL::TEXT, NULL::TEXT, NULL::TEXT, 0::SMALLINT, 0::SMALLINT, 'NOT_FOUND'::TEXT;
        RETURN;
    END IF;

    -- Expired note: delete row AND return file_path so server immediately removes blob from Storage
    IF note_rec.expires_at <= NOW() THEN
        DELETE FROM public.notes WHERE id = target_id;
        RETURN QUERY SELECT
            NULL::TEXT,
            note_rec.file_path,
            NULL::TEXT,
            0::SMALLINT,
            0::SMALLINT,
            'EXPIRED'::TEXT;
        RETURN;
    END IF;

    -- Final view: delete row and return ciphertext + file_path with BURNED status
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
        -- Multi-view note: increment views_count and return READ status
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

REVOKE EXECUTE ON FUNCTION consume_note(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION consume_note(TEXT) TO service_role;

-- 5. Atomic expired-note purge RPC (returns deleted note IDs + file_paths for Storage cleanup)
DROP FUNCTION IF EXISTS purge_expired_notes();

CREATE OR REPLACE FUNCTION purge_expired_notes()
RETURNS TABLE (
    deleted_id TEXT,
    deleted_file_path TEXT
) AS $$
BEGIN
    RETURN QUERY
    DELETE FROM public.notes
    WHERE expires_at <= NOW()
    RETURNING id, file_path;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

REVOKE EXECUTE ON FUNCTION purge_expired_notes() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION purge_expired_notes() TO service_role;

-- ============================================================
-- Verification queries:
-- SELECT id, public, file_size_limit FROM storage.buckets WHERE id = 'burnnote-files';
-- SELECT routine_name FROM information_schema.routines WHERE routine_name IN ('consume_note', 'purge_expired_notes');
-- ============================================================
