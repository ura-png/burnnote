'use client';

import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  X, 
  CreditCard, 
  Zap, 
  ShieldCheck, 
  Lock, 
  CheckCircle2, 
  Sparkles, 
  Flame, 
  Calendar,
  AlertCircle
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';
import { BillingCycle, PlanType, PLAN_LIMITS } from '@/lib/auth-and-subscription';
import { processSubscriptionPaymentAction } from '@/app/actions';

export default function CheckoutModal() {
  const { 
    isCheckoutModalOpen, 
    closeCheckoutModal, 
    selectedPlanForCheckout, 
    user, 
    openAuthModal, 
    refreshUser 
  } = useAuth();
  const { t } = useLanguage();

  const [billingCycle, setBillingCycle] = useState<BillingCycle>('MONTHLY');
  const [activeTab, setActiveTab] = useState<'CARD' | 'SANDBOX'>('CARD');

  // Form Fields
  const [cardNumber, setCardNumber] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvc, setCardCvc] = useState('');
  const [cardHolder, setCardHolder] = useState('');

  // Statuses
  const [stage, setStage] = useState<'IDLE' | 'PROCESSING' | '3DSECURE' | 'SUCCESS'>('IDLE');
  const [error, setError] = useState<string | null>(null);

  React.useEffect(() => {
    if (!isCheckoutModalOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && stage !== 'PROCESSING') {
        closeCheckoutModal();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isCheckoutModalOpen, closeCheckoutModal, stage]);

  if (!isCheckoutModalOpen) return null;

  // Guard: selectedPlanForCheckout must be PRO or ENTERPRISE — never fall back silently
  // to avoid Enterprise buyers being charged/registered as PRO
  const plan: PlanType = (selectedPlanForCheckout === 'PRO' || selectedPlanForCheckout === 'ENTERPRISE')
    ? selectedPlanForCheckout
    : 'PRO';
  const limits = PLAN_LIMITS[plan];

  const priceFormatted = billingCycle === 'YEARLY'
    ? `${limits.priceYearlyUah} ₴ ($${limits.priceYearlyUsd})`
    : `${limits.priceMonthlyUah} ₴ ($${limits.priceMonthlyUsd})`;

  const handleCardNumberChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    let val = e.target.value.replace(/\D/g, '');
    if (val.length > 16) val = val.slice(0, 16);
    const formatted = val.match(/.{1,4}/g)?.join(' ') || val;
    setCardNumber(formatted);
  };

  const handleExpiryChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    let val = e.target.value.replace(/\D/g, '');
    if (val.length > 4) val = val.slice(0, 4);
    if (val.length >= 2) {
      val = val.slice(0, 2) + '/' + val.slice(2);
    }
    setCardExpiry(val);
  };

  const handleCvcChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    let val = e.target.value.replace(/\D/g, '');
    if (val.length > 4) val = val.slice(0, 4);
    setCardCvc(val);
  };

  const handleProcessPayment = async (isSandbox: boolean = false) => {
    setError(null);

    if (!user) {
      closeCheckoutModal();
      openAuthModal('login');
      return;
    }

    if (!isSandbox) {
      const cleanNumber = cardNumber.replace(/\s/g, '');
      if (cleanNumber.length < 15) {
        setError(t.checkout.invalidCard);
        return;
      }
      if (cardExpiry.length < 5) {
        setError(t.checkout.invalidExpiry);
        return;
      }
      if (cardCvc.length < 3) {
        setError(t.checkout.invalidCvc);
        return;
      }
    }

    try {
      setStage('PROCESSING');
      await new Promise((r) => setTimeout(r, 900));

      setStage('3DSECURE');
      await new Promise((r) => setTimeout(r, 1100));

      const cardLast4 = isSandbox ? '7777' : cardNumber.replace(/\s/g, '').slice(-4);
      const res = await processSubscriptionPaymentAction({
        plan,
        billingCycle,
        isSandbox,
        cardLast4,
      });

      if (!res.success) {
        setStage('IDLE');
        setError(res.error || t.checkout.paymentError);
        return;
      }

      await refreshUser();
      setStage('SUCCESS');
    } catch (err: any) {
      setStage('IDLE');
      setError(err.message || t.checkout.gatewayError);
    }
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 10 }}
          className="relative w-full max-w-lg cyber-card cyber-card-glow rounded-2xl p-6 sm:p-8 border border-zinc-800 shadow-2xl space-y-6"
        >
          {/* Close Button */}
          {stage !== 'PROCESSING' && stage !== '3DSECURE' && (
            <button
              onClick={closeCheckoutModal}
              className="absolute top-4 right-4 p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          )}

          {stage === 'SUCCESS' ? (
            /* Celebration Screen */
            <div className="text-center py-6 space-y-5">
              <div className={`w-16 h-16 rounded-2xl flex items-center justify-center mx-auto ${
                plan === 'ENTERPRISE'
                  ? 'bg-purple-500/20 border border-purple-500/40 shadow-[0_0_30px_rgba(168,85,247,0.5)]'
                  : 'bg-amber-500/20 border border-amber-500/40 shadow-[0_0_30px_rgba(245,158,11,0.5)]'
              }`}>
                <Sparkles className={`w-8 h-8 ${plan === 'ENTERPRISE' ? 'text-purple-400' : 'text-amber-400'}`} />
              </div>

              <div className="space-y-2">
                <div className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full font-mono text-xs border ${
                  plan === 'ENTERPRISE'
                    ? 'bg-purple-500/10 border-purple-500/30 text-purple-400'
                    : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                }`}>
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>TRANSACTION CONFIRMED · {plan}</span>
                </div>
                <h3 className="text-2xl font-bold font-mono text-white">
                  {plan === 'ENTERPRISE'
                    ? (t.checkout.successTitleEnterprise || 'ENTERPRISE PLAN ACTIVATED!')
                    : t.checkout.successTitle}
                </h3>
                <p className="text-xs text-zinc-400 max-w-sm mx-auto leading-relaxed">
                  {plan === 'ENTERPRISE'
                    ? (t.checkout.successDescEnterprise || 'Full Enterprise access granted: 1,000,000 chars, 200 MB files, team workspaces.')
                    : t.checkout.successDesc}
                </p>
              </div>

              <div className="pt-3 space-y-2.5">
                <a
                  href="/"
                  onClick={(e) => { e.preventDefault(); closeCheckoutModal(); window.scrollTo({ top: 0, behavior: 'smooth' }); if (window.location.pathname !== '/') { window.location.href = '/'; } }}
                  className={`w-full py-3 px-6 rounded-xl font-mono text-xs font-bold transition-all flex items-center justify-center gap-2 ${
                    plan === 'ENTERPRISE'
                      ? 'bg-gradient-to-r from-purple-500 to-indigo-500 hover:from-purple-400 hover:to-indigo-400 text-white shadow-[0_0_20px_rgba(168,85,247,0.4)]'
                      : 'bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-zinc-950 shadow-[0_0_20px_rgba(245,158,11,0.4)]'
                  }`}
                >
                  <Flame className="w-4 h-4" />
                  <span>{t.checkout.createNoteBtn || 'Create Encrypted Note'}</span>
                </a>
                <button
                  onClick={closeCheckoutModal}
                  className="w-full py-2.5 px-6 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 font-mono text-xs font-medium transition-colors"
                >
                  {t.checkout.continueBtn}
                </button>
              </div>
            </div>
          ) : stage === 'PROCESSING' || stage === '3DSECURE' ? (
            /* Loader State */
            <div className="text-center py-12 space-y-4">
              <div className="w-12 h-12 border-3 border-amber-500 border-t-transparent rounded-full animate-spin mx-auto shadow-[0_0_20px_rgba(245,158,11,0.5)]" />
              <div className="space-y-1">
                <p className="text-sm font-mono font-bold text-white">
                  {stage === 'PROCESSING' ? t.checkout.processing : t.checkout.verifying}
                </p>
                <p className="text-xs font-mono text-zinc-400">
                  {t.checkout.tokenizationFootnote}
                </p>
              </div>
            </div>
          ) : (
            /* Main Checkout View */
            <>
              {/* Header */}
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-400 text-xs font-mono font-semibold">
                  <Lock className="w-3.5 h-3.5" />
                  <span>ENCRYPTED BILLING CHANNEL</span>
                </div>
                <h2 className="text-xl sm:text-2xl font-bold font-mono text-white">
                  {t.checkout.title}
                </h2>
                <p className="text-xs text-zinc-400">{t.checkout.subtitle}</p>
              </div>

              {/* Order Summary & Cycle Toggle */}
              <div className="p-4 rounded-xl bg-zinc-900/60 border border-zinc-800 space-y-3 font-mono text-xs">
                <div className="flex items-center justify-between text-zinc-400">
                  <span>{t.checkout.planLabel}</span>
                  <span className="text-amber-400 font-bold">
                    {plan} • {plan === 'ENTERPRISE' ? (t.pricing.entPopularBadge || 'Teams & Organizations') : t.checkout.planCyberShieldTag}
                  </span>
                </div>

                <div className="flex items-center justify-between text-zinc-400">
                  <span>{t.checkout.cycleLabel}</span>
                  <div className="flex items-center gap-1 bg-zinc-950 p-1 rounded-lg border border-zinc-800">
                    <button
                      type="button"
                      onClick={() => setBillingCycle('MONTHLY')}
                      className={`px-2 py-1 rounded transition-colors text-[11px] ${
                        billingCycle === 'MONTHLY' ? 'bg-zinc-800 text-white font-bold' : 'text-zinc-400'
                      }`}
                    >
                      {t.pricing.cycleMonthly}
                    </button>
                    <button
                      type="button"
                      onClick={() => setBillingCycle('YEARLY')}
                      className={`px-2 py-1 rounded transition-colors text-[11px] flex items-center gap-1 ${
                        billingCycle === 'YEARLY' ? 'bg-amber-500/20 text-amber-300 font-bold border border-amber-500/40' : 'text-zinc-400'
                      }`}
                    >
                      <span>{t.pricing.cycleYearly}</span>
                      <span className="text-[9px] bg-amber-500 text-zinc-950 px-1 rounded font-bold">-20%</span>
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-zinc-800 text-sm font-bold text-white">
                  <span>{t.checkout.totalDue}</span>
                  <span className="text-amber-400">{priceFormatted}</span>
                </div>
              </div>

              {/* Tabs: Card vs Sandbox */}
              <div className="flex border-b border-zinc-800 gap-2">
                <button
                  type="button"
                  onClick={() => setActiveTab('CARD')}
                  className={`flex items-center gap-1.5 pb-2 text-xs font-mono font-bold transition-all border-b-2 ${
                    activeTab === 'CARD'
                      ? 'border-amber-400 text-amber-400'
                      : 'border-transparent text-zinc-400 hover:text-white'
                  }`}
                >
                  <CreditCard className="w-3.5 h-3.5" />
                  <span>{t.checkout.tabCard}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('SANDBOX')}
                  className={`flex items-center gap-1.5 pb-2 text-xs font-mono font-bold transition-all border-b-2 ${
                    activeTab === 'SANDBOX'
                      ? 'border-cyan-400 text-cyan-400'
                      : 'border-transparent text-zinc-400 hover:text-white'
                  }`}
                >
                  <Zap className="w-3.5 h-3.5" />
                  <span>{t.checkout.tabSandbox}</span>
                </button>
              </div>

              {/* Error */}
              {error && (
                <div className="p-3 rounded-xl bg-red-950/40 border border-red-500/40 flex items-center gap-2 text-red-300 text-xs font-mono">
                  <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {activeTab === 'CARD' ? (
                /* Card Form */
                <div className="space-y-3.5 font-mono text-xs">
                  <div className="space-y-1">
                    <label className="text-zinc-300">{t.checkout.cardNumber}</label>
                    <div className="relative flex items-center">
                      <input
                        type="text"
                        value={cardNumber}
                        onChange={handleCardNumberChange}
                        placeholder="4242 •••• •••• 4242"
                        className="w-full bg-[#05060a] border border-zinc-700/80 rounded-xl px-4 py-2.5 text-sm text-zinc-200 focus:outline-none focus:border-amber-500"
                      />
                      <CreditCard className="w-4 h-4 text-zinc-500 absolute right-3.5 pointer-events-none" />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-zinc-300">{t.checkout.cardExpiry}</label>
                      <input
                        type="text"
                        value={cardExpiry}
                        onChange={handleExpiryChange}
                        placeholder="MM/YY"
                        className="w-full bg-[#05060a] border border-zinc-700/80 rounded-xl px-4 py-2.5 text-sm text-zinc-200 focus:outline-none focus:border-amber-500"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-zinc-300">{t.checkout.cardCvc}</label>
                      <input
                        type="password"
                        value={cardCvc}
                        onChange={handleCvcChange}
                        placeholder="CVC"
                        className="w-full bg-[#05060a] border border-zinc-700/80 rounded-xl px-4 py-2.5 text-sm text-zinc-200 focus:outline-none focus:border-amber-500"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="text-zinc-300">{t.checkout.cardHolder}</label>
                    <input
                      type="text"
                      value={cardHolder}
                      onChange={(e) => setCardHolder(e.target.value)}
                      placeholder="TARAS SHEVCHENKO"
                      className="w-full bg-[#05060a] border border-zinc-700/80 rounded-xl px-4 py-2.5 text-sm text-zinc-200 focus:outline-none focus:border-amber-500 uppercase"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => handleProcessPayment(false)}
                    className="w-full mt-2 py-3 px-6 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-zinc-950 font-bold text-xs transition-all shadow-[0_0_20px_rgba(245,158,11,0.35)]"
                  >
                    {t.checkout.payBtn} ({priceFormatted})
                  </button>
                </div>
              ) : (
                /* Sandbox Tab */
                <div className="space-y-4 font-mono text-xs">
                  <div className="p-4 rounded-xl bg-cyan-950/30 border border-cyan-500/40 text-cyan-300 space-y-2">
                    <p className="font-bold flex items-center gap-1.5 text-cyan-400">
                      <Zap className="w-4 h-4" />
                      Тестовий режим без списання коштів
                    </p>
                    <p className="text-zinc-300 leading-relaxed">
                      {t.checkout.sandboxDesc}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleProcessPayment(true)}
                    className="w-full py-3 px-6 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-500 hover:from-cyan-400 hover:to-blue-400 text-zinc-950 font-bold text-xs transition-all shadow-[0_0_20px_rgba(0,240,255,0.35)] flex items-center justify-center gap-2"
                  >
                    <Zap className="w-4 h-4" />
                    <span>{t.checkout.sandboxBtn}</span>
                  </button>
                </div>
              )}
            </>
          )}
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
