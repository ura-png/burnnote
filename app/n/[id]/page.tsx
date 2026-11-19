'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import {
  ShieldAlert,
  Flame,
  Lock,
  Copy,
  Check,
  Download,
  Paperclip,
  AlertTriangle,
  Clock,
  FileCode,
  KeyRound,
  ShieldCheck,
  ArrowLeft,
  Code2,
  Cpu,
} from 'lucide-react';
import {
  decryptNote,
  hashPassword,
  hashPasswordLegacy,
  decryptFile,
  decryptFileFromArrayBuffer,
} from '@/lib/security-and-crypto';
import { getNoteMetadataAction, consumeNoteAction } from '@/app/actions';
import { formatBytes, formatTimeRemaining } from '@/lib/utils';
import BurnAnimation from '@/components/BurnAnimation';
import { useLanguage } from '@/context/LanguageContext';

type ViewStage = 'CHECKING' | 'PREVIEW_PROTECTION' | 'DECRYPTING' | 'REVEALED' | 'BURNED' | 'ERROR';

export default function ViewNotePage() {
  const { t } = useLanguage();
  const params = useParams();
  const noteId = params?.id as string;
  const router = useRouter();

  const [stage, setStage] = useState<ViewStage>('CHECKING');
  const [metadata, setMetadata] = useState<{
    exists: boolean;
    hasPassword?: boolean;
    passwordSalt?: string;
    passwordIterations?: number;
    hasFile?: boolean;
    expiresAt?: string;
    viewsRemaining?: number;
    error?: string;
  } | null>(null);

  // User input & states
  const [password, setPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [isVerifyingPbkdf2, setIsVerifyingPbkdf2] = useState(false);
  const [encryptionKey, setEncryptionKey] = useState<string | null>(null);
  const [keyMissingError, setKeyMissingError] = useState(false);

  // Decrypted note content
  const [decryptedContent, setDecryptedContent] = useState<string>('');
  const [isCodeMode, setIsCodeMode] = useState(false);
  const [attachedFile, setAttachedFile] = useState<{
    storage?: 'supabase' | 'inline';
    name: string;
    type: string;
    size: number;
    data?: string;
  } | null>(null);
  const [isDownloadingFile, setIsDownloadingFile] = useState(false);
  const [fileBurnedInStorage, setFileBurnedInStorage] = useState(false);

  const [copied, setCopied] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [postReadSeconds, setPostReadSeconds] = useState<number | null>(null);
  const [initialPostReadSeconds, setInitialPostReadSeconds] = useState<number>(300);
  const [isBurningAnimation, setIsBurningAnimation] = useState(false);

  const hasCheckedRef = useRef(false);
  const activeKeyRef = useRef<string | null>(null);
  const fileAccessRef = useRef<{ token: string; isFinalView: boolean; burned: boolean } | null>(null);

  const wipeEphemeralStorage = useCallback(() => {
    try {
      if (noteId) {
        sessionStorage.removeItem(`burnnote_key_${noteId}`);
      }
    } catch {}
    if (typeof window !== 'undefined' && window.location.hash) {
      try {
        history.replaceState(null, '', window.location.pathname);
      } catch {}
    }
  }, [noteId]);

  const burnStorageFileIfFinal = useCallback((useBeacon: boolean = false) => {
    const access = fileAccessRef.current;
    if (!access || !access.isFinalView || access.burned) return;
    access.burned = true;
    setFileBurnedInStorage(true);
    const payload = JSON.stringify({ token: access.token });
    if (useBeacon && typeof navigator !== 'undefined' && navigator.sendBeacon) {
      try {
        navigator.sendBeacon('/api/files/burn', new Blob([payload], { type: 'text/plain' }));
        return;
      } catch {}
    }
    fetch('/api/files/burn', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
      keepalive: true,
    }).catch(() => {});
  }, []);

  // Auto-clear sessionStorage AND burn Storage blob when closing tab / hiding page
  useEffect(() => {
    if (!noteId) return;
    const handleTabClose = () => {
      try {
        sessionStorage.removeItem(`burnnote_key_${noteId}`);
      } catch {}
      burnStorageFileIfFinal(true);
    };
    window.addEventListener('beforeunload', handleTabClose);
    window.addEventListener('pagehide', handleTabClose);
    return () => {
      window.removeEventListener('beforeunload', handleTabClose);
      window.removeEventListener('pagehide', handleTabClose);
      handleTabClose();
    };
  }, [noteId, burnStorageFileIfFinal]);

  useEffect(() => {
    if (!noteId) return;

    // 1. Extract and preserve #key=... from URL fragment or sessionStorage
    let keyFound: string | null = null;
    const hash = typeof window !== 'undefined' ? window.location.hash : '';
    if (hash && hash.startsWith('#key=')) {
      keyFound = decodeURIComponent(hash.replace('#key=', ''));
    }

    if (!keyFound && typeof window !== 'undefined') {
      try {
        const storedKey = sessionStorage.getItem(`burnnote_key_${noteId}`);
        if (storedKey) {
          keyFound = storedKey;
          window.location.hash = `#key=${encodeURIComponent(storedKey)}`;
        }
      } catch {}
    }

    if (keyFound) {
      setEncryptionKey(keyFound);
      activeKeyRef.current = keyFound;
      setKeyMissingError(false);
      try {
        sessionStorage.setItem(`burnnote_key_${noteId}`, keyFound);
      } catch {}
    } else if (!activeKeyRef.current && !encryptionKey) {
      setKeyMissingError(true);
    }

    // 2. Only check note status ONCE on initial mount
    if (hasCheckedRef.current) return;
    hasCheckedRef.current = true;

    async function checkStatus() {
      try {
        const res = await getNoteMetadataAction(noteId);
        if (!res.exists) {
          setStage('ERROR');
          setErrorMessage(res.error || null);
        } else {
          setMetadata(res);
          setStage('PREVIEW_PROTECTION');
        }
      } catch (err: any) {
        setStage('ERROR');
        setErrorMessage(err.message || null);
      }
    }

    checkStatus();
  }, [noteId]);

  // Astrix Ash Dissolution burn sequence -> /burned (also immediately burns Storage blob)
  const triggerBurnSequence = useCallback(() => {
    if (isBurningAnimation) return;
    burnStorageFileIfFinal(false);
    setIsBurningAnimation(true);
    setTimeout(() => {
      setDecryptedContent('');
      setAttachedFile(null);
      setEncryptionKey(null);
      activeKeyRef.current = null;
      fileAccessRef.current = null;
      wipeEphemeralStorage();
      setIsBurningAnimation(false);
      setStage('BURNED');
      router.replace('/burned');
    }, 750);
  }, [isBurningAnimation, router, wipeEphemeralStorage, burnStorageFileIfFinal]);

  // Screen burn countdown timer after reading
  useEffect(() => {
    if (stage !== 'REVEALED' || postReadSeconds === null) return;
    if (postReadSeconds <= 0) {
      triggerBurnSequence();
      return;
    }
    const timer = setInterval(() => {
      setPostReadSeconds((prev) => {
        if (prev === null || prev <= 1) {
          clearInterval(timer);
          triggerBurnSequence();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [stage, postReadSeconds, triggerBurnSequence]);

  const handleDecryptAndRead = async () => {
    setPasswordError(null);
    setErrorMessage(null);

    let activeKey = encryptionKey || activeKeyRef.current;
    if (!activeKey) {
      const hash = typeof window !== 'undefined' ? window.location.hash : '';
      if (hash && hash.startsWith('#key=')) {
        activeKey = decodeURIComponent(hash.replace('#key=', ''));
      } else {
        try {
          activeKey = sessionStorage.getItem(`burnnote_key_${noteId}`);
        } catch {}
      }
      if (activeKey) {
        setEncryptionKey(activeKey);
        activeKeyRef.current = activeKey;
      } else {
        setErrorMessage(t.view.keyMissingTitle);
        return;
      }
    }

    let passwordHashAttempt: string | undefined = undefined;
    if (metadata?.hasPassword) {
      if (!password) {
        setPasswordError(t.view.passwordPrompt);
        return;
      }
      setIsVerifyingPbkdf2(true);
      try {
        passwordHashAttempt = metadata.passwordSalt
          ? await hashPassword(password, metadata.passwordSalt, metadata.passwordIterations)
          : await hashPasswordLegacy(password);
      } finally {
        setIsVerifyingPbkdf2(false);
      }
    }

    try {
      setStage('DECRYPTING');

      const result = await consumeNoteAction(noteId, passwordHashAttempt);

      if (!result.success) {
        if (result.passwordFailed) {
          setStage('PREVIEW_PROTECTION');
          setPasswordError(result.message || 'Incorrect password.');
          return;
        }
        setStage('ERROR');
        setErrorMessage(result.message || 'Error accessing note.');
        return;
      }

      if (!result.ciphertext) {
        throw new Error('Ciphertext payload missing.');
      }

      if ((result as any).fileDownloadToken) {
        fileAccessRef.current = {
          token: (result as any).fileDownloadToken,
          isFinalView: Boolean((result as any).isFinalView ?? true),
          burned: false,
        };
      }

      const rawDecrypted = await decryptNote(result.ciphertext, activeKey);

      try {
        const parsed = JSON.parse(rawDecrypted);
        if (parsed && typeof parsed === 'object') {
          setDecryptedContent(parsed.text || '');
          if (parsed.isCodeSnippet) {
            setIsCodeMode(true);
          }
          if (parsed.fileMeta && parsed.fileMeta.storage === 'supabase') {
            setAttachedFile({
              storage: 'supabase',
              name: parsed.fileMeta.name,
              type: parsed.fileMeta.type,
              size: parsed.fileMeta.size,
            });
          } else if (parsed.file) {
            setAttachedFile({
              storage: 'inline',
              ...parsed.file,
            });
          }
          if (typeof parsed.burnAfterReadTimer === 'number' && parsed.burnAfterReadTimer > 0) {
            setPostReadSeconds(parsed.burnAfterReadTimer);
            setInitialPostReadSeconds(parsed.burnAfterReadTimer);
          }
        } else {
          setDecryptedContent(rawDecrypted);
        }
      } catch {
        setDecryptedContent(rawDecrypted);
      }

      // Immediately strip key from sessionStorage & URL hash once decrypted in RAM
      wipeEphemeralStorage();
      setStage('REVEALED');
    } catch {
      setStage('ERROR');
      setErrorMessage(t.view.decryptionError);
    }
  };

  // Keyboard shortcut listener: Ctrl+Enter to decrypt, Esc to burn
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        if (stage === 'PREVIEW_PROTECTION') {
          e.preventDefault();
          handleDecryptAndRead();
        }
      }
      if (e.key === 'Escape') {
        if (stage === 'REVEALED') {
          e.preventDefault();
          triggerBurnSequence();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [stage, encryptionKey, password, metadata, triggerBurnSequence]);

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(decryptedContent);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  };

  const handleDownloadFile = async () => {
    if (!attachedFile || isDownloadingFile) return;
    const activeKey = encryptionKey || activeKeyRef.current;

    setIsDownloadingFile(true);
    try {
      let blob: Blob;

      // Path A: Supabase Storage Signed Download URL (Pro 50MB / Enterprise 250MB)
      if (attachedFile.storage === 'supabase') {
        const access = fileAccessRef.current;
        if (!access || access.burned) {
          alert('Зашифрований файл уже знищено зі сховища.');
          return;
        }
        if (!activeKey) {
          alert(t.view.keyMissingTitle);
          return;
        }

        // 1. Exchange HMAC consume token for 60s private Signed Download URL
        const dlRes = await fetch('/api/files/download', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: access.token }),
        });
        const dlJson = await dlRes.json().catch(() => ({}));
        if (!dlRes.ok || !dlJson.success || !dlJson.signedUrl) {
          throw new Error(dlJson.error || 'Signed download URL unavailable.');
        }

        // 2. Fetch encrypted binary blob directly from Supabase Storage
        const blobRes = await fetch(dlJson.signedUrl);
        if (!blobRes.ok) {
          throw new Error('Failed to fetch encrypted blob from Storage.');
        }
        const encryptedArrayBuffer = await blobRes.arrayBuffer();

        // 3. Decrypt locally in browser via AES-256-GCM
        blob = await decryptFileFromArrayBuffer(
          encryptedArrayBuffer,
          activeKey,
          attachedFile.type
        );

        // 4. Immediately obliterate blob from Storage if this was the final view
        if (access.isFinalView) {
          burnStorageFileIfFinal(false);
        }
      } else {
        // Path B: Legacy inline Base64 attachment (backwards compatibility)
        const inlineData = attachedFile.data || '';
        if (activeKey) {
          try {
            blob = await decryptFile(inlineData, activeKey, attachedFile.type);
          } catch {
            const binaryString = atob(inlineData);
            const bytes = new Uint8Array(binaryString.length);
            for (let i = 0; i < binaryString.length; i++) {
              bytes[i] = binaryString.charCodeAt(i);
            }
            blob = new Blob([bytes], { type: attachedFile.type });
          }
        } else {
          const binaryString = atob(inlineData);
          const bytes = new Uint8Array(binaryString.length);
          for (let i = 0; i < binaryString.length; i++) {
            bytes[i] = binaryString.charCodeAt(i);
          }
          blob = new Blob([bytes], { type: attachedFile.type });
        }
      }

      const sanitizedFileName = (attachedFile.name || 'decrypted-file')
        .replace(/[/\\?%*:|"<>]/g, '_')
        .replace(/\.\.+/g, '.');

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = sanitizedFileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch {
      alert(t.view.fileDownloadError);
    } finally {
      setIsDownloadingFile(false);
    }
  };

  const countdownPercent =
    postReadSeconds !== null && initialPostReadSeconds > 0
      ? Math.max(0, Math.min(100, (postReadSeconds / initialPostReadSeconds) * 100))
      : 0;

  return (
    <div className="max-w-3xl mx-auto py-4">
      {/* 1. CHECKING STAGE */}
      {stage === 'CHECKING' && (
        <div className="astrix-card rounded-2xl p-12 text-center space-y-4">
          <div className="w-8 h-8 border-2 border-[#00F0FF] border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-xs font-mono text-zinc-400">
            {t.view.queryingStatus}
          </p>
        </div>
      )}

      {/* 2. ASTRIX SHIELD GATE (BOT PREVIEW PROTECTION) */}
      {stage === 'PREVIEW_PROTECTION' && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="astrix-card cyber-card-glow rounded-2xl p-6 sm:p-8 space-y-6 shadow-2xl relative overflow-hidden"
        >
          {/* Subtle animated radar scanline */}
          <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#00FF87]/70 to-transparent" />

          {/* Header */}
          <div className="flex flex-col items-center text-center space-y-3 pb-2">
            <div className="w-16 h-16 rounded-2xl bg-[#090A0F] border border-[#00F0FF]/35 flex items-center justify-center shadow-[0_0_28px_rgba(0,240,255,0.18)] relative">
              <div className="absolute inset-0 rounded-2xl bg-[#00F0FF]/10 blur-lg animate-pulse" />
              <ShieldAlert className="w-8 h-8 text-[#00F0FF] relative z-10" />
            </div>

            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-[#00F0FF]/10 border border-[#00F0FF]/30 text-[#00F0FF] font-mono text-[11px] font-semibold">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>ASTRIX SHIELD GATE • {t.view.antiCrawlerShield}</span>
              </div>
              <h1 className="text-xl sm:text-2xl font-bold font-sans text-white tracking-tight">
                {t.view.sealedTitle}
              </h1>
              <p className="text-xs text-zinc-400 max-w-md font-mono leading-relaxed">
                {t.view.sealedDesc}
              </p>
            </div>
          </div>

          {/* Security Spec Box */}
          <div className="rounded-xl bg-[#090A0F]/90 border border-white/10 p-4 space-y-2.5 text-xs font-mono">
            <div className="flex items-center justify-between text-zinc-400">
              <span className="flex items-center gap-1.5 text-zinc-300">
                <Flame className="w-3.5 h-3.5 text-[#FF2E54]" />
                {t.view.destructionRuleLabel}
              </span>
              <span className="text-[#FF2E54] font-semibold">
                {metadata?.viewsRemaining && metadata.viewsRemaining > 1
                  ? `${metadata.viewsRemaining} views remaining`
                  : t.view.strictOneView}
              </span>
            </div>

            {metadata?.expiresAt && (
              <div className="flex items-center justify-between text-zinc-400 border-t border-white/10 pt-2">
                <span className="flex items-center gap-1.5 text-zinc-300">
                  <Clock className="w-3.5 h-3.5 text-[#00F0FF]" />
                  {t.view.ttlRemainingLabel}
                </span>
                <span className="text-zinc-200">
                  {formatTimeRemaining(new Date(metadata.expiresAt).getTime() - Date.now())}
                </span>
              </div>
            )}

            {metadata?.hasFile && (
              <div className="flex items-center justify-between text-zinc-400 border-t border-white/10 pt-2">
                <span className="flex items-center gap-1.5 text-zinc-300">
                  <Paperclip className="w-3.5 h-3.5 text-[#00FF87]" />
                  {t.view.fileAttachmentLabel}
                </span>
                <span className="text-[#00FF87] font-semibold">{t.view.fileAttachedStatus}</span>
              </div>
            )}

            {metadata?.hasPassword && (
              <div className="flex items-center justify-between text-zinc-400 border-t border-white/10 pt-2">
                <span className="flex items-center gap-1.5 text-zinc-300">
                  <Cpu className="w-3.5 h-3.5 text-[#00F0FF]" />
                  Key Derivation
                </span>
                <span className="text-[#00F0FF] font-semibold">
                  PBKDF2-SHA256 • {(metadata.passwordIterations || 600000).toLocaleString()} iters
                </span>
              </div>
            )}
          </div>

          {/* Password Prompt with PBKDF2 Auto-Verification */}
          {metadata?.hasPassword && (
            <div className="space-y-2 font-mono">
              <div className="flex items-center justify-between">
                <label className="text-xs text-zinc-200 flex items-center gap-1.5 font-medium">
                  <Lock className="w-3.5 h-3.5 text-[#00FF87]" />
                  {t.view.enterPassphraseLabel}
                </label>
                {isVerifyingPbkdf2 && (
                  <span className="text-[11px] text-[#00F0FF] flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 border-2 border-[#00F0FF] border-t-transparent rounded-full animate-spin" />
                    Deriving PBKDF2-SHA256...
                  </span>
                )}
              </div>
              <input
                type="password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (passwordError) setPasswordError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleDecryptAndRead();
                }}
                placeholder={t.view.passphraseInputPlaceholder}
                className="w-full bg-[#090A0F] border border-white/15 rounded-xl px-4 py-3 text-xs font-mono text-zinc-100 focus:outline-none focus:border-[#00FF87] transition-colors"
                autoFocus
              />
              {passwordError && (
                <p className="text-[11px] text-[#FF2E54] flex items-center gap-1.5 pt-1">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  {passwordError}
                </p>
              )}
            </div>
          )}

          {/* Key Missing Alert */}
          {keyMissingError && !encryptionKey && (
            <div className="p-3.5 rounded-xl bg-[#FF2E54]/10 border border-[#FF2E54]/35 text-xs font-mono text-rose-200 space-y-1">
              <p className="font-semibold text-[#FF2E54] flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4" />
                {t.view.keyMissingHeading}
              </p>
              <p className="text-zinc-400 text-[11px]">
                {t.view.keyMissingText}
              </p>
            </div>
          )}

          {/* Decrypt & Read Note CTA */}
          <div className="pt-2">
            <button
              onClick={handleDecryptAndRead}
              disabled={isVerifyingPbkdf2}
              className="w-full inline-flex items-center justify-center gap-2.5 px-6 py-3.5 rounded-xl astrix-btn-primary font-mono text-xs sm:text-sm disabled:opacity-60 active:scale-[0.99] transition-all"
            >
              <KeyRound className="w-4 h-4" />
              <span>{isVerifyingPbkdf2 ? 'Verifying PBKDF2-SHA256...' : 'Decrypt & Read Note'}</span>
              <kbd className="hidden sm:inline-block ml-1 px-1.5 py-0.5 text-[10px] bg-[#090A0F]/20 text-[#090A0F] rounded font-bold">
                ⌘↵
              </kbd>
            </button>
            <p className="text-[11px] text-zinc-500 text-center font-mono mt-2.5">
              {t.view.permanentDeleteWarning}
            </p>
          </div>
        </motion.div>
      )}

      {/* 3. DECRYPTING LOADER */}
      {stage === 'DECRYPTING' && (
        <div className="astrix-card rounded-2xl p-12 text-center space-y-4">
          <div className="w-9 h-9 border-2 border-[#00FF87] border-t-transparent rounded-full animate-spin mx-auto" />
          <div className="space-y-1 font-mono">
            <p className="text-xs font-bold text-[#00FF87]">{t.view.consumingTitle}</p>
            <p className="text-[11px] text-zinc-400">{t.view.consumingSubtitle}</p>
          </div>
        </div>
      )}

      {/* 4. REVEALED NOTE SCREEN */}
      {stage === 'REVEALED' && (
        <motion.div
          initial={{ opacity: 0, scale: 0.99 }}
          animate={{ opacity: 1, scale: 1 }}
          className={`astrix-card rounded-2xl p-6 sm:p-8 space-y-6 shadow-2xl transition-all ${
            isBurningAnimation ? 'burn-erasure' : ''
          }`}
        >
          {/* Header Status Ribbon */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
            <div className="flex items-center gap-2 font-mono">
              <span className="w-2.5 h-2.5 rounded-full bg-[#00FF87] shadow-[0_0_10px_#00FF87]" />
              <span className="text-xs font-bold text-[#00FF87] uppercase tracking-wide">
                {t.view.decryptedRecordPurged}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2 font-mono">
              {postReadSeconds !== null && (
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FF2E54]/10 border border-[#FF2E54]/35 text-[11px] text-[#FF2E54] font-semibold">
                  <Clock className="w-3.5 h-3.5 animate-pulse" />
                  <span>
                    {t.view.autoDestructionScreen}{' '}
                    {Math.floor(postReadSeconds / 60)}:{String(postReadSeconds % 60).padStart(2, '0')}
                  </span>
                </div>
              )}

              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#090A0F] border border-white/10 text-[11px] text-zinc-400">
                <Flame className="w-3 h-3 text-[#FF2E54]" />
                <span>{t.view.zeroDbFootprint}</span>
              </div>
            </div>
          </div>

          {/* Live Auto-Wipe Progress Bar */}
          {postReadSeconds !== null && (
            <div className="w-full h-1.5 bg-[#090A0F] rounded-full overflow-hidden border border-white/5">
              <div
                className="h-full bg-gradient-to-r from-[#FF2E54] via-amber-400 to-[#00FF87] transition-all duration-1000 ease-linear"
                style={{ width: `${countdownPercent}%` }}
              />
            </div>
          )}

          {/* Decrypted Note Content */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-mono text-zinc-400">
              <div className="flex items-center gap-2">
                {isCodeMode ? (
                  <span className="flex items-center gap-1.5 text-[#00F0FF] font-semibold">
                    <Code2 className="w-3.5 h-3.5" />
                    {t.view.codeSnippetLabel}
                  </span>
                ) : (
                  <span className="flex items-center gap-1.5 text-zinc-300">
                    <FileCode className="w-3.5 h-3.5 text-[#00F0FF]" />
                    {t.view.decryptedPlaintextLabel}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsCodeMode(!isCodeMode)}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-mono text-zinc-300 hover:text-white bg-[#090A0F] border border-white/10 hover:border-[#00F0FF]/40 transition-colors"
                >
                  {isCodeMode ? 'Text Mode' : 'Code Mode'}
                </button>

                <button
                  onClick={handleCopyText}
                  className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-mono font-semibold transition-all ${
                    copied
                      ? 'bg-[#00FF87]/20 text-[#00FF87] border border-[#00FF87]/40 shadow-[0_0_12px_rgba(0,255,135,0.3)]'
                      : 'text-zinc-200 hover:text-white bg-[#090A0F] hover:bg-white/5 border border-white/10'
                  }`}
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#00FF87] stroke-[3]" />
                      <span>{isCodeMode ? t.view.copiedCodeBtn : t.view.copiedBtn}</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>{isCodeMode ? t.view.copyCodeBtn : t.view.copyBtn}</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Display Box: Code Mode vs Plain Text */}
            {isCodeMode ? (
              <div className="rounded-xl border border-white/10 bg-[#090A0F] shadow-inner overflow-hidden font-mono text-xs">
                <div className="flex items-center justify-between px-4 py-2 border-b border-white/10 bg-[#0D0E15]/80 text-[11px] text-zinc-500">
                  <span className="flex items-center gap-1 text-[#00F0FF]">
                    <Code2 className="w-3 h-3" />
                    decrypted_secret.env
                  </span>
                  <span>{decryptedContent ? decryptedContent.split('\n').length : 0} lines</span>
                </div>
                <div className="flex overflow-x-auto p-4 leading-relaxed font-mono">
                  <div className="pr-4 select-none text-right text-zinc-600 border-r border-white/10 min-w-[2.2rem]">
                    {(decryptedContent || '').split('\n').map((_, i) => (
                      <div key={i}>{i + 1}</div>
                    ))}
                  </div>
                  <pre className="pl-4 font-mono text-zinc-100 text-xs whitespace-pre select-text overflow-x-auto flex-1 font-normal">
                    {decryptedContent || t.view.noTextContent}
                  </pre>
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-white/10 bg-[#090A0F] p-5 shadow-inner">
                <pre className="font-mono text-sm text-zinc-100 whitespace-pre-wrap break-words leading-relaxed select-text font-normal">
                  {decryptedContent || t.view.noTextContent}
                </pre>
              </div>
            )}
          </div>

          {/* Attached File */}
          {attachedFile && (
            <div className="p-3.5 rounded-xl bg-[#090A0F] border border-[#00F0FF]/30 flex items-center justify-between gap-4 font-mono">
              <div className="flex items-center gap-3 overflow-hidden">
                <Paperclip className="w-4 h-4 text-[#00F0FF] shrink-0" />
                <div className="overflow-hidden">
                  <p className="text-xs font-medium text-white truncate max-w-[200px] sm:max-w-xs">
                    {attachedFile.name}
                  </p>
                  <p className="text-[10px] text-zinc-500">
                    {formatBytes(attachedFile.size)} • {attachedFile.type || 'binary'}
                  </p>
                </div>
              </div>

              <button
                onClick={handleDownloadFile}
                disabled={isDownloadingFile || (attachedFile.storage === 'supabase' && fileBurnedInStorage)}
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg astrix-btn-primary font-mono text-xs transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Download className="w-3.5 h-3.5" />
                <span>
                  {isDownloadingFile
                    ? 'Decrypting...'
                    : attachedFile.storage === 'supabase' && fileBurnedInStorage
                    ? 'Downloaded & Purged'
                    : t.view.saveFileBtn}
                </span>
              </button>
            </div>
          )}

          {/* Destruction Toolbar */}
          <div className="pt-3 flex flex-col sm:flex-row items-center justify-between gap-4 border-t border-white/10">
            <p className="text-[11px] text-zinc-500 font-mono text-center sm:text-left">
              {t.view.burnHint} • Auto-wipe on tab close active
            </p>

            <button
              onClick={triggerBurnSequence}
              className="w-full sm:w-auto flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl astrix-btn-burn font-mono text-xs tracking-wider uppercase active:scale-95"
            >
              <Flame className="w-4 h-4" />
              <span>BURN &amp; WIPE NOW</span>
            </button>
          </div>
        </motion.div>
      )}

      {/* 5. BURNED STAGE (Fallback before /burned route transition) */}
      {stage === 'BURNED' && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="astrix-card rounded-2xl border border-[#FF2E54]/25 overflow-hidden shadow-2xl"
        >
          <BurnAnimation noteId={noteId} />
        </motion.div>
      )}

      {/* 6. ERROR / NOT FOUND STAGE */}
      {stage === 'ERROR' && (
        <motion.div
          initial={{ opacity: 0, scale: 0.99 }}
          animate={{ opacity: 1, scale: 1 }}
          className="astrix-card rounded-2xl p-8 sm:p-12 text-center space-y-5 shadow-2xl font-mono"
        >
          <div className="w-14 h-14 rounded-2xl bg-[#090A0F] border border-[#FF2E54]/30 flex items-center justify-center mx-auto shadow-lg">
            <Flame className="w-7 h-7 text-[#FF2E54]" />
          </div>

          <div className="space-y-1.5">
            <h2 className="text-xl font-bold text-white tracking-tight">
              {t.view.error404Title}
            </h2>
            <p className="text-xs text-zinc-400 max-w-md mx-auto leading-relaxed">
              {errorMessage || t.view.error404Desc}
            </p>
          </div>

          <div className="pt-2">
            <button
              onClick={() => router.push('/')}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl astrix-btn-primary font-mono text-xs transition-colors active:scale-95"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{t.view.createNewNoteBtn}</span>
            </button>
          </div>
        </motion.div>
      )}
    </div>
  );
}
