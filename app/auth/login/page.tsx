'use client';

import React, { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Mail, Lock, ArrowRight, AlertCircle, CheckCircle2, RefreshCw, Eye, EyeOff } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';
import OAuthButtons from '@/components/OAuthButtons';

function LoginFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { login, resetPassword, resendVerification } = useAuth();
  const { lang } = useLanguage();

  const rawNext = searchParams.get('next') || '/';
  const safeNextPath = (() => {
    const trimmed = rawNext.replace(/[\u0000-\u001F\u007F]/g, '').trim();
    if (
      !trimmed ||
      trimmed.length > 512 ||
      !trimmed.startsWith('/') ||
      trimmed.startsWith('//') ||
      trimmed.includes('\\') ||
      /%5c|%2f%2f/i.test(trimmed) ||
      trimmed.startsWith('/@') ||
      trimmed.toLowerCase().startsWith('/auth/')
    ) {
      return '/';
    }
    try {
      const parsed = new URL(trimmed, 'https://burnnote.invalid');
      if (parsed.origin !== 'https://burnnote.invalid' || !parsed.pathname.startsWith('/') || parsed.pathname.startsWith('//')) {
        return '/';
      }
      return `${parsed.pathname}${parsed.search}${parsed.hash}`;
    } catch {
      return '/';
    }
  })();
  const callbackError = searchParams.get('error');

  const [mode, setMode] = useState<'login' | 'reset'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(
    callbackError
      ? lang === 'uk'
        ? 'Не вдалося завершити вхід або підтвердження пошти. Спробуйте ще раз.'
        : 'Could not complete authentication callback. Please try again.'
      : null
  );
  const [info, setInfo] = useState<string | null>(null);
  const [needsVerify, setNeedsVerify] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isResending, setIsResending] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setNeedsVerify(false);

    if (mode === 'reset') {
      setIsSubmitting(true);
      const res = await resetPassword(email.trim());
      setIsSubmitting(false);
      if (res.success) {
        setInfo(res.message || 'Якщо акаунт існує, ми надіслали лист для відновлення пароля.');
      } else {
        setError(res.error || 'Помилка запиту.');
      }
      return;
    }

    setIsSubmitting(true);
    const res = await login(email.trim(), password);
    setIsSubmitting(false);

    if (res.success) {
      setPassword('');
      router.push(safeNextPath);
      router.refresh();
      return;
    }

    setError(res.error || 'Невірний email або пароль.');
    if (res.emailNotConfirmed) {
      setNeedsVerify(true);
    }
  };

  const handleResend = async () => {
    if (!email.trim()) return;
    setIsResending(true);
    const res = await resendVerification(email.trim());
    setIsResending(false);
    if (res.success) {
      setInfo(res.message || 'Лист підтвердження надіслано.');
    } else {
      setError(res.error || 'Не вдалося надіслати лист.');
    }
  };

  return (
    <div className="max-w-md mx-auto py-8 sm:py-14">
      <div className="astryx-surface p-6 sm:p-8 space-y-6">
        <div className="space-y-1.5">
          <h1 className="text-2xl font-semibold tracking-[-0.025em] text-[var(--color-text-primary)]">
            {mode === 'reset'
              ? lang === 'uk'
                ? 'Відновлення пароля'
                : 'Reset password'
              : lang === 'uk'
              ? 'Вхід у BurnNote'
              : 'Sign in to BurnNote'}
          </h1>
          <p className="text-sm text-[var(--color-text-secondary)]">
            {mode === 'reset'
              ? lang === 'uk'
                ? 'Вкажіть пошту, прив’язану до вашого акаунту.'
                : 'Enter the email address associated with your account.'
              : lang === 'uk'
              ? 'Увійдіть, щоб керувати підпискою Pro або Enterprise.'
              : 'Sign in to manage your Pro or Enterprise plan.'}
          </p>
        </div>

        {mode === 'login' && (
          <>
            <OAuthButtons nextPath={safeNextPath} onError={(msg) => setError(msg)} />

            <div className="relative flex items-center py-0.5">
              <div className="flex-1 border-t border-[var(--color-border)]" />
              <span className="px-3 text-xs text-[var(--color-text-tertiary)]">
                {lang === 'uk' ? 'або через пошту' : 'or with email'}
              </span>
              <div className="flex-1 border-t border-[var(--color-border)]" />
            </div>
          </>
        )}

        {error && (
          <div className="p-3 rounded-[12px] astryx-badge-danger flex items-start gap-2 text-xs font-medium">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="leading-relaxed">{error}</span>
          </div>
        )}

        {info && (
          <div className="p-3.5 rounded-[12px] astryx-badge-success flex items-start gap-2.5 text-xs">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="leading-relaxed">{info}</span>
          </div>
        )}

        {needsVerify && email && (
          <button
            type="button"
            disabled={isResending}
            onClick={handleResend}
            className="astryx-btn-secondary w-full h-9 px-4 text-xs"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isResending ? 'animate-spin' : ''}`} />
            <span>
              {lang === 'uk'
                ? 'Надіслати лист підтвердження повторно'
                : 'Resend verification email'}
            </span>
          </button>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[var(--color-text-primary)] flex items-center gap-1.5">
              <Mail className="w-3.5 h-3.5 text-[var(--color-text-tertiary)]" />
              <span>Email</span>
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@company.com"
              className="astryx-input w-full px-3.5 py-2.5 text-sm"
              autoFocus
            />
          </div>

          {mode === 'login' && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-[var(--color-text-primary)] flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-[var(--color-text-tertiary)]" />
                  <span>{lang === 'uk' ? 'Пароль' : 'Password'}</span>
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setMode('reset');
                    setError(null);
                    setInfo(null);
                  }}
                  className="text-xs text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] transition-colors"
                >
                  {lang === 'uk' ? 'Забули пароль?' : 'Forgot password?'}
                </button>
              </div>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="astryx-input w-full pl-3.5 pr-10 py-2.5 text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  title={showPassword ? 'Сховати пароль' : 'Показати пароль'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-full text-[var(--color-text-tertiary)] hover:text-[var(--color-text-primary)] transition-colors"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            className="astryx-btn-primary w-full h-11 px-5 text-sm disabled:opacity-50"
          >
            <span>
              {isSubmitting
                ? lang === 'uk'
                  ? 'Зачекайте...'
                  : 'Please wait...'
                : mode === 'reset'
                ? lang === 'uk'
                  ? 'Надіслати посилання'
                  : 'Send reset link'
                : lang === 'uk'
                ? 'Увійти'
                : 'Sign in'}
            </span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>

        <div className="pt-4 border-t border-[var(--color-border)] flex items-center justify-between text-xs text-[var(--color-text-secondary)]">
          {mode === 'reset' ? (
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
                setInfo(null);
              }}
              className="hover:text-[var(--color-text-primary)] transition-colors"
            >
              ← {lang === 'uk' ? 'Назад до входу' : 'Back to sign in'}
            </button>
          ) : (
            <>
              <span>{lang === 'uk' ? 'Немає акаунту?' : "Don't have an account?"}</span>
              <Link
                href="/auth/register"
                className="font-semibold text-[var(--color-text-primary)] hover:underline"
              >
                {lang === 'uk' ? 'Створити акаунт' : 'Create account'}
              </Link>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="max-w-md mx-auto py-16 text-center text-xs text-[var(--color-text-secondary)]">Loading...</div>}>
      <LoginFormContent />
    </Suspense>
  );
}
