'use client';

import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Lock, Mail, AlertCircle, ArrowRight, CheckCircle2, RefreshCw, Eye, EyeOff } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';
import OAuthButtons from './OAuthButtons';

export default function AuthModal() {
  const {
    isAuthModalOpen,
    closeAuthModal,
    authModalMode,
    authModalNotice,
    openAuthModal,
    login,
    register,
    resendVerification,
    resetPassword,
  } = useAuth();
  const { t, lang } = useLanguage();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [honeypotWebsite, setHoneypotWebsite] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [showResendForEmail, setShowResendForEmail] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isResending, setIsResending] = useState(false);

  useEffect(() => {
    if (!isAuthModalOpen) {
      setPassword('');
      setConfirmPassword('');
      setShowPassword(false);
      setShowConfirmPassword(false);
      setError(null);
      setInfoMessage(null);
      setShowResendForEmail(false);
      return;
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeAuthModal();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isAuthModalOpen, closeAuthModal]);

  if (!isAuthModalOpen) return null;

  const isLogin = authModalMode === 'login';
  const isRegister = authModalMode === 'register';
  const isReset = authModalMode === 'reset';

  const handleResend = async () => {
    if (!email.trim()) return;
    setIsResending(true);
    setError(null);
    const res = await resendVerification(email.trim());
    setIsResending(false);
    if (res.success) {
      setInfoMessage(res.message || 'Лист надіслано.');
    } else {
      setError(res.error || 'Не вдалося надіслати лист.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);
    setShowResendForEmail(false);

    if (isReset) {
      if (!email.trim()) {
        setError('Введіть електронну пошту.');
        return;
      }
      setIsSubmitting(true);
      const res = await resetPassword(email.trim());
      setIsSubmitting(false);
      if (res.success) {
        setInfoMessage(
          res.message ||
            'Якщо акаунт із цією поштою існує, ми надіслали інструкцію для відновлення пароля.'
        );
      } else {
        setError(res.error || 'Помилка запиту.');
      }
      return;
    }

    if (!email || !password) {
      setError(t.auth.errorInvalid);
      return;
    }

    if (isRegister && password !== confirmPassword) {
      setError(t.auth.errorMatch);
      return;
    }

    if (isRegister && password.length < 8) {
      setError(
        lang === 'uk'
          ? 'Пароль має містити щонайменше 8 символів.'
          : 'Password must be at least 8 characters.'
      );
      return;
    }

    try {
      setIsSubmitting(true);
      if (isLogin) {
        const res = await login(email, password);
        if (!res.success) {
          setError(res.error || t.auth.errorInvalid);
          if (res.emailNotConfirmed) {
            setShowResendForEmail(true);
          }
        } else {
          setEmail('');
          setPassword('');
          setConfirmPassword('');
        }
      } else {
        const res = await register(email, password, honeypotWebsite || undefined);
        if (!res.success) {
          setError(res.error || 'Помилка реєстрації.');
        } else {
          setPassword('');
          setConfirmPassword('');
          if (res.needsEmailVerification) {
            setInfoMessage(
              res.message ||
                'Якщо ця пошта ще не підтверджена, ми надіслали лист із посиланням для активації.'
            );
            setShowResendForEmail(true);
          } else {
            closeAuthModal();
          }
        }
      }
    } catch (err: any) {
      setError(err?.message || 'An error occurred.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      <div
        onClick={(e) => {
          if (e.target === e.currentTarget) closeAuthModal();
        }}
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--color-overlay)] backdrop-blur-[2px]"
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.98, y: 8 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.98, y: 8 }}
          transition={{ duration: 0.16 }}
          className="relative w-full max-w-md astryx-popover p-5 sm:p-8 space-y-5 max-h-[90dvh] overflow-y-auto overscroll-contain"
        >
          <button
            onClick={closeAuthModal}
            aria-label="Close"
            className="absolute top-4 right-4 w-8 h-8 rounded-full flex items-center justify-center text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-overlay-hover)] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>

          {/* Header */}
          <div className="space-y-1.5 text-left pr-6">
            <h2 className="text-xl sm:text-2xl font-semibold tracking-[-0.02em] text-[var(--color-text-primary)]">
              {isReset
                ? lang === 'uk'
                  ? 'Відновлення пароля'
                  : lang === 'pl'
                  ? 'Resetowanie hasła'
                  : lang === 'de'
                  ? 'Passwort zurücksetzen'
                  : 'Reset password'
                : isLogin
                ? t.auth.loginTitle
                : t.auth.registerTitle}
            </h2>
            <p className="text-xs text-[var(--color-text-secondary)] leading-relaxed">
              {isReset
                ? lang === 'uk'
                  ? 'Введіть вашу пошту, щоб отримати посилання для скидання пароля.'
                  : lang === 'pl'
                  ? 'Wpisz adres e-mail, aby otrzymać link do resetowania hasła.'
                  : lang === 'de'
                  ? 'Geben Sie Ihre E-Mail-Adresse ein, um einen Link zum Zurücksetzen zu erhalten.'
                  : 'Enter your email address to receive a password reset link.'
                : isLogin
                ? t.auth.loginSubtitle
                : t.auth.registerSubtitle}
            </p>
          </div>

          {authModalNotice && (
            <div className="p-3 rounded-[12px] astryx-badge-brand text-xs leading-relaxed">
              {authModalNotice}
            </div>
          )}

          {/* OAuth Providers (Google active + Apple prepared) */}
          {!isReset && (
            <>
              <OAuthButtons
                nextPath={typeof window !== 'undefined' ? window.location.pathname : '/'}
                onError={(msg) => setError(msg)}
              />

              <div className="relative flex items-center py-1">
                <div className="flex-1 border-t border-[var(--color-border)]" />
                <span className="px-3 text-[11px] text-[var(--color-text-tertiary)]">
                  {lang === 'uk'
                    ? 'або через пошту'
                    : lang === 'pl'
                    ? 'lub przez e-mail'
                    : lang === 'de'
                    ? 'oder per E-Mail'
                    : 'or with email'}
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

          {infoMessage && (
            <div className="p-3.5 rounded-[12px] astryx-badge-success flex items-start gap-2.5 text-xs">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span className="leading-relaxed">{infoMessage}</span>
            </div>
          )}

          {showResendForEmail && email && (
            <button
              type="button"
              disabled={isResending}
              onClick={handleResend}
              className="astryx-btn-secondary w-full h-9 px-4 text-xs disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isResending ? 'animate-spin' : ''}`} />
              <span>
                {lang === 'uk'
                  ? 'Надіслати лист підтвердження повторно'
                  : lang === 'pl'
                  ? 'Wyślij ponownie e-mail weryfikacyjny'
                  : lang === 'de'
                  ? 'Bestätigungs-E-Mail erneut senden'
                  : 'Resend verification email'}
              </span>
            </button>
          )}

          {/* Email / Password Form */}
          <form onSubmit={handleSubmit} className="space-y-4">
            {isRegister && (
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
            )}
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--color-text-primary)] flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5 text-[var(--color-text-tertiary)]" />
                {t.auth.emailLabel}
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={t.auth.emailPlaceholder}
                className="astryx-input w-full px-3.5 py-2.5 text-sm"
                autoFocus
              />
            </div>

            {!isReset && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-[var(--color-text-primary)] flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-[var(--color-text-tertiary)]" />
                    {t.auth.passwordLabel}
                  </label>
                  {isLogin && (
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        setInfoMessage(null);
                        openAuthModal('reset');
                      }}
                      className="text-[11px] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] transition-colors"
                    >
                      {lang === 'uk'
                        ? 'Забули пароль?'
                        : lang === 'pl'
                        ? 'Nie pamiętasz hasła?'
                        : lang === 'de'
                        ? 'Passwort vergessen?'
                        : 'Forgot password?'}
                    </button>
                  )}
                </div>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={t.auth.passwordPlaceholder}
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

            {isRegister && (
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--color-text-primary)] flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-[var(--color-text-tertiary)]" />
                  {t.auth.confirmPasswordLabel}
                </label>
                <div className="relative">
                  <input
                    type={showConfirmPassword ? 'text' : 'password'}
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder={t.auth.passwordPlaceholder}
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
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="astryx-btn-primary w-full h-11 px-5 text-sm disabled:opacity-50"
            >
              {isSubmitting ? (
                <>
                  <div className="w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin" />
                  <span>{t.auth.submitting}</span>
                </>
              ) : (
                <>
                  <span>
                    {isReset
                      ? lang === 'uk'
                        ? 'Надіслати посилання'
                        : lang === 'pl'
                        ? 'Wyślij link resetujący'
                        : lang === 'de'
                        ? 'Link senden'
                        : 'Send reset link'
                      : isLogin
                      ? t.auth.submitLogin
                      : t.auth.submitRegister}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          {/* Mode Switcher */}
          <div className="text-center pt-4 border-t border-[var(--color-border)]">
            <button
              type="button"
              onClick={() => {
                setError(null);
                setInfoMessage(null);
                setShowResendForEmail(false);
                openAuthModal(isLogin ? 'register' : 'login');
              }}
              className="text-xs font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] transition-colors"
            >
              {isLogin ? t.auth.switchRegister : t.auth.switchLogin}
            </button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
