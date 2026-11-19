'use client';

import React, { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { motion } from 'framer-motion';
import {
  Send,
  Copy,
  Check,
  ShieldCheck,
  KeyRound,
  Flame,
  ArrowLeft,
  Lock,
  Loader2,
} from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';
import { useModals } from '@/context/ModalContext';
import { encryptNote, generateMasterKey } from '@/lib/security-and-crypto';
import { createBurnNoteAction } from '@/app/actions';

function RequestSecretContent() {
  const { lang } = useLanguage();
  const { openTermsGate } = useModals();
  const searchParams = useSearchParams();

  const promptParam = (searchParams.get('label') || '').trim().slice(0, 120);
  const senderParam = (searchParams.get('from') || '').trim().slice(0, 60);
  const isFulfillMode = Boolean(promptParam || senderParam || searchParams.get('mode') === 'reply');

  // Creator mode (generating a request link)
  const [reqFrom, setReqFrom] = useState('');
  const [reqLabel, setReqLabel] = useState('');
  const [copiedRequestUrl, setCopiedRequestUrl] = useState(false);

  // Fulfill mode (recipient encrypting a secret back to requester)
  const [secretText, setSecretText] = useState('');
  const [isEncrypting, setIsEncrypting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [generatedReplyUrl, setGeneratedReplyUrl] = useState<string | null>(null);
  const [copiedReply, setCopiedReply] = useState(false);

  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://burnnote-vault.vercel.app';

  const buildRequestUrl = () => {
    const params = new URLSearchParams();
    params.set('mode', 'reply');
    if (reqFrom.trim()) params.set('from', reqFrom.trim().slice(0, 60));
    if (reqLabel.trim()) params.set('label', reqLabel.trim().slice(0, 120));
    return `${origin}/request?${params.toString()}`;
  };

  const handleCopyRequestUrl = async () => {
    const url = buildRequestUrl();
    try {
      await navigator.clipboard.writeText(url);
      setCopiedRequestUrl(true);
      setTimeout(() => setCopiedRequestUrl(false), 2000);
    } catch {}
  };

  const handleEncryptReply = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!secretText.trim()) {
      setError(lang === 'uk' ? 'Введіть секретні дані для шифрування.' : 'Enter the secret to encrypt.');
      return;
    }

    setIsEncrypting(true);
    try {
      const masterKey = await generateMasterKey();
      const payload = {
        text: secretText,
        isCodeSnippet: false,
        timestamp: new Date().toISOString(),
        burnAfterReadTimer: 300,
        fileMeta: null,
      };
      const { ciphertext } = await encryptNote(JSON.stringify(payload), masterKey);
      const res = await createBurnNoteAction({
        ciphertext,
        maxViews: 1,
        expiresInHours: 24,
      });

      if (!res.success || !res.noteId) {
        if ((res as any).termsRequired) {
          openTermsGate();
        }
        throw new Error(res.error || 'Failed to create encrypted reply.');
      }

      const replyUrl = `${origin}/n/${res.noteId}#key=${encodeURIComponent(masterKey)}`;
      setGeneratedReplyUrl(replyUrl);
      setSecretText('');
    } catch (err: any) {
      setError(err?.message || 'Error encrypting secret.');
    } finally {
      setIsEncrypting(false);
    }
  };

  const handleCopyReply = async () => {
    if (!generatedReplyUrl) return;
    try {
      await navigator.clipboard.writeText(generatedReplyUrl);
      setCopiedReply(true);
      setTimeout(() => setCopiedReply(false), 2000);
    } catch {}
  };

  if (isFulfillMode) {
    return (
      <div className="max-w-xl mx-auto py-4 sm:py-8 space-y-6">
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="astryx-surface p-6 sm:p-8 space-y-6"
        >
          <div className="space-y-2">
            <div className="inline-flex items-center gap-1.5 astryx-badge-success px-2.5 py-0.5 rounded-full text-xs font-medium">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>{lang === 'uk' ? 'Захищений запит секрету' : 'Secure Secret Request'}</span>
            </div>

            <h1 className="text-xl sm:text-2xl font-semibold tracking-[-0.02em] text-[var(--color-text-primary)]">
              {senderParam
                ? lang === 'uk'
                  ? `${senderParam} просить безпечно передати дані`
                  : `${senderParam} requested a secure secret`
                : lang === 'uk'
                ? 'Безпечна одноразова передача даних'
                : 'Share a one-time encrypted secret'}
            </h1>

            {promptParam && (
              <div className="astryx-panel p-3.5 text-sm text-[var(--color-text-primary)] font-medium">
                {lang === 'uk' ? 'Що потрібно передати: ' : 'Requested item: '}
                <span className="text-[var(--color-brand-text)]">{promptParam}</span>
              </div>
            )}

            <p className="text-xs text-[var(--color-text-secondary)] leading-relaxed">
              {lang === 'uk'
                ? 'Ваші дані зашифруються прямо на вашому пристрої та згорять одразу після одного прочитання.'
                : 'Your data will be encrypted directly on your device and permanently destroyed after one view.'}
            </p>
          </div>

          {!generatedReplyUrl ? (
            <form onSubmit={handleEncryptReply} className="space-y-4">
              {error && (
                <div className="p-3 rounded-[12px] astryx-badge-danger text-xs font-medium">
                  {error}
                </div>
              )}

              <textarea
                rows={6}
                value={secretText}
                onChange={(e) => setSecretText(e.target.value)}
                placeholder={
                  lang === 'uk'
                    ? 'Вставте пароль, ключ доступу, токен або конфіденційну інформацію...'
                    : 'Paste password, API token, or sensitive credentials...'
                }
                className="astryx-input w-full p-4 text-sm font-mono resize-y"
                required
              />

              <button
                type="submit"
                disabled={isEncrypting}
                className="astryx-btn-primary w-full h-11 px-5 text-sm disabled:opacity-50"
              >
                {isEncrypting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{lang === 'uk' ? 'Шифрування...' : 'Encrypting...'}</span>
                  </>
                ) : (
                  <>
                    <KeyRound className="w-4 h-4" />
                    <span>
                      {lang === 'uk'
                        ? 'Зашифрувати та створити одноразове посилання'
                        : 'Encrypt & generate one-time reply link'}
                    </span>
                  </>
                )}
              </button>
            </form>
          ) : (
            <div className="space-y-4">
              <div className="p-4 rounded-[12px] astryx-badge-success text-xs space-y-1">
                <p className="font-semibold">
                  {lang === 'uk'
                    ? 'Секрет зашифровано! Надішліть це посилання у відповідь:'
                    : 'Secret encrypted! Send this one-time link back:'}
                </p>
                <p className="opacity-90">
                  {lang === 'uk'
                    ? 'Посилання спрацює лише 1 раз і самознищиться одразу після відкриття.'
                    : 'This link works only once and self-destructs immediately upon reading.'}
                </p>
              </div>

              <div className="astryx-panel p-3.5 font-mono text-xs break-all select-all text-[var(--color-text-primary)]">
                {generatedReplyUrl}
              </div>

              <button
                type="button"
                onClick={handleCopyReply}
                className={`w-full h-11 px-5 text-sm ${
                  copiedReply
                    ? 'rounded-full bg-[var(--color-success)] text-white font-semibold inline-flex items-center justify-center gap-2'
                    : 'astryx-btn-primary'
                }`}
              >
                {copiedReply ? (
                  <>
                    <Check className="w-4 h-4" />
                    <span>{lang === 'uk' ? 'Посилання скопійовано!' : 'Link copied!'}</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" />
                    <span>{lang === 'uk' ? 'Скопіювати посилання для відповіді' : 'Copy reply link'}</span>
                  </>
                )}
              </button>
            </div>
          )}
        </motion.div>
      </div>
    );
  }

  return (
    <div className="max-w-xl mx-auto py-4 sm:py-8 space-y-6">
      <Link
        href="/"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] transition-colors"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        <span>{lang === 'uk' ? 'Назад до створення нотатки' : 'Back to Create Note'}</span>
      </Link>

      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        className="astryx-surface p-6 sm:p-8 space-y-6"
      >
        <div className="space-y-2">
          <div className="inline-flex items-center gap-1.5 astryx-badge px-2.5 py-0.5 text-xs">
            <Send className="w-3.5 h-3.5" />
            <span>{lang === 'uk' ? 'Зворотна передача' : 'Secret Request'}</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-semibold tracking-[-0.02em] text-[var(--color-text-primary)]">
            {lang === 'uk' ? 'Запросити секрет у клієнта чи колеги' : 'Request a secret securely'}
          </h1>
          <p className="text-sm text-[var(--color-text-secondary)] leading-relaxed">
            {lang === 'uk'
              ? 'Створіть персональне посилання-запит. Людина відкриє його, введе пароль або ключ і отримає одноразове зашифроване посилання для вас.'
              : 'Generate a personalized request link so a client or teammate can safely encrypt and send you a password or key in one click.'}
          </p>
        </div>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[var(--color-text-primary)]">
              {lang === 'uk' ? 'Ваше ім’я або команда (опційно)' : 'Your name or team (optional)'}
            </label>
            <input
              type="text"
              maxLength={60}
              value={reqFrom}
              onChange={(e) => setReqFrom(e.target.value)}
              placeholder={lang === 'uk' ? 'Наприклад: Олександр / DevOps' : 'e.g. Alex / Support Team'}
              className="astryx-input w-full px-3.5 py-2.5 text-sm"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[var(--color-text-primary)]">
              {lang === 'uk' ? 'Що саме потрібно передати?' : 'What secret are you requesting?'}
            </label>
            <input
              type="text"
              maxLength={120}
              value={reqLabel}
              onChange={(e) => setReqLabel(e.target.value)}
              placeholder={
                lang === 'uk'
                  ? 'Наприклад: Доступи до сервера / API ключ'
                  : 'e.g. Staging DB password or API key'
              }
              className="astryx-input w-full px-3.5 py-2.5 text-sm"
            />
          </div>

          <div className="astryx-panel p-3.5 space-y-1.5">
            <span className="text-[11px] font-medium text-[var(--color-text-tertiary)] flex items-center gap-1.5">
              <Lock className="w-3 h-3" />
              <span>{lang === 'uk' ? 'Готове посилання-запит:' : 'Shareable request link:'}</span>
            </span>
            <p className="font-mono text-xs text-[var(--color-text-primary)] break-all select-all">
              {buildRequestUrl()}
            </p>
          </div>

          <button
            type="button"
            onClick={handleCopyRequestUrl}
            className={`w-full h-11 px-5 text-sm ${
              copiedRequestUrl
                ? 'rounded-full bg-[var(--color-success)] text-white font-semibold inline-flex items-center justify-center gap-2'
                : 'astryx-btn-primary'
            }`}
          >
            {copiedRequestUrl ? (
              <>
                <Check className="w-4 h-4" />
                <span>{lang === 'uk' ? 'Посилання-запит скопійовано!' : 'Request link copied!'}</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4" />
                <span>{lang === 'uk' ? 'Скопіювати посилання-запит' : 'Copy request link'}</span>
              </>
            )}
          </button>
        </div>

        <div className="pt-3 border-t border-[var(--color-border)] flex items-center gap-2 text-xs text-[var(--color-text-tertiary)]">
          <Flame className="w-3.5 h-3.5 text-[var(--color-error)] shrink-0" />
          <span>
            {lang === 'uk'
              ? 'Надіслані вам дані автоматично самознищаться після 1 перегляду.'
              : 'Secrets sent back to you automatically self-destruct after 1 view.'}
          </span>
        </div>
      </motion.div>
    </div>
  );
}

export default function RequestSecretPage() {
  return (
    <Suspense
      fallback={
        <div className="max-w-xl mx-auto py-16 flex items-center justify-center gap-2 text-xs text-[var(--color-text-secondary)]">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Loading...</span>
        </div>
      }
    >
      <RequestSecretContent />
    </Suspense>
  );
}
