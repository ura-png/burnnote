'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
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
  Terminal,
  ShieldCheck,
  Eye,
  ArrowLeft,
  Code2
} from 'lucide-react';
import { decryptNote, hashPassword, hashPasswordLegacy, decryptFile } from '@/lib/security-and-crypto';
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
  const [encryptionKey, setEncryptionKey] = useState<string | null>(null);
  const [keyMissingError, setKeyMissingError] = useState(false);

  // Decrypted note content
  const [decryptedContent, setDecryptedContent] = useState<string>('');
  const [isCodeMode, setIsCodeMode] = useState(false);
  const [attachedFile, setAttachedFile] = useState<{
    name: string;
    type: string;
    size: number;
    data: string;
  } | null>(null);

  const [copied, setCopied] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [postReadSeconds, setPostReadSeconds] = useState<number | null>(null);
  const [isBurningAnimation, setIsBurningAnimation] = useState(false);

  const hasCheckedRef = useRef(false);
  const activeKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!noteId) return;

    // 1. Extract and preserve #key=... from URL fragment or sessionStorage
    let keyFound: string | null = null;
    const hash = typeof window !== 'undefined' ? window.location.hash : '';
    if (hash && hash.startsWith('#key=')) {
      keyFound = decodeURIComponent(hash.replace('#key=', ''));
    }

    // Fallback to sessionStorage if URL fragment was stripped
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
  }, [stage, postReadSeconds]);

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
  }, [stage, encryptionKey, password, metadata]);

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
      passwordHashAttempt = metadata.passwordSalt
        ? await hashPassword(password, metadata.passwordSalt, metadata.passwordIterations)
        : await hashPasswordLegacy(password);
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

      const rawDecrypted = await decryptNote(result.ciphertext, activeKey);

      try {
        const parsed = JSON.parse(rawDecrypted);
        if (parsed && typeof parsed === 'object') {
          setDecryptedContent(parsed.text || '');
          if (parsed.isCodeSnippet) {
            setIsCodeMode(true);
          }
          if (parsed.file) {
            setAttachedFile(parsed.file);
          }
          if (typeof parsed.burnAfterReadTimer === 'number' && parsed.burnAfterReadTimer > 0) {
            setPostReadSeconds(parsed.burnAfterReadTimer);
          }
        } else {
          setDecryptedContent(rawDecrypted);
        }
      } catch {
        setDecryptedContent(rawDecrypted);
      }

      setStage('REVEALED');
    } catch {
      setStage('ERROR');
      setErrorMessage(t.view.decryptionError);
    }
  };

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(decryptedContent);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000); // exactly 2 seconds
    } catch {}
  };

  const handleDownloadFile = async () => {
    if (!attachedFile) return;
    const activeKey = encryptionKey || activeKeyRef.current;
    try {
      let blob: Blob;
      if (activeKey) {
        try {
          blob = await decryptFile(attachedFile.data, activeKey, attachedFile.type);
        } catch {
          const binaryString = atob(attachedFile.data);
          const bytes = new Uint8Array(binaryString.length);
          for (let i = 0; i < binaryString.length; i++) {
            bytes[i] = binaryString.charCodeAt(i);
          }
          blob = new Blob([bytes], { type: attachedFile.type });
        }
      } else {
        const binaryString = atob(attachedFile.data);
        const bytes = new Uint8Array(binaryString.length);
        for (let i = 0; i < binaryString.length; i++) {
          bytes[i] = binaryString.charCodeAt(i);
        }
        blob = new Blob([bytes], { type: attachedFile.type });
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
    }
  };

  // Sleek Terminal Dissolution burn sequence
  const triggerBurnSequence = () => {
    setIsBurningAnimation(true);
    setTimeout(() => {
      // Zero out memory and state
      setDecryptedContent('');
      setAttachedFile(null);
      setEncryptionKey(null);
      activeKeyRef.current = null;
      try {
        sessionStorage.removeItem(`burnnote_key_${noteId}`);
      } catch {}
      if (typeof window !== 'undefined' && window.location.hash) {
        history.replaceState(null, '', window.location.pathname);
      }
      setIsBurningAnimation(false);
      setStage('BURNED');
    }, 700);
  };

  return (
    <div className="max-w-3xl mx-auto py-4">
      {/* 1. CHECKING STAGE */}
      {stage === 'CHECKING' && (
        <div className="linear-card rounded-2xl border border-zinc-800 p-12 text-center space-y-4">
          <div className="w-8 h-8 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-xs font-mono text-zinc-400">
            {t.view.queryingStatus}
          </p>
        </div>
      )}

      {/* 2. BOT PREVIEW PROTECTION INTERMEDIARY SCREEN */}
      {stage === 'PREVIEW_PROTECTION' && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="linear-card rounded-2xl border border-zinc-800/80 bg-[#0f0f12]/95 backdrop-blur-xl p-6 sm:p-8 space-y-6 shadow-2xl"
        >
          {/* Header */}
          <div className="flex flex-col items-center text-center space-y-3 pb-2">
            <div className="w-14 h-14 rounded-2xl bg-zinc-900 border border-zinc-800 flex items-center justify-center shadow-lg">
              <ShieldAlert className="w-7 h-7 text-indigo-400" />
            </div>

            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-zinc-900 border border-zinc-800 text-zinc-400 font-mono text-[11px]">
                <span>{t.view.antiCrawlerShield}</span>
              </div>
              <h1 className="text-xl sm:text-2xl font-bold font-mono text-white tracking-tight">
                {t.view.sealedTitle}
              </h1>
              <p className="text-xs text-zinc-400 max-w-md font-mono">
                {t.view.sealedDesc}
              </p>
            </div>
          </div>

          {/* Security Spec Box */}
          <div className="rounded-xl bg-zinc-950/80 border border-zinc-800/80 p-4 space-y-2.5 text-xs font-mono">
            <div className="flex items-center justify-between text-zinc-400">
              <span className="flex items-center gap-1.5 text-zinc-300">
                <Flame className="w-3.5 h-3.5 text-orange-400" />
                {t.view.destructionRuleLabel}
              </span>
              <span className="text-orange-400 font-semibold">
                {t.view.strictOneView}
              </span>
            </div>

            {metadata?.expiresAt && (
              <div className="flex items-center justify-between text-zinc-400 border-t border-zinc-900 pt-2">
                <span className="flex items-center gap-1.5 text-zinc-300">
                  <Clock className="w-3.5 h-3.5 text-zinc-400" />
                  {t.view.ttlRemainingLabel}
                </span>
                <span className="text-zinc-200">
                  {formatTimeRemaining(new Date(metadata.expiresAt).getTime() - Date.now())}
                </span>
              </div>
            )}

            {metadata?.hasFile && (
              <div className="flex items-center justify-between text-zinc-400 border-t border-zinc-900 pt-2">
                <span className="flex items-center gap-1.5 text-zinc-300">
                  <Paperclip className="w-3.5 h-3.5 text-indigo-400" />
                  {t.view.fileAttachmentLabel}
                </span>
                <span className="text-indigo-400 font-semibold">{t.view.fileAttachedStatus}</span>
              </div>
            )}
          </div>

          {/* Password Prompt */}
          {metadata?.hasPassword && (
            <div className="space-y-1.5 font-mono">
              <label className="text-xs text-zinc-300 flex items-center gap-1.5 font-medium">
                <Lock className="w-3.5 h-3.5 text-amber-400" />
                {t.view.enterPassphraseLabel}
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleDecryptAndRead();
                }}
                placeholder={t.view.passphraseInputPlaceholder}
                className="w-full bg-[#0a0a0d] border border-zinc-800 rounded-xl px-4 py-3 text-xs font-mono text-zinc-200 focus:outline-none focus:border-indigo-500"
                autoFocus
              />
              {passwordError && (
                <p className="text-[11px] text-red-400 flex items-center gap-1 pt-1">
                  <AlertTriangle className="w-3 h-3" />
                  {passwordError}
                </p>
              )}
            </div>
          )}

          {/* Key Missing Alert */}
          {keyMissingError && !encryptionKey && (
            <div className="p-3.5 rounded-xl bg-red-950/20 border border-red-500/30 text-xs font-mono text-red-300 space-y-1">
              <p className="font-semibold flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-red-400" />
                {t.view.keyMissingHeading}
              </p>
              <p className="text-zinc-400 text-[11px]">
                {t.view.keyMissingText}
              </p>
            </div>
          )}

          {/* Decrypt CTA */}
          <div className="pt-2">
            <button
              onClick={handleDecryptAndRead}
              className="w-full inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-zinc-100 hover:bg-white text-zinc-950 font-mono text-xs font-semibold shadow-md active:scale-[0.99] transition-all"
            >
              <KeyRound className="w-4 h-4 text-zinc-950" />
              <span>{t.view.decryptReadBtn}</span>
              <kbd className="hidden sm:inline-block ml-1 px-1.5 py-0.5 text-[10px] bg-zinc-300/80 text-zinc-800 rounded">
                ⌘↵
              </kbd>
            </button>
            <p className="text-[11px] text-zinc-500 text-center font-mono mt-2">
              {t.view.permanentDeleteWarning}
            </p>
          </div>
        </motion.div>
      )}

      {/* 3. DECRYPTING LOADER */}
      {stage === 'DECRYPTING' && (
        <div className="linear-card rounded-2xl border border-zinc-800 p-12 text-center space-y-4">
          <div className="w-8 h-8 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin mx-auto" />
          <div className="space-y-1 font-mono">
            <p className="text-xs font-bold text-white">{t.view.consumingTitle}</p>
            <p className="text-[11px] text-zinc-500">{t.view.consumingSubtitle}</p>
          </div>
        </div>
      )}

      {/* 4. REVEALED NOTE SCREEN */}
      {stage === 'REVEALED' && (
        <motion.div
          initial={{ opacity: 0, scale: 0.99 }}
          animate={{ opacity: 1, scale: 1 }}
          className={`linear-card rounded-2xl border border-zinc-800/80 bg-[#0f0f12]/95 backdrop-blur-xl p-6 sm:p-8 space-y-6 shadow-2xl transition-all ${
            isBurningAnimation ? 'burn-erasure' : ''
          }`}
        >
          {/* Header Status Ribbon */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800/80 pb-4">
            <div className="flex items-center gap-2 font-mono">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(16,185,129,0.7)]" />
              <span className="text-xs font-bold text-emerald-400 uppercase tracking-wide">
                {t.view.decryptedRecordPurged}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2 font-mono">
              {postReadSeconds !== null && (
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-300 font-semibold">
                  <Clock className="w-3.5 h-3.5 text-amber-400 animate-pulse" />
                  <span>
                    {t.view.autoDestructionScreen} {Math.floor(postReadSeconds / 60)}:{String(postReadSeconds % 60).padStart(2, '0')}
                  </span>
                </div>
              )}

              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-zinc-900 border border-zinc-800 text-[11px] text-zinc-400">
                <Flame className="w-3 h-3 text-orange-400" />
                <span>{t.view.zeroDbFootprint}</span>
              </div>
            </div>
          </div>

          {/* Decrypted Note Content */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-mono text-zinc-400">
              <div className="flex items-center gap-2">
                {isCodeMode ? (
                  <span className="flex items-center gap-1.5 text-indigo-300 font-semibold">
                    <Code2 className="w-3.5 h-3.5 text-indigo-400" />
                    {t.view.codeSnippetLabel}
                  </span>
                ) : (
                  <span className="flex items-center gap-1.5 text-zinc-300">
                    <FileCode className="w-3.5 h-3.5 text-indigo-400" />
                    {t.view.decryptedPlaintextLabel}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                {/* Mode toggle */}
                <button
                  type="button"
                  onClick={() => setIsCodeMode(!isCodeMode)}
                  className="px-2 py-1 rounded text-[11px] font-mono text-zinc-400 hover:text-zinc-200 bg-zinc-900 border border-zinc-800 transition-colors"
                >
                  {isCodeMode ? 'Text Mode' : 'Code Mode'}
                </button>

                {/* 1-Click Copy with 2-second mint glow */}
                <button
                  onClick={handleCopyText}
                  className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-mono font-medium transition-all ${
                    copied
                      ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 shadow-[0_0_12px_rgba(16,185,129,0.3)]'
                      : 'text-zinc-300 hover:text-white bg-zinc-900 hover:bg-zinc-800 border border-zinc-800'
                  }`}
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400 stroke-[3]" />
                      <span className="font-semibold">{isCodeMode ? t.view.copiedCodeBtn : t.view.copiedBtn}</span>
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
              <div className="rounded-xl border border-zinc-800 bg-[#07070a] shadow-inner overflow-hidden font-mono text-xs">
                <div className="flex items-center justify-between px-4 py-2 border-b border-zinc-800/80 bg-zinc-950/60 text-[11px] text-zinc-500">
                  <span className="flex items-center gap-1 text-zinc-400">
                    <Code2 className="w-3 h-3 text-indigo-400" />
                    code_snippet.env
                  </span>
                  <span>{decryptedContent ? decryptedContent.split('\n').length : 0} lines</span>
                </div>
                <div className="flex overflow-x-auto p-4 leading-relaxed font-mono">
                  {/* Line Numbers Gutter */}
                  <div className="pr-4 select-none text-right text-zinc-600 border-r border-zinc-800/80 min-w-[2.2rem]">
                    {(decryptedContent || '').split('\n').map((_, i) => (
                      <div key={i}>{i + 1}</div>
                    ))}
                  </div>
                  {/* Code Content */}
                  <pre className="pl-4 font-mono text-zinc-100 text-xs whitespace-pre select-text overflow-x-auto flex-1 font-normal">
                    {decryptedContent || t.view.noTextContent}
                  </pre>
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-zinc-800 bg-[#0a0a0d] p-5 shadow-inner">
                <pre className="font-mono text-sm text-zinc-100 whitespace-pre-wrap break-words leading-relaxed select-text font-normal">
                  {decryptedContent || t.view.noTextContent}
                </pre>
              </div>
            )}
          </div>

          {/* Attached File */}
          {attachedFile && (
            <div className="p-3.5 rounded-xl bg-zinc-900/60 border border-zinc-800 flex items-center justify-between gap-4 font-mono">
              <div className="flex items-center gap-3 overflow-hidden">
                <Paperclip className="w-4 h-4 text-indigo-400 shrink-0" />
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
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 font-mono text-xs font-semibold transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{t.view.saveFileBtn}</span>
              </button>
            </div>
          )}

          {/* Destruction Toolbar */}
          <div className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-4 border-t border-zinc-800/80">
            <p className="text-[11px] text-zinc-500 font-mono text-center sm:text-left">
              {t.view.burnHint}
            </p>

            <button
              onClick={triggerBurnSequence}
              className="w-full sm:w-auto flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-red-600/90 hover:bg-red-500 text-white font-mono text-xs font-semibold transition-all shadow-md active:scale-95"
            >
              <Flame className="w-3.5 h-3.5" />
              <span>{t.view.burnNowWipeBtn}</span>
            </button>
          </div>
        </motion.div>
      )}

      {/* 5. BURNED STAGE */}
      {stage === 'BURNED' && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="linear-card rounded-2xl border border-zinc-800/80 bg-[#0f0f12]/95 backdrop-blur-xl overflow-hidden shadow-2xl"
        >
          <BurnAnimation noteId={noteId} />
        </motion.div>
      )}

      {/* 6. ERROR / NOT FOUND STAGE */}
      {stage === 'ERROR' && (
        <motion.div
          initial={{ opacity: 0, scale: 0.99 }}
          animate={{ opacity: 1, scale: 1 }}
          className="linear-card rounded-2xl border border-zinc-800/80 bg-[#0f0f12]/95 backdrop-blur-xl p-8 sm:p-12 text-center space-y-5 shadow-2xl font-mono"
        >
          <div className="w-14 h-14 rounded-2xl bg-zinc-900 border border-zinc-800 flex items-center justify-center mx-auto text-zinc-400 shadow-lg">
            <Flame className="w-7 h-7 text-orange-400" />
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
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-zinc-100 hover:bg-white text-zinc-950 font-mono text-xs font-semibold transition-colors shadow-md active:scale-95"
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
