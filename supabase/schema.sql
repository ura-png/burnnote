-- ==============================================================================
-- BurnNote Database Schema & Migrations
-- Run this in Supabase SQL Editor
-- ==============================================================================

-- 1. Notes Table
CREATE TABLE IF NOT EXISTS public.notes (
    id TEXT PRIMARY KEY,
    ciphertext TEXT NOT NULL,
    password_hash TEXT DEFAULT NULL,
    views_count INT DEFAULT 0,
    max_views INT DEFAULT 1,
    expires_at TIMESTAMPTZ NOT NULL,
    file_path TEXT DEFAULT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Index for expiration cleanup and fast lookups
CREATE INDEX IF NOT EXISTS idx_notes_expires_at ON public.notes(expires_at);

-- 2. Security Logs Table
CREATE TABLE IF NOT EXISTS public.security_logs (
    id BIGSERIAL PRIMARY KEY,
    ip_address TEXT NOT NULL,
    action TEXT NOT NULL,
    details TEXT DEFAULT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Index for realtime order
CREATE INDEX IF NOT EXISTS idx_security_logs_created_at ON public.security_logs(created_at DESC);

-- 3. Enable Supabase Realtime for Security Logs
ALTER PUBLICATION supabase_realtime ADD TABLE public.security_logs;

-- 4. Enable Row Level Security (RLS)
ALTER TABLE public.notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.security_logs ENABLE ROW LEVEL SECURITY;

-- Security Logs Policy: Strictly restricted to service_role (denies all public anon read access to prevent telemetry leakage)
DROP POLICY IF EXISTS "Allow public read access to security_logs" ON public.security_logs;
DROP POLICY IF EXISTS "Service role full access to security_logs" ON public.security_logs;

CREATE POLICY "Service role full access to security_logs"
    ON public.security_logs
    FOR ALL
    TO service_role
    USING (true);

-- Notes Table Policy: Direct client access is locked; operations run via Server Actions / Security Definer RPC
CREATE POLICY "Service role full access to notes"
    ON public.notes
    FOR ALL
    TO service_role
    USING (true);

-- 5. Atomic Note Consumption Function
CREATE OR REPLACE FUNCTION public.consume_note(note_id TEXT)
RETURNS TABLE (
    ciphertext TEXT,
    file_path TEXT,
    password_hash TEXT,
    success BOOLEAN,
    error_message TEXT
) 
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
    target_note public.notes%ROWTYPE;
BEGIN
    -- Lock row for concurrency safety
    SELECT * INTO target_note 
    FROM public.notes 
    WHERE id = note_id 
    FOR UPDATE;

    -- Note doesn't exist or already wiped
    IF NOT FOUND THEN
        RETURN QUERY SELECT NULL::TEXT, NULL::TEXT, NULL::TEXT, FALSE, 'Нотатку не знайдено або вже знищено.';
        RETURN;
    END IF;

    -- Check expiration time
    IF target_note.expires_at < NOW() THEN
        DELETE FROM public.notes WHERE id = note_id;
        RETURN QUERY SELECT NULL::TEXT, NULL::TEXT, NULL::TEXT, FALSE, 'Термін дії нотатки вичерпано.';
        RETURN;
    END IF;

    -- Check view limits
    IF target_note.views_count >= target_note.max_views THEN
        DELETE FROM public.notes WHERE id = note_id;
        RETURN QUERY SELECT NULL::TEXT, NULL::TEXT, NULL::TEXT, FALSE, 'Нотатку вже переглянуто та знищено.';
        RETURN;
    END IF;

    -- If single-view note (or final view reached), delete immediately from DB (Zero Footprint)
    IF target_note.max_views <= 1 OR (target_note.views_count + 1 >= target_note.max_views) THEN
        DELETE FROM public.notes WHERE id = note_id;
    ELSE
        UPDATE public.notes 
        SET views_count = views_count + 1 
        WHERE id = note_id;
    END IF;

    RETURN QUERY SELECT target_note.ciphertext, target_note.file_path, target_note.password_hash, TRUE, 'Success';
END;
$$;

-- 6. Helper Function: Verify Note Status (Without Consuming)
CREATE OR REPLACE FUNCTION public.get_note_metadata(note_id TEXT)
RETURNS TABLE (
    exists BOOLEAN,
    has_password BOOLEAN,
    has_file BOOLEAN,
    expires_at TIMESTAMPTZ,
    views_remaining INT,
    error_message TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
    target_note public.notes%ROWTYPE;
BEGIN
    SELECT * INTO target_note FROM public.notes WHERE id = note_id;

    IF NOT FOUND THEN
        RETURN QUERY SELECT FALSE, FALSE, FALSE, NULL::TIMESTAMPTZ, 0, 'Нотатку не знайдено або вже знищено.';
        RETURN;
    END IF;

    IF target_note.expires_at < NOW() THEN
        DELETE FROM public.notes WHERE id = note_id;
        RETURN QUERY SELECT FALSE, FALSE, FALSE, NULL::TIMESTAMPTZ, 0, 'Термін дії нотатки вичерпано.';
        RETURN;
    END IF;

    IF target_note.views_count >= target_note.max_views THEN
        DELETE FROM public.notes WHERE id = note_id;
        RETURN QUERY SELECT FALSE, FALSE, FALSE, NULL::TIMESTAMPTZ, 0, 'Нотатку вже переглянуто та знищено.';
        RETURN;
    END IF;

    RETURN QUERY SELECT 
        TRUE, 
        (target_note.password_hash IS NOT NULL), 
        (target_note.file_path IS NOT NULL),
        target_note.expires_at, 
        (target_note.max_views - target_note.views_count),
        'OK'::TEXT;
END;
$$;

-- ==============================================================================
-- 7. Users & Subscriptions Table (Monetization & Plans)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.users (
    id TEXT PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    plan TEXT NOT NULL DEFAULT 'FREE', -- 'FREE' | 'PRO' | 'ENTERPRISE'
    subscription_status TEXT NOT NULL DEFAULT 'ACTIVE', -- 'ACTIVE' | 'EXPIRED' | 'CANCELLED'
    plan_expires_at TIMESTAMPTZ DEFAULT NULL,
    billing_cycle TEXT DEFAULT 'MONTHLY',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Index for fast email lookups
CREATE INDEX IF NOT EXISTS idx_users_email ON public.users(email);

-- Enable RLS for users
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;

-- Allow service role full access
CREATE POLICY "Service role full access to users"
    ON public.users
    FOR ALL
    TO service_role
    USING (true);

