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
} from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';
import { getNoteMetadataAction } from '@/app/actions';

export interface CreatedNotePayload {
  noteId: string;
  encryptionKey: string;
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
  maxViews,
  expiresInHours,
  hasPassword,
  hasFile,
  notice,
  onReset,
}: CreatedNoteModalProps) {
  const { t, lang } = useLanguage();
  const [copied, setCopied] = useState(false);
  const [showQR, setShowQR] = useState(false);
  const [isKeyRevealed, setIsKeyRevealed] = useState(true);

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

  // Poll every 12 seconds while tab is open and note is still active
  useEffect(() => {
    if (liveStatus === 'BURNED') return;
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && !document.hidden) {
        checkLiveReceiptStatus();
      }
    }, 12000);
    return () => clearInterval(interval);
  }, [noteId, liveStatus]);

  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://burnnote-vault.vercel.app';
  const publicUrlPart = `${origin}/n/${noteId}`;
  const secretFragment = `#key=${encodeURIComponent(encryptionKey)}`;
  const fullNoteUrl = `${publicUrlPart}${secretFragment}`;

  // Keyboard shortcut: Esc to reset / create new note
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onReset();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onReset]);

  // Cleanup clipboard countdown on unmount
  useEffect(() => {
    return () => {
      if (countdownIntervalRef.current) {
        clearInterval(countdownIntervalRef.current);
      }
    };
  }, []);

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
            setClipboardCleared(true);
            setTimeout(() => setClipboardCleared(false), 3500);
            return null;
          }
          return prev - 1;
        });
      }, 1000);
    }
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
      className="astryx-surface p-6 sm:p-8 max-w-2xl mx-auto space-y-6"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--color-border)] pb-5">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full astryx-badge-success text-xs font-medium">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>{t.modal.zeroKnowledgeDispatched}</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-semibold tracking-[-0.02em] text-[var(--color-text-primary)]">
            {t.modal.readyToShareTitle}
          </h2>
          <p className="text-xs text-[var(--color-text-secondary)] font-mono">
            {t.modal.idPrefix}{' '}
            <span className="text-[var(--color-text-primary)] font-medium select-all">{noteId}</span>
            {' · '}
            {maxViews === 1 ? t.modal.oneViewMax : `${maxViews} views max`}
          </p>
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

      {/* Live Burn Receipt Status Bar */}
      <div
        className={`p-3.5 rounded-[12px] flex flex-wrap items-center justify-between gap-2.5 text-xs ${
          liveStatus === 'BURNED' ? 'astryx-badge-danger' : 'astryx-panel'
        }`}
      >
        <div className="flex items-center gap-2.5">
          {liveStatus === 'BURNED' ? (
            <Flame className="w-4 h-4 shrink-0 text-[var(--color-error)]" />
          ) : (
            <span className="w-2 h-2 rounded-full bg-[var(--color-success)] animate-pulse shrink-0" />
          )}
          <div>
            <span className="font-semibold text-[var(--color-text-primary)]">
              {liveStatus === 'BURNED'
                ? lang === 'uk'
                  ? `Нотатку прочитано та знищено${burnedAtTime ? ` о ${burnedAtTime}` : ''}`
                  : lang === 'pl'
                  ? `Notatka odczytana i usunięta${burnedAtTime ? ` o ${burnedAtTime}` : ''}`
                  : lang === 'de'
                  ? `Notiz gelesen und gelöscht${burnedAtTime ? ` um ${burnedAtTime}` : ''}`
                  : `Note read & permanently deleted${burnedAtTime ? ` at ${burnedAtTime}` : ''}`
                : lang === 'uk'
                ? 'Статус: Очікує прочитання'
                : lang === 'pl'
                ? 'Status: Oczekuje na odczyt'
                : lang === 'de'
                ? 'Status: Wartet auf Aufruf'
                : 'Status: Waiting to be opened'}
            </span>
            {liveStatus === 'ACTIVE' && (
              <span className="text-[11px] text-[var(--color-text-secondary)] ml-2 font-mono">
                (
                {lang === 'uk'
                  ? `залишилось переглядів: ${viewsRemaining}`
                  : lang === 'pl'
                  ? `pozostało odczytów: ${viewsRemaining}`
                  : lang === 'de'
                  ? `verbleibende Aufrufe: ${viewsRemaining}`
                  : `${viewsRemaining} view(s) left`}
                )
              </span>
            )}
          </div>
        </div>

        {liveStatus === 'ACTIVE' && (
          <button
            type="button"
            disabled={isCheckingStatus}
            onClick={checkLiveReceiptStatus}
            className="astryx-btn-secondary h-7 px-3 text-[11px] disabled:opacity-50"
          >
            <RefreshCw className={`w-3 h-3 ${isCheckingStatus ? 'animate-spin' : ''}`} />
            <span>
              {lang === 'uk'
                ? 'Перевірити статус'
                : lang === 'pl'
                ? 'Sprawdź status'
                : lang === 'de'
                ? 'Status prüfen'
                : 'Check status'}
            </span>
          </button>
        )}
      </div>

      {/* Secret Link Card with Privacy Reveal */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="flex items-center gap-1.5 font-semibold text-[var(--color-text-primary)]">
            <KeyRound className="w-3.5 h-3.5 text-[var(--color-text-secondary)]" />
            {t.modal.decryptionLinkTitle}
          </span>
          <span className="text-[11px] text-[var(--color-text-secondary)]">
            {t.modal.keyNeverReachesServer}
          </span>
        </div>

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

          <div className="relative overflow-hidden rounded-[10px] bg-[var(--color-background-surface)] border border-[var(--color-border-emphasized)] px-3.5 py-2.5 font-mono text-xs sm:text-sm">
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

        {/* Copy Encrypted Link CTA + Auto-Clear Clipboard 30s */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <button
            type="button"
            onClick={handleCopy}
            className={`flex-1 h-11 px-5 text-sm ${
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

          <label className="inline-flex items-center justify-center gap-2 h-11 px-4 rounded-full bg-[var(--color-background-subtle)] border border-[var(--color-border-emphasized)] text-xs text-[var(--color-text-secondary)] cursor-pointer select-none hover:text-[var(--color-text-primary)] transition-colors">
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
                : 'Auto-clear in 30s'}
            </span>
          </label>
        </div>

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

      {/* Metadata Summary Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="astryx-panel p-3 text-center">
          <span className="block text-[11px] text-[var(--color-text-tertiary)]">
            {t.modal.limitBadge}
          </span>
          <span className="text-xs font-semibold text-[var(--color-error-text)]">
            {maxViews === 1 ? t.modal.oneViewBurn : `${maxViews} views`}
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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => setShowQR(!showQR)}
          className="astryx-btn-secondary h-9 px-4 text-xs"
        >
          <QrCode className="w-3.5 h-3.5" />
          <span>{showQR ? t.modal.hideQrBtn : t.modal.showQrBtn}</span>
        </button>

        <a
          href={fullNoteUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] transition-colors"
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
      <div className="p-4 rounded-[12px] astryx-badge-danger flex items-start gap-3">
        <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
        <div className="text-xs space-y-1">
          <p className="font-semibold">{t.modal.zkGuaranteeTitle}</p>
          <p className="leading-relaxed opacity-90">{t.modal.zkGuaranteeDesc}</p>
        </div>
      </div>
    </motion.div>
  );
}
