'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { ShieldCheck, KeyRound, Lock, Mail, Smartphone, ArrowRight, AlertCircle, Eye, EyeOff } from 'lucide-react';

export default function AdminAuthGatePage() {
  const router = useRouter();
  const [authMode, setAuthMode] = useState<'master' | 'supabase'>('master');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [masterKey, setMasterKey] = useState('');
  const [showSecret, setShowSecret] = useState(false);
  const [totpCode, setTotpCode] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Auto-hide revealed secret key after 10s
  useEffect(() => {
    if (!showSecret) return;
    const t = setTimeout(() => setShowSecret(false), 10_000);
    return () => clearTimeout(t);
  }, [showSecret]);

  // Wipe sensitive admin credentials from RAM on tab hide or unmount
  useEffect(() => {
    const wipeSensitive = () => {
      setPassword('');
      setMasterKey('');
      setTotpCode('');
      setShowSecret(false);
    };
    const onVis = () => {
      if (document.hidden) wipeSensitive();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      wipeSensitive();
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);

    try {
      const payload =
        authMode === 'supabase'
          ? {
              email: email.trim(),
              password,
              masterKey: masterKey.trim(),
              totpCode: totpCode.trim(),
            }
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

      setPassword('');
      setMasterKey('');
      setTotpCode('');
      setShowSecret(false);
      router.push('/security');
      router.refresh();
    } catch {
      setError('Network error during admin authentication.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="max-w-md mx-auto py-4 sm:py-10 px-2 sm:px-4">
      <div className="astryx-surface p-5 sm:p-8 space-y-5 sm:space-y-6">
        <div className="flex flex-col items-center text-center space-y-2.5">
          <div className="w-12 h-12 rounded-2xl bg-[var(--color-background-muted)] border border-[var(--color-border-emphasized)] flex items-center justify-center text-[var(--color-text-primary)]">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div className="astryx-badge px-3 py-0.5 text-[11px]">
            <span>Admin Access</span>
          </div>
          <h1 className="text-xl font-semibold tracking-[-0.02em] text-[var(--color-text-primary)]">
            Панель адміністрування
          </h1>
          <p className="text-xs text-[var(--color-text-secondary)]">
            Вхід для авторизованих адміністраторів
          </p>
        </div>

        {/* Mode Switcher */}
        <div className="grid grid-cols-2 gap-1 p-1 rounded-full bg-[var(--color-background-muted)] border border-[var(--color-border)] text-xs">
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
            Ключ доступу
          </button>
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
            Акаунт + Ключ
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-[12px] astryx-badge-danger text-xs font-medium flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {authMode === 'supabase' && (
            <>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--color-text-primary)] flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5 text-[var(--color-text-tertiary)]" />
                  <span>Email адміністратора</span>
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="astryx-input w-full px-3.5 py-2.5 text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--color-text-primary)] flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-[var(--color-text-tertiary)]" />
                  <span>Пароль</span>
                </label>
                <div className="relative">
                  <input
                    type={showSecret ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="off"
                    spellCheck={false}
                    data-1p-ignore="true"
                    data-lpignore="true"
                    data-bwignore="true"
                    placeholder="••••••••••••"
                    className="astryx-input w-full pl-3.5 pr-10 py-2.5 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setShowSecret((v) => !v)}
                    aria-label={showSecret ? 'Сховати пароль' : 'Показати пароль'}
                    title={showSecret ? 'Сховати пароль' : 'Показати пароль'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-full text-[var(--color-text-tertiary)] hover:text-[var(--color-text-primary)] transition-colors"
                  >
                    {showSecret ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            </>
          )}

          {/* Mandatory Master Access Key (prevents email-only admin takeover) */}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[var(--color-text-primary)] flex items-center gap-1.5">
              <KeyRound className="w-3.5 h-3.5 text-[var(--color-text-tertiary)]" />
              <span>Секретний ключ доступу (обов’язково)</span>
            </label>
            <div className="relative">
              <input
                type={showSecret ? 'text' : 'password'}
                required
                value={masterKey}
                onChange={(e) => setMasterKey(e.target.value)}
                autoComplete="off"
                spellCheck={false}
                data-1p-ignore="true"
                data-lpignore="true"
                data-bwignore="true"
                placeholder="Введіть ключ доступу..."
                className="astryx-input w-full pl-3.5 pr-10 py-2.5 text-sm font-mono"
              />
              <button
                type="button"
                onClick={() => setShowSecret((v) => !v)}
                aria-label={showSecret ? 'Сховати ключ' : 'Показати ключ'}
                title={showSecret ? 'Сховати ключ' : 'Показати ключ'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-full text-[var(--color-text-tertiary)] hover:text-[var(--color-text-primary)] transition-colors"
              >
                {showSecret ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Optional/Required TOTP MFA Input */}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[var(--color-text-primary)] flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <Smartphone className="w-3.5 h-3.5 text-[var(--color-text-tertiary)]" />
                <span>Код двофакторної авторизації</span>
              </span>
              <span className="text-[11px] text-[var(--color-text-tertiary)]">
                6 цифр (якщо увімкнено)
              </span>
            </label>
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              value={totpCode}
              onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, ''))}
              autoComplete="one-time-code"
              spellCheck={false}
              data-1p-ignore="true"
              data-lpignore="true"
              placeholder="000000"
              className="astryx-input w-full px-3.5 py-2.5 text-sm font-mono tracking-[0.35em]"
            />
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="astryx-btn-primary w-full h-11 px-5 text-sm disabled:opacity-50"
          >
            <span>{isSubmitting ? 'Перевірка доступу...' : 'Увійти в панель'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>

        <div className="pt-4 text-center text-[11px] text-[var(--color-text-tertiary)] border-t border-[var(--color-border)]">
          Усі спроби авторизації захищені та фіксуються системою безпеки.
        </div>
      </div>
    </div>
  );
}
