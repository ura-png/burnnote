'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ShieldCheck, KeyRound, Lock, Mail, Smartphone, ArrowRight, AlertCircle } from 'lucide-react';

export default function AdminAuthGatePage() {
  const router = useRouter();
  const [authMode, setAuthMode] = useState<'supabase' | 'master'>('supabase');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [masterKey, setMasterKey] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);

    try {
      const payload =
        authMode === 'supabase'
          ? { email: email.trim(), password, totpCode: totpCode.trim() }
          : { masterKey: masterKey.trim(), totpCode: totpCode.trim() };

      const res = await fetch('/api/admin/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data.error || 'Authentication failed.');
        return;
      }

      router.push('/security');
      router.refresh();
    } catch {
      setError('Network error during admin authentication.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="max-w-md mx-auto py-8 sm:py-12 px-4">
      <div className="astryx-surface p-6 sm:p-8 space-y-6">
        <div className="flex flex-col items-center text-center space-y-2.5">
          <div className="w-12 h-12 rounded-2xl bg-[var(--color-background-muted)] border border-[var(--color-border-emphasized)] flex items-center justify-center text-[var(--color-text-primary)]">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div className="astryx-badge px-3 py-0.5 text-[11px]">
            <span>Zero-Trust Admin Gate</span>
          </div>
          <h1 className="text-xl font-semibold tracking-[-0.02em] text-[var(--color-text-primary)]">
            Security Operations Console
          </h1>
          <p className="text-xs text-[var(--color-text-secondary)]">
            Strict 2h HttpOnly session · Role verification · TOTP MFA
          </p>
        </div>

        {/* Mode Switcher */}
        <div className="grid grid-cols-2 gap-1 p-1 rounded-full bg-[var(--color-background-muted)] border border-[var(--color-border)] text-xs">
          <button
            type="button"
            onClick={() => {
              setAuthMode('supabase');
              setError(null);
            }}
            className={`py-1.5 rounded-full transition-all ${
              authMode === 'supabase'
                ? 'bg-[var(--color-background-surface)] text-[var(--color-text-primary)] font-semibold shadow-sm'
                : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] font-medium'
            }`}
          >
            Supabase Admin
          </button>
          <button
            type="button"
            onClick={() => {
              setAuthMode('master');
              setError(null);
            }}
            className={`py-1.5 rounded-full transition-all ${
              authMode === 'master'
                ? 'bg-[var(--color-background-surface)] text-[var(--color-text-primary)] font-semibold shadow-sm'
                : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] font-medium'
            }`}
          >
            Master Key
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-[12px] astryx-badge-danger text-xs font-medium flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {authMode === 'supabase' ? (
            <>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--color-text-primary)] flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5 text-[var(--color-text-tertiary)]" />
                  <span>Admin Email (role === &apos;admin&apos;)</span>
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@company.com"
                  className="astryx-input w-full px-3.5 py-2.5 text-sm"
                  autoFocus
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--color-text-primary)] flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-[var(--color-text-tertiary)]" />
                  <span>Password</span>
                </label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className="astryx-input w-full px-3.5 py-2.5 text-sm"
                />
              </div>
            </>
          ) : (
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--color-text-primary)] flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5 text-[var(--color-text-tertiary)]" />
                <span>Break-Glass Master Secret Key</span>
              </label>
              <input
                type="password"
                required
                value={masterKey}
                onChange={(e) => setMasterKey(e.target.value)}
                placeholder="Paste ADMIN_SECRET_KEY..."
                className="astryx-input w-full px-3.5 py-2.5 text-sm font-mono"
                autoFocus
              />
            </div>
          )}

          {/* Optional/Required TOTP MFA Input */}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[var(--color-text-primary)] flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <Smartphone className="w-3.5 h-3.5 text-[var(--color-text-tertiary)]" />
                <span>MFA / TOTP Code</span>
              </span>
              <span className="text-[11px] text-[var(--color-text-tertiary)]">
                6 digits (if enabled)
              </span>
            </label>
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              value={totpCode}
              onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, ''))}
              placeholder="000000"
              className="astryx-input w-full px-3.5 py-2.5 text-sm font-mono tracking-[0.35em]"
            />
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="astryx-btn-primary w-full h-11 px-5 text-sm disabled:opacity-50"
          >
            <span>{isSubmitting ? 'Verifying credentials...' : 'Establish 2h strict session'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>

        <div className="pt-4 text-center text-[11px] text-[var(--color-text-tertiary)] border-t border-[var(--color-border)]">
          All authentication events are recorded in{' '}
          <code className="font-mono text-[var(--color-text-secondary)]">admin_audit_logs</code>.
        </div>
      </div>
    </div>
  );
}
