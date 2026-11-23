'use client';

import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X,
  ShieldCheck,
  Lock,
  ExternalLink,
  AlertCircle,
  Loader2,
  Coins,
  Crown,
  Building2,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useModals } from '@/context/ModalContext';
import { PlanType, PLAN_LIMITS } from '@/lib/auth-and-subscription';

export default function CheckoutModal() {
  const {
    user,
    isEmailConfirmed,
    isCheckoutModalOpen,
    closeCheckoutModal,
    selectedPlanForCheckout,
    openAuthModal,
  } = useAuth();
  const { openTermsGate } = useModals();

  const [isCreatingInvoice, setIsCreatingInvoice] = useState(false);
  const [error, setError] = useState<string | null>(null);

  React.useEffect(() => {
    if (!isCheckoutModalOpen) {
      setError(null);
      setIsCreatingInvoice(false);
      return;
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isCreatingInvoice) {
        closeCheckoutModal();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isCheckoutModalOpen, closeCheckoutModal, isCreatingInvoice]);

  if (!isCheckoutModalOpen) return null;

  const plan: PlanType = selectedPlanForCheckout === 'ENTERPRISE' ? 'ENTERPRISE' : 'PRO';
  const planSlug: 'pro' | 'enterprise' = plan === 'ENTERPRISE' ? 'enterprise' : 'pro';
  const limits = PLAN_LIMITS[plan];
  const amountUsd = limits.priceMonthlyUsd;

  const handleCryptoCheckout = async () => {
    setError(null);
    setIsCreatingInvoice(true);

    try {
      const res = await fetch('/api/billing/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plan: planSlug }),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok || !data?.success) {
        if (data?.authRequired) {
          closeCheckoutModal();
          openAuthModal(
            'login',
            'Увійдіть в акаунт перед оформленням Pro або Enterprise, щоб підписка збереглася за вами.'
          );
          return;
        }
        if (data?.emailVerificationRequired) {
          setError(data?.error || 'Підтвердіть вашу електронну пошту перед оформленням оплати.');
          setIsCreatingInvoice(false);
          return;
        }
        if (data?.termsRequired) {
          closeCheckoutModal();
          openTermsGate();
          return;
        }
        setError(data?.error || 'Не вдалося створити крипто-інвойс NOWPayments.');
        setIsCreatingInvoice(false);
        return;
      }

      if (typeof data.invoice_url === 'string') {
        let safeRedirect: string | null = null;
        try {
          const parsedUrl = new URL(data.invoice_url);
          const host = parsedUrl.hostname.toLowerCase();
          if (
            parsedUrl.protocol === 'https:' &&
            (host === 'nowpayments.io' || host.endsWith('.nowpayments.io'))
          ) {
            safeRedirect = parsedUrl.toString();
          }
        } catch {}
        if (safeRedirect) {
          window.location.href = safeRedirect;
          return;
        }
        setError('Заблоковано небезпечне посилання платіжного провайдера.');
        setIsCreatingInvoice(false);
        return;
      }

      setError('Провайдер не повернув посилання на оплату (invoice_url).');
      setIsCreatingInvoice(false);
    } catch (err: any) {
      setError(err?.message || 'Помилка мережі при підключенні до білінг-шлюзу.');
      setIsCreatingInvoice(false);
    }
  };

  return (
    <AnimatePresence>
      <div
        onClick={(e) => {
          if (e.target === e.currentTarget && !isCreatingInvoice) closeCheckoutModal();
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
          {!isCreatingInvoice && (
            <button
              onClick={closeCheckoutModal}
              aria-label="Close"
              className="absolute top-4 right-4 w-8 h-8 rounded-full flex items-center justify-center text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-overlay-hover)] transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          )}

          {/* Header */}
          <div className="space-y-2">
            <div className="inline-flex items-center gap-1.5 astryx-badge px-2.5 py-0.5 text-[11px]">
              <Coins className="w-3.5 h-3.5" />
              <span>NOWPayments · Crypto Billing</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-semibold tracking-[-0.02em] text-[var(--color-text-primary)] flex items-center gap-2">
              {plan === 'ENTERPRISE' ? (
                <Building2 className="w-5 h-5 text-[var(--color-brand)]" />
              ) : (
                <Crown className="w-5 h-5 text-[var(--color-brand)]" />
              )}
              <span>BurnNote {plan}</span>
            </h2>
            <p className="text-xs text-[var(--color-text-secondary)] leading-relaxed">
              Анонімна автоматична оплата криптовалютою (USDT, BTC, ETH, LTC, TON, SOL). Активація
              тарифу відбувається автоматично після підтвердження транзакції в мережі.
            </p>
          </div>

          {/* Order Summary */}
          <div className="astryx-panel p-4 space-y-2.5 text-xs">
            <div className="flex items-center justify-between text-[var(--color-text-secondary)]">
              <span>Тарифний план</span>
              <span className="font-semibold text-[var(--color-text-primary)]">{plan}</span>
            </div>
            <div className="flex items-center justify-between text-[var(--color-text-secondary)]">
              <span>Термін дії</span>
              <span className="font-medium text-[var(--color-text-primary)]">
                30 днів (автоматична активація)
              </span>
            </div>
            <div className="flex items-center justify-between text-[var(--color-text-secondary)]">
              <span>Ліміти</span>
              <span className="font-mono text-[11px] text-[var(--color-text-primary)]">
                {plan === 'ENTERPRISE'
                  ? '500k · 250 MB · 72h · 20 views'
                  : '100k · 50 MB · 24h · 5 views'}
              </span>
            </div>
            <div className="flex items-center justify-between pt-3 border-t border-[var(--color-border)] text-sm font-semibold text-[var(--color-text-primary)]">
              <span>До сплати</span>
              <span className="text-base font-mono">${amountUsd.toFixed(2)} USD</span>
            </div>
          </div>

          {/* Security Notice */}
          <div className="p-3.5 rounded-[12px] astryx-badge-brand flex items-start gap-2.5 text-xs">
            <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="leading-relaxed">
              Оплата підтверджується автоматично після проведення транзакції в блокчейні, після чого
              ваш тариф миттєво оновлюється.
            </span>
          </div>

          {error && (
            <div className="p-3 rounded-[12px] astryx-badge-danger flex items-center gap-2 text-xs font-medium">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* CTA */}
          <div className="space-y-2.5">
            <button
              type="button"
              disabled={isCreatingInvoice}
              onClick={handleCryptoCheckout}
              className="astryx-btn-primary w-full h-11 px-6 text-sm disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {isCreatingInvoice ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Створення інвойсу NOWPayments...</span>
                </>
              ) : (
                <>
                  <span>Перейти до крипто-оплати (${amountUsd.toFixed(2)})</span>
                  <ExternalLink className="w-4 h-4" />
                </>
              )}
            </button>

            <div className="flex items-center justify-center gap-1.5 text-[11px] text-[var(--color-text-tertiary)]">
              <Lock className="w-3 h-3" />
              <span>Без прив&apos;язки банківської картки · Zero-Knowledge Billing</span>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
