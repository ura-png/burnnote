-- ==============================================================================
-- BurnNote Stage 5 (Step 2) — Production Crypto Billing (NOWPayments API + IPN)
-- Run this in Supabase SQL Editor
-- ==============================================================================

-- 1. Payment Invoices Table (NOWPayments Invoices & IPN Audit Trail)
CREATE TABLE IF NOT EXISTS public.payment_invoices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    provider TEXT NOT NULL DEFAULT 'nowpayments',
    provider_payment_id TEXT UNIQUE,
    provider_invoice_id TEXT DEFAULT NULL,
    order_id TEXT UNIQUE DEFAULT NULL,
    user_token_hash TEXT NOT NULL,
    user_id TEXT DEFAULT NULL,
    plan TEXT NOT NULL CHECK (plan IN ('pro', 'enterprise')),
    amount_usd NUMERIC(10, 2) NOT NULL CHECK (amount_usd > 0),
    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'confirming', 'finished', 'failed', 'expired')),
    raw_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes for fast lookups by session/user hash, status, and provider invoice ID
CREATE INDEX IF NOT EXISTS idx_payment_invoices_user_token_hash
    ON public.payment_invoices(user_token_hash);
CREATE INDEX IF NOT EXISTS idx_payment_invoices_status
    ON public.payment_invoices(status);
CREATE INDEX IF NOT EXISTS idx_payment_invoices_provider_invoice_id
    ON public.payment_invoices(provider_invoice_id);
CREATE INDEX IF NOT EXISTS idx_payment_invoices_created_at
    ON public.payment_invoices(created_at DESC);

-- 2. Subscriptions Table (Authoritative Server-Side Plan State)
CREATE TABLE IF NOT EXISTS public.subscriptions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_token_hash TEXT UNIQUE NOT NULL,
    user_id TEXT DEFAULT NULL,
    plan TEXT NOT NULL DEFAULT 'free'
        CHECK (plan IN ('free', 'pro', 'enterprise')),
    status TEXT NOT NULL DEFAULT 'active'
        CHECK (status IN ('active', 'expired', 'cancelled')),
    expires_at TIMESTAMPTZ DEFAULT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_subscriptions_user_token_hash
    ON public.subscriptions(user_token_hash);
CREATE INDEX IF NOT EXISTS idx_subscriptions_expires_at
    ON public.subscriptions(expires_at);
CREATE INDEX IF NOT EXISTS idx_subscriptions_user_id
    ON public.subscriptions(user_id);

-- 3. Row Level Security (RLS) — Strictly locked to service_role only
-- Prevents any client/anon tampering with invoices or subscription tiers.
ALTER TABLE public.payment_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Service role full access to payment_invoices" ON public.payment_invoices;
CREATE POLICY "Service role full access to payment_invoices"
    ON public.payment_invoices
    FOR ALL
    TO service_role
    USING (true)
    WITH CHECK (true);

DROP POLICY IF EXISTS "Service role full access to subscriptions" ON public.subscriptions;
CREATE POLICY "Service role full access to subscriptions"
    ON public.subscriptions
    FOR ALL
    TO service_role
    USING (true)
    WITH CHECK (true);
