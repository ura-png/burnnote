'use client';

import React, { useState, useEffect } from 'react';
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
  Terminal,
  Lock,
  Clock,
  Paperclip
} from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';

interface CreatedNoteModalProps {
  noteId: string;
  encryptionKey: string;
  maxViews: number;
  expiresInHours: number;
  hasPassword?: boolean;
  hasFile?: boolean;
  notice?: string;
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

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://burnnote.vercel.app';
  const fullNoteUrl = `${origin}/n/${noteId}#key=${encodeURIComponent(encryptionKey)}`;

  // Keyboard shortcut: Esc to close modal
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onReset();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onReset]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(fullNoteUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000); // exactly 2 seconds
    } catch {
      const input = document.createElement('input');
      input.value = fullNoteUrl;
      document.body.appendChild(input);
      input.select();
      document.execCommand('copy');
      document.body.removeChild(input);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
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
      initial={{ opacity: 0, scale: 0.98 }}
      animate={{ opacity: 1, scale: 1 }}
      className="linear-card rounded-2xl border border-zinc-800/80 bg-[#0f0f12]/95 backdrop-blur-xl p-6 sm:p-8 max-w-2xl mx-auto space-y-6 shadow-2xl"
    >
      {/* Header Banner */}
      <div className="flex items-start justify-between gap-4 border-b border-zinc-800/80 pb-5">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 font-mono text-[11px] font-semibold">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>{t.modal.zeroKnowledgeDispatched}</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-bold font-mono text-white tracking-tight flex items-center gap-2">
            <span>{t.modal.readyToShareTitle}</span>
            <Flame className="w-5 h-5 text-orange-400" />
          </h2>
          <p className="text-xs text-zinc-400 font-mono">
            {t.modal.idPrefix} <span className="text-zinc-200 select-all">{noteId}</span> • {t.modal.oneViewMax}
          </p>
        </div>

        <button
          onClick={onReset}
          className="text-xs font-mono text-zinc-400 hover:text-white flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-900 border border-zinc-800 hover:border-zinc-700 transition-colors"
        >
          <PlusCircle className="w-3.5 h-3.5 text-zinc-400" />
          <span>{t.modal.newNoteBtn}</span>
          <kbd className="hidden sm:inline-block ml-1 px-1 py-0.2 text-[9px] bg-zinc-800 text-zinc-400 rounded border border-zinc-700">
            Esc
          </kbd>
        </button>
      </div>

      {/* Notice Banner */}
      {notice && (
        <div className="p-3.5 rounded-xl bg-amber-950/20 border border-amber-500/30 text-xs font-mono text-amber-300 flex items-center gap-2.5">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Secret URL Box */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs font-mono text-zinc-300">
          <span className="flex items-center gap-1.5 font-medium">
            <KeyRound className="w-3.5 h-3.5 text-indigo-400" />
            {t.modal.decryptionLinkTitle}
          </span>
          <span className="text-[11px] text-zinc-500">{t.modal.keyNeverReachesServer}</span>
        </div>

        <div className="relative flex items-center">
          <input
            type="text"
            readOnly
            value={fullNoteUrl}
            className="w-full bg-[#0a0a0d] border border-zinc-800 rounded-xl px-4 py-3 text-xs sm:text-sm font-mono text-zinc-200 select-all focus:outline-none focus:border-zinc-600 pr-28 overflow-ellipsis shadow-inner"
          />

          <button
            onClick={handleCopy}
            className={`absolute right-1.5 px-3.5 py-2 rounded-lg font-mono text-xs font-semibold flex items-center gap-1.5 transition-all ${
              copied
                ? 'bg-emerald-500 text-zinc-950 shadow-[0_0_18px_rgba(16,185,129,0.5)] scale-105'
                : 'bg-zinc-100 hover:bg-white text-zinc-950 active:scale-95'
            }`}
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-zinc-950 stroke-[3]" />
                <span>{t.modal.copiedBtn}</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>{t.modal.copyLinkBtn}</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Developer Metadata Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
        <div className="p-3 rounded-xl bg-zinc-900/50 border border-zinc-800/80 text-center font-mono">
          <span className="block text-[10px] text-zinc-500 uppercase">{t.modal.limitBadge}</span>
          <span className="text-xs font-bold text-orange-400">
            {t.modal.oneViewBurn}
          </span>
        </div>

        <div className="p-3 rounded-xl bg-zinc-900/50 border border-zinc-800/80 text-center font-mono">
          <span className="block text-[10px] text-zinc-500 uppercase">{t.modal.ttlBadge}</span>
          <span className="text-xs font-bold text-zinc-200">
            {expiresInHours < 1 ? `${Math.round(expiresInHours * 60)} ${t.modal.minSuffix}` : `${expiresInHours} ${t.modal.hoursShortSuffix}`}
          </span>
        </div>

        <div className="p-3 rounded-xl bg-zinc-900/50 border border-zinc-800/80 text-center font-mono">
          <span className="block text-[10px] text-zinc-500 uppercase">{t.modal.passwordBadge}</span>
          <span className={`text-xs font-bold ${hasPassword ? 'text-emerald-400' : 'text-zinc-500'}`}>
            {hasPassword ? t.modal.pbkdf2Set : t.modal.noneStatus}
          </span>
        </div>

        <div className="p-3 rounded-xl bg-zinc-900/50 border border-zinc-800/80 text-center font-mono">
          <span className="block text-[10px] text-zinc-500 uppercase">{t.modal.fileBadge}</span>
          <span className={`text-xs font-bold ${hasFile ? 'text-indigo-400' : 'text-zinc-500'}`}>
            {hasFile ? t.modal.aes256File : t.modal.noneStatus}
          </span>
        </div>
      </div>

      {/* Action Buttons: QR Code & Open Preview */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
        <button
          type="button"
          onClick={() => setShowQR(!showQR)}
          className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs font-mono text-zinc-300 transition-colors"
        >
          <QrCode className="w-3.5 h-3.5 text-zinc-400" />
          <span>{showQR ? t.modal.hideQrBtn : t.modal.showQrBtn}</span>
        </button>

        <a
          href={fullNoteUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-1.5 text-xs font-mono text-zinc-400 hover:text-zinc-200 transition-colors"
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
            <div className="p-5 rounded-xl bg-zinc-950 border border-zinc-800 flex flex-col sm:flex-row items-center gap-6 justify-center">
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
                  className="mt-1 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-[11px] font-mono text-zinc-200 border border-zinc-800 transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{t.modal.downloadQrBtn}</span>
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Security Advisory Warning */}
      <div className="p-3.5 rounded-xl bg-zinc-900/30 border border-zinc-800/80 flex items-start gap-3">
        <AlertTriangle className="w-4 h-4 text-orange-400 shrink-0 mt-0.5" />
        <div className="text-[11px] text-zinc-400 font-mono space-y-1">
          <p className="font-semibold text-zinc-200">{t.modal.zkGuaranteeTitle}</p>
          <p className="leading-relaxed text-zinc-400">
            {t.modal.zkGuaranteeDesc}
          </p>
        </div>
      </div>
    </motion.div>
  );
}
