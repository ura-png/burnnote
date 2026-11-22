-- ==============================================================================
-- BurnNote Stage 6 — Anti-Spam, Storage Quota, DB-Level Bounds & Distributed IPS
-- Run this in Supabase SQL Editor:
-- https://supabase.com/dashboard/project/uisshrdvkcgywdeeajdi/sql/new
-- ==============================================================================

-- 1. Purge any expired or invalid legacy rows in public.notes before adding strict CHECK constraints
DELETE FROM public.notes
WHERE expires_at <= NOW()
   OR max_views < 1
   OR max_views > 20
   OR views_count < 0
   OR views_count > max_views
   OR expires_at > COALESCE(created_at, NOW()) + INTERVAL '72 hours 5 minutes'
   OR octet_length(ciphertext) < 10
   OR octet_length(ciphertext) > 3000000;

-- 2. Database Engine-Level Hard Bounds on public.notes
--    Makes it mathematically impossible to ever store arbitrary TTL (e.g. 100000000 hours),
--    arbitrary max_views, or multi-megabyte ciphertext bombs in PostgreSQL.
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'notes_max_views_bounds' AND conrelid = 'public.notes'::regclass
    ) THEN
        ALTER TABLE public.notes
            ADD CONSTRAINT notes_max_views_bounds
            CHECK (max_views >= 1 AND max_views <= 20);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'notes_views_count_bounds' AND conrelid = 'public.notes'::regclass
    ) THEN
        ALTER TABLE public.notes
            ADD CONSTRAINT notes_views_count_bounds
            CHECK (views_count >= 0 AND views_count <= max_views);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'notes_expires_at_bounds' AND conrelid = 'public.notes'::regclass
    ) THEN
        ALTER TABLE public.notes
            ADD CONSTRAINT notes_expires_at_bounds
            CHECK (
                expires_at > COALESCE(created_at, NOW()) - INTERVAL '1 minute'
                AND expires_at <= COALESCE(created_at, NOW()) + INTERVAL '72 hours 5 minutes'
            );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'notes_ciphertext_length_bounds' AND conrelid = 'public.notes'::regclass
    ) THEN
        ALTER TABLE public.notes
            ADD CONSTRAINT notes_ciphertext_length_bounds
            CHECK (octet_length(ciphertext) >= 10 AND octet_length(ciphertext) <= 3000000);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'notes_file_size_bounds' AND conrelid = 'public.notes'::regclass
    ) THEN
        ALTER TABLE public.notes
            ADD CONSTRAINT notes_file_size_bounds
            CHECK (file_size_bytes IS NULL OR (file_size_bytes >= 0 AND file_size_bytes <= 262200000));
    END IF;
END $$;

-- Ensure one storage blob can never be referenced by multiple notes
CREATE UNIQUE INDEX IF NOT EXISTS idx_notes_unique_file_path
    ON public.notes(file_path)
    WHERE file_path IS NOT NULL;

