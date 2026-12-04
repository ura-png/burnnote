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
  const { t, lang } = useLanguage();
  const { openTermsGate } = useModals();
  const searchParams = useSearchParams();

  const p = {
    en: {
      loginBeforePro: 'Sign in or create an account before upgrading to Pro / Enterprise so your subscription stays tied to your profile.',
      verifyEmailFirst: 'Please verify your email address before purchasing a paid plan.',
      loginBeforePay: 'Sign in to your account before checkout so your subscription stays attached to you.',
      checkoutFailed: 'Could not start crypto checkout.',
      noInvoiceUrl: 'Payment link was not returned. Please try again.',
      networkError: 'Network error while creating checkout.',
      activeTier: 'Active plan:',
      loading: 'Loading...',
      activeBadge: 'Active',
      verifyEmailBadge: 'Verify email',
      guestHint: 'Sign in to upgrade to Pro or Enterprise — your subscription links directly to your account.',
      expiresPrefix: 'Valid until:',
      linkedTo: 'Linked to',
      accountLabel: 'Account:',
      crypto30Days: 'Crypto payment (USDT, BTC, ETH, LTC, TON, SOL) for 30 days',
      signInAccount: 'Sign In',
      refreshStatus: 'Refresh status',
      confirmingTx: 'Confirming blockchain transaction...',
      waitingTx: 'Waiting for payment confirmation...',
      autoCheckDesc: 'Payment status is checked automatically every 5 seconds. Once confirmed, your plan activates automatically for 30 days.',
      orderLabel: 'Order:',
      checkNow: 'Check now',
      paidTitle: 'Payment confirmed — plan activated:',
      paidDesc: 'Your subscription is active for 30 days',
      untilWord: 'until',
      createSecret: 'Create secret',
      invoiceExpired: 'Previous payment invoice expired. You can create a new one below.',
      invoiceFailed: 'Crypto payment did not complete. Please try creating a new invoice.',
      invoiceCancelled: 'Payment was cancelled. You can retry checkout anytime.',
      currentBadge: 'Current',
      activePlanBadge: 'Active plan',
      forever: '/ forever',
      per30Days: '/ 30 days (Crypto)',
      freeF1: 'Up to 10,000 characters per note',
      freeF2: 'Encrypted files up to 5 MB (.env, keys, PDF)',
      freeF3: 'Flexible timer: 5m – 24h · 1 view',
      freeF4: 'Password lock (PBKDF2-600k) · No signup',
      proF1: 'Up to 100,000 characters per note',
      proF2: 'Encrypted files up to 50 MB',
      proF3: 'Flexible timer: 5m / 15m / 1h / 6h / 12h / 24h',
      proF4: '1–5 views + custom password lock',
      proF5: 'Priority speed · Unlimited notes',
      entF1: 'Up to 500,000 characters per note',
      entF2: 'Encrypted files up to 250 MB',
      entF3: 'Custom expiration: 5 minutes to 72 hours',
      entF4: '1–20 views + custom password lock',
      entF5: 'Maximum throughput for teams',
      creatingInvoice: 'Creating invoice...',
      renewPro: 'Extend PRO (+30 days)',
      payPro: 'Pay for PRO with Crypto',
      renewEnt: 'Extend ENTERPRISE (+30 days)',
      payEnt: 'Pay for ENTERPRISE with Crypto',
      planNames: { free: 'FREE', pro: 'PRO', enterprise: 'ENTERPRISE' },
      cryptoBannerDesc: 'Payments are processed automatically in cryptocurrency (USDT, BTC, ETH, LTC, TON, SOL) without bank cards. Your plan activates as soon as the transaction is confirmed on-chain.',
      support: 'Support:',
      locale: 'en-US',
    },
    uk: {
      loginBeforePro: 'Увійдіть або зареєструйтеся перед оформленням Pro / Enterprise, щоб підписка збереглася за вашим акаунтом.',
      verifyEmailFirst: 'Підтвердіть вашу електронну пошту перед оформленням платного тарифу.',
      loginBeforePay: 'Увійдіть в акаунт перед оформленням оплати, щоб підписка збереглася за вами.',
      checkoutFailed: 'Не вдалося розпочати крипто-оплату.',
      noInvoiceUrl: 'Не вдалося отримати посилання на оплату. Спробуйте ще раз.',
      networkError: 'Помилка мережі при створенні платежу.',
      activeTier: 'Активний тариф:',
      loading: 'Завантаження...',
      activeBadge: 'Активний',
      verifyEmailBadge: 'Підтвердіть пошту',
      guestHint: 'Для оформлення Pro або Enterprise увійдіть в акаунт — підписка прив’язується до вашого профілю.',
      expiresPrefix: 'Діє до:',
      linkedTo: 'Прив’язано до',
      accountLabel: 'Акаунт:',
      crypto30Days: 'Оплата криптовалютою (USDT, BTC, ETH, LTC, TON, SOL) на 30 днів',
      signInAccount: 'Увійти в акаунт',
      refreshStatus: 'Оновити статус',
      confirmingTx: 'Підтвердження транзакції в мережі...',
      waitingTx: 'Очікування підтвердження оплати...',
      autoCheckDesc: 'Ми автоматично перевіряємо статус оплати кожні 5 секунд. Щойно транзакція підтвердиться, обраний тариф активується на 30 днів автоматично.',
      orderLabel: 'Замовлення:',
      checkNow: 'Перевірити зараз',
      paidTitle: 'Оплату підтверджено — активовано тариф:',
      paidDesc: 'Підписку активовано на 30 днів',
      untilWord: 'до',
      createSecret: 'Створити секрет',
      invoiceExpired: 'Термін дії попереднього рахунку вичерпано. Ви можете створити новий нижче.',
      invoiceFailed: 'Платіж не завершився. Спробуйте створити новий рахунок.',
      invoiceCancelled: 'Оплату скасовано. Ви можете повторити оформлення у будь-який момент.',
      currentBadge: 'Поточний',
      activePlanBadge: 'Активний тариф',
      forever: '/ назавжди',
      per30Days: '/ 30 днів (Крипто)',
      freeF1: 'До 10 000 символів тексту',
      freeF2: 'Зашифровані файли до 5 МБ (.env, ключі, PDF)',
      freeF3: 'Гнучкий таймер: 5 хв – 24 год · 1 перегляд',
      freeF4: 'Захист паролем (PBKDF2-600k) · Без реєстрації',
      proF1: 'До 100 000 символів на нотатку',
      proF2: 'Зашифровані файли до 50 МБ',
      proF3: 'Гнучкий таймер: 5 хв / 15 хв / 1 год / 6 год / 12 год / 24 год',
      proF4: '1–5 переглядів + захист власним паролем',
      proF5: 'Пріоритетна швидкість · Безліміт нотаток',
      entF1: 'До 500 000 символів на нотатку',
      entF2: 'Зашифровані файли до 250 МБ',
      entF3: 'Гнучкий час дії: від 5 хвилин до 72 годин',
      entF4: '1–20 переглядів + захист власним паролем',
      entF5: 'Максимальна пропускна здатність для команд',
      creatingInvoice: 'Створення рахунку...',
      renewPro: 'Подовжити PRO (+30 днів)',
      payPro: 'Оплатити PRO криптовалютою',
      renewEnt: 'Подовжити ENTERPRISE (+30 днів)',
      payEnt: 'Оплатити ENTERPRISE криптовалютою',
      planNames: { free: 'FREE', pro: 'PRO', enterprise: 'ENTERPRISE' },
      cryptoBannerDesc: 'Платежі обробляються автоматично в криптовалюті (USDT, BTC, ETH, LTC, TON, SOL) без прив’язки банківських карток. Підписка активується одразу після підтвердження транзакції в мережі.',
      support: 'Підтримка:',
      locale: 'uk-UA',
    },
    pl: {
      loginBeforePro: 'Zaloguj się lub utwórz konto przed zakupem Pro / Enterprise, aby subskrypcja była przypisana do Twojego profilu.',
      verifyEmailFirst: 'Potwierdź swój adres e-mail przed zakupem płatnego pakietu.',
      loginBeforePay: 'Zaloguj się na konto przed płatnością, aby subskrypcja została zapisana.',
      checkoutFailed: 'Nie udało się rozpocząć płatności kryptowalutą.',
      noInvoiceUrl: 'Nie otrzymano linku do płatności. Spróbuj ponownie.',
      networkError: 'Błąd sieci podczas tworzenia płatności.',
      activeTier: 'Aktywny pakiet:',
      loading: 'Ładowanie...',
      activeBadge: 'Aktywny',
      verifyEmailBadge: 'Potwierdź e-mail',
      guestHint: 'Zaloguj się, aby przejść na Pro lub Enterprise — subskrypcja jest powiązana z Twoim kontem.',
      expiresPrefix: 'Ważny do:',
      linkedTo: 'Przypisano do',
      accountLabel: 'Konto:',
      crypto30Days: 'Płatność kryptowalutą (USDT, BTC, ETH, LTC, TON, SOL) na 30 dni',
      signInAccount: 'Zaloguj się',
      refreshStatus: 'Odśwież status',
      confirmingTx: 'Potwierdzanie transakcji w sieci...',
      waitingTx: 'Oczekiwanie na potwierdzenie płatności...',
      autoCheckDesc: 'Status płatności jest sprawdzany automatycznie co 5 sekund. Po potwierdzeniu pakiet aktywuje się automatycznie na 30 dni.',
      orderLabel: 'Zamówienie:',
      checkNow: 'Sprawdź teraz',
      paidTitle: 'Płatność potwierdzona — aktywowano pakiet:',
      paidDesc: 'Subskrypcja jest aktywna przez 30 dni',
      untilWord: 'do',
      createSecret: 'Utwórz sekret',
      invoiceExpired: 'Poprzedni rachunek wygasł. Możesz utworzyć nowy poniżej.',
      invoiceFailed: 'Płatność nie powiodła się. Spróbuj utworzyć nowy rachunek.',
      invoiceCancelled: 'Płatność została anulowana. Możesz spróbować ponownie w dowolnym momencie.',
      currentBadge: 'Aktualny',
      activePlanBadge: 'Aktywny pakiet',
      forever: '/ na zawsze',
      per30Days: '/ 30 dni (Krypto)',
      freeF1: 'Do 10 000 znaków na notatkę',
      freeF2: 'Zaszyfrowane pliki do 5 MB (.env, klucze, PDF)',
      freeF3: 'Elastyczny czas: 5 min – 24 godz. · 1 odczyt',
      freeF4: 'Ochrona hasłem (PBKDF2-600k) · Bez rejestracji',
      proF1: 'Do 100 000 znaków na notatkę',
      proF2: 'Zaszyfrowane pliki do 50 MB',
      proF3: 'Elastyczny czas: 5 min / 15 min / 1 godz. / 6 godz. / 12 godz. / 24 godz.',
      proF4: '1–5 odczytów + ochrona własnym hasłem',
      proF5: 'Priorytetowa prędkość · Nielimitowane notatki',
      entF1: 'Do 500 000 znaków na notatkę',
      entF2: 'Zaszyfrowane pliki do 250 MB',
      entF3: 'Dowolny czas życia: od 5 minut do 72 godzin',
      entF4: '1–20 odczytów + ochrona własnym hasłem',
      entF5: 'Maksymalna przepustowość dla zespołów',
      creatingInvoice: 'Tworzenie płatności...',
      renewPro: 'Przedłuż PRO (+30 dni)',
      payPro: 'Opłać PRO kryptowalutą',
      renewEnt: 'Przedłuż ENTERPRISE (+30 dni)',
      payEnt: 'Opłać ENTERPRISE kryptowalutą',
      planNames: { free: 'FREE', pro: 'PRO', enterprise: 'ENTERPRISE' },
      cryptoBannerDesc: 'Płatności są przetwarzane automatycznie w kryptowalutach (USDT, BTC, ETH, LTC, TON, SOL) bez kart bankowych. Pakiet aktywuje się natychmiast po potwierdzeniu w sieci.',
      support: 'Wsparcie:',
      locale: 'pl-PL',
    },
    de: {
      loginBeforePro: 'Melden Sie sich an oder erstellen Sie ein Konto, bevor Sie Pro / Enterprise buchen, damit Ihr Abo Ihrem Profil zugeordnet bleibt.',
      verifyEmailFirst: 'Bitte bestätigen Sie Ihre E-Mail-Adresse vor dem Kauf eines kostenpflichtigen Tarifs.',
      loginBeforePay: 'Melden Sie sich vor der Zahlung an, damit das Abonnement gespeichert bleibt.',
      checkoutFailed: 'Krypto-Zahlung konnte nicht gestartet werden.',
      noInvoiceUrl: 'Zahlungslink konnte nicht abgerufen werden. Bitte versuchen Sie es erneut.',
      networkError: 'Netzwerkfehler beim Erstellen der Zahlung.',
      activeTier: 'Aktiver Tarif:',
      loading: 'Wird geladen...',
      activeBadge: 'Aktiv',
      verifyEmailBadge: 'E-Mail bestätigen',
      guestHint: 'Melden Sie sich an, um auf Pro oder Enterprise upzugraden — das Abo wird mit Ihrem Konto verknüpft.',
      expiresPrefix: 'Gültig bis:',
      linkedTo: 'Verknüpft mit',
      accountLabel: 'Konto:',
      crypto30Days: 'Krypto-Zahlung (USDT, BTC, ETH, LTC, TON, SOL) für 30 Tage',
      signInAccount: 'Anmelden',
      refreshStatus: 'Status aktualisieren',
      confirmingTx: 'Blockchain-Transaktion wird bestätigt...',
      waitingTx: 'Warten auf Zahlungsbestätigung...',
      autoCheckDesc: 'Der Zahlungsstatus wird alle 5 Sekunden automatisch geprüft. Nach Bestätigung wird Ihr Tarif automatisch für 30 Tage aktiviert.',
      orderLabel: 'Bestellung:',
      checkNow: 'Jetzt prüfen',
      paidTitle: 'Zahlung bestätigt — Tarif aktiviert:',
      paidDesc: 'Ihr Abonnement ist für 30 Tage aktiv',
      untilWord: 'bis',
      createSecret: 'Notiz erstellen',
      invoiceExpired: 'Die vorherige Rechnung ist abgelaufen. Sie können unten eine neue erstellen.',
      invoiceFailed: 'Die Krypto-Zahlung wurde nicht abgeschlossen. Bitte versuchen Sie es erneut.',
      invoiceCancelled: 'Zahlung wurde abgebrochen. Sie können es jederzeit erneut versuchen.',
      currentBadge: 'Aktuell',
      activePlanBadge: 'Aktiver Tarif',
      forever: '/ dauerhaft',
      per30Days: '/ 30 Tage (Krypto)',
      freeF1: 'Bis zu 10.000 Zeichen pro Notiz',
      freeF2: 'Verschlüsselte Dateien bis 5 MB (.env, Keys, PDF)',
      freeF3: 'Flexible Laufzeit: 5 Min – 24 Std · 1 Aufruf',
      freeF4: 'Passwortschutz (PBKDF2-600k) · Ohne Anmeldung',
      proF1: 'Bis zu 100.000 Zeichen pro Notiz',
      proF2: 'Verschlüsselte Dateien bis 50 MB',
      proF3: 'Flexible Laufzeit: 5 Min / 15 Min / 1 Std / 6 Std / 12 Std / 24 Std',
      proF4: '1–5 Aufrufe + eigener Passwortschutz',
      proF5: 'Prioritäre Geschwindigkeit · Unbegrenzte Notizen',
      entF1: 'Bis zu 500.000 Zeichen pro Notiz',
      entF2: 'Verschlüsselte Dateien bis 250 MB',
      entF3: 'Flexible Laufzeit: 5 Minuten bis 72 Stunden',
      entF4: '1–20 Aufrufe + eigener Passwortschutz',
      entF5: 'Maximale Kapazität für Teams',
      creatingInvoice: 'Zahlung wird erstellt...',
      renewPro: 'PRO verlängern (+30 Tage)',
      payPro: 'PRO mit Krypto bezahlen',
      renewEnt: 'ENTERPRISE verlängern (+30 Tage)',
      payEnt: 'ENTERPRISE mit Krypto bezahlen',
      planNames: { free: 'FREE', pro: 'PRO', enterprise: 'ENTERPRISE' },
      cryptoBannerDesc: 'Zahlungen werden automatisch in Kryptowährungen (USDT, BTC, ETH, LTC, TON, SOL) ohne Bankkarte verarbeitet. Ihr Tarif wird direkt nach der Netzwerkbestätigung aktiviert.',
      support: 'Support:',
      locale: 'de-DE',
    },
  }[lang];

  const billingParam = searchParams.get('billing');
  const orderIdParam = searchParams.get('order_id');
  const planParam = searchParams.get('plan');

  const [billingStatus, setBillingStatus] = useState<BillingStatusResponse | null>(null);
  const [isLoadingStatus, setIsLoadingStatus] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [checkoutLoadingPlan, setCheckoutLoadingPlan] = useState<'pro' | 'enterprise' | null>(null);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);

  const syncedActivePlanRef = React.useRef<string | null>(null);

  const fetchBillingStatus = useCallback(
    async (silent = false) => {
      if (!silent) setIsRefreshing(true);
      try {
        const qs = orderIdParam ? `?order_id=${encodeURIComponent(orderIdParam)}` : '';
        const res = await fetch(`/api/billing/status${qs}`, { cache: 'no-store' });
        if (res.ok) {
          const data: BillingStatusResponse = await res.json();
          setBillingStatus(data);
          const activeKey = data.subscription?.isActive
            ? `${data.subscription.plan}:${data.subscription.expiresAt || ''}`
            : null;
          if (activeKey && syncedActivePlanRef.current !== activeKey) {
            syncedActivePlanRef.current = activeKey;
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
  const invoiceCreatedAtMs = billingStatus?.latestInvoice?.createdAt
    ? new Date(billingStatus.latestInvoice.createdAt).getTime()
    : 0;
  // Only auto-poll if an invoice was created within the last 30 minutes or ?billing=pending is explicitly present
  const isRecentInvoice =
    invoiceCreatedAtMs > 0 && Date.now() - invoiceCreatedAtMs < 30 * 60 * 1000;
  const shouldPoll =
    billingParam === 'pending' ||
    (isRecentInvoice && (invoiceStatus === 'pending' || invoiceStatus === 'confirming'));

  useEffect(() => {
    if (!shouldPoll) return;
    let pollAttempts = 0;
    const MAX_POLL_ATTEMPTS = 36; // 3 minutes max auto-poll (manual refresh button remains active)
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      pollAttempts += 1;
      fetchBillingStatus(true);
      if (pollAttempts >= MAX_POLL_ATTEMPTS) {
        clearInterval(interval);
      }
    }, 5000);
    return () => clearInterval(interval);
  }, [shouldPoll, fetchBillingStatus]);

  const handleCheckout = async (plan: 'pro' | 'enterprise') => {
    setCheckoutError(null);

    // Require authenticated & email-verified account so paid plan stays linked to `user_id`
    if (!user) {
      openAuthModal('login', p.loginBeforePro);
      return;
    }

    if (!isEmailConfirmed) {
      setCheckoutError(p.verifyEmailFirst);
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
          openAuthModal('login', p.loginBeforePay);
          setCheckoutLoadingPlan(null);
          return;
        }
        if (data?.emailVerificationRequired) {
          setCheckoutError(data?.error || p.verifyEmailFirst);
          openAccountModal();
          setCheckoutLoadingPlan(null);
          return;
        }
        if (data?.termsRequired) {
          openTermsGate();
          setCheckoutLoadingPlan(null);
          return;
        }
        setCheckoutError(data?.error || p.checkoutFailed);
        setCheckoutLoadingPlan(null);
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
        setCheckoutError(p.noInvoiceUrl);
        setCheckoutLoadingPlan(null);
        return;
      }

      setCheckoutError(p.noInvoiceUrl);
      setCheckoutLoadingPlan(null);
    } catch (err: any) {
      setCheckoutError(err?.message || p.networkError);
      setCheckoutLoadingPlan(null);
    }
  };

  const activeDbPlan = billingStatus?.subscription?.isActive
    ? billingStatus.subscription.plan
    : 'free';
  const activeExpiresAt = billingStatus?.subscription?.expiresAt
    ? new Date(billingStatus.subscription.expiresAt).toLocaleString(p.locale, {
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
              <span className="text-[var(--color-text-secondary)]">{p.activeTier}</span>
              {isLoadingStatus ? (
                <span className="text-[var(--color-text-tertiary)]">{p.loading}</span>
              ) : (
                <span className="font-semibold text-[var(--color-text-primary)]">
                  {p.planNames[activeDbPlan]}
                </span>
              )}
              {!isLoadingStatus && activeDbPlan !== 'free' && (
                <span className="px-2 py-0.5 rounded-full astryx-badge-success text-[11px] font-semibold">
                  {p.activeBadge}
                </span>
              )}
              {user && !isEmailConfirmed && (
                <span className="px-2 py-0.5 rounded-full astryx-badge-warning text-[11px] font-medium">
                  {p.verifyEmailBadge}
                </span>
              )}
            </div>
            <p className="text-xs text-[var(--color-text-secondary)] mt-0.5">
              {!user
                ? p.guestHint
                : activeDbPlan !== 'free' && activeExpiresAt
                ? `${p.expiresPrefix} ${activeExpiresAt} · ${p.linkedTo} ${user.email}`
                : `${p.accountLabel} ${user.email} · ${p.crypto30Days}`}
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
              {p.signInAccount}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => fetchBillingStatus(false)}
              disabled={isRefreshing}
              className="astryx-btn-secondary h-9 px-3.5 text-xs disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span>{p.refreshStatus}</span>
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
                  {invoiceStatus === 'confirming' ? p.confirmingTx : p.waitingTx}
                </span>
              </div>
              <p className="text-xs leading-relaxed opacity-90">
                {p.autoCheckDesc}{' '}
                <strong className="uppercase">
                  ({billingStatus?.latestInvoice?.plan || planParam || 'PRO'})
                </strong>
              </p>
              {(billingStatus?.latestInvoice?.orderId || orderIdParam) && (
                <p className="text-[11px] font-mono opacity-80">
                  {p.orderLabel} {billingStatus?.latestInvoice?.orderId || orderIdParam}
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
            <span>{p.checkNow}</span>
          </button>
        </div>
      )}

      {showFinishedBanner && (
        <div className="p-5 rounded-[var(--radius-container)] astryx-badge-success flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="text-sm font-semibold">
                {p.paidTitle} {p.planNames[activeDbPlan]}
              </p>
              <p className="text-xs opacity-90">
                {p.paidDesc}
                {activeExpiresAt ? ` (${p.untilWord} ${activeExpiresAt})` : ''}.
              </p>
            </div>
          </div>
          <Link href="/" className="astryx-btn-primary h-10 px-5 text-xs shrink-0">
            <Flame className="w-3.5 h-3.5" />
            <span>{p.createSecret}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      )}

      {showCancelledOrFailedBanner && !showFinishedBanner && !showPendingBanner && (
        <div className="p-4 rounded-[12px] astryx-badge-danger flex items-center gap-2.5 text-xs font-medium">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>
            {invoiceStatus === 'expired'
              ? p.invoiceExpired
              : invoiceStatus === 'failed'
              ? p.invoiceFailed
              : p.invoiceCancelled}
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
                  <span className="astryx-badge px-2.5 py-0.5 text-[10px]">{p.currentBadge}</span>
                )}
              </div>
              <div className="flex items-baseline gap-1.5">
                <span className="text-4xl font-mono font-semibold tracking-[-0.03em] text-[var(--color-text-primary)]">
                  $0
                </span>
                <span className="text-xs text-[var(--color-text-tertiary)]">{p.forever}</span>
              </div>
              <p className="text-sm text-[var(--color-text-secondary)] leading-relaxed">
                {t.pricing.freeDesc}
              </p>
            </div>

            <div className="pt-5 border-t border-[var(--color-border)] space-y-3 text-sm">
              <div className="flex items-start gap-2.5 text-[var(--color-text-primary)]">
                <Check className="w-4 h-4 text-[var(--color-success)] shrink-0 mt-0.5" />
                <span>{p.freeF1}</span>
              </div>
              <div className="flex items-start gap-2.5 text-[var(--color-text-tertiary)]">
                <Check className="w-4 h-4 text-[var(--color-text-disabled)] shrink-0 mt-0.5" />
                <span>{p.freeF2}</span>
              </div>
              <div className="flex items-start gap-2.5 text-[var(--color-text-primary)]">
                <Check className="w-4 h-4 text-[var(--color-success)] shrink-0 mt-0.5" />
                <span>{p.freeF3}</span>
              </div>
              <div className="flex items-start gap-2.5 text-[var(--color-text-primary)]">
                <Check className="w-4 h-4 text-[var(--color-success)] shrink-0 mt-0.5" />
                <span>{p.freeF4}</span>
              </div>
            </div>
          </div>

          <Link href="/" className="astryx-btn-secondary w-full h-10 px-4 text-sm">
            {activeDbPlan === 'free' ? t.pricing.freeBtnCurrent : t.pricing.freeBtnUse}
          </Link>
        </div>

        {/* 2. PRO PLAN (Featured — Crisp Signal Top Accent) */}
        <div className="astryx-surface p-6 sm:p-7 flex flex-col justify-between space-y-6 relative border-2 border-[var(--color-accent)]">
          <div className="space-y-5">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--color-brand-text)] flex items-center gap-1.5">
                  <Crown className="w-3.5 h-3.5" />
                  {t.pricing.proTitle}
                </span>
                <span className="px-2 py-0.5 rounded-[var(--radius-inner)] bg-[var(--color-accent)] text-[var(--color-on-accent)] font-mono text-[10px] uppercase tracking-wider font-semibold">
                  {activeDbPlan === 'pro' ? p.activePlanBadge : t.pricing.proPopularBadge}
                </span>
              </div>
              <div className="flex items-baseline gap-1.5">
                <span className="text-4xl font-mono font-semibold tracking-[-0.03em] text-[var(--color-text-primary)]">
                  ${PLAN_LIMITS.PRO.priceMonthlyUsd.toFixed(2)}
                </span>
                <span className="text-xs text-[var(--color-text-tertiary)]">{p.per30Days}</span>
              </div>
              <p className="text-sm text-[var(--color-text-secondary)] leading-relaxed">
                {t.pricing.proDesc}
              </p>
            </div>

            <div className="pt-5 border-t border-[var(--color-border)] space-y-3 text-sm">
              <div className="flex items-start gap-2.5 text-[var(--color-text-primary)]">
                <Check className="w-4 h-4 text-[var(--color-success)] shrink-0 mt-0.5" />
                <span>{p.proF1}</span>
              </div>
              <div className="flex items-start gap-2.5 text-[var(--color-text-primary)]">
                <Check className="w-4 h-4 text-[var(--color-success)] shrink-0 mt-0.5" />
                <span>{p.proF2}</span>
              </div>
              <div className="flex items-start gap-2.5 text-[var(--color-text-primary)]">
                <Check className="w-4 h-4 text-[var(--color-success)] shrink-0 mt-0.5" />
                <span>{p.proF3}</span>
              </div>
              <div className="flex items-start gap-2.5 text-[var(--color-text-primary)]">
                <Check className="w-4 h-4 text-[var(--color-success)] shrink-0 mt-0.5" />
                <span>{p.proF4}</span>
              </div>
              <div className="flex items-start gap-2.5 text-[var(--color-text-primary)]">
                <Check className="w-4 h-4 text-[var(--color-success)] shrink-0 mt-0.5" />
                <span>{p.proF5}</span>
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
                <span>{p.creatingInvoice}</span>
              </>
            ) : (
              <>
                <span>{activeDbPlan === 'pro' ? p.renewPro : p.payPro}</span>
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
          <div className="space-y-5">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--color-text-secondary)] flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5" />
                  {t.pricing.entTitle}
                </span>
                {activeDbPlan === 'enterprise' && (
                  <span className="px-2 py-0.5 rounded-[4px] bg-[var(--color-brand)] text-white font-mono text-[10px] uppercase tracking-wider font-semibold">
                    {p.activePlanBadge}
                  </span>
                )}
              </div>
              <div className="flex items-baseline gap-1.5">
                <span className="text-4xl font-mono font-semibold tracking-[-0.03em] text-[var(--color-text-primary)]">
                  ${PLAN_LIMITS.ENTERPRISE.priceMonthlyUsd.toFixed(2)}
                </span>
                <span className="text-xs text-[var(--color-text-tertiary)]">{p.per30Days}</span>
              </div>
              <p className="text-sm text-[var(--color-text-secondary)] leading-relaxed">
                {t.pricing.entDesc}
              </p>
            </div>

            <div className="pt-5 border-t border-[var(--color-border)] space-y-3 text-sm">
              <div className="flex items-start gap-2.5 text-[var(--color-text-primary)]">
                <Check className="w-4 h-4 text-[var(--color-success)] shrink-0 mt-0.5" />
                <span>{p.entF1}</span>
              </div>
              <div className="flex items-start gap-2.5 text-[var(--color-text-primary)]">
                <Check className="w-4 h-4 text-[var(--color-success)] shrink-0 mt-0.5" />
                <span>{p.entF2}</span>
              </div>
              <div className="flex items-start gap-2.5 text-[var(--color-text-primary)]">
                <Check className="w-4 h-4 text-[var(--color-success)] shrink-0 mt-0.5" />
                <span>{p.entF3}</span>
              </div>
              <div className="flex items-start gap-2.5 text-[var(--color-text-primary)]">
                <Check className="w-4 h-4 text-[var(--color-success)] shrink-0 mt-0.5" />
                <span>{p.entF4}</span>
              </div>
              <div className="flex items-start gap-2.5 text-[var(--color-text-primary)]">
                <Check className="w-4 h-4 text-[var(--color-success)] shrink-0 mt-0.5" />
                <span>{p.entF5}</span>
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
                <span>{p.creatingInvoice}</span>
              </>
            ) : (
              <>
                <span>{activeDbPlan === 'enterprise' ? p.renewEnt : p.payEnt}</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </>
            )}
          </button>
        </div>
      </div>

      {/* Zero-Knowledge Crypto Security Notice */}
      <div className="astryx-panel p-6 flex flex-col sm:flex-row items-start sm:items-center gap-4">
        <div className="w-10 h-10 rounded-[var(--radius-element)] bg-[var(--color-background-surface)] border border-[var(--color-border-emphasized)] text-[var(--color-text-primary)] flex items-center justify-center shrink-0">
          <Lock className="w-4 h-4" />
        </div>
        <div className="space-y-1 flex-1">
          <h4 className="text-sm font-semibold text-[var(--color-text-primary)]">
            {t.pricing.archGuaranteeTitle}
          </h4>
          <p className="text-xs text-[var(--color-text-secondary)] leading-relaxed">
            {p.cryptoBannerDesc}
          </p>
        </div>
        <Link href="/" className="astryx-btn-secondary h-9 px-4 text-xs shrink-0">
          <Flame className="w-3.5 h-3.5" />
          <span>{t.pricing.createNoteBtn}</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>

      {/* FAQ Section */}
      <div className="space-y-6 pt-8 border-t border-[var(--color-border)]">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-xl font-semibold tracking-[-0.02em] text-[var(--color-text-primary)]">
            {t.pricing.faqTitle}
          </h3>
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <Link
              href="/trust"
              className="text-[var(--color-text-primary)] font-medium underline underline-offset-4 decoration-[var(--color-border-emphasized)] hover:decoration-[var(--color-text-primary)] transition-colors"
            >
              {lang === 'uk'
                ? 'Перевірити Zero-Knowledge (/trust) →'
                : lang === 'pl'
                ? 'Zweryfikuj Zero-Knowledge (/trust) →'
                : lang === 'de'
                ? 'Zero-Knowledge prüfen (/trust) →'
                : 'Verify Zero-Knowledge (/trust) →'}
            </Link>
            <a
              href="mailto:burnnote.support@proton.me"
              className="text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] transition-colors"
            >
              {p.support}{' '}
              <span className="font-mono underline underline-offset-4">burnnote.support@proton.me</span>
            </a>
          </div>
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
          <span>BurnNote...</span>
        </div>
      }
    >
      <PricingContent />
    </Suspense>
  );
}
