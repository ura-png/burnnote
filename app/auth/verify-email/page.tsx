'use client';

import React, { Suspense, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { MailCheck, RefreshCw, ArrowLeft, CheckCircle2, AlertCircle } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';

function VerifyEmailContent() {
  const searchParams = useSearchParams();
  const initialEmail = searchParams.get('email') || '';
  const { resendVerification } = useAuth();
  const { lang } = useLanguage();

  const [email, setEmail] = useState(initialEmail);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);

  const handleResend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setIsSending(true);
    setStatusMsg(null);
    setErrorMsg(null);

    const res = await resendVerification(email.trim());
    setIsSending(false);
    if (res.success) {
      setStatusMsg(
        res.message ||
          'Якщо ця пошта ще не підтверджена, ми надіслали лист із посиланням для активації.'
      );
    } else {
      setErrorMsg(res.error || 'Не вдалося надіслати лист.');
    }
  };

  return (
    <div className="max-w-md mx-auto py-8 sm:py-14">
      <div className="astryx-surface p-6 sm:p-8 space-y-6 text-center">
        <div className="w-12 h-12 rounded-2xl bg-[var(--color-success-bg)] border border-[var(--color-success-border)] text-[var(--color-success)] flex items-center justify-center mx-auto">
          <MailCheck className="w-6 h-6" />
        </div>

        <div className="space-y-2">
          <h1 className="text-2xl font-semibold tracking-[-0.025em] text-[var(--color-text-primary)]">
            {lang === 'uk' ? 'Перевірте електронну пошту' : 'Check your email'}
          </h1>
          <p className="text-sm text-[var(--color-text-secondary)] leading-relaxed">
            {lang === 'uk'
              ? 'Якщо ця адреса ще не підтверджена, ми надіслали лист із посиланням для активації акаунту. Перевірте «Вхідні» та «Спам».'
              : "If this address isn't verified yet, we've sent an activation link. Please check your inbox and spam folder."}
          </p>
        </div>

        {statusMsg && (
          <div className="p-3 rounded-[12px] astryx-badge-success text-xs text-left flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{statusMsg}</span>
          </div>
        )}

        {errorMsg && (
          <div className="p-3 rounded-[12px] astryx-badge-danger text-xs text-left flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleResend} className="space-y-3 text-left">
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@company.com"
            className="astryx-input w-full px-3.5 py-2.5 text-sm"
          />
          <button
            type="submit"
            disabled={isSending}
            className="astryx-btn-secondary w-full h-10 px-4 text-xs disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isSending ? 'animate-spin' : ''}`} />
            <span>
              {lang === 'uk'
                ? 'Надіслати лист повторно'
                : 'Resend verification email'}
            </span>
          </button>
        </form>

        <div className="pt-4 border-t border-[var(--color-border)]">
          <Link
            href="/auth/login"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{lang === 'uk' ? 'Повернутися до входу' : 'Back to sign in'}</span>
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={<div className="max-w-md mx-auto py-16 text-center text-xs text-[var(--color-text-secondary)]">Loading...</div>}>
      <VerifyEmailContent />
    </Suspense>
  );
}