-- 3. Distributed Security Tables (Persistent across all Vercel Serverless instances even if Upstash Redis is down)
CREATE TABLE IF NOT EXISTS public.rate_limit_buckets (
    bucket_key TEXT PRIMARY KEY,
    count INT NOT NULL DEFAULT 1,
    reset_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_rate_limit_buckets_reset_at
    ON public.rate_limit_buckets(reset_at);

CREATE TABLE IF NOT EXISTS public.blocked_ips (
    ip_address TEXT PRIMARY KEY,
    reason TEXT NOT NULL DEFAULT 'AUTO_BAN',
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_blocked_ips_expires_at
    ON public.blocked_ips(expires_at);

CREATE TABLE IF NOT EXISTS public.security_state (
    state_key TEXT PRIMARY KEY,
    state_value TEXT NOT NULL,
    expires_at TIMESTAMPTZ DEFAULT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Strict RLS & Privileges: service_role ONLY (zero anon/authenticated access)
ALTER TABLE public.rate_limit_buckets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blocked_ips ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.security_state ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.rate_limit_buckets FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.blocked_ips FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.security_state FROM PUBLIC, anon, authenticated;

DROP POLICY IF EXISTS "service_role_rate_limit_buckets" ON public.rate_limit_buckets;
CREATE POLICY "service_role_rate_limit_buckets"
    ON public.rate_limit_buckets FOR ALL TO service_role
    USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "service_role_blocked_ips" ON public.blocked_ips;
CREATE POLICY "service_role_blocked_ips"
    ON public.blocked_ips FOR ALL TO service_role
    USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "service_role_security_state" ON public.security_state;
CREATE POLICY "service_role_security_state"
    ON public.security_state FOR ALL TO service_role
    USING (true) WITH CHECK (true);

-- 4. Atomic Distributed Rate Limit RPC (service_role ONLY)
CREATE OR REPLACE FUNCTION public.check_rate_limit(
    p_key TEXT,
    p_limit INT,
    p_window_seconds INT
)
RETURNS TABLE (
    allowed BOOLEAN,
    current_count INT,
    reset_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_now TIMESTAMPTZ := NOW();
    v_reset TIMESTAMPTZ := v_now + make_interval(secs => GREATEST(1, p_window_seconds));
    v_count INT;
    v_existing_reset TIMESTAMPTZ;
BEGIN
    INSERT INTO public.rate_limit_buckets (bucket_key, count, reset_at)
    VALUES (p_key, 1, v_reset)
    ON CONFLICT (bucket_key) DO UPDATE
    SET
        count = CASE
            WHEN public.rate_limit_buckets.reset_at <= v_now THEN 1
            ELSE public.rate_limit_buckets.count + 1
        END,
        reset_at = CASE
            WHEN public.rate_limit_buckets.reset_at <= v_now THEN v_reset
            ELSE public.rate_limit_buckets.reset_at
        END
    RETURNING public.rate_limit_buckets.count, public.rate_limit_buckets.reset_at
    INTO v_count, v_existing_reset;

    RETURN QUERY SELECT (v_count <= p_limit), v_count, v_existing_reset;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.check_rate_limit(TEXT, INT, INT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_rate_limit(TEXT, INT, INT) TO service_role;

-- 5. Distributed IP Blocklist RPCs (service_role ONLY)
CREATE OR REPLACE FUNCTION public.is_ip_blocked_db(p_ip TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    RETURN EXISTS (
        SELECT 1
        FROM public.blocked_ips
        WHERE ip_address = p_ip
          AND expires_at > NOW()
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.is_ip_blocked_db(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_ip_blocked_db(TEXT) TO service_role;

CREATE OR REPLACE FUNCTION public.set_ip_block_db(
    p_ip TEXT,
    p_reason TEXT,
    p_ttl_seconds INT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    INSERT INTO public.blocked_ips (ip_address, reason, expires_at, created_at)
    VALUES (p_ip, COALESCE(p_reason, 'AUTO_BAN'), NOW() + make_interval(secs => GREATEST(60, p_ttl_seconds)), NOW())
    ON CONFLICT (ip_address) DO UPDATE
    SET reason = EXCLUDED.reason,
        expires_at = EXCLUDED.expires_at;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.set_ip_block_db(TEXT, TEXT, INT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_ip_block_db(TEXT, TEXT, INT) TO service_role;

CREATE OR REPLACE FUNCTION public.unblock_ip_db(p_ip TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    DELETE FROM public.blocked_ips WHERE ip_address = p_ip;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.unblock_ip_db(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.unblock_ip_db(TEXT) TO service_role;

-- 6. Atomic Autonomous Threat Strike + Global Under-Attack Shield RPC (service_role ONLY)
CREATE OR REPLACE FUNCTION public.record_threat_strike_db(
    p_ip TEXT,
    p_reason TEXT,
    p_weight INT,
    p_ban_seconds INT,
    p_shield_threshold INT,
    p_shield_seconds INT
)
RETURNS TABLE (
    ip_auto_banned BOOLEAN,
    auto_shield_triggered BOOLEAN,
    total_spikes INT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_now TIMESTAMPTZ := NOW();
    v_strike_key TEXT := 'burnnote:shield:strikes:' || p_ip;
    v_global_key TEXT := 'burnnote:shield:global_spikes';
    v_strikes INT;
    v_spikes INT;
    v_banned BOOLEAN := FALSE;
    v_shield BOOLEAN := FALSE;
    v_auto_until_ms BIGINT;
BEGIN
    -- 1. Increment per-IP strike counter (10 min window)
    INSERT INTO public.rate_limit_buckets (bucket_key, count, reset_at)
    VALUES (v_strike_key, GREATEST(1, p_weight), v_now + INTERVAL '10 minutes')
    ON CONFLICT (bucket_key) DO UPDATE
    SET
        count = CASE
            WHEN public.rate_limit_buckets.reset_at <= v_now THEN GREATEST(1, p_weight)
            ELSE public.rate_limit_buckets.count + GREATEST(1, p_weight)
        END,
        reset_at = CASE
            WHEN public.rate_limit_buckets.reset_at <= v_now THEN v_now + INTERVAL '10 minutes'
            ELSE public.rate_limit_buckets.reset_at
        END
    RETURNING count INTO v_strikes;

    IF v_strikes >= 3 THEN
        v_banned := TRUE;
        INSERT INTO public.blocked_ips (ip_address, reason, expires_at, created_at)
        VALUES (p_ip, 'AUTO_' || COALESCE(p_reason, 'THREAT'), v_now + make_interval(secs => GREATEST(300, p_ban_seconds)), v_now)
        ON CONFLICT (ip_address) DO UPDATE
        SET reason = EXCLUDED.reason,
            expires_at = GREATEST(public.blocked_ips.expires_at, EXCLUDED.expires_at);
    END IF;

    -- 2. Increment global attack wave counter (5 min window)
    INSERT INTO public.rate_limit_buckets (bucket_key, count, reset_at)
    VALUES (v_global_key, 1, v_now + INTERVAL '5 minutes')
    ON CONFLICT (bucket_key) DO UPDATE
    SET
        count = CASE
            WHEN public.rate_limit_buckets.reset_at <= v_now THEN 1
            ELSE public.rate_limit_buckets.count + 1
        END,
        reset_at = CASE
            WHEN public.rate_limit_buckets.reset_at <= v_now THEN v_now + INTERVAL '5 minutes'
            ELSE public.rate_limit_buckets.reset_at
        END
    RETURNING count INTO v_spikes;

    -- Mirror current spikes into security_state for admin telemetry
    INSERT INTO public.security_state (state_key, state_value, expires_at, updated_at)
    VALUES ('shield_global_spikes', v_spikes::TEXT, v_now + INTERVAL '5 minutes', v_now)
    ON CONFLICT (state_key) DO UPDATE
    SET state_value = EXCLUDED.state_value,
        expires_at = EXCLUDED.expires_at,
        updated_at = v_now;

    IF v_spikes >= GREATEST(5, p_shield_threshold) THEN
        v_shield := TRUE;
        v_auto_until_ms := (EXTRACT(EPOCH FROM (v_now + make_interval(secs => GREATEST(60, p_shield_seconds)))) * 1000)::BIGINT;
        INSERT INTO public.security_state (state_key, state_value, expires_at, updated_at)
        VALUES ('shield_auto_until', v_auto_until_ms::TEXT, v_now + make_interval(secs => GREATEST(60, p_shield_seconds)), v_now)
        ON CONFLICT (state_key) DO UPDATE
        SET state_value = EXCLUDED.state_value,
            expires_at = EXCLUDED.expires_at,
            updated_at = v_now;
    END IF;

    RETURN QUERY SELECT v_banned, v_shield, v_spikes;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.record_threat_strike_db(TEXT, TEXT, INT, INT, INT, INT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_threat_strike_db(TEXT, TEXT, INT, INT, INT, INT) TO service_role;

-- 7. Housekeeping RPC: Purge expired rate limits, expired IP bans, and stale security_logs (>30d or >5000 rows)
CREATE OR REPLACE FUNCTION public.purge_security_tables()
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    DELETE FROM public.rate_limit_buckets WHERE reset_at <= NOW();
    DELETE FROM public.blocked_ips WHERE expires_at <= NOW();
    DELETE FROM public.security_state WHERE expires_at IS NOT NULL AND expires_at <= NOW();
    DELETE FROM public.security_logs WHERE created_at < NOW() - INTERVAL '30 days';
    DELETE FROM public.security_logs
    WHERE id IN (
        SELECT id FROM public.security_logs
        ORDER BY id DESC
        OFFSET 5000
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.purge_security_tables() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purge_security_tables() TO service_role;

-- 8. Lock down or remove accidental empty table `public.your_table` if present
--    and explicitly revoke direct write privileges from anon/authenticated on server-managed tables
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = 'your_table'
    ) THEN
        ALTER TABLE public.your_table ENABLE ROW LEVEL SECURITY;
        REVOKE ALL ON public.your_table FROM PUBLIC, anon, authenticated;
    END IF;
END $$;

REVOKE ALL ON public.notes FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.security_logs FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.admin_audit_logs FROM PUBLIC, anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.subscriptions FROM PUBLIC, anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.payment_invoices FROM PUBLIC, anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.profiles FROM PUBLIC, anon, authenticated;
