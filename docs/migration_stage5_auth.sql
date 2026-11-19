-- ==============================================================================
-- BurnNote Stage 5 (Step 3) — Supabase Auth, Profiles & Billing User Binding
-- Run this in Supabase SQL Editor
-- ==============================================================================

-- 1. Profiles Table (Linked 1:1 to auth.users, Zero-Knowledge: stores NO note keys)
CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email TEXT,
    plan TEXT NOT NULL DEFAULT 'free'
        CHECK (plan IN ('free', 'pro', 'enterprise')),
    plan_expires_at TIMESTAMPTZ DEFAULT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_profiles_email ON public.profiles(email);
CREATE INDEX IF NOT EXISTS idx_profiles_plan ON public.profiles(plan);

-- 2. Trigger: Automatically create/sync a profile row on Email or OAuth signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    INSERT INTO public.profiles (id, email, plan, created_at, updated_at)
    VALUES (
        NEW.id,
        NEW.email,
        'free',
        COALESCE(NEW.created_at, NOW()),
        NOW()
    )
    ON CONFLICT (id) DO UPDATE
    SET email = EXCLUDED.email,
        updated_at = NOW();

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_new_user();

-- Backfill any pre-existing auth.users into public.profiles
INSERT INTO public.profiles (id, email, plan, created_at, updated_at)
SELECT u.id, u.email, 'free', COALESCE(u.created_at, NOW()), NOW()
FROM auth.users u
ON CONFLICT (id) DO NOTHING;

-- 3. Strict Row Level Security (RLS) on public.profiles
-- Users can ONLY read their own profile. Plan changes are exclusively allowed via service_role.
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own profile" ON public.profiles;
CREATE POLICY "Users can view own profile"
    ON public.profiles
    FOR SELECT
    TO authenticated
    USING (auth.uid() = id);

DROP POLICY IF EXISTS "Service role full access to profiles" ON public.profiles;
CREATE POLICY "Service role full access to profiles"
    ON public.profiles
    FOR ALL
    TO service_role
    USING (true)
    WITH CHECK (true);

-- Explicitly revoke direct client write privileges on profiles as defense-in-depth
REVOKE INSERT, UPDATE, DELETE ON public.profiles FROM anon, authenticated;
GRANT SELECT ON public.profiles TO authenticated;

-- 4. Bind `subscriptions` and `payment_invoices` to `auth.users(id)` via UUID FK
-- Safely migrates existing TEXT `user_id` columns (nulling out non-UUID legacy tokens first)
DO $$
BEGIN
    -- 4A. Migrate public.subscriptions.user_id to UUID FK -> auth.users(id)
    IF EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'subscriptions'
          AND column_name = 'user_id'
          AND data_type <> 'uuid'
    ) THEN
        UPDATE public.subscriptions
        SET user_id = NULL
        WHERE user_id IS NOT NULL
          AND user_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';

        ALTER TABLE public.subscriptions
            ALTER COLUMN user_id TYPE UUID USING user_id::uuid;
    END IF;

    -- Null any orphan UUIDs not present in auth.users before adding FK
    UPDATE public.subscriptions s
    SET user_id = NULL
    WHERE s.user_id IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = s.user_id);

    IF NOT EXISTS (
        SELECT 1
        FROM information_schema.table_constraints
        WHERE table_schema = 'public'
          AND table_name = 'subscriptions'
          AND constraint_name = 'subscriptions_user_id_fkey'
    ) THEN
        ALTER TABLE public.subscriptions
            ADD CONSTRAINT subscriptions_user_id_fkey
            FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE SET NULL;
    END IF;

    -- 4B. Migrate public.payment_invoices.user_id to UUID FK -> auth.users(id)
    IF EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'payment_invoices'
          AND column_name = 'user_id'
          AND data_type <> 'uuid'
    ) THEN
        UPDATE public.payment_invoices
        SET user_id = NULL
        WHERE user_id IS NOT NULL
          AND user_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';

        ALTER TABLE public.payment_invoices
            ALTER COLUMN user_id TYPE UUID USING user_id::uuid;
    END IF;

    UPDATE public.payment_invoices pi
    SET user_id = NULL
    WHERE pi.user_id IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = pi.user_id);

    IF NOT EXISTS (
        SELECT 1
        FROM information_schema.table_constraints
        WHERE table_schema = 'public'
          AND table_name = 'payment_invoices'
          AND constraint_name = 'payment_invoices_user_id_fkey'
    ) THEN
        ALTER TABLE public.payment_invoices
            ADD CONSTRAINT payment_invoices_user_id_fkey
            FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE SET NULL;
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_payment_invoices_user_id
    ON public.payment_invoices(user_id);

CREATE UNIQUE INDEX IF NOT EXISTS idx_subscriptions_unique_user_id
    ON public.subscriptions(user_id)
    WHERE user_id IS NOT NULL;

-- 5. Allow authenticated users read-only visibility of their own billing rows (writes stay service_role only)
DROP POLICY IF EXISTS "Users can view own subscriptions" ON public.subscriptions;
CREATE POLICY "Users can view own subscriptions"
    ON public.subscriptions
    FOR SELECT
    TO authenticated
    USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can view own payment_invoices" ON public.payment_invoices;
CREATE POLICY "Users can view own payment_invoices"
    ON public.payment_invoices
    FOR SELECT
    TO authenticated
    USING (auth.uid() = user_id);
