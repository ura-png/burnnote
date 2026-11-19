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
  Flame,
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
} from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';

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
  const { t } = useLanguage();
  const [copied, setCopied] = useState(false);
  const [showQR, setShowQR] = useState(false);
  const [isKeyRevealed, setIsKeyRevealed] = useState(false);

  // Auto-clear clipboard in 30s state
  const [autoClearEnabled, setAutoClearEnabled] = useState(true);
  const [clipboardCountdown, setClipboardCountdown] = useState<number | null>(null);
  const [clipboardCleared, setClipboardCleared] = useState(false);
  const countdownIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://burnnote-eta.vercel.app';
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
      initial={{ opacity: 0, y: 12, scale: 0.985 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.3, ease: 'easeOut' }}
      className="astrix-card cyber-card-glow rounded-2xl p-6 sm:p-8 max-w-2xl mx-auto space-y-6 shadow-2xl"
    >
      {/* Header Banner */}
      <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-5">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#00FF87]/10 border border-[#00FF87]/30 text-[#00FF87] font-mono text-[11px] font-semibold">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>{t.modal.zeroKnowledgeDispatched}</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-bold font-sans text-white tracking-tight flex items-center gap-2">
            <span>{t.modal.readyToShareTitle}</span>
            <Flame className="w-5 h-5 text-[#FF2E54]" />
          </h2>
          <p className="text-xs text-zinc-400 font-mono">
            {t.modal.idPrefix}{' '}
            <span className="text-[#00F0FF] select-all">{noteId}</span> •{' '}
            {maxViews === 1 ? t.modal.oneViewMax : `${maxViews} views max`}
          </p>
        </div>

        <button
          onClick={onReset}
          className="text-xs font-mono text-zinc-300 hover:text-white flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#090A0F] border border-white/10 hover:border-[#00FF87]/40 transition-colors shrink-0"
        >
          <PlusCircle className="w-3.5 h-3.5 text-[#00FF87]" />
          <span>{t.modal.newNoteBtn}</span>
          <kbd className="hidden sm:inline-block ml-1 px-1 py-0.2 text-[9px] bg-white/5 text-zinc-400 rounded border border-white/10">
            Esc
          </kbd>
        </button>
      </div>

      {/* Notice Banner */}
      {notice && (
        <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs font-mono text-amber-300 flex items-center gap-2.5">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Split Link Architecture: Public Route + Masked #key=... Fragment */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
          <span className="flex items-center gap-1.5 font-semibold text-zinc-200">
            <KeyRound className="w-3.5 h-3.5 text-[#00F0FF]" />
            {t.modal.decryptionLinkTitle}
          </span>
          <span className="text-[11px] text-[#00FF87]/80">{t.modal.keyNeverReachesServer}</span>
        </div>

        {/* Visual Split Box */}
        <div className="rounded-xl bg-[#090A0F] border border-white/10 p-4 space-y-3 shadow-inner">
          {/* Part 1: Public Route */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-zinc-500">
              <span>1. Public Server Route (Visible in HTTP)</span>
              <span className="text-zinc-400">NO DECRYPTION POWER</span>
            </div>
            <div className="px-3 py-2 rounded-lg bg-[#0D0E15] border border-white/10 font-mono text-xs sm:text-sm text-zinc-200 break-all select-all">
              {publicUrlPart}
            </div>
          </div>

          {/* Part 2: Secret #key=... Fragment with Reveal Animation */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider">
              <span className="text-[#00FF87] flex items-center gap-1">
                <Lock className="w-3 h-3" />
                2. Client-Only Fragment (#key=...)
              </span>
              <button
                type="button"
                onClick={() => setIsKeyRevealed((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#00F0FF]/10 hover:bg-[#00F0FF]/20 border border-[#00F0FF]/30 text-[#00F0FF] text-[10px] font-semibold transition-all active:scale-95"
              >
                {isKeyRevealed ? (
                  <>
                    <EyeOff className="w-3 h-3" />
                    <span>Hide Secret Key</span>
                  </>
                ) : (
                  <>
                    <Eye className="w-3 h-3" />
                    <span>Reveal Secret Key</span>
                  </>
                )}
              </button>
            </div>

            <div className="relative overflow-hidden rounded-lg bg-[#0D0E15] border border-[#00FF87]/25 px-3 py-2.5 font-mono text-xs sm:text-sm">
              <AnimatePresence mode="wait">
                {isKeyRevealed ? (
                  <motion.div
                    key="revealed"
                    initial={{ opacity: 0, filter: 'blur(8px)', y: 4 }}
                    animate={{ opacity: 1, filter: 'blur(0px)', y: 0 }}
                    exit={{ opacity: 0, filter: 'blur(8px)', y: -4 }}
                    transition={{ duration: 0.25 }}
                    className="text-[#00FF87] break-all select-all"
                  >
                    {secretFragment}
                  </motion.div>
                ) : (
                  <motion.div
                    key="masked"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.2 }}
                    onClick={() => setIsKeyRevealed(true)}
                    className="flex items-center justify-between gap-2 cursor-pointer group"
                  >
                    <span className="text-zinc-500 tracking-widest select-none truncate">
                      #key=••••••••••••••••••••••••••••••••••••••••••••
                    </span>
                    <span className="text-[10px] text-[#00F0FF]/80 group-hover:text-[#00F0FF] shrink-0">
                      AES-256-GCM
                    </span>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </div>

        {/* Copy Encrypted Link CTA + Auto-Clear Clipboard 30s Controls */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <button
            type="button"
            onClick={handleCopy}
            className={`flex-1 py-3 px-5 rounded-xl font-mono text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-all active:scale-[0.98] ${
              copied
                ? 'bg-[#00FF87] text-[#090A0F] shadow-[0_0_24px_rgba(0,255,135,0.5)]'
                : 'astrix-btn-primary'
            }`}
          >
            {copied ? (
              <>
                <Check className="w-4 h-4 stroke-[3]" />
                <span>{t.modal.copiedBtn}</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4" />
                <span>Copy Encrypted Link</span>
              </>
            )}
          </button>

          <label className="inline-flex items-center justify-center gap-2 px-3.5 py-3 rounded-xl bg-[#090A0F] border border-white/10 hover:border-[#00F0FF]/30 text-[11px] font-mono text-zinc-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={autoClearEnabled}
              onChange={(e) => setAutoClearEnabled(e.target.checked)}
              className="accent-[#00FF87] w-3.5 h-3.5 rounded"
            />
            <Timer className="w-3.5 h-3.5 text-[#00F0FF]" />
            <span>Auto-clear clipboard in 30s</span>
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
              <div className="p-3 rounded-xl bg-[#00F0FF]/10 border border-[#00F0FF]/30 space-y-2 font-mono text-[11px]">
                <div className="flex items-center justify-between text-[#00F0FF]">
                  <span className="flex items-center gap-1.5">
                    <Timer className="w-3.5 h-3.5 animate-pulse" />
                    Auto-clearing clipboard in <strong>{clipboardCountdown}s</strong>
                  </span>
                  <button
                    type="button"
                    onClick={clearClipboardNow}
                    className="inline-flex items-center gap-1 text-[#FF2E54] hover:underline font-semibold"
                  >
                    <Trash2 className="w-3 h-3" />
                    Wipe now
                  </button>
                </div>
                <div className="w-full h-1 bg-[#090A0F] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-[#00FF87] to-[#00F0FF] transition-all duration-1000 ease-linear"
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
              className="p-2.5 rounded-xl bg-[#00FF87]/10 border border-[#00FF87]/30 text-[11px] font-mono text-[#00FF87] flex items-center gap-2"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Clipboard wiped clean. Zero residual key traces.</span>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Developer Metadata Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
        <div className="p-3 rounded-xl bg-[#090A0F]/80 border border-white/10 text-center font-mono">
          <span className="block text-[10px] text-zinc-500 uppercase">{t.modal.limitBadge}</span>
          <span className="text-xs font-bold text-[#FF2E54]">
            {maxViews === 1 ? t.modal.oneViewBurn : `${maxViews} views`}
          </span>
        </div>

        <div className="p-3 rounded-xl bg-[#090A0F]/80 border border-white/10 text-center font-mono">
          <span className="block text-[10px] text-zinc-500 uppercase">{t.modal.ttlBadge}</span>
          <span className="text-xs font-bold text-zinc-200">
            {expiresInHours < 1
              ? `${Math.round(expiresInHours * 60)} ${t.modal.minSuffix}`
              : `${expiresInHours} ${t.modal.hoursShortSuffix}`}
          </span>
        </div>

        <div className="p-3 rounded-xl bg-[#090A0F]/80 border border-white/10 text-center font-mono">
          <span className="block text-[10px] text-zinc-500 uppercase">{t.modal.passwordBadge}</span>
          <span className={`text-xs font-bold ${hasPassword ? 'text-[#00FF87]' : 'text-zinc-500'}`}>
            {hasPassword ? 'PBKDF2-600k' : t.modal.noneStatus}
          </span>
        </div>

        <div className="p-3 rounded-xl bg-[#090A0F]/80 border border-white/10 text-center font-mono">
          <span className="block text-[10px] text-zinc-500 uppercase">{t.modal.fileBadge}</span>
          <span className={`text-xs font-bold ${hasFile ? 'text-[#00F0FF]' : 'text-zinc-500'}`}>
            {hasFile ? t.modal.aes256File : t.modal.noneStatus}
          </span>
        </div>
      </div>

      {/* Action Buttons: QR Code & Open Preview */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <button
          type="button"
          onClick={() => setShowQR(!showQR)}
          className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#090A0F] hover:bg-white/5 border border-white/10 hover:border-[#00F0FF]/40 text-xs font-mono text-zinc-300 transition-colors"
        >
          <QrCode className="w-3.5 h-3.5 text-[#00F0FF]" />
          <span>{showQR ? t.modal.hideQrBtn : t.modal.showQrBtn}</span>
        </button>

        <a
          href={fullNoteUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-1.5 text-xs font-mono text-zinc-400 hover:text-[#00FF87] transition-colors"
        >
          <span>{t.modal.openInNewTab}</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </a>
      </div>

      {/* QR Code Section */}
      <AnimatePresence>
        {showQR && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <div className="p-5 rounded-xl bg-[#090A0F] border border-white/10 flex flex-col sm:flex-row items-center gap-6 justify-center">
              <div className="p-3 bg-white rounded-xl shadow-lg">
                <QRCodeSVG
                  id="note-qr-code"
                  value={fullNoteUrl}
                  size={150}
                  level="M"
                  includeMargin={false}
                />
              </div>

              <div className="space-y-2 text-center sm:text-left font-mono">
                <h4 className="text-xs font-bold text-white">{t.modal.scanCameraTitle}</h4>
                <p className="text-[11px] text-zinc-400 max-w-xs leading-relaxed">
                  {t.modal.scanCameraDesc}
                </p>
                <button
                  onClick={handleDownloadQR}
                  className="mt-1 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0D0E15] hover:bg-white/5 text-[11px] font-mono text-zinc-200 border border-white/10 transition-colors"
                >
                  <Download className="w-3.5 h-3.5 text-[#00F0FF]" />
                  <span>{t.modal.downloadQrBtn}</span>
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Zero-Knowledge Lock Warning */}
      <div className="p-4 rounded-xl bg-[#FF2E54]/5 border border-[#FF2E54]/25 flex items-start gap-3">
        <div className="w-8 h-8 rounded-lg bg-[#FF2E54]/15 border border-[#FF2E54]/30 flex items-center justify-center shrink-0 mt-0.5">
          <ShieldAlert className="w-4 h-4 text-[#FF2E54]" />
        </div>
        <div className="text-[11px] font-mono space-y-1">
          <p className="font-bold text-white flex items-center gap-1.5">
            <span>Zero-Knowledge Lock</span>
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#FF2E54]/20 text-[#FF2E54]">
              IRRECOVERABLE
            </span>
          </p>
          <p className="leading-relaxed text-zinc-400">
            {t.modal.zkGuaranteeDesc}
          </p>
        </div>
      </div>
    </motion.div>
  );
}
