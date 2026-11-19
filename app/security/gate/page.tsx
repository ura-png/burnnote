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
    <div className="max-w-md mx-auto py-12 px-4">
      <div className="rounded-2xl border border-white/10 bg-[#0D0E15]/95 backdrop-blur-xl p-6 sm:p-8 space-y-6 shadow-2xl">
        <div className="flex flex-col items-center text-center space-y-2">
          <div className="w-12 h-12 rounded-xl bg-emerald-950/50 border border-emerald-500/30 flex items-center justify-center text-[#00FF87]">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-zinc-900 border border-white/10 text-zinc-400 font-mono text-[10px]">
            <span className="w-1.5 h-1.5 rounded-full bg-[#00FF87] animate-pulse" />
            <span>ASTRIX ZERO-TRUST ADMIN GATE</span>
          </div>
          <h1 className="text-xl font-bold text-white tracking-tight">
            Security Operations Console
          </h1>
          <p className="text-xs text-zinc-400 font-mono">
            Strict 2h HttpOnly session • Role verification • TOTP MFA
          </p>
        </div>

        {/* Mode Switcher */}
        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#090A0F] border border-white/10 font-mono text-xs">
          <button
            type="button"
            onClick={() => { setAuthMode('supabase'); setError(null); }}
            className={`py-2 rounded-lg transition-colors ${
              authMode === 'supabase'
                ? 'bg-zinc-800 text-white font-semibold'
                : 'text-zinc-500 hover:text-zinc-300'
            }`}
          >
            Supabase Admin
          </button>
          <button
            type="button"
            onClick={() => { setAuthMode('master'); setError(null); }}
            className={`py-2 rounded-lg transition-colors ${
              authMode === 'master'
                ? 'bg-zinc-800 text-white font-semibold'
                : 'text-zinc-500 hover:text-zinc-300'
            }`}
          >
            Master Key
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-red-950/40 border border-[#FF2E54]/40 text-red-300 text-xs font-mono flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-[#FF2E54] shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 font-mono">
          {authMode === 'supabase' ? (
            <>
              <div className="space-y-1.5">
                <label className="text-xs text-zinc-300 flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5 text-zinc-400" />
                  <span>Admin Email (role === &apos;admin&apos;)</span>
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@company.com"
                  className="w-full bg-[#090A0F] border border-white/10 rounded-xl px-4 py-2.5 text-xs text-zinc-200 focus:outline-none focus:border-[#00FF87]/50"
                  autoFocus
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs text-zinc-300 flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-zinc-400" />
                  <span>Password</span>
                </label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className="w-full bg-[#090A0F] border border-white/10 rounded-xl px-4 py-2.5 text-xs text-zinc-200 focus:outline-none focus:border-[#00FF87]/50"
                />
              </div>
            </>
          ) : (
            <div className="space-y-1.5">
              <label className="text-xs text-zinc-300 flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5 text-amber-400" />
                <span>Break-Glass Master Secret Key</span>
              </label>
              <input
                type="password"
                required
                value={masterKey}
                onChange={(e) => setMasterKey(e.target.value)}
                placeholder="Paste ADMIN_SECRET_KEY..."
                className="w-full bg-[#090A0F] border border-white/10 rounded-xl px-4 py-2.5 text-xs text-zinc-200 focus:outline-none focus:border-[#00FF87]/50"
                autoFocus
              />
            </div>
          )}

          {/* Optional/Required TOTP MFA Input */}
          <div className="space-y-1.5">
            <label className="text-xs text-zinc-300 flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <Smartphone className="w-3.5 h-3.5 text-[#00F0FF]" />
                <span>MFA / TOTP Code</span>
              </span>
              <span className="text-[10px] text-zinc-500">6 digits (if enabled)</span>
            </label>
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              value={totpCode}
              onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, ''))}
              placeholder="000000"
              className="w-full bg-[#090A0F] border border-white/10 rounded-xl px-4 py-2.5 text-xs tracking-[0.35em] text-zinc-200 focus:outline-none focus:border-[#00F0FF]/50"
            />
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#00FF87] hover:bg-[#00e67a] text-[#090A0F] text-xs font-bold transition-all active:scale-95 disabled:opacity-50"
          >
            <span>{isSubmitting ? 'Verifying Credentials...' : 'Establish 2h Strict Session'}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </form>

        <div className="pt-2 text-center text-[10px] font-mono text-zinc-500 border-t border-white/10">
          All authentication events are recorded in <code className="text-zinc-400">admin_audit_logs</code>.
        </div>
      </div>
    </div>
  );
}
