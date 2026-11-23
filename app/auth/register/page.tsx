'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Mail, Lock, ArrowRight, AlertCircle, Eye, EyeOff } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';
import OAuthButtons from '@/components/OAuthButtons';
import { evaluatePasswordStrength } from '@/lib/security-and-crypto';

export default function RegisterPage() {
  const router = useRouter();
  const { register } = useAuth();
  const { lang } = useLanguage();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [honeypotWebsite, setHoneypotWebsite] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const passwordStrength = useMemo(
    () => (password ? evaluatePasswordStrength(password) : null),
    [password]
  );

  // Wipe plaintext passwords from React state RAM on unmount
  useEffect(() => {
    return () => {
      setPassword('');
      setConfirmPassword('');
      setShowPassword(false);
      setShowConfirmPassword(false);
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (password.length < 8) {
      setError(
        lang === 'uk'
          ? 'Пароль має містити щонайменше 8 символів.'
          : 'Password must be at least 8 characters.'
      );
      return;
    }

    if (password !== confirmPassword) {
      setError(lang === 'uk' ? 'Паролі не співпадають.' : 'Passwords do not match.');
      return;
    }

    setIsSubmitting(true);
    const res = await register(email.trim(), password, honeypotWebsite || undefined);
    setIsSubmitting(false);

    if (!res.success) {
      setError(res.error || 'Не вдалося зареєструвати акаунт.');
      return;
    }

    const submittedEmail = email.trim();
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setShowConfirmPassword(false);

    if (res.needsEmailVerification) {
      router.push(`/auth/verify-email?email=${encodeURIComponent(submittedEmail)}`);
    } else {
      router.push('/pricing');
      router.refresh();
    }
  };

  return (
    <div className="max-w-md mx-auto py-8 sm:py-14">
      <div className="astryx-surface p-6 sm:p-8 space-y-6">
        <div className="space-y-1.5">
          <h1 className="text-2xl font-semibold tracking-[-0.025em] text-[var(--color-text-primary)]">
            {lang === 'uk' ? 'Створення акаунту' : 'Create an account'}
          </h1>
          <p className="text-sm text-[var(--color-text-secondary)]">
            {lang === 'uk'
              ? 'Потрібен для тарифів Pro та Enterprise. Самі нотатки залишаються Zero-Knowledge.'
              : 'Required for Pro and Enterprise plans. Your notes always remain zero-knowledge.'}
          </p>
        </div>

        <OAuthButtons nextPath="/pricing" onError={(msg) => setError(msg)} />

        <div className="relative flex items-center py-0.5">
          <div className="flex-1 border-t border-[var(--color-border)]" />
          <span className="px-3 text-xs text-[var(--color-text-tertiary)]">
            {lang === 'uk' ? 'або через пошту' : 'or with email'}
          </span>
          <div className="flex-1 border-t border-[var(--color-border)]" />
        </div>

        {error && (
          <div className="p-3 rounded-[12px] astryx-badge-danger flex items-start gap-2 text-xs font-medium">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="leading-relaxed">{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <input
            type="text"
            name="website"
            value={honeypotWebsite}
            onChange={(e) => setHoneypotWebsite(e.target.value)}
            tabIndex={-1}
            autoComplete="off"
            aria-hidden="true"
            className="hidden"
          />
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

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[var(--color-text-primary)] flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-[var(--color-text-tertiary)]" />
              <span>{lang === 'uk' ? 'Пароль (від 8 символів)' : 'Password (8+ characters)'}</span>
            </label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                required
                minLength={8}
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
            {passwordStrength && (
              <div className="pt-1 space-y-1">
                <div className="grid grid-cols-4 gap-1 h-1">
                  {[1, 2, 3, 4].map((idx) => (
                    <div
                      key={idx}
                      className="rounded-full transition-colors"
                      style={{
                        backgroundColor:
                          idx <= passwordStrength.score
                            ? passwordStrength.level === 'weak'
                              ? 'var(--color-error)'
                              : passwordStrength.level === 'fair'
                              ? 'var(--color-warning)'
                              : 'var(--color-success)'
                            : 'var(--color-background-muted)',
                      }}
                    />
                  ))}
                </div>
                <p className="text-[10px] font-mono text-[var(--color-text-tertiary)] flex items-center justify-between">
                  <span>
                    {passwordStrength.level === 'weak'
                      ? lang === 'uk'
                        ? 'Слабкий пароль'
                        : 'Weak password'
                      : passwordStrength.level === 'fair'
                      ? lang === 'uk'
                        ? 'Середня надійність'
                        : 'Fair strength'
                      : passwordStrength.level === 'strong'
                      ? lang === 'uk'
                        ? 'Надійний пароль'
                        : 'Strong password'
                      : lang === 'uk'
                      ? 'Максимальна криптостійкість'
                      : 'Excellent entropy'}
                  </span>
                  <span>~{passwordStrength.entropyBits} bits</span>
                </p>
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[var(--color-text-primary)] flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-[var(--color-text-tertiary)]" />
              <span>{lang === 'uk' ? 'Підтвердження пароля' : 'Confirm password'}</span>
            </label>
            <div className="relative">
              <input
                type={showConfirmPassword ? 'text' : 'password'}
                required
                minLength={8}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="••••••••"
                className="astryx-input w-full pl-3.5 pr-10 py-2.5 text-sm"
              />
              <button
                type="button"
                onClick={() => setShowConfirmPassword((v) => !v)}
                aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}
                title={showConfirmPassword ? 'Сховати пароль' : 'Показати пароль'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-full text-[var(--color-text-tertiary)] hover:text-[var(--color-text-primary)] transition-colors"
              >
                {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="astryx-btn-primary w-full h-11 px-5 text-sm disabled:opacity-50"
          >
            <span>
              {isSubmitting
                ? lang === 'uk'
                  ? 'Створення...'
                  : 'Creating account...'
                : lang === 'uk'
                ? 'Зареєструватися'
                : 'Create account'}
            </span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>

        <div className="pt-4 border-t border-[var(--color-border)] flex items-center justify-between text-xs text-[var(--color-text-secondary)]">
          <span>{lang === 'uk' ? 'Вже маєте акаунт?' : 'Already have an account?'}</span>
          <Link
            href="/auth/login"
            className="font-semibold text-[var(--color-text-primary)] hover:underline"
          >
            {lang === 'uk' ? 'Увійти' : 'Sign in'}
          </Link>
        </div>
      </div>
    </div>
  );
}
