'use client';

import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  X, 
  Crown, 
  User, 
  Calendar, 
  Clock, 
  ShieldCheck, 
  Sparkles, 
  LogOut, 
  Zap, 
  CheckCircle2, 
  AlertTriangle 
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';
import { cancelSubscriptionAction } from '@/app/actions';

export default function AccountModal() {
  const { user, isAccountModalOpen, closeAccountModal, isPro, logout, openCheckoutModal, refreshUser, claimDailyCredits } = useAuth();
  const { t } = useLanguage();
  const [isCancelling, setIsCancelling] = useState(false);
  const [cancelNotice, setCancelNotice] = useState<string | null>(null);

  React.useEffect(() => {
    if (!isAccountModalOpen) return;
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
      }
    } catch {
    } finally {
      setIsCancelling(false);
    }
  };

  const formattedExpiresAt = user.planExpiresAt
    ? new Date(user.planExpiresAt).toLocaleDateString('uk-UA', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      })
    : null;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 10 }}
          className="relative w-full max-w-lg cyber-card cyber-card-glow rounded-2xl p-6 sm:p-8 border border-zinc-800 shadow-2xl space-y-6"
        >
          {/* Close Button */}
          <button
            onClick={closeAccountModal}
            className="absolute top-4 right-4 p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>

          {/* Header */}
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className={`w-2.5 h-2.5 rounded-full ${isPro ? 'bg-amber-400 animate-pulse shadow-[0_0_10px_rgba(245,158,11,0.8)]' : 'bg-cyan-400'}`} />
              <span className="text-xs font-mono uppercase tracking-widest text-zinc-400">
                {t.account.title}
              </span>
            </div>
            <h2 className="text-xl sm:text-2xl font-bold font-mono text-white flex items-center gap-2">
              {user.email}
            </h2>
            <p className="text-xs text-zinc-400">{t.account.subtitle}</p>
          </div>

          {/* Subscription Status Card */}
          <div className={`p-5 rounded-xl border ${
            isPro 
              ? 'bg-gradient-to-br from-amber-950/30 via-zinc-900/60 to-zinc-950 border-amber-500/40 shadow-[0_0_20px_rgba(245,158,11,0.15)]' 
              : 'bg-zinc-900/50 border-zinc-800'
          } space-y-4`}>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                  isPro ? 'bg-amber-500/20 text-amber-400 border border-amber-500/40' : 'bg-zinc-800 text-zinc-400'
                }`}>
                  <Crown className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-xs font-mono text-zinc-400">{t.account.currentPlan}</p>
                  <p className={`text-base font-bold font-mono ${isPro ? 'text-amber-400' : 'text-white'}`}>
                    {user.plan} {isPro ? `• ${t.account.planCyberShield}` : `• ${t.account.planBasic}`}
                  </p>
                </div>
              </div>

              <span className={`px-2.5 py-1 rounded-lg text-xs font-mono font-bold ${
                user.subscriptionStatus === 'ACTIVE'
                  ? isPro
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                    : 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                  : 'bg-zinc-800 text-zinc-400'
              }`}>
                {user.subscriptionStatus === 'ACTIVE' ? t.account.statusActive : t.account.statusExpired}
              </span>
            </div>

            {/* Valid Until & Cycle */}
            {isPro && (
              <div className="pt-2 border-t border-zinc-800/80 flex flex-wrap items-center justify-between text-xs font-mono text-zinc-400 gap-2">
                <span className="flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-amber-400" />
                  {t.account.validUntil} <strong className="text-white">{formattedExpiresAt || t.account.lifetime}</strong>
                </span>
                <span className="text-[11px] px-2 py-0.5 rounded bg-zinc-800 text-zinc-300">
                  {user.billingCycle === 'YEARLY' ? t.account.cycleYear : t.account.cycleMonth}
                </span>
              </div>
            )}

            {/* Credits Balance Block */}
            <div className="pt-2 border-t border-zinc-800/80 flex flex-wrap items-center justify-between text-xs font-mono gap-2">
              <span className="text-zinc-400 flex items-center gap-1.5">
                <Zap className="w-3.5 h-3.5 text-amber-400" />
                {t.account.creditsBalance}
              </span>
              <div className="flex items-center gap-2">
                <span className={`font-bold ${isPro ? 'text-amber-400' : 'text-white'}`}>
                  {isPro ? t.account.creditsUnlimited : `${user.credits ?? 50} ${t.account.creditsSuffix}`}
                </span>
                {!isPro && (
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await claimDailyCredits();
                      alert(res.message);
                    }}
                    className="px-2 py-0.5 rounded bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30 text-[10px] font-bold transition-colors"
                  >
                    {t.account.bonusClaimBtn}
                  </button>
                )}
              </div>
            </div>
          </div>

          {cancelNotice && (
            <div className="p-3.5 rounded-xl bg-amber-950/30 border border-amber-500/40 text-xs font-mono text-amber-300 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
              <span>{cancelNotice}</span>
            </div>
          )}

          {/* Active Tier Perks */}
          <div className="space-y-2">
            <h4 className="text-xs font-mono font-semibold text-zinc-300 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-orange-400" />
              {t.account.perksTitle}
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs font-mono">
              <div className="p-2.5 rounded-lg bg-zinc-900/60 border border-zinc-800 flex items-center gap-2 text-zinc-300">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{isPro ? t.pricing.featCharLimitPro : t.pricing.featCharLimitFree}</span>
              </div>
              <div className="p-2.5 rounded-lg bg-zinc-900/60 border border-zinc-800 flex items-center gap-2 text-zinc-300">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{isPro ? t.pricing.featFilePro : t.pricing.featFileFree}</span>
              </div>
              <div className="p-2.5 rounded-lg bg-zinc-900/60 border border-zinc-800 flex items-center gap-2 text-zinc-300">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{isPro ? t.pricing.featTtlPro : t.pricing.featTtlFree}</span>
              </div>
              <div className="p-2.5 rounded-lg bg-zinc-900/60 border border-zinc-800 flex items-center gap-2 text-zinc-300">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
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
                className="w-full flex-1 flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-zinc-950 font-mono text-xs font-bold transition-all shadow-[0_0_20px_rgba(245,158,11,0.4)] hover:shadow-[0_0_30px_rgba(245,158,11,0.7)]"
              >
                <Zap className="w-4 h-4" />
                <span>{t.account.upgradeBtn}</span>
              </button>
            ) : (
              user.subscriptionStatus === 'ACTIVE' && (
                <button
                  onClick={handleCancelSubscription}
                  disabled={isCancelling}
                  className="w-full sm:w-auto text-xs font-mono text-zinc-400 hover:text-red-400 transition-colors"
                >
                  {isCancelling ? t.account.cancelling : t.account.cancelBtn}
                </button>
              )
            )}

            <button
              onClick={logout}
              className="w-full sm:w-auto flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-300 font-mono text-xs border border-zinc-800 transition-colors ml-auto"
            >
              <LogOut className="w-3.5 h-3.5 text-red-400" />
              <span>{t.account.logoutBtn}</span>
            </button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
