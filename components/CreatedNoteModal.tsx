'use client';

import React, { useState, useEffect, useRef } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Copy,
  Check,
  QrCode,
  ShieldCheck,
  KeyRound,
  ExternalLink,
  Download,
  PlusCircle,
  AlertTriangle,
  Lock,
  Eye,
  EyeOff,
  Trash2,
  ShieldAlert,
  Timer,
  Flame,
  RefreshCw,
  ChevronDown,
} from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';
import { getNoteMetadataAction, revokeOwnNoteAction } from '@/app/actions';
import { computeNoteFingerprint } from '@/lib/security-and-crypto';

export interface CreatedNotePayload {
  noteId: string;
  encryptionKey: string;
  burnToken?: string;
  maxViews: number;
  expiresInHours: number;
  hasPassword?: boolean;
  hasFile?: boolean;
  notice?: string;
}

interface CreatedNoteModalProps extends CreatedNotePayload {
  onReset: () => void;
}

export default function CreatedNoteModal({
  noteId,
  encryptionKey,
  burnToken,
  maxViews,
  expiresInHours,
  hasPassword,
  hasFile,
  notice,
  onReset,
}: CreatedNoteModalProps) {
  const { t, lang } = useLanguage();
  const [copied, setCopied] = useState(false);
  const [copiedMessage, setCopiedMessage] = useState(false);
  const [splitModeOpen, setSplitModeOpen] = useState(false);
  const [copiedSplitLink, setCopiedSplitLink] = useState(false);
  const [copiedSplitKey, setCopiedSplitKey] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const [showQR, setShowQR] = useState(false);
  const [isKeyRevealed, setIsKeyRevealed] = useState(true);
  const [fingerprint, setFingerprint] = useState<string>('');
  const [confirmRevoke, setConfirmRevoke] = useState(false);
  const [isRevoking, setIsRevoking] = useState(false);
  const [revokeError, setRevokeError] = useState<string | null>(null);
  const [wasRevokedByCreator, setWasRevokedByCreator] = useState(false);

  useEffect(() => {
    let active = true;
    computeNoteFingerprint(noteId, encryptionKey).then((fp) => {
      if (active && fp) setFingerprint(fp);
    });
    return () => {
      active = false;
    };
  }, [noteId, encryptionKey]);

  const handleEmergencyRevoke = async () => {
    if (!burnToken || isRevoking || liveStatus === 'BURNED') return;
    if (!confirmRevoke) {
      setConfirmRevoke(true);
      setTimeout(() => setConfirmRevoke(false), 5000);
      return;
    }
    setIsRevoking(true);
    setRevokeError(null);
    try {
      const res = await revokeOwnNoteAction(noteId, burnToken);
      if (res.success) {
        setLiveStatus('BURNED');
        setViewsRemaining(0);
        setWasRevokedByCreator(!res.alreadyBurned);
        setConfirmRevoke(false);
        setBurnedAtTime(
          new Date().toLocaleTimeString(lang === 'uk' ? 'uk-UA' : 'en-US', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          })
        );
        try {
          sessionStorage.removeItem('burnnote_created_payload');
        } catch {}
      } else {
        setRevokeError(res.error || 'Не вдалося відкликати нотатку.');
      }
    } catch {
      setRevokeError('Помилка відкликання нотатки.');
    } finally {
      setIsRevoking(false);
    }
  };

  // Auto-clear clipboard in 30s state
  const [autoClearEnabled, setAutoClearEnabled] = useState(true);
  const [clipboardCountdown, setClipboardCountdown] = useState<number | null>(null);
  const [clipboardCleared, setClipboardCleared] = useState(false);
  const countdownIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Live Burn Receipt state (polls read/burned status without touching content or key)
  const [liveStatus, setLiveStatus] = useState<'ACTIVE' | 'BURNED'>('ACTIVE');
  const [viewsRemaining, setViewsRemaining] = useState<number>(maxViews);
  const [burnedAtTime, setBurnedAtTime] = useState<string | null>(null);
  const [isCheckingStatus, setIsCheckingStatus] = useState(false);

  const checkLiveReceiptStatus = async () => {
    if (liveStatus === 'BURNED') return;
    setIsCheckingStatus(true);
    try {
      const meta = await getNoteMetadataAction(noteId);
      if (!meta.exists) {
        setLiveStatus('BURNED');
        setViewsRemaining(0);
        setBurnedAtTime(
          new Date().toLocaleTimeString(lang === 'uk' ? 'uk-UA' : 'en-US', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          })
        );
      } else if ('viewsRemaining' in meta && typeof meta.viewsRemaining === 'number') {
        setViewsRemaining(meta.viewsRemaining);
      }
    } catch {
    } finally {
      setIsCheckingStatus(false);
    }
  };

  // Bounded polling (every 15 seconds, max 20 checks = 5 minutes) while tab is visible and note is active.
  // Prevents open background tabs from invoking serverless actions indefinitely.
  useEffect(() => {
    if (liveStatus === 'BURNED') return;
    let pollCount = 0;
    const MAX_AUTO_POLLS = 20;
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && !document.hidden) {
        pollCount += 1;
        checkLiveReceiptStatus();
        if (pollCount >= MAX_AUTO_POLLS) {
          clearInterval(interval);
        }
      }
    }, 15000);
    return () => clearInterval(interval);
  }, [noteId, liveStatus]);

  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://burnnote-vault.vercel.app';
  const publicUrlPart = `${origin}/n/${noteId}`;
  const secretFragment = `#key=${encodeURIComponent(encryptionKey)}`;
  const fullNoteUrl = `${publicUrlPart}${secretFragment}`;

  // Keyboard shortcut: Esc to reset / create new note + auto-mask #key link on blur/visibility/PrintScreen/Ctrl+P/S
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onReset();
        return;
      }
      const lower = (e.key || '').toLowerCase();
      if (
        e.key === 'PrintScreen' ||
        (e.metaKey && e.shiftKey) ||
        ((e.ctrlKey || e.metaKey) && (lower === 'p' || lower === 's'))
      ) {
        if ((e.ctrlKey || e.metaKey) && (lower === 'p' || lower === 's')) {
          e.preventDefault();
        }
        setIsKeyRevealed(false);
        try {
          window.getSelection()?.removeAllRanges();
        } catch {}
      }
    };
    const handleBlurOrHide = () => {
      setIsKeyRevealed(false);
      try {
        window.getSelection()?.removeAllRanges();
      } catch {}
    };
    const handleVis = () => {
      if (document.hidden) handleBlurOrHide();
    };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('blur', handleBlurOrHide);
    window.addEventListener('beforeprint', handleBlurOrHide);
    document.addEventListener('visibilitychange', handleVis);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('blur', handleBlurOrHide);
      window.removeEventListener('beforeprint', handleBlurOrHide);
      document.removeEventListener('visibilitychange', handleVis);
    };
  }, [onReset]);

  // Cleanup clipboard countdown on unmount & wipe clipboard if a secret link/key is still counting down
  useEffect(() => {
    return () => {
      if (countdownIntervalRef.current) {
        clearInterval(countdownIntervalRef.current);
        countdownIntervalRef.current = null;
        try {
          navigator.clipboard?.writeText('').catch(() => {});
        } catch {}
      }
    };
  }, []);

  const startClipboardAutoClear = () => {
    if (countdownIntervalRef.current) {
      clearInterval(countdownIntervalRef.current);
      countdownIntervalRef.current = null;
    }
    if (autoClearEnabled) {
      setClipboardCountdown(30);
      countdownIntervalRef.current = setInterval(() => {
        setClipboardCountdown((prev) => {
          if (prev === null || prev <= 1) {
            if (countdownIntervalRef.current) {
              clearInterval(countdownIntervalRef.current);
              countdownIntervalRef.current = null;
            }
            navigator.clipboard?.writeText('').catch(() => {});
            try {
              window.getSelection()?.removeAllRanges();
            } catch {}
            setClipboardCleared(true);
            setTimeout(() => setClipboardCleared(false), 3500);
            return null;
          }
          return prev - 1;
        });
      }, 1000);
    }
  };

  const clearClipboardNow = async () => {
    if (countdownIntervalRef.current) {
      clearInterval(countdownIntervalRef.current);
      countdownIntervalRef.current = null;
    }
    try {
      await navigator.clipboard.writeText('');
    } catch {}
    setClipboardCountdown(null);
    setClipboardCleared(true);
    setTimeout(() => setClipboardCleared(false), 3500);
  };

  const handleCopy = async () => {
    setClipboardCleared(false);
    try {
      await navigator.clipboard.writeText(fullNoteUrl);
    } catch {
      const input = document.createElement('input');
      input.value = fullNoteUrl;
      document.body.appendChild(input);
      input.select();
      document.execCommand('copy');
      document.body.removeChild(input);
    }

    setCopied(true);
    setTimeout(() => setCopied(false), 2000);

    // Trigger 30s auto-clear clipboard countdown if enabled
    startClipboardAutoClear();
  };

  const handleCopySafeMessage = async () => {
    setClipboardCleared(false);
    const viewsHint =
      maxViews === 1
        ? lang === 'uk'
          ? '1 перегляд, після чого знищується назавжди'
          : lang === 'pl'
          ? '1 odczyt, potem znika na zawsze'
          : lang === 'de'
          ? '1 Aufruf, danach dauerhaft gelöscht'
          : '1 view, then permanently deleted'
        : lang === 'uk'
        ? `до ${maxViews} переглядів, після чого знищується`
        : `${maxViews} views max, then permanently deleted`;
    const fpLine = fingerprint
      ? lang === 'uk'
        ? `\nКод цілісності посилання: ${fingerprint}`
        : lang === 'pl'
        ? `\nKod weryfikacji linku: ${fingerprint}`
        : lang === 'de'
        ? `\nLink-Prüfcode: ${fingerprint}`
        : `\nLink verification ID: ${fingerprint}`
      : '';
    const message =
      lang === 'uk'
        ? `Надсилаю зашифровану одноразову нотатку через BurnNote (AES-256-GCM Zero-Knowledge — ${viewsHint}):\n${fullNoteUrl}${fpLine}`
        : lang === 'pl'
        ? `Przesyłam zaszyfrowaną jednorazową notatkę przez BurnNote (AES-256-GCM Zero-Knowledge — ${viewsHint}):\n${fullNoteUrl}${fpLine}`
        : lang === 'de'
        ? `Ich sende eine verschlüsselte Einmal-Notiz über BurnNote (AES-256-GCM Zero-Knowledge — ${viewsHint}):\n${fullNoteUrl}${fpLine}`
        : `Sharing a one-time Zero-Knowledge encrypted note via BurnNote (AES-256-GCM — ${viewsHint}):\n${fullNoteUrl}${fpLine}`;

    try {
      await navigator.clipboard.writeText(message);
      setCopiedMessage(true);
      setTimeout(() => setCopiedMessage(false), 2200);
      startClipboardAutoClear();
    } catch {}
  };

  const handleDownloadQR = () => {
    const svg = document.getElementById('note-qr-code');
    if (!svg) return;
    const svgData = new XMLSerializer().serializeToString(svg);
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const img = new Image();
    img.onload = () => {
      canvas.width = 300;
      canvas.height = 300;
      ctx?.drawImage(img, 0, 0);
      const pngFile = canvas.toDataURL('image/png');
      const downloadLink = document.createElement('a');
      downloadLink.download = `burnnote-${noteId.slice(0, 8)}-qr.png`;
      downloadLink.href = pngFile;
      downloadLink.click();
    };
    img.src = 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(svgData)));
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, ease: 'easeOut' }}
      className="astryx-surface p-4 sm:p-8 max-w-2xl mx-auto space-y-5 sm:space-y-6"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--color-border)] pb-5">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full astryx-badge-success text-xs font-medium">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>{t.modal.zeroKnowledgeDispatched}</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-semibold tracking-[-0.02em] text-[var(--color-text-primary)]">
            {t.modal.readyToShareTitle}
          </h2>
        </div>

        <button
          onClick={onReset}
          className="astryx-btn-secondary h-9 px-3.5 text-xs shrink-0"
        >
          <PlusCircle className="w-3.5 h-3.5" />
          <span>{t.modal.newNoteBtn}</span>
          <kbd className="hidden sm:inline-block px-1.5 py-0.2 text-[10px] font-mono rounded-full bg-[var(--color-background-muted)] text-[var(--color-text-secondary)]">
            Esc
          </kbd>
        </button>
      </div>

      {/* Optional Notice */}
      {notice && (
        <div className="p-3.5 rounded-[12px] astryx-badge-warning text-xs flex items-center gap-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Primary Hero: Secret Link + Prominent Copy CTA */}
      <div className="space-y-3.5">
        <div className="astryx-panel p-4 space-y-3">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="text-[var(--color-success-text)] font-medium flex items-center gap-1.5">
              <Lock className="w-3 h-3" />
              {lang === 'uk'
                ? 'Одноразове секретне посилання'
                : lang === 'pl'
                ? 'Jednorazowy tajny link'
                : lang === 'de'
                ? 'Einmaliger geheimer Link'
                : 'One-time secret link'}
            </span>
            <button
              type="button"
              onClick={() => setIsKeyRevealed((prev) => !prev)}
              className="astryx-btn-secondary h-7 px-3 text-[11px]"
            >
              {isKeyRevealed ? (
                <>
                  <EyeOff className="w-3 h-3" />
                  <span>
                    {lang === 'uk'
                      ? 'Сховати посилання'
                      : lang === 'pl'
                      ? 'Ukryj link'
                      : lang === 'de'
                      ? 'Link verbergen'
                      : 'Hide link'}
                  </span>
                </>
              ) : (
                <>
                  <Eye className="w-3 h-3" />
                  <span>
                    {lang === 'uk'
                      ? 'Показати повне посилання'
                      : lang === 'pl'
                      ? 'Pokaż pełny link'
                      : lang === 'de'
                      ? 'Link anzeigen'
                      : 'Reveal full link'}
                  </span>
                </>
              )}
            </button>
          </div>

          <div className="relative overflow-hidden rounded-[10px] bg-[var(--color-background-surface)] border border-[var(--color-border-emphasized)] px-3.5 py-3 font-mono text-xs sm:text-sm no-print-secret">
            <AnimatePresence mode="wait">
              {isKeyRevealed ? (
                <motion.div
                  key="revealed"
                  initial={{ opacity: 0, filter: 'blur(6px)', y: 3 }}
                  animate={{ opacity: 1, filter: 'blur(0px)', y: 0 }}
                  exit={{ opacity: 0, filter: 'blur(6px)', y: -3 }}
                  transition={{ duration: 0.2 }}
                  className="text-[var(--color-text-primary)] break-all select-all"
                >
                  {fullNoteUrl}
                </motion.div>
              ) : (
                <motion.div
                  key="masked"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.16 }}
                  onClick={() => setIsKeyRevealed(true)}
                  className="flex items-center justify-between gap-2 cursor-pointer"
                >
                  <span className="text-[var(--color-text-secondary)] tracking-wider select-none truncate">
                    {publicUrlPart}••••••••••••••••••••••••••••
                  </span>
                  <span className="text-[10px] text-[var(--color-success-text)] shrink-0">
                    {lang === 'uk'
                      ? 'Захищено'
                      : lang === 'pl'
                      ? 'Chronione'
                      : lang === 'de'
                      ? 'Geschützt'
                      : 'Protected'}
                  </span>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>

        {/* Hero Copy CTA + Recipient-Friendly Message Copy */}
        <div className="space-y-2">
          <button
            type="button"
            onClick={handleCopy}
            className={`w-full h-12 px-5 text-sm ${
              copied
                ? 'rounded-full bg-[var(--color-success)] text-white font-semibold inline-flex items-center justify-center gap-2 transition-colors'
                : 'astryx-btn-primary'
            }`}
          >
            {copied ? (
              <>
                <Check className="w-4 h-4 stroke-[2.5]" />
                <span>{t.modal.copiedBtn}</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4" />
                <span>{t.modal.copyLinkBtn}</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleCopySafeMessage}
            className={`w-full h-9 px-4 text-xs ${
              copiedMessage ? 'astryx-badge-success font-semibold inline-flex items-center justify-center gap-1.5' : 'astryx-btn-secondary'
            }`}
          >
            {copiedMessage ? (
              <>
                <Check className="w-3.5 h-3.5" />
                <span>
                  {lang === 'uk'
                    ? 'Повідомлення з кодом перевірки скопійовано!'
                    : lang === 'pl'
                    ? 'Wiadomość z kodem weryfikacji skopiowana!'
                    : lang === 'de'
                    ? 'Nachricht mit Prüfcode kopiert!'
                    : 'Message with verification ID copied!'}
                </span>
              </>
            ) : (
              <>
                <ShieldCheck className="w-3.5 h-3.5 text-[var(--color-success)]" />
                <span>
                  {lang === 'uk'
                    ? 'Скопіювати з поясненням і кодом перевірки для отримувача'
                    : lang === 'pl'
                    ? 'Kopiuj z wyjaśnieniem i kodem weryfikacji dla odbiorcy'
                    : lang === 'de'
                    ? 'Mit Hinweis & Prüfcode für den Empfänger kopieren'
                    : 'Copy with trust note & verification ID for recipient'}
                </span>
              </>
            )}
          </button>
        </div>

        {/* Two-Channel Split-Key Delivery Mode (Zero-Knowledge 2FA Split Link + Key) */}
        <div className="astryx-panel p-3.5 space-y-3 text-xs">
          <button
            type="button"
            onClick={() => setSplitModeOpen((v) => !v)}
            className="w-full flex items-center justify-between gap-2 text-left font-medium text-[var(--color-text-primary)]"
          >
            <span className="inline-flex items-center gap-2">
              <KeyRound className="w-3.5 h-3.5 text-[var(--color-brand)] shrink-0" />
              <span>
                {lang === 'uk'
                  ? 'Двоканальний захист: розділити посилання і ключ (Split-Key 2FA)'
                  : lang === 'pl'
                  ? 'Tryb dwukanałowy: rozdziel link i klucz (Split-Key)'
                  : lang === 'de'
                  ? 'Zwei-Kanal-Schutz: Link und Schlüssel trennen (Split-Key)'
                  : 'Two-Channel Split-Key Mode (send link & key separately)'}
              </span>
            </span>
            <ChevronDown
              className={`w-4 h-4 text-[var(--color-text-tertiary)] transition-transform ${
                splitModeOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {splitModeOpen && (
            <div className="space-y-2.5 pt-2 border-t border-[var(--color-border)]">
              <p className="text-[11px] text-[var(--color-text-secondary)] leading-relaxed">
                {lang === 'uk'
                  ? 'Надішліть посилання без ключа в один месенджер (напр. Telegram/Email), а сам 256-бітний ключ — іншим каналом (SMS/Signal). Навіть при зломі чату відкрити нотатку без другої половини неможливо.'
                  : 'Send the keyless URL over one channel (Telegram/Slack/Email) and the 256-bit key over a second channel (SMS/Signal). Even if chat history is compromised, the link contains 0% of the decryption key.'}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(publicUrlPart);
                      setCopiedSplitLink(true);
                      setTimeout(() => setCopiedSplitLink(false), 2000);
                    } catch {}
                  }}
                  className={`h-9 px-3 rounded-full text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors ${
                    copiedSplitLink ? 'astryx-badge-success' : 'astryx-btn-secondary'
                  }`}
                >
                  {copiedSplitLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>
                    {copiedSplitLink
                      ? lang === 'uk'
                        ? 'Посилання скопійовано!'
                        : 'Keyless link copied!'
                      : lang === 'uk'
                      ? '1. Посилання без ключа'
                      : '1. Copy keyless link'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(encryptionKey);
                      setClipboardCleared(false);
                      setCopiedSplitKey(true);
                      setTimeout(() => setCopiedSplitKey(false), 2000);
                      startClipboardAutoClear();
                    } catch {}
                  }}
                  className={`h-9 px-3 rounded-full text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors ${
                    copiedSplitKey ? 'astryx-badge-success' : 'astryx-btn-secondary'
                  }`}
                >
                  {copiedSplitKey ? <Check className="w-3.5 h-3.5" /> : <KeyRound className="w-3.5 h-3.5" />}
                  <span>
                    {copiedSplitKey
                      ? lang === 'uk'
                        ? 'Ключ скопійовано!'
                        : '256-bit key copied!'
                      : lang === 'uk'
                      ? '2. Окремий 256-бітний ключ'
                      : '2. Copy 256-bit key only'}
                  </span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Quiet Auto-Clear Toggle + Live Status Row */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-xs">
          <label className="inline-flex items-center gap-2 text-[var(--color-text-secondary)] cursor-pointer select-none hover:text-[var(--color-text-primary)] transition-colors">
            <input
              type="checkbox"
              checked={autoClearEnabled}
              onChange={(e) => setAutoClearEnabled(e.target.checked)}
              className="w-3.5 h-3.5 rounded accent-[var(--color-accent)]"
            />
            <Timer className="w-3.5 h-3.5" />
            <span>
              {lang === 'uk'
                ? 'Очистити буфер через 30с'
                : lang === 'pl'
                ? 'Wyczyść schowek za 30s'
                : lang === 'de'
                ? 'Zwischenablage in 30s leeren'
                : 'Auto-clear clipboard in 30s'}
            </span>
          </label>

          <div className="inline-flex items-center gap-2">
            {liveStatus === 'BURNED' ? (
              <span className="inline-flex items-center gap-1.5 text-[var(--color-error-text)] font-medium">
                <Flame className="w-3.5 h-3.5" />
                {wasRevokedByCreator
                  ? lang === 'uk'
                    ? `Відкликано автором${burnedAtTime ? ` о ${burnedAtTime}` : ''}`
                    : `Revoked & burned${burnedAtTime ? ` at ${burnedAtTime}` : ''}`
                  : lang === 'uk'
                  ? `Прочитано та знищено${burnedAtTime ? ` о ${burnedAtTime}` : ''}`
                  : lang === 'pl'
                  ? `Odczytano i usunięto${burnedAtTime ? ` o ${burnedAtTime}` : ''}`
                  : lang === 'de'
                  ? `Gelesen & gelöscht${burnedAtTime ? ` um ${burnedAtTime}` : ''}`
                  : `Read & deleted${burnedAtTime ? ` at ${burnedAtTime}` : ''}`}
              </span>
            ) : (
              <button
                type="button"
                disabled={isCheckingStatus}
                onClick={checkLiveReceiptStatus}
                className="inline-flex items-center gap-1.5 text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] transition-colors disabled:opacity-50"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--color-success)] animate-pulse" />
                <span>
                  {lang === 'uk'
                    ? 'Очікує прочитання'
                    : lang === 'pl'
                    ? 'Oczekuje na odczyt'
                    : lang === 'de'
                    ? 'Wartet auf Aufruf'
                    : 'Waiting to be opened'}
                </span>
                <RefreshCw className={`w-3 h-3 ${isCheckingStatus ? 'animate-spin' : ''}`} />
              </button>
            )}
          </div>
        </div>

        {/* Out-of-Band Verification Fingerprint + Emergency Sender Revoke ("Burn Before Read") */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-1 text-xs">
          {fingerprint && (
            <div
              title={
                lang === 'uk'
                  ? 'Локальний SHA-256 відбиток посилання для звірки з отримувачем (не передається на сервер)'
                  : 'Local SHA-256 link fingerprint for out-of-band verification (never sent to server)'
              }
              className="inline-flex items-center justify-center sm:justify-start gap-1.5 px-3 py-1.5 sm:py-1 rounded-full astryx-badge font-mono text-[11px]"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-[var(--color-success)] shrink-0" />
              <span className="text-[var(--color-text-tertiary)]">
                {lang === 'uk' ? 'Код перевірки:' : 'Verify ID:'}
              </span>
              <strong className="text-[var(--color-text-primary)] tracking-wider">{fingerprint}</strong>
            </div>
          )}

          {burnToken && liveStatus === 'ACTIVE' && (
            <button
              type="button"
              disabled={isRevoking}
              onClick={handleEmergencyRevoke}
              className={`w-full sm:w-auto sm:ml-auto inline-flex items-center justify-center gap-1.5 h-10 sm:h-8 px-3.5 rounded-full text-xs font-medium transition-colors disabled:opacity-50 ${
                confirmRevoke
                  ? 'astryx-btn-danger'
                  : 'border border-[var(--color-error-border)] text-[var(--color-error-text)] hover:bg-[var(--color-error-bg)]'
              }`}
            >
              <Flame className="w-3.5 h-3.5" />
              <span>
                {isRevoking
                  ? lang === 'uk'
                    ? 'Знищення...'
                    : 'Burning...'
                  : confirmRevoke
                  ? lang === 'uk'
                    ? 'Підтвердити знищення!'
                    : 'Confirm instant burn!'
                  : lang === 'uk'
                  ? 'Спалити до прочитання'
                  : 'Revoke & burn now'}
              </span>
            </button>
          )}
        </div>

        {revokeError && (
          <div className="p-2.5 rounded-[10px] astryx-badge-danger text-xs">
            {revokeError}
          </div>
        )}

        {/* Live Auto-Clear Clipboard Countdown Bar */}
        <AnimatePresence>
          {clipboardCountdown !== null && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="overflow-hidden"
            >
              <div className="p-3.5 rounded-[12px] astryx-badge-brand space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 font-medium">
                    <Timer className="w-3.5 h-3.5" />
                    {lang === 'uk'
                      ? 'Очищення буфера обміну через'
                      : lang === 'pl'
                      ? 'Czyszczenie schowka za'
                      : lang === 'de'
                      ? 'Zwischenablage wird geleert in'
                      : 'Clearing clipboard in'}{' '}
                    <strong className="font-mono">{clipboardCountdown}s</strong>
                  </span>
                  <button
                    type="button"
                    onClick={clearClipboardNow}
                    className="inline-flex items-center gap-1 text-[var(--color-error-text)] hover:underline font-semibold"
                  >
                    <Trash2 className="w-3 h-3" />
                    {lang === 'uk'
                      ? 'Очистити зараз'
                      : lang === 'pl'
                      ? 'Wyczyść teraz'
                      : lang === 'de'
                      ? 'Jetzt leeren'
                      : 'Clear now'}
                  </button>
                </div>
                <div className="w-full h-1 bg-[var(--color-background-surface)] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[var(--color-brand)] transition-all duration-1000 ease-linear"
                    style={{ width: `${(clipboardCountdown / 30) * 100}%` }}
                  />
                </div>
              </div>
            </motion.div>
          )}

          {clipboardCleared && (
            <motion.div
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="p-3 rounded-[12px] astryx-badge-success text-xs font-medium flex items-center gap-2"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>
                {lang === 'uk'
                  ? 'Буфер обміну очищено.'
                  : lang === 'pl'
                  ? 'Schowek został wyczyszczony.'
                  : lang === 'de'
                  ? 'Zwischenablage geleert.'
                  : 'Clipboard cleared.'}
              </span>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Collapsible Secondary Section: Details, QR & Limits */}
      <div className="border-t border-[var(--color-border)] pt-4 space-y-4">
        <button
          type="button"
          onClick={() => setShowDetails((prev) => !prev)}
          aria-expanded={showDetails}
          className="w-full flex items-center justify-between text-xs font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] transition-colors"
        >
          <span className="inline-flex items-center gap-2">
            <QrCode className="w-3.5 h-3.5" />
            <span>
              {lang === 'uk'
                ? 'Деталі, QR-код та параметри'
                : lang === 'pl'
                ? 'Szczegóły, kod QR i limity'
                : lang === 'de'
                ? 'Details, QR-Code & Einstellungen'
                : 'Details, QR code & limits'}
            </span>
          </span>
          <ChevronDown
            className={`w-4 h-4 transition-transform duration-150 ${showDetails ? 'rotate-180' : ''}`}
          />
        </button>

        <AnimatePresence>
          {showDetails && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="overflow-hidden space-y-4"
            >
              {/* Metadata Summary Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="astryx-panel p-3 text-center">
                  <span className="block text-[11px] text-[var(--color-text-tertiary)]">
                    {t.modal.limitBadge}
                  </span>
                  <span className="text-xs font-semibold text-[var(--color-error-text)]">
                    {maxViews === 1 ? t.modal.oneViewBurn : `${maxViews} ${t.modal.viewsSuffix}`}
                  </span>
                </div>

                <div className="astryx-panel p-3 text-center">
                  <span className="block text-[11px] text-[var(--color-text-tertiary)]">
                    {t.modal.ttlBadge}
                  </span>
                  <span className="text-xs font-semibold text-[var(--color-text-primary)] font-mono">
                    {expiresInHours < 1
                      ? `${Math.round(expiresInHours * 60)} ${t.modal.minSuffix}`
                      : `${expiresInHours} ${t.modal.hoursShortSuffix}`}
                  </span>
                </div>

                <div className="astryx-panel p-3 text-center">
                  <span className="block text-[11px] text-[var(--color-text-tertiary)]">
                    {t.modal.passwordBadge}
                  </span>
                  <span
                    className={`text-xs font-semibold ${
                      hasPassword ? 'text-[var(--color-success-text)]' : 'text-[var(--color-text-tertiary)]'
                    }`}
                  >
                    {hasPassword ? t.modal.passwordSet : t.modal.noneStatus}
                  </span>
                </div>

                <div className="astryx-panel p-3 text-center">
                  <span className="block text-[11px] text-[var(--color-text-tertiary)]">
                    {t.modal.fileBadge}
                  </span>
                  <span
                    className={`text-xs font-semibold ${
                      hasFile ? 'text-[var(--color-brand-text)]' : 'text-[var(--color-text-tertiary)]'
                    }`}
                  >
                    {hasFile ? t.modal.aes256File : t.modal.noneStatus}
                  </span>
                </div>
              </div>

              {/* Action Buttons: QR Code & Open Preview */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
                <button
                  type="button"
                  onClick={() => setShowQR(!showQR)}
                  className="astryx-btn-secondary w-full sm:w-auto justify-center h-10 sm:h-9 px-4 text-xs"
                >
                  <QrCode className="w-3.5 h-3.5" />
                  <span>{showQR ? t.modal.hideQrBtn : t.modal.showQrBtn}</span>
                </button>

                <a
                  href={fullNoteUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="astryx-btn-secondary sm:border-0 sm:bg-transparent w-full sm:w-auto justify-center h-10 sm:h-auto inline-flex items-center gap-1.5 text-xs font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] transition-colors"
                >
                  <span>{t.modal.openInNewTab}</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>

              {/* QR Code Drawer */}
              <AnimatePresence>
                {showQR && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    className="overflow-hidden"
                  >
                    <div className="astryx-panel p-5 flex flex-col sm:flex-row items-center gap-6 justify-center">
                      <div className="p-3 bg-white rounded-[12px] border border-[var(--color-border)] shadow-sm">
                        <QRCodeSVG
                          id="note-qr-code"
                          value={fullNoteUrl}
                          size={148}
                          level="M"
                          includeMargin={false}
                        />
                      </div>

                      <div className="space-y-2 text-center sm:text-left">
                        <h4 className="text-sm font-semibold text-[var(--color-text-primary)]">
                          {t.modal.scanCameraTitle}
                        </h4>
                        <p className="text-xs text-[var(--color-text-secondary)] max-w-xs leading-relaxed">
                          {t.modal.scanCameraDesc}
                        </p>
                        <button
                          onClick={handleDownloadQR}
                          className="astryx-btn-secondary h-8 px-3.5 text-xs mt-1"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>{t.modal.downloadQrBtn}</span>
                        </button>
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Zero-Knowledge Lock Notice */}
              <div className="astryx-panel p-3.5 flex items-start gap-2.5 text-xs text-[var(--color-text-secondary)]">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-[var(--color-text-tertiary)]" />
                <p className="leading-relaxed">{t.modal.zkGuaranteeDesc}</p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.div>
  );
}
