'use client';

import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X,
  Crown,
  Calendar,
  LogOut,
  Zap,
  CheckCircle2,
  AlertTriangle,
  MailCheck,
  RefreshCw,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';
import { cancelSubscriptionAction } from '@/app/actions';

export default function AccountModal() {
  const {
    user,
    isAccountModalOpen,
    closeAccountModal,
    isPro,
    isEnterprise,
    isEmailConfirmed,
    logout,
    openCheckoutModal,
    refreshUser,
    resendVerification,
  } = useAuth();
  const { t, lang } = useLanguage();
  const [isCancelling, setIsCancelling] = useState(false);
  const [cancelNotice, setCancelNotice] = useState<string | null>(null);
  const [resendState, setResendState] = useState<string | null>(null);
  const [isResending, setIsResending] = useState(false);

  React.useEffect(() => {
    if (!isAccountModalOpen) {
      setResendState(null);
      return;
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeAccountModal();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isAccountModalOpen, closeAccountModal]);

  if (!isAccountModalOpen || !user) return null;

  const handleCancelSubscription = async () => {
    if (!confirm(t.account.cancelConfirm)) return;
    try {
      setIsCancelling(true);
      const res = await cancelSubscriptionAction();
      if (res.success) {
        setCancelNotice(t.account.cancelNoticeMsg);
        await refreshUser();
      } else if (res.error) {
        setCancelNotice(res.error);
      }
    } catch {
    } finally {
      setIsCancelling(false);
    }
  };

  const handleResend = async () => {
    setIsResending(true);
    const res = await resendVerification(user.email);
    setIsResending(false);
    setResendState(res.message || res.error || null);
  };

  const dateLocale =
    lang === 'uk' ? 'uk-UA' : lang === 'pl' ? 'pl-PL' : lang === 'de' ? 'de-DE' : 'en-US';
  const formattedExpiresAt = user.planExpiresAt
    ? new Date(user.planExpiresAt).toLocaleDateString(dateLocale, {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      })
    : null;

  return (
    <AnimatePresence>
      <div
        onClick={(e) => {
          if (e.target === e.currentTarget) closeAccountModal();
        }}
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--color-overlay)] backdrop-blur-[2px]"
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.98, y: 8 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.98, y: 8 }}
          transition={{ duration: 0.16 }}
          className="relative w-full max-w-lg astryx-popover p-5 sm:p-8 space-y-5 sm:space-y-6 max-h-[90dvh] overflow-y-auto overscroll-contain"
        >
          <button
            onClick={closeAccountModal}
            aria-label="Close"
            className="absolute top-4 right-4 w-8 h-8 rounded-full flex items-center justify-center text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-overlay-hover)] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>

          {/* Header */}
          <div className="space-y-1.5 pr-6">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-xs font-medium text-[var(--color-text-tertiary)] uppercase tracking-wider">
                {t.account.title}
              </p>
              {isEmailConfirmed ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full astryx-badge-success text-[11px] font-medium">
                  <MailCheck className="w-3 h-3" />
                  <span>
                    {lang === 'uk'
                      ? 'Пошту підтверджено'
                      : lang === 'pl'
                      ? 'E-mail potwierdzony'
                      : lang === 'de'
                      ? 'E-Mail bestätigt'
                      : 'Email verified'}
                  </span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full astryx-badge-warning text-[11px] font-medium">
                  <AlertTriangle className="w-3 h-3" />
                  <span>
                    {lang === 'uk'
                      ? 'Пошта не підтверджена'
                      : lang === 'pl'
                      ? 'E-mail niepotwierdzony'
                      : lang === 'de'
                      ? 'E-Mail unbestätigt'
                      : 'Email unverified'}
                  </span>
                </span>
              )}
            </div>
            <h2 className="text-xl font-semibold tracking-[-0.02em] text-[var(--color-text-primary)] break-all">
              {user.email}
            </h2>
            <p className="text-xs text-[var(--color-text-secondary)]">{t.account.subtitle}</p>
          </div>

          {/* Unverified Email Warning */}
          {!isEmailConfirmed && (
            <div className="p-4 rounded-[12px] astryx-badge-warning space-y-2.5 text-xs">
              <p className="leading-relaxed">
                {lang === 'uk'
                  ? 'Підтвердіть вашу електронну пошту, щоб активувати тарифи Pro / Enterprise та розширені ліміти.'
                  : lang === 'pl'
                  ? 'Potwierdź swój adres e-mail, aby aktywować plany Pro / Enterprise oraz rozszerzone limity.'
                  : lang === 'de'
                  ? 'Bitte bestätigen Sie Ihre E-Mail-Adresse, um Pro- / Enterprise-Tarife und erweiterte Limits zu aktivieren.'
                  : 'Please verify your email address to activate Pro / Enterprise plans and extended limits.'}
              </p>
              <button
                type="button"
                disabled={isResending}
                onClick={handleResend}
                className="astryx-btn-secondary h-8 px-3.5 text-xs"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isResending ? 'animate-spin' : ''}`} />
                <span>
                  {lang === 'uk'
                    ? 'Надіслати лист повторно'
                    : lang === 'pl'
                    ? 'Wyślij ponownie e-mail weryfikacyjny'
                    : lang === 'de'
                    ? 'Bestätigungs-E-Mail erneut senden'
                    : 'Resend verification email'}
                </span>
              </button>
              {resendState && <p className="text-[11px] opacity-90">{resendState}</p>}
            </div>
          )}

          {/* Subscription Status Card */}
          <div className="astryx-panel p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-[12px] bg-[var(--color-background-surface)] border border-[var(--color-border-emphasized)] flex items-center justify-center text-[var(--color-text-primary)]">
                  <Crown className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-xs text-[var(--color-text-secondary)]">
                    {t.account.currentPlan}
                  </p>
                  <p className="text-sm font-semibold text-[var(--color-text-primary)]">
                    {isEnterprise
                      ? 'ENTERPRISE'
                      : isPro
                      ? `${user.plan} · ${t.account.planCyberShield}`
                      : `${user.plan} · ${t.account.planBasic}`}
                  </p>
                </div>
              </div>

              <span
                className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                  user.subscriptionStatus === 'ACTIVE'
                    ? 'astryx-badge-success'
                    : 'astryx-badge'
                }`}
              >
                {user.subscriptionStatus === 'ACTIVE'
                  ? t.account.statusActive
                  : t.account.statusExpired}
              </span>
            </div>

            {isPro && (
              <div className="pt-3 border-t border-[var(--color-border)] flex flex-wrap items-center justify-between text-xs text-[var(--color-text-secondary)] gap-2">
                <span className="flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5" />
                  {t.account.validUntil}{' '}
                  <strong className="text-[var(--color-text-primary)]">
                    {formattedExpiresAt || t.account.lifetime}
                  </strong>
                </span>
                <span className="astryx-badge px-2 py-0.5 text-[11px]">
                  {user.billingCycle === 'YEARLY' ? t.account.cycleYear : t.account.cycleMonth}
                </span>
              </div>
            )}
          </div>

          {cancelNotice && (
            <div className="p-3.5 rounded-[12px] astryx-badge-warning text-xs flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{cancelNotice}</span>
            </div>
          )}

          {/* Active Tier Perks */}
          <div className="space-y-2.5">
            <h4 className="text-xs font-semibold text-[var(--color-text-secondary)] uppercase tracking-wider">
              {t.account.perksTitle}
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
              <div className="astryx-panel px-3 py-2.5 flex items-center gap-2 text-[var(--color-text-primary)]">
                <CheckCircle2 className="w-3.5 h-3.5 text-[var(--color-success)] shrink-0" />
                <span>
                  {isEnterprise
                    ? t.pricing.featCharLimitEnt
                    : isPro
                    ? t.pricing.featCharLimitPro
                    : t.pricing.featCharLimitFree}
                </span>
              </div>
              <div className="astryx-panel px-3 py-2.5 flex items-center gap-2 text-[var(--color-text-primary)]">
                <CheckCircle2 className="w-3.5 h-3.5 text-[var(--color-success)] shrink-0" />
                <span>
                  {isEnterprise
                    ? t.pricing.featFileEnt
                    : isPro
                    ? t.pricing.featFilePro
                    : t.pricing.featFileFree}
                </span>
              </div>
              <div className="astryx-panel px-3 py-2.5 flex items-center gap-2 text-[var(--color-text-primary)]">
                <CheckCircle2 className="w-3.5 h-3.5 text-[var(--color-success)] shrink-0" />
                <span>
                  {isEnterprise
                    ? lang === 'uk'
                      ? 'Таймери до 72 год · 1–20 переглядів'
                      : lang === 'pl'
                      ? 'Czas życia do 72 godz. · 1–20 odczytów'
                      : lang === 'de'
                      ? 'Laufzeit bis 72 Std. · 1–20 Aufrufe'
                      : 'Up to 72h TTL · 1–20 views'
                    : isPro
                    ? t.pricing.featTtlPro
                    : t.pricing.featTtlFree}
                </span>
              </div>
              <div className="astryx-panel px-3 py-2.5 flex items-center gap-2 text-[var(--color-text-primary)]">
                <CheckCircle2 className="w-3.5 h-3.5 text-[var(--color-success)] shrink-0" />
                <span>{isPro ? t.pricing.featPassPro : t.pricing.featPassFree}</span>
              </div>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="pt-2 flex flex-col sm:flex-row items-center gap-3">
            {!isPro ? (
              <button
                onClick={() => {
                  closeAccountModal();
                  openCheckoutModal('PRO');
                }}
                disabled={!isEmailConfirmed}
                className="astryx-btn-primary w-full flex-1 h-10 px-5 text-sm disabled:opacity-50"
              >
                <Zap className="w-4 h-4" />
                <span>{t.account.upgradeBtn}</span>
              </button>
            ) : (
              user.subscriptionStatus === 'ACTIVE' && (
                <button
                  onClick={handleCancelSubscription}
                  disabled={isCancelling}
                  className="w-full sm:w-auto text-xs font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-error-text)] transition-colors"
                >
                  {isCancelling ? t.account.cancelling : t.account.cancelBtn}
                </button>
              )
            )}

            <button
              onClick={logout}
              className="astryx-btn-secondary w-full sm:w-auto h-10 px-4 text-xs ml-auto"
            >
              <LogOut className="w-3.5 h-3.5 text-[var(--color-error)]" />
              <span>{t.account.logoutBtn}</span>
            </button>
          </div>

          <div className="pt-3 border-t border-[var(--color-border)] text-center text-[11px] text-[var(--color-text-tertiary)]">
            {lang === 'uk'
              ? 'Питання щодо оплати чи акаунту? Напишіть на '
              : lang === 'pl'
              ? 'Pytania dotyczące płatności lub konta? Napisz na '
              : lang === 'de'
              ? 'Fragen zu Abrechnung oder Konto? Schreiben Sie an '
              : 'Need help with billing or your account? Email '}
            <a
              href="mailto:burnnote.support@proton.me"
              className="font-mono text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] underline underline-offset-2"
            >
              burnnote.support@proton.me
            </a>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
