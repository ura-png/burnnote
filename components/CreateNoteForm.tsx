'use client';

import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  Flame, 
  Lock, 
  Clock, 
  Paperclip, 
  X, 
  ShieldCheck, 
  FileCode, 
  AlertCircle,
  UploadCloud,
  Crown,
  KeyRound,
  Eye,
  EyeOff,
  ChevronDown,
  Sparkles,
  Check,
  Code2
} from 'lucide-react';
import { encryptNote, hashPassword, encryptFile, generateMasterKey, generateSecurePassword } from '@/lib/security-and-crypto';
import { createBurnNoteAction } from '@/app/actions';
import { formatBytes } from '@/lib/utils';
import CreatedNoteModal from './CreatedNoteModal';
import { useLanguage } from '@/context/LanguageContext';
import { useAuth } from '@/context/AuthContext';
import { useModals } from '@/context/ModalContext';

export default function CreateNoteForm() {
  const { t } = useLanguage();
  const { isPro, isEnterprise, planLimits, openProGateModal } = useAuth();
  const { openTermsGate } = useModals();
  const [content, setContent] = useState('');
  const [isCodeSnippet, setIsCodeSnippet] = useState(false);
  const [isPrivacyMasked, setIsPrivacyMasked] = useState(false);
  const [expiresInHours, setExpiresInHours] = useState(24);
  const [burnAfterReadSeconds, setBurnAfterReadSeconds] = useState<number>(300); // 5 minutes default
  const [maxViews, setMaxViews] = useState<number>(1); // Free: 1, Pro: 1-5, Enterprise: 1-20
  const [enablePassword, setEnablePassword] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [generatedCopied, setGeneratedCopied] = useState(false);

  // Status & states
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [encryptionStatus, setEncryptionStatus] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Result state
  const [createdResult, setCreatedResult] = useState<{
    noteId: string;
    encryptionKey: string;
    maxViews: number;
    expiresInHours: number;
    hasPassword: boolean;
    hasFile: boolean;
    notice?: string;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const validateAndSetFile = (file: File) => {
    if (!isPro || planLimits.maxFileSizeBytes === 0) {
      openProGateModal(t.proGate.reasonFile);
      return;
    }
    if (file.size > planLimits.maxFileSizeBytes) {
      setErrorMessage(t.form.fileSizeExceeded);
      return;
    }
    setSelectedFile(file);
    setErrorMessage(null);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      validateAndSetFile(e.target.files[0]);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      validateAndSetFile(e.dataTransfer.files[0]);
    }
  };

  const handleTtlChange = (val: number) => {
    if (!isPro && val !== 24) {
      openProGateModal(t.proGate.reasonTtl);
      return;
    }
    if (val > planLimits.maxTtlHours) {
      openProGateModal(t.proGate.reasonTtl);
      return;
    }
    setExpiresInHours(val);
  };

  const handleMaxViewsChange = (val: number) => {
    const maxAllowed = planLimits.allowedViews[planLimits.allowedViews.length - 1];
    if (val > maxAllowed) {
      openProGateModal(t.proGate.reasonTtl);
      return;
    }
    setMaxViews(val);
  };

  const handleBurnAfterReadChange = (seconds: number) => {
    if (!isPro && seconds !== 300) {
      openProGateModal(t.proGate.reasonTtl);
      return;
    }
    setBurnAfterReadSeconds(seconds);
  };

  const handleTogglePassword = () => {
    if (!isPro && !enablePassword) {
      openProGateModal(t.proGate.reasonPassword);
      return;
    }
    setEnablePassword(!enablePassword);
    if (!enablePassword) {
      setShowAdvanced(true);
    }
  };

  const handleGeneratePassword = () => {
    const generated = generateSecurePassword(24);
    setPassword(generated);
    setConfirmPassword(generated);
    setEnablePassword(true);
    setShowAdvanced(true);
    navigator.clipboard.writeText(generated);
    setGeneratedCopied(true);
    setTimeout(() => setGeneratedCopied(false), 2000);
  };

  const handleRemoveFile = () => {
    setSelectedFile(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  // Listen to custom window events from Command Palette or other shortcuts
  useEffect(() => {
    const handleClearDraft = () => {
      setContent('');
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      setErrorMessage(null);
    };

    const handleTogglePrivacy = () => {
      setIsPrivacyMasked((prev) => !prev);
    };

    const handleGeneratedPass = (e: Event) => {
      const customEvent = e as CustomEvent<{ password?: string }>;
      if (customEvent.detail?.password) {
        setPassword(customEvent.detail.password);
        setConfirmPassword(customEvent.detail.password);
        setEnablePassword(true);
        setShowAdvanced(true);
      }
    };

    window.addEventListener('burnnote:clear-draft', handleClearDraft);
    window.addEventListener('burnnote:toggle-privacy', handleTogglePrivacy);
    window.addEventListener('burnnote:generated-password', handleGeneratedPass);

    return () => {
      window.removeEventListener('burnnote:clear-draft', handleClearDraft);
      window.removeEventListener('burnnote:toggle-privacy', handleTogglePrivacy);
      window.removeEventListener('burnnote:generated-password', handleGeneratedPass);
    };
  }, []);

  // Keyboard shortcut listener: Ctrl+Enter / Cmd+Enter
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        if (!isSubmitting) {
          e.preventDefault();
          executeSubmit();
        }
      }
      if (e.key === 'Escape') {
        setErrorMessage(null);
      }
    };
    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [content, selectedFile, isSubmitting, enablePassword, password, confirmPassword, expiresInHours, burnAfterReadSeconds, isCodeSnippet, maxViews]);

  const executeSubmit = async () => {
    setErrorMessage(null);

    if (!content.trim() && !selectedFile) {
      setErrorMessage(t.form.emptyContentError);
      textareaRef.current?.focus();
      return;
    }

    if (content.length > planLimits.maxChars) {
      if (!isPro) {
        openProGateModal(t.proGate.reasonChars);
      } else {
        setErrorMessage(`Максимальна довжина нотатки для вашого плану: ${planLimits.maxChars.toLocaleString()} символів.`);
      }
      return;
    }

    if (enablePassword) {
      if (!password) {
        setErrorMessage(t.form.enterPasswordError);
        return;
      }
      if (password !== confirmPassword) {
        setErrorMessage(t.form.passwordsDoNotMatch);
        return;
      }
    }

    try {
      setIsSubmitting(true);
      setEncryptionStatus(t.form.statusGeneratingKey);

      // 1. Generate a single master key for all note assets
      const masterKey = await generateMasterKey();

      let attachedFilePayload: {
        name: string;
        type: string;
        size: number;
        data: string;
      } | null = null;

      if (selectedFile) {
        setEncryptionStatus(t.form.statusEncryptingFile);
        const encryptedFileResult = await encryptFile(selectedFile, masterKey);
        attachedFilePayload = {
          name: encryptedFileResult.fileName,
          type: encryptedFileResult.fileType,
          size: encryptedFileResult.fileSize,
          data: encryptedFileResult.encryptedBase64,
        };
      }

      // 2. Build complete payload containing text, code mode, metadata, and encrypted file
      const payloadToEncrypt = {
        text: content,
        isCodeSnippet,
        timestamp: new Date().toISOString(),
        burnAfterReadTimer: burnAfterReadSeconds,
        file: attachedFilePayload,
      };

      // 3. Encrypt the entire payload ONCE with the unified master key
      const { ciphertext } = await encryptNote(JSON.stringify(payloadToEncrypt), masterKey);

      let passwordHash: string | undefined = undefined;
      if (enablePassword && password) {
        setEncryptionStatus(t.form.statusHashingPassword);
        passwordHash = await hashPassword(password);
      }

      setEncryptionStatus(t.form.statusSending);

      const response = await createBurnNoteAction({
        ciphertext,
        maxViews: Number(maxViews),
        expiresInHours: Number(expiresInHours),
        passwordHash,
        filePath: selectedFile ? selectedFile.name : undefined,
        fileSizeBytes: selectedFile ? selectedFile.size : undefined,
      });

      if (!response.success || !response.noteId) {
        if ((response as any).termsRequired) {
          openTermsGate();
        }
        throw new Error(response.error || 'Failed to create note.');
      }

      setCreatedResult({
        noteId: response.noteId,
        encryptionKey: masterKey,
        maxViews: Number(maxViews),
        expiresInHours: Number(expiresInHours),
        hasPassword: enablePassword,
        hasFile: !!selectedFile,
        notice: response.notice,
      });
    } catch (err: any) {
      setErrorMessage(err.message || 'Error occurred while creating note.');
    } finally {
      setIsSubmitting(false);
      setEncryptionStatus('');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    executeSubmit();
  };

  const handleReset = () => {
    setContent('');
    setPassword('');
    setConfirmPassword('');
    setEnablePassword(false);
    setSelectedFile(null);
    setCreatedResult(null);
    setErrorMessage(null);
    setIsCodeSnippet(false);
    setIsPrivacyMasked(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  if (createdResult) {
    return <CreatedNoteModal {...createdResult} onReset={handleReset} />;
  }

  const lineCount = content ? content.split('\n').length : 1;

  return (
    <form 
      onSubmit={handleSubmit} 
      className="linear-card rounded-2xl border border-zinc-800/80 bg-[#0f0f12]/90 backdrop-blur-xl max-w-4xl mx-auto overflow-hidden shadow-2xl transition-all"
    >
      {/* Developer Terminal Bar with Mode Switcher & Real-time Indicator */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 border-b border-zinc-800/80 bg-zinc-950/60 font-mono text-xs">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-zinc-700/80" />
            <span className="w-2.5 h-2.5 rounded-full bg-zinc-700/80" />
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500/80" />
          </div>

          <span className="text-zinc-600 hidden sm:inline">|</span>

          {/* Mode Switcher: Plain Text vs Code / .env */}
          <div className="flex items-center p-0.5 rounded-lg bg-zinc-900 border border-zinc-800 text-[11px] font-mono">
            <button
              type="button"
              onClick={() => setIsCodeSnippet(false)}
              className={`flex items-center gap-1 px-2.5 py-0.5 rounded-md transition-colors ${
                !isCodeSnippet
                  ? 'bg-zinc-800 text-white font-semibold'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <FileCode className="w-3 h-3 text-zinc-400" />
              <span>Plain Text</span>
            </button>
            <button
              type="button"
              onClick={() => setIsCodeSnippet(true)}
              className={`flex items-center gap-1 px-2.5 py-0.5 rounded-md transition-colors ${
                isCodeSnippet
                  ? 'bg-indigo-950/80 text-indigo-300 font-semibold border border-indigo-500/30 shadow-[0_0_8px_rgba(99,102,241,0.2)]'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Code2 className="w-3 h-3 text-indigo-400" />
              <span>Code / .env</span>
            </button>
          </div>
        </div>

        {/* Right Info: Privacy Mask Toggle + Pulsing ZK Badge + Pro Badge */}
        <div className="flex items-center gap-2.5 text-[11px] text-zinc-400">
          {/* Privacy Blur Mask Toggle */}
          <button
            type="button"
            onClick={() => setIsPrivacyMasked(!isPrivacyMasked)}
            title="Privacy Mask (Anti-Shoulder Surfing)"
            className={`flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[11px] font-mono transition-colors ${
              isPrivacyMasked
                ? 'bg-amber-950/40 border-amber-500/40 text-amber-300'
                : 'bg-zinc-900/80 border-zinc-800 text-zinc-400 hover:text-zinc-200'
            }`}
          >
            {isPrivacyMasked ? (
              <>
                <EyeOff className="w-3 h-3 text-amber-400" />
                <span>Masked</span>
              </>
            ) : (
              <>
                <Eye className="w-3 h-3 text-zinc-500" />
                <span className="hidden sm:inline">Privacy Mask</span>
              </>
            )}
          </button>

          {isEnterprise ? (
            <span className="hidden sm:flex items-center gap-1 text-purple-300 bg-purple-950/40 border border-purple-500/30 px-2 py-0.5 rounded font-mono font-semibold">
              <Crown className="w-3 h-3" />
              ENTERPRISE • 500K
            </span>
          ) : isPro ? (
            <span className="hidden sm:flex items-center gap-1 text-amber-400 bg-amber-950/40 border border-amber-500/30 px-2 py-0.5 rounded font-mono font-semibold">
              <Crown className="w-3 h-3" />
              {t.form.pro100kBadge}
            </span>
          ) : (
            <span className="hidden md:inline text-zinc-500 font-mono">
              {t.form.freeMaxChars}
            </span>
          )}

          {/* Real-time Pulsing AES-256-GCM Badge */}
          <div className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-950/40 border border-emerald-500/30 text-emerald-400 font-mono text-[10px]">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse shrink-0" />
            <span className="font-semibold tracking-wider">AES-256-GCM • CLIENT-SIDE ONLY</span>
          </div>
        </div>
      </div>

      {/* Error Alert */}
      {errorMessage && (
        <motion.div
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          className="mx-5 mt-4 p-3.5 rounded-xl bg-red-950/30 border border-red-500/40 flex items-center gap-3 text-red-300 text-xs font-mono"
        >
          <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
          <span>{errorMessage}</span>
          <button 
            type="button" 
            onClick={() => setErrorMessage(null)} 
            className="ml-auto text-red-400 hover:text-red-200"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </motion.div>
      )}

      {/* Distraction-Free Monospace Editor with Privacy Masking */}
      <div className="relative">
        <textarea
          ref={textareaRef}
          id="note-content"
          value={content}
          onChange={(e) => setContent(e.target.value)}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
              e.preventDefault();
              executeSubmit();
            }
          }}
          rows={9}
          placeholder={isCodeSnippet ? "# Paste API keys, .env secrets, or code snippet here...\nDATABASE_URL=postgres://...\nJWT_SECRET=super_secret_key" : t.form.bodyPlaceholder}
          style={{
            filter: isPrivacyMasked ? 'blur(6px)' : 'none',
            userSelect: isPrivacyMasked ? 'none' : 'auto',
          }}
          className={`w-full bg-transparent px-6 py-5 text-sm font-mono text-zinc-100 placeholder-zinc-600 focus:outline-none resize-y leading-relaxed min-h-[220px] transition-all ${
            isCodeSnippet ? 'selection:bg-cyan-500/30 font-mono tracking-tight' : 'selection:bg-indigo-500/30'
          }`}
          autoFocus
        />

        {/* Mask Overlay banner if active */}
        {isPrivacyMasked && (
          <div
            onClick={() => setIsPrivacyMasked(false)}
            className="absolute inset-0 flex items-center justify-center bg-black/40 backdrop-blur-[2px] cursor-pointer group"
          >
            <div className="px-3 py-1.5 rounded-lg bg-zinc-900 border border-amber-500/40 text-amber-300 text-xs font-mono flex items-center gap-2 shadow-xl group-hover:scale-105 transition-transform">
              <Eye className="w-3.5 h-3.5" />
              <span>Privacy Mask Active (Click to Reveal)</span>
            </div>
          </div>
        )}

        {/* Live Line & Character Counter in lower right of editor */}
        <div className="absolute bottom-3 right-6 flex items-center gap-3 text-[11px] font-mono text-zinc-500 select-none pointer-events-none">
          <span>{t.form.linesPrefix} {lineCount}</span>
          <span>•</span>
          <span className={content.length > planLimits.maxChars ? 'text-red-400 font-bold' : ''}>
            {content.length.toLocaleString()} / {planLimits.maxChars.toLocaleString()} {t.form.charsSuffix}
          </span>
        </div>
      </div>

      {/* File Dropzone / Attached File Ribbon */}
      <div className="px-6 py-2 border-t border-zinc-800/60 bg-zinc-950/30">
        {!selectedFile ? (
          <div
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            className={`border border-dashed rounded-xl p-3 text-center cursor-pointer transition-all ${
              isDragging
                ? 'border-indigo-400 bg-indigo-950/20'
                : 'border-zinc-800 hover:border-zinc-700 bg-zinc-900/30 hover:bg-zinc-900/60'
            }`}
          >
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileChange}
              className="hidden"
            />
            <div className="flex items-center justify-center gap-2 text-xs font-mono text-zinc-400">
              <UploadCloud className="w-4 h-4 text-zinc-500" />
              <span>{t.form.dropzonePrompt}</span>
              <span className="text-indigo-400 underline underline-offset-4 font-medium">{t.form.dropzoneBrowse}</span>
              <span className="text-[10px] text-zinc-600">
                ({isEnterprise ? 'Enterprise: up to 250 MB' : isPro ? t.form.dropzoneProLimit : 'PRO / Enterprise only'})
              </span>
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-between p-2.5 px-3.5 rounded-xl bg-zinc-900/90 border border-zinc-800 text-xs font-mono">
            <div className="flex items-center gap-2.5 overflow-hidden">
              <Paperclip className="w-4 h-4 text-indigo-400 shrink-0" />
              <span className="text-zinc-200 font-medium truncate max-w-[280px] sm:max-w-md">
                {selectedFile.name}
              </span>
              <span className="text-[11px] text-zinc-500">
                ({formatBytes(selectedFile.size)})
              </span>
            </div>

            <button
              type="button"
              onClick={handleRemoveFile}
              className="p-1 rounded text-zinc-400 hover:text-red-400 hover:bg-red-500/10 transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Security Tags Bar & Options */}
      <div className="px-6 py-3.5 border-t border-zinc-800/80 bg-zinc-950/70 flex flex-wrap items-center justify-between gap-3 text-xs font-mono">
        {/* Left: Quick Policy Micro-Badges */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Burn-on-Read / Views Tag */}
          <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-orange-500/10 border border-orange-500/30 text-orange-400 text-[11px]">
            <Flame className="w-3 h-3 text-orange-400" />
            <span>{maxViews === 1 ? t.form.burnOnReadTag : `${maxViews} views max`}</span>
          </div>

          {/* Expiration Tag */}
          <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-zinc-900 border border-zinc-800 text-zinc-300 text-[11px]">
            <Clock className="w-3 h-3 text-zinc-400" />
            <span>{t.form.ttlTag} {expiresInHours < 1 ? `${Math.round(expiresInHours * 60)}${t.modal.minSuffix}` : `${expiresInHours}${t.modal.hoursShortSuffix}`}</span>
          </div>

          {/* Password Status Tag */}
          <button
            type="button"
            onClick={handleTogglePassword}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-[11px] transition-colors ${
              enablePassword 
                ? 'bg-amber-500/15 border-amber-500/40 text-amber-300' 
                : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Lock className="w-3 h-3" />
            <span>{enablePassword ? t.form.passwordProtectedTag : t.form.addPasswordTag}</span>
            {!isPro && (
              <span className="text-[9px] text-amber-400 uppercase font-bold ml-0.5">PRO</span>
            )}
          </button>

          {/* Advanced Settings Toggle */}
          <button
            type="button"
            onClick={() => setShowAdvanced(!showAdvanced)}
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] text-zinc-400 hover:text-zinc-200 transition-colors"
          >
            <span>{t.form.optionsBtn}</span>
            <ChevronDown className={`w-3 h-3 transition-transform ${showAdvanced ? 'rotate-180' : ''}`} />
          </button>
        </div>

        {/* Right: Submit Button with Linear / Vercel Developer Aesthetic */}
        <button
          type="submit"
          disabled={isSubmitting}
          className="ml-auto inline-flex items-center gap-2.5 px-5 py-2.5 rounded-xl bg-zinc-100 hover:bg-white text-zinc-950 font-medium text-xs font-mono shadow-md hover:shadow-lg disabled:opacity-50 disabled:cursor-not-allowed transition-all active:scale-[0.98]"
        >
          {isSubmitting ? (
            <>
              <div className="w-3.5 h-3.5 border-2 border-zinc-900 border-t-transparent rounded-full animate-spin" />
              <span>{encryptionStatus || t.form.submitting}</span>
            </>
          ) : (
            <>
              <KeyRound className="w-3.5 h-3.5 text-zinc-900" />
              <span>{t.form.createNoteBtn}</span>
              <kbd className="hidden sm:inline-block px-1.5 py-0.5 text-[10px] font-mono bg-zinc-300/80 text-zinc-800 rounded">
                ⌘↵
              </kbd>
            </>
          )}
        </button>
      </div>

      {/* Advanced Collapsible Settings Panel (Expandable Drawer) */}
      <AnimatePresence>
        {showAdvanced && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="border-t border-zinc-800/80 bg-zinc-950/95 p-5 space-y-4"
          >
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {/* TTL Selector */}
              <div className="space-y-1.5">
                <label className="text-xs font-mono text-zinc-300 flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-indigo-400" />
                    {t.form.ttlBeforeOpening}
                  </span>
                  {!isPro && <span className="text-[10px] text-amber-400 font-bold">PRO: 5m, 1h</span>}
                </label>
                <select
                  value={expiresInHours}
                  onChange={(e) => handleTtlChange(Number(e.target.value))}
                  className="w-full bg-[#0a0a0d] border border-zinc-800 rounded-lg px-3 py-2 text-xs font-mono text-zinc-200 focus:outline-none focus:border-zinc-700"
                >
                  <option value={24}>{t.form.ttlOption24h}</option>
                  <option value={0.0833}>{t.form.ttl5m} {!isPro ? t.form.proBadgeShort : ''}</option>
                  <option value={0.25}>{t.form.ttl15m} {!isPro ? t.form.proBadgeShort : ''}</option>
                  <option value={1}>{t.form.ttl1h} {!isPro ? t.form.proBadgeShort : ''}</option>
                  <option value={6}>{t.form.ttl6h} {!isPro ? t.form.proBadgeShort : ''}</option>
                  <option value={12}>{t.form.ttl12h} {!isPro ? t.form.proBadgeShort : ''}</option>
                  <option value={48}>48h {!isEnterprise ? '(ENT)' : ''}</option>
                  <option value={72}>72h {!isEnterprise ? '(ENT)' : ''}</option>
                </select>
              </div>

              {/* Max Views Selector (Free: 1, Pro: 1-5, Enterprise: 1-20) */}
              <div className="space-y-1.5">
                <label className="text-xs font-mono text-zinc-300 flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <Eye className="w-3.5 h-3.5 text-emerald-400" />
                    Max Views
                  </span>
                  {!isPro && <span className="text-[10px] text-amber-400 font-bold">PRO: 1–5</span>}
                  {isPro && !isEnterprise && <span className="text-[10px] text-purple-400 font-bold">ENT: up to 20</span>}
                </label>
                <select
                  value={maxViews}
                  onChange={(e) => handleMaxViewsChange(Number(e.target.value))}
                  className="w-full bg-[#0a0a0d] border border-zinc-800 rounded-lg px-3 py-2 text-xs font-mono text-zinc-200 focus:outline-none focus:border-zinc-700"
                >
                  <option value={1}>1 view (Burn on read)</option>
                  <option value={2}>2 views {!isPro ? t.form.proBadgeShort : ''}</option>
                  <option value={3}>3 views {!isPro ? t.form.proBadgeShort : ''}</option>
                  <option value={5}>5 views {!isPro ? t.form.proBadgeShort : ''}</option>
                  <option value={10}>10 views {!isEnterprise ? '(ENT)' : ''}</option>
                  <option value={20}>20 views {!isEnterprise ? '(ENT)' : ''}</option>
                </select>
              </div>

              {/* Screen Burn After Read Timer */}
              <div className="space-y-1.5">
                <label className="text-xs font-mono text-zinc-300 flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <Flame className="w-3.5 h-3.5 text-orange-400" />
                    {t.form.screenCountdown}
                  </span>
                  {!isPro && <span className="text-[10px] text-amber-400 font-bold">PRO: 1m, 1h</span>}
                </label>
                <select
                  value={burnAfterReadSeconds}
                  onChange={(e) => handleBurnAfterReadChange(Number(e.target.value))}
                  className="w-full bg-[#0a0a0d] border border-zinc-800 rounded-lg px-3 py-2 text-xs font-mono text-zinc-200 focus:outline-none focus:border-zinc-700"
                >
                  <option value={300}>{t.form.postReadOption5m}</option>
                  <option value={60}>{t.form.postReadOption1m} {!isPro ? t.form.proBadgeShort : ''}</option>
                  <option value={900}>{t.form.postReadOption15m} {!isPro ? t.form.proBadgeShort : ''}</option>
                  <option value={3600}>{t.form.postReadOption1h} {!isPro ? t.form.proBadgeShort : ''}</option>
                  <option value={0}>{t.form.postReadOptionManual} {!isPro ? t.form.proBadgeShort : ''}</option>
                </select>
              </div>
            </div>

            {/* Password Generator & inputs */}
            <div className="pt-3 border-t border-zinc-900 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-mono text-zinc-300 flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5 text-amber-400" />
                  <span>PBKDF2 Master Protection</span>
                </div>

                {/* 1-Click Cryptographic Password Generator */}
                <button
                  type="button"
                  onClick={handleGeneratePassword}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-mono border transition-all ${
                    generatedCopied
                      ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-300 shadow-[0_0_10px_rgba(16,185,129,0.2)]'
                      : 'bg-zinc-900 border-zinc-800 text-zinc-300 hover:text-white hover:bg-zinc-850 hover:border-zinc-700'
                  }`}
                >
                  {generatedCopied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Copied 24-char password!</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                      <span>Generate Password (24 chars)</span>
                    </>
                  )}
                </button>
              </div>

              {enablePassword && (
                <motion.div
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1"
                >
                  <div className="space-y-1">
                    <label className="text-[11px] font-mono text-zinc-400">{t.form.passphraseLabel}</label>
                    <input
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={t.form.passphrasePlaceholder}
                      className="w-full bg-[#0a0a0d] border border-zinc-800 rounded-lg px-3 py-2 text-xs font-mono text-zinc-200 focus:outline-none focus:border-indigo-500"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-mono text-zinc-400">{t.form.passphraseConfirmLabel}</label>
                    <input
                      type="password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder={t.form.passphraseRepeatPlaceholder}
                      className="w-full bg-[#0a0a0d] border border-zinc-800 rounded-lg px-3 py-2 text-xs font-mono text-zinc-200 focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                </motion.div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </form>
  );
}
