'use client';

import React, { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  Check,
  Flame,
  Crown,
  ShieldCheck,
  Lock,
  ArrowRight,
  Building2,
  Coins,
  Loader2,
  RefreshCw,
  CheckCircle2,
  Clock,
  AlertTriangle,
  ExternalLink,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';
import { useModals } from '@/context/ModalContext';
import { PLAN_LIMITS } from '@/lib/auth-and-subscription';

interface BillingStatusResponse {
  success: boolean;
  subscription: {
    plan: 'free' | 'pro' | 'enterprise';
    status: 'active' | 'expired' | 'cancelled';
    expiresAt: string | null;
    isActive: boolean;
  };
  latestInvoice: {
    id: string;
    orderId: string | null;
    providerPaymentId: string | null;
    plan: 'pro' | 'enterprise';
    amountUsd: number;
    status: 'pending' | 'confirming' | 'finished' | 'failed' | 'expired';
    createdAt: string;
    updatedAt: string;
  } | null;
}

function PricingContent() {
  const { user, isEmailConfirmed, openAuthModal, openAccountModal, refreshUser } = useAuth();
  const { t } = useLanguage();
  const { openTermsGate } = useModals();
  const searchParams = useSearchParams();

  const billingParam = searchParams.get('billing');
  const orderIdParam = searchParams.get('order_id');
  const planParam = searchParams.get('plan');

  const [billingStatus, setBillingStatus] = useState<BillingStatusResponse | null>(null);
  const [isLoadingStatus, setIsLoadingStatus] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [checkoutLoadingPlan, setCheckoutLoadingPlan] = useState<'pro' | 'enterprise' | null>(null);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);

  const fetchBillingStatus = useCallback(
    async (silent = false) => {
      if (!silent) setIsRefreshing(true);
      try {
        const qs = orderIdParam ? `?order_id=${encodeURIComponent(orderIdParam)}` : '';
        const res = await fetch(`/api/billing/status${qs}`, { cache: 'no-store' });
        if (res.ok) {
          const data: BillingStatusResponse = await res.json();
          setBillingStatus(data);
          if (data.subscription?.isActive) {
            await refreshUser();
          }
        }
      } catch {
      } finally {
        setIsLoadingStatus(false);
        setIsRefreshing(false);
      }
    },
    [orderIdParam, refreshUser]
  );

  useEffect(() => {
    fetchBillingStatus(true);
  }, [fetchBillingStatus]);

  const invoiceStatus = billingStatus?.latestInvoice?.status;
  const shouldPoll =
    billingParam === 'pending' ||
    invoiceStatus === 'pending' ||
    invoiceStatus === 'confirming';

  useEffect(() => {
    if (!shouldPoll) return;
    const interval = setInterval(() => {
      fetchBillingStatus(true);
    }, 5000);
    return () => clearInterval(interval);
  }, [shouldPoll, fetchBillingStatus]);

  const handleCheckout = async (plan: 'pro' | 'enterprise') => {
    setCheckoutError(null);

    // Require authenticated & email-verified account so paid plan stays linked to `user_id`
    if (!user) {
      openAuthModal(
        'login',
        'Увійдіть або зареєструйтеся перед оформленням Pro / Enterprise, щоб підписка збереглася за вашим акаунтом.'
      );
      return;
    }

    if (!isEmailConfirmed) {
      setCheckoutError('Підтвердіть вашу електронну пошту перед оформленням платного тарифу.');
      openAccountModal();
      return;
    }

    setCheckoutLoadingPlan(plan);

    try {
      const res = await fetch('/api/billing/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plan }),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok || !data?.success) {
        if (data?.authRequired) {
          openAuthModal(
            'login',
            'Увійдіть в акаунт перед оформленням оплати, щоб підписка збереглася за вами.'
          );
          setCheckoutLoadingPlan(null);
          return;
        }
        if (data?.emailVerificationRequired) {
          setCheckoutError(data?.error || 'Підтвердіть вашу електронну пошту перед оформленням оплати.');
          openAccountModal();
          setCheckoutLoadingPlan(null);
          return;
        }
        if (data?.termsRequired) {
          openTermsGate();
          setCheckoutLoadingPlan(null);
          return;
        }
        setCheckoutError(data?.error || 'Не вдалося ініціювати крипто-оплату.');
        setCheckoutLoadingPlan(null);
        return;
      }

      if (data.invoice_url) {
        window.location.href = data.invoice_url;
        return;
      }

      setCheckoutError('Не отримано URL інвойсу від NOWPayments.');
      setCheckoutLoadingPlan(null);
    } catch (err: any) {
      setCheckoutError(err?.message || 'Помилка мережі при створенні інвойсу.');
      setCheckoutLoadingPlan(null);
    }
  };

  const activeDbPlan = billingStatus?.subscription?.isActive
    ? billingStatus.subscription.plan
    : 'free';
  const activeExpiresAt = billingStatus?.subscription?.expiresAt
    ? new Date(billingStatus.subscription.expiresAt).toLocaleString('uk-UA', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;

  const showPendingBanner =
    (billingParam === 'pending' &&
      invoiceStatus !== 'finished' &&
      invoiceStatus !== 'failed' &&
      invoiceStatus !== 'expired') ||
    invoiceStatus === 'pending' ||
    invoiceStatus === 'confirming';

  const showFinishedBanner =
    invoiceStatus === 'finished' && (billingParam === 'pending' || Boolean(orderIdParam));

  const showCancelledOrFailedBanner =
    billingParam === 'cancelled' ||
    invoiceStatus === 'failed' ||
    invoiceStatus === 'expired';

  return (
    <div className="space-y-10 max-w-5xl mx-auto py-2 sm:py-4">
      {/* Editorial Header */}
      <div className="space-y-3 max-w-2xl">
        <h1 className="text-3xl sm:text-[42px] font-semibold tracking-[-0.03em] text-[var(--color-text-primary)] leading-[1.12]">
          {t.pricing.mainHeading}
        </h1>

        <p className="text-base text-[var(--color-text-secondary)] leading-relaxed">
          {t.pricing.subtitle}
        </p>
      </div>

      {/* Active Subscription Strip */}
      <div className="astryx-surface px-5 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-[12px] bg-[var(--color-background-muted)] flex items-center justify-center text-[var(--color-text-primary)] shrink-0">
            {activeDbPlan === 'enterprise' ? (
              <Building2 className="w-5 h-5" />
            ) : activeDbPlan === 'pro' ? (
              <Crown className="w-5 h-5" />
            ) : (
              <ShieldCheck className="w-5 h-5" />
            )}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-[var(--color-text-secondary)]">Активний тариф:</span>
              {isLoadingStatus ? (
                <span className="text-[var(--color-text-tertiary)]">Завантаження...</span>
              ) : (
                <span className="font-semibold uppercase text-[var(--color-text-primary)]">
                  {activeDbPlan}
                </span>
              )}
              {!isLoadingStatus && activeDbPlan !== 'free' && (
                <span className="px-2 py-0.5 rounded-full astryx-badge-success text-[11px] font-semibold">
                  Active
                </span>
              )}
              {user && !isEmailConfirmed && (
                <span className="px-2 py-0.5 rounded-full astryx-badge-warning text-[11px] font-medium">
                  Підтвердіть email
                </span>
              )}
            </div>
            <p className="text-xs text-[var(--color-text-secondary)] mt-0.5">
              {!user
                ? 'Для оформлення Pro або Enterprise увійдіть в акаунт — підписка прив’язується до вашого профілю.'
                : activeDbPlan !== 'free' && activeExpiresAt
                ? `Діє до: ${activeExpiresAt} · Прив’язано до ${user.email}`
                : `Акаунт: ${user.email} · Оплата криптовалютою (USDT, BTC, ETH, LTC, TON, SOL) на 30 днів`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {!user ? (
            <button
              type="button"
              onClick={() => openAuthModal('login')}
              className="astryx-btn-primary h-9 px-4 text-xs"
            >
              Увійти в акаунт
            </button>
          ) : (
            <button
              type="button"
              onClick={() => fetchBillingStatus(false)}
              disabled={isRefreshing}
              className="astryx-btn-secondary h-9 px-3.5 text-xs disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span>Оновити статус</span>
            </button>
          )}
        </div>
      </div>

      {/* Transaction State Banners */}
      {showPendingBanner && (
        <div className="p-5 rounded-[16px] astryx-badge-brand flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Loader2 className="w-5 h-5 animate-spin shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="flex items-center gap-1.5 text-sm font-semibold">
                <Clock className="w-4 h-4" />
                <span>
                  {invoiceStatus === 'confirming'
                    ? 'Підтвердження транзакції в блокчейні (confirming)...'
                    : 'Очікування підтвердження оплати (pending)...'}
                </span>
              </div>
              <p className="text-xs leading-relaxed opacity-90">
                Ми автоматично перевіряємо статус IPN-вебхука NOWPayments кожні 5 секунд. Щойно
                транзакція отримає статус <code className="font-mono font-semibold">finished</code>,
                тариф{' '}
                <strong className="uppercase">
                  {billingStatus?.latestInvoice?.plan || planParam || 'PRO'}
                </strong>{' '}
                активується на 30 днів автоматично.
              </p>
              {(billingStatus?.latestInvoice?.orderId || orderIdParam) && (
                <p className="text-[11px] font-mono opacity-80">
                  Order ID: {billingStatus?.latestInvoice?.orderId || orderIdParam}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => fetchBillingStatus(false)}
            disabled={isRefreshing}
            className="astryx-btn-secondary h-9 px-4 text-xs shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
            <span>Перевірити зараз</span>
          </button>
        </div>
      )}

      {showFinishedBanner && (
        <div className="p-5 rounded-[16px] astryx-badge-success flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="text-sm font-semibold">
                Крипто-оплату підтверджено — тариф {activeDbPlan.toUpperCase()} активовано
              </p>
              <p className="text-xs opacity-90">
                Підписку збережено в базі даних та активовано на 30 днів
                {activeExpiresAt ? ` (до ${activeExpiresAt})` : ''}.
              </p>
            </div>
          </div>
          <Link href="/" className="astryx-btn-primary h-10 px-5 text-xs shrink-0">
            <Flame className="w-3.5 h-3.5" />
            <span>Створити секрет</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      )}

      {showCancelledOrFailedBanner && !showFinishedBanner && !showPendingBanner && (
        <div className="p-4 rounded-[12px] astryx-badge-danger flex items-center gap-2.5 text-xs font-medium">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>
            {invoiceStatus === 'expired'
              ? 'Термін дії попереднього крипто-інвойсу вичерпано. Ви можете створити новий інвойс нижче.'
              : invoiceStatus === 'failed'
              ? 'Крипто-платіж не завершився (failed). Спробуйте створити новий інвойс.'
              : 'Оплату було скасовано. Ви можете повторити оформлення у будь-який момент.'}
          </span>
        </div>
      )}

      {checkoutError && (
        <div className="p-4 rounded-[12px] astryx-badge-danger flex items-center gap-2.5 text-xs font-medium">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{checkoutError}</span>
        </div>
      )}

      {/* Pricing Cards Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
        {/* 1. FREE PLAN */}
        <div className="astryx-surface p-6 sm:p-7 flex flex-col justify-between space-y-6">
          <div className="space-y-5">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-[var(--color-text-secondary)]">
                  {t.pricing.freeTitle}
                </span>
                {activeDbPlan === 'free' && (
                  <span className="astryx-badge px-2.5 py-0.5 text-[10px]">Поточний</span>
                )}
              </div>
              <div className="flex items-baseline gap-1.5">
                <span className="text-4xl font-semibold tracking-[-0.03em] text-[var(--color-text-primary)]">
                  $0
                </span>
                <span className="text-xs text-[var(--color-text-tertiary)]">/ назавжди</span>
              </div>
              <p className="text-sm text-[var(--color-text-secondary)] leading-relaxed">
                {t.pricing.freeDesc}
              </p>
            </div>

            <div className="pt-5 border-t border-[var(--color-border)] space-y-3 text-sm">
              <div className="flex items-start gap-2.5 text-[var(--color-text-primary)]">
                <Check className="w-4 h-4 text-[var(--color-success)] shrink-0 mt-0.5" />
                <span>До 2 000 символів тексту</span>
              </div>
              <div className="flex items-start gap-2.5 text-[var(--color-text-tertiary)]">
                <Check className="w-4 h-4 text-[var(--color-text-disabled)] shrink-0 mt-0.5" />
                <span>Без завантаження файлів</span>
              </div>
              <div className="flex items-start gap-2.5 text-[var(--color-text-primary)]">
                <Check className="w-4 h-4 text-[var(--color-success)] shrink-0 mt-0.5" />
                <span>Час життя 24 год · 1 перегляд</span>
              </div>
              <div className="flex items-start gap-2.5 text-[var(--color-text-primary)]">
                <Check className="w-4 h-4 text-[var(--color-success)] shrink-0 mt-0.5" />
                <span>Базова швидкість доступу</span>
              </div>
            </div>
          </div>

          <Link href="/" className="astryx-btn-secondary w-full h-10 px-4 text-sm">
            {activeDbPlan === 'free' ? t.pricing.freeBtnCurrent : t.pricing.freeBtnUse}
          </Link>
        </div>

        {/* 2. PRO PLAN (Featured — Crisp Accent Border) */}
        <div className="astryx-surface p-6 sm:p-7 flex flex-col justify-between space-y-6 relative border-2 border-[var(--color-accent)]">
          <div className="absolute -top-3 left-6 px-3 py-0.5 rounded-full bg-[var(--color-accent)] text-[var(--color-on-accent)] text-[11px] font-semibold">
            {activeDbPlan === 'pro' ? 'Активний тариф' : t.pricing.proPopularBadge}
          </div>

          <div className="space-y-5">
            <div className="space-y-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-[var(--color-brand-text)] flex items-center gap-1.5">
                <Crown className="w-3.5 h-3.5" />
                {t.pricing.proTitle}
              </span>
              <div className="flex items-baseline gap-1.5">
                <span className="text-4xl font-semibold tracking-[-0.03em] text-[var(--color-text-primary)]">
                  ${PLAN_LIMITS.PRO.priceMonthlyUsd.toFixed(2)}
                </span>
                <span className="text-xs text-[var(--color-text-tertiary)]">/ 30 днів (Crypto)</span>
              </div>
              <p className="text-sm text-[var(--color-text-secondary)] leading-relaxed">
                {t.pricing.proDesc}
              </p>
            </div>

            <div className="pt-5 border-t border-[var(--color-border)] space-y-3 text-sm">
              <div className="flex items-start gap-2.5 text-[var(--color-text-primary)]">
                <Check className="w-4 h-4 text-[var(--color-success)] shrink-0 mt-0.5" />
                <span>До 100 000 символів на нотатку</span>
              </div>
              <div className="flex items-start gap-2.5 text-[var(--color-text-primary)]">
                <Check className="w-4 h-4 text-[var(--color-success)] shrink-0 mt-0.5" />
                <span>Зашифровані файли до 50 MB</span>
              </div>
              <div className="flex items-start gap-2.5 text-[var(--color-text-primary)]">
                <Check className="w-4 h-4 text-[var(--color-success)] shrink-0 mt-0.5" />
                <span>Гнучкий таймер: 5m / 15m / 1h / 6h / 12h / 24h</span>
              </div>
              <div className="flex items-start gap-2.5 text-[var(--color-text-primary)]">
                <Check className="w-4 h-4 text-[var(--color-success)] shrink-0 mt-0.5" />
                <span>1–5 переглядів + захист власним паролем</span>
              </div>
              <div className="flex items-start gap-2.5 text-[var(--color-text-primary)]">
                <Check className="w-4 h-4 text-[var(--color-success)] shrink-0 mt-0.5" />
                <span>Пріоритетна швидкість · Безліміт нотаток</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            disabled={checkoutLoadingPlan !== null}
            onClick={() => handleCheckout('pro')}
            className="astryx-btn-primary w-full h-11 px-4 text-sm disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {checkoutLoadingPlan === 'pro' ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Створення інвойсу...</span>
              </>
            ) : (
              <>
                <span>
                  {activeDbPlan === 'pro'
                    ? 'Подовжити PRO (+30 днів)'
                    : 'Оплатити PRO криптовалютою'}
                </span>
                <ExternalLink className="w-3.5 h-3.5" />
              </>
            )}
          </button>
        </div>

        {/* 3. ENTERPRISE PLAN */}
        <div
          className={`astryx-surface p-6 sm:p-7 flex flex-col justify-between space-y-6 relative ${
            activeDbPlan === 'enterprise' ? 'border-2 border-[var(--color-brand)]' : ''
          }`}
        >
          {activeDbPlan === 'enterprise' && (
            <div className="absolute -top-3 left-6 px-3 py-0.5 rounded-full bg-[var(--color-brand)] text-white text-[11px] font-semibold">
              Активний тариф
            </div>
          )}

          <div className="space-y-5">
            <div className="space-y-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-[var(--color-text-secondary)] flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5" />
                {t.pricing.entTitle}
              </span>
              <div className="flex items-baseline gap-1.5">
                <span className="text-4xl font-semibold tracking-[-0.03em] text-[var(--color-text-primary)]">
                  ${PLAN_LIMITS.ENTERPRISE.priceMonthlyUsd.toFixed(2)}
                </span>
                <span className="text-xs text-[var(--color-text-tertiary)]">/ 30 днів (Crypto)</span>
              </div>
              <p className="text-sm text-[var(--color-text-secondary)] leading-relaxed">
                {t.pricing.entDesc}
              </p>
            </div>

            <div className="pt-5 border-t border-[var(--color-border)] space-y-3 text-sm">
              <div className="flex items-start gap-2.5 text-[var(--color-text-primary)]">
                <Check className="w-4 h-4 text-[var(--color-success)] shrink-0 mt-0.5" />
                <span>До 500 000 символів на нотатку</span>
              </div>
              <div className="flex items-start gap-2.5 text-[var(--color-text-primary)]">
                <Check className="w-4 h-4 text-[var(--color-success)] shrink-0 mt-0.5" />
                <span>Зашифровані файли до 250 MB</span>
              </div>
              <div className="flex items-start gap-2.5 text-[var(--color-text-primary)]">
                <Check className="w-4 h-4 text-[var(--color-success)] shrink-0 mt-0.5" />
                <span>Кастомний час життя: від 5 хвилин до 72 годин</span>
              </div>
              <div className="flex items-start gap-2.5 text-[var(--color-text-primary)]">
                <Check className="w-4 h-4 text-[var(--color-success)] shrink-0 mt-0.5" />
                <span>1–20 переглядів + захист власним паролем</span>
              </div>
              <div className="flex items-start gap-2.5 text-[var(--color-text-primary)]">
                <Check className="w-4 h-4 text-[var(--color-success)] shrink-0 mt-0.5" />
                <span>Максимальна пропускна здатність для команд</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            disabled={checkoutLoadingPlan !== null}
            onClick={() => handleCheckout('enterprise')}
            className="astryx-btn-secondary w-full h-11 px-4 text-sm disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {checkoutLoadingPlan === 'enterprise' ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Створення інвойсу...</span>
              </>
            ) : (
              <>
                <span>
                  {activeDbPlan === 'enterprise'
                    ? 'Подовжити ENTERPRISE (+30 днів)'
                    : 'Оплатити ENTERPRISE криптовалютою'}
                </span>
                <ExternalLink className="w-3.5 h-3.5" />
              </>
            )}
          </button>
        </div>
      </div>

      {/* Zero-Knowledge Crypto Security Notice */}
      <div className="astryx-panel p-6 flex flex-col sm:flex-row items-start sm:items-center gap-4">
        <div className="w-10 h-10 rounded-full bg-[var(--color-background-surface)] border border-[var(--color-border-emphasized)] text-[var(--color-text-primary)] flex items-center justify-center shrink-0">
          <Lock className="w-4 h-4" />
        </div>
        <div className="space-y-1 flex-1">
          <h4 className="text-sm font-semibold text-[var(--color-text-primary)]">
            {t.pricing.archGuaranteeTitle}
          </h4>
          <p className="text-xs text-[var(--color-text-secondary)] leading-relaxed">
            Платежі обробляються автоматично в криптовалюті (USDT, BTC, ETH, LTC, TON, SOL) без
            прив&apos;язки банківських карток. Підписка активується одразу після підтвердження
            транзакції в мережі.
          </p>
        </div>
        <Link href="/" className="astryx-btn-secondary h-9 px-4 text-xs shrink-0">
          <Flame className="w-3.5 h-3.5" />
          <span>{t.pricing.createNoteBtn || 'Create Note'}</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>

      {/* FAQ Section */}
      <div className="space-y-6 pt-8 border-t border-[var(--color-border)]">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-xl font-semibold tracking-[-0.02em] text-[var(--color-text-primary)]">
            {t.pricing.faqTitle}
          </h3>
          <a
            href="mailto:burnnote.support@proton.me"
            className="text-xs text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] transition-colors"
          >
            Підтримка:{' '}
            <span className="font-mono underline underline-offset-4">burnnote.support@proton.me</span>
          </a>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div className="astryx-surface p-5 space-y-2">
            <h4 className="text-sm font-semibold text-[var(--color-text-primary)]">
              {t.pricing.q1}
            </h4>
            <p className="text-xs text-[var(--color-text-secondary)] leading-relaxed">
              {t.pricing.a1}
            </p>
          </div>
          <div className="astryx-surface p-5 space-y-2">
            <h4 className="text-sm font-semibold text-[var(--color-text-primary)]">
              {t.pricing.q2}
            </h4>
            <p className="text-xs text-[var(--color-text-secondary)] leading-relaxed">
              {t.pricing.a2}
            </p>
          </div>
          <div className="astryx-surface p-5 space-y-2">
            <h4 className="text-sm font-semibold text-[var(--color-text-primary)]">
              {t.pricing.q3}
            </h4>
            <p className="text-xs text-[var(--color-text-secondary)] leading-relaxed">
              {t.pricing.a3}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function PricingPage() {
  return (
    <Suspense
      fallback={
        <div className="max-w-5xl mx-auto py-16 flex items-center justify-center gap-2 text-xs text-[var(--color-text-secondary)]">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Завантаження тарифів BurnNote...</span>
        </div>
      }
    >
      <PricingContent />
    </Suspense>
  );
}
