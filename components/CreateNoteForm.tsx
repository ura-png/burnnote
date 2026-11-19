'use client';

import React, { useState, useRef, useEffect } from 'react';
import { useRouter } from 'next/navigation';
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
import { encryptNote, hashPassword, encryptFileToBlob, generateMasterKey, generateSecurePassword } from '@/lib/security-and-crypto';
import { createBurnNoteAction } from '@/app/actions';
import { formatBytes } from '@/lib/utils';
import CreatedNoteModal from './CreatedNoteModal';
import { useLanguage } from '@/context/LanguageContext';
import { useAuth } from '@/context/AuthContext';
import { useModals } from '@/context/ModalContext';

export default function CreateNoteForm() {
  const router = useRouter();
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
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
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

  const uploadEncryptedBlobToSignedUrl = (
    signedUrl: string,
    blob: Blob,
    onProgress: (pct: number) => void
  ): Promise<void> => {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('PUT', signedUrl, true);
      xhr.setRequestHeader('Content-Type', 'application/octet-stream');
      xhr.setRequestHeader('x-upsert', 'false');
      xhr.upload.onprogress = (ev) => {
        if (ev.lengthComputable && ev.total > 0) {
          onProgress(Math.min(100, Math.round((ev.loaded / ev.total) * 100)));
        }
      };
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          onProgress(100);
          resolve();
        } else {
          reject(new Error(`Storage upload failed (HTTP ${xhr.status}).`));
        }
      };
      xhr.onerror = () => reject(new Error('Network error uploading encrypted blob to Storage.'));
      xhr.send(blob);
    });
  };

  const executeSubmit = async () => {
    setErrorMessage(null);
    setUploadProgress(null);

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

      // 1. Generate a single master key for all note assets (stays only in #key= fragment)
      const masterKey = await generateMasterKey();

      let fileMetaPayload: {
        storage: 'supabase';
        name: string;
        type: string;
        size: number;
        encryptedSize: number;
      } | null = null;
      let storageNoteId: string | undefined = undefined;
      let storageFilePath: string | undefined = undefined;
      let storageFileSizeBytes: number | undefined = undefined;
      let uploadProofToken: string | undefined = undefined;

      if (selectedFile) {
        // 1A. Encrypt file locally as raw binary AES-256-GCM blob (zero Base64 bloat)
        setEncryptionStatus(t.form.statusEncryptingFile);
        const encryptedFileResult = await encryptFileToBlob(selectedFile, masterKey);

        // 1B. Request short-lived Signed Upload URL from server (enforces plan, Terms Gate, Upstash RL)
        setEncryptionStatus('Authorizing encrypted Storage slot...');
        const uploadRes = await fetch('/api/files/upload-url', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ fileSizeBytes: encryptedFileResult.encryptedSizeBytes }),
        });
        const uploadJson = await uploadRes.json().catch(() => ({}));

        if (!uploadRes.ok || !uploadJson.success || !uploadJson.signedUrl) {
          if (uploadJson.termsRequired) {
            openTermsGate();
          }
          throw new Error(uploadJson.error || 'Failed to obtain encrypted Storage upload URL.');
        }

        // 1C. Upload encrypted binary blob DIRECTLY to Supabase Storage (bypasses Vercel 4.5MB limit)
        setUploadProgress(0);
        setEncryptionStatus('Uploading encrypted blob (0%)...');
        await uploadEncryptedBlobToSignedUrl(
          uploadJson.signedUrl,
          encryptedFileResult.encryptedBlob,
          (pct) => {
            setUploadProgress(pct);
            setEncryptionStatus(`Uploading encrypted blob (${pct}%)...`);
          }
        );

        storageNoteId = uploadJson.noteId;
        storageFilePath = uploadJson.filePath;
        storageFileSizeBytes = encryptedFileResult.encryptedSizeBytes;
        uploadProofToken = uploadJson.uploadProofToken;

        fileMetaPayload = {
          storage: 'supabase',
          name: encryptedFileResult.fileName,
          type: encryptedFileResult.fileType,
          size: encryptedFileResult.fileSize,
          encryptedSize: encryptedFileResult.encryptedSizeBytes,
        };
      }

      // 2. Build lightweight payload (file binary is already in Storage; only encrypted metadata goes in DB)
      const payloadToEncrypt = {
        text: content,
        isCodeSnippet,
        timestamp: new Date().toISOString(),
        burnAfterReadTimer: burnAfterReadSeconds,
        fileMeta: fileMetaPayload,
      };

      // 3. Encrypt the note JSON with the unified master key (v3:<iv>:<cipher>)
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
        filePath: storageFilePath,
        fileSizeBytes: storageFileSizeBytes,
        preAllocatedNoteId: storageNoteId,
        uploadProofToken,
      });

      if (!response.success || !response.noteId) {
        if ((response as any).termsRequired) {
          openTermsGate();
        }
        throw new Error(response.error || 'Failed to create note.');
      }

      const payload = {
        noteId: response.noteId,
        encryptionKey: masterKey,
        maxViews: Number(maxViews),
        expiresInHours: Number(expiresInHours),
        hasPassword: enablePassword,
        hasFile: !!selectedFile,
        notice: response.notice,
      };

      // Route to /created via ephemeral sessionStorage (key never touches server)
      let routedToCreated = false;
      try {
        sessionStorage.setItem('burnnote_created_payload', JSON.stringify(payload));
        router.push('/created');
        routedToCreated = true;
      } catch {}

      if (!routedToCreated) {
        setCreatedResult(payload);
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Error occurred while creating note.');
    } finally {
      setIsSubmitting(false);
      setEncryptionStatus('');
      setUploadProgress(null);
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
  const charRatio = Math.min(100, (content.length / Math.max(1, planLimits.maxChars)) * 100);
  const isOverLimit = content.length > planLimits.maxChars;

  return (
    <form
      onSubmit={handleSubmit}
      className="astrix-card cyber-card-glow rounded-2xl max-w-4xl mx-auto overflow-hidden shadow-2xl transition-all"
    >
      {/* Astrix Terminal Bar with Mode Switcher & Real-time Indicator */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 border-b border-white/10 bg-[#090A0F]/75 font-mono text-xs">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#FF2E54]/80" />
            <span className="w-2.5 h-2.5 rounded-full bg-amber-400/80" />
            <span className="w-2.5 h-2.5 rounded-full bg-[#00FF87] shadow-[0_0_8px_#00FF87]" />
          </div>

          <span className="text-white/15 hidden sm:inline">|</span>

          {/* Mode Switcher: Plain Text vs Code / .env */}
          <div className="flex items-center p-0.5 rounded-lg bg-[#0D0E15] border border-white/10 text-[11px] font-mono">
            <button
              type="button"
              onClick={() => setIsCodeSnippet(false)}
              className={`flex items-center gap-1 px-2.5 py-0.5 rounded-md transition-colors ${
                !isCodeSnippet
                  ? 'bg-white/10 text-white font-semibold'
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
                  ? 'bg-[#00F0FF]/15 text-[#00F0FF] font-semibold border border-[#00F0FF]/35 shadow-[0_0_10px_rgba(0,240,255,0.2)]'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Code2 className="w-3 h-3 text-[#00F0FF]" />
              <span>Code / .env</span>
            </button>
          </div>
        </div>

        {/* Right Info: Privacy Mask Toggle + Pulsing ZK Badge + Plan Badge */}
        <div className="flex items-center gap-2.5 text-[11px] text-zinc-400">
          {/* Privacy Blur Mask Toggle */}
          <button
            type="button"
            onClick={() => setIsPrivacyMasked(!isPrivacyMasked)}
            title="Privacy Mask (Anti-Shoulder Surfing)"
            className={`flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[11px] font-mono transition-colors ${
              isPrivacyMasked
                ? 'bg-[#FF2E54]/15 border-[#FF2E54]/40 text-[#FF2E54]'
                : 'bg-[#0D0E15] border-white/10 text-zinc-400 hover:text-zinc-200'
            }`}
          >
            {isPrivacyMasked ? (
              <>
                <EyeOff className="w-3 h-3 text-[#FF2E54]" />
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
            <span className="hidden sm:flex items-center gap-1 text-[#00F0FF] bg-[#00F0FF]/10 border border-[#00F0FF]/30 px-2 py-0.5 rounded font-mono font-semibold">
              <Crown className="w-3 h-3" />
              ENTERPRISE • 500K
            </span>
          ) : isPro ? (
            <span className="hidden sm:flex items-center gap-1 text-[#00FF87] bg-[#00FF87]/10 border border-[#00FF87]/30 px-2 py-0.5 rounded font-mono font-semibold">
              <Crown className="w-3 h-3" />
              {t.form.pro100kBadge}
            </span>
          ) : (
            <span className="hidden md:inline text-zinc-500 font-mono">
              {t.form.freeMaxChars}
            </span>
          )}

          {/* Real-time Pulsing AES-256-GCM Badge */}
          <div className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#00FF87]/10 border border-[#00FF87]/30 text-[#00FF87] font-mono text-[10px]">
            <span className="w-1.5 h-1.5 rounded-full bg-[#00FF87] animate-pulse shrink-0" />
            <span className="font-semibold tracking-wider">AES-256-GCM • ZERO-KNOWLEDGE</span>
          </div>
        </div>
      </div>

      {/* Error Alert */}
      {errorMessage && (
        <motion.div
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          className="mx-5 mt-4 p-3.5 rounded-xl bg-[#FF2E54]/10 border border-[#FF2E54]/40 flex items-center gap-3 text-[#FF2E54] text-xs font-mono"
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span className="text-rose-200">{errorMessage}</span>
          <button
            type="button"
            onClick={() => setErrorMessage(null)}
            className="ml-auto text-[#FF2E54] hover:text-white"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </motion.div>
      )}

      {/* Distraction-Free Monospace Editor with Privacy Masking */}
      <div className="relative bg-[#0D0E15]/40">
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
          placeholder={
            isCodeSnippet
              ? '# Paste API keys, .env secrets, or code snippet here...\nDATABASE_URL=postgres://...\nJWT_SECRET=super_secret_key'
              : t.form.bodyPlaceholder
          }
          style={{
            filter: isPrivacyMasked ? 'blur(6px)' : 'none',
            userSelect: isPrivacyMasked ? 'none' : 'auto',
          }}
          className={`w-full bg-transparent px-6 py-5 pb-10 text-sm font-mono text-zinc-100 placeholder-zinc-600 focus:outline-none resize-y leading-relaxed min-h-[220px] transition-all ${
            isCodeSnippet ? 'selection:bg-[#00F0FF]/25 tracking-tight' : 'selection:bg-[#00FF87]/25'
          }`}
          autoFocus
        />

        {/* Mask Overlay banner if active */}
        {isPrivacyMasked && (
          <div
            onClick={() => setIsPrivacyMasked(false)}
            className="absolute inset-0 flex items-center justify-center bg-[#090A0F]/60 backdrop-blur-[2px] cursor-pointer group"
          >
            <div className="px-3.5 py-2 rounded-lg bg-[#0D0E15] border border-[#FF2E54]/40 text-[#FF2E54] text-xs font-mono flex items-center gap-2 shadow-xl group-hover:scale-105 transition-transform">
              <Eye className="w-3.5 h-3.5" />
              <span>Privacy Mask Active (Click to Reveal)</span>
            </div>
          </div>
        )}

        {/* Live Line & Character Counter + Astrix Limit Bar */}
        <div className="absolute bottom-2.5 left-6 right-6 flex items-center justify-between gap-4 text-[11px] font-mono text-zinc-500 select-none pointer-events-none">
          <div className="hidden sm:flex items-center gap-2 flex-1 max-w-[180px]">
            <div className="w-full h-1 rounded-full bg-white/10 overflow-hidden">
              <div
                className={`h-full transition-all duration-150 ${
                  isOverLimit
                    ? 'bg-[#FF2E54]'
                    : charRatio > 80
                    ? 'bg-amber-400'
                    : 'bg-gradient-to-r from-[#00FF87] to-[#00F0FF]'
                }`}
                style={{ width: `${charRatio}%` }}
              />
            </div>
          </div>
          <div className="ml-auto flex items-center gap-3">
            <span>{t.form.linesPrefix} {lineCount}</span>
            <span>•</span>
            <span className={isOverLimit ? 'text-[#FF2E54] font-bold' : 'text-zinc-400'}>
              {content.length.toLocaleString()} / {planLimits.maxChars.toLocaleString()} {t.form.charsSuffix}
            </span>
          </div>
        </div>
      </div>

      {/* File Dropzone / Attached File Ribbon */}
      <div className="px-6 py-2.5 border-t border-white/10 bg-[#090A0F]/45">
        {!selectedFile ? (
          <div
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            className={`border border-dashed rounded-xl p-3 text-center cursor-pointer transition-all ${
              isDragging
                ? 'border-[#00F0FF] bg-[#00F0FF]/10 shadow-[0_0_16px_rgba(0,240,255,0.15)]'
                : 'border-white/15 hover:border-[#00F0FF]/40 bg-[#0D0E15]/50 hover:bg-[#0D0E15]/80'
            }`}
          >
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileChange}
              className="hidden"
            />
            <div className="flex flex-wrap items-center justify-center gap-2 text-xs font-mono text-zinc-400">
              <UploadCloud className="w-4 h-4 text-[#00F0FF]" />
              <span>{t.form.dropzonePrompt}</span>
              <span className="text-[#00FF87] underline underline-offset-4 font-medium">
                {t.form.dropzoneBrowse}
              </span>
              <span className="text-[10px] text-zinc-500">
                ({isEnterprise ? 'Enterprise: up to 250 MB' : isPro ? t.form.dropzoneProLimit : 'PRO / Enterprise only'})
              </span>
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            <div className="flex items-center justify-between p-2.5 px-3.5 rounded-xl bg-[#0D0E15] border border-[#00F0FF]/30 text-xs font-mono">
              <div className="flex items-center gap-2.5 overflow-hidden">
                <Paperclip className="w-4 h-4 text-[#00F0FF] shrink-0" />
                <span className="text-zinc-200 font-medium truncate max-w-[280px] sm:max-w-md">
                  {selectedFile.name}
                </span>
                <span className="text-[11px] text-zinc-500">
                  ({formatBytes(selectedFile.size)}) • Direct Zero-Knowledge Storage
                </span>
              </div>

              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleRemoveFile}
                className="p-1 rounded text-zinc-400 hover:text-[#FF2E54] hover:bg-[#FF2E54]/10 transition-colors disabled:opacity-40"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            {uploadProgress !== null && (
              <div className="space-y-1 font-mono">
                <div className="flex items-center justify-between text-[10px] text-[#00F0FF]">
                  <span>AES-256-GCM Binary Upload → Private Storage</span>
                  <span>{uploadProgress}%</span>
                </div>
                <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-[#00F0FF] to-[#00FF87] transition-all duration-150"
                    style={{ width: `${uploadProgress}%` }}
                  />
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Security Tags Bar & Options */}
      <div className="px-6 py-3.5 border-t border-white/10 bg-[#090A0F]/80 flex flex-wrap items-center justify-between gap-3 text-xs font-mono">
        {/* Left: Quick Policy Micro-Badges */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Burn-on-Read / Views Tag */}
          <button
            type="button"
            onClick={() => setShowAdvanced(true)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#FF2E54]/10 border border-[#FF2E54]/30 text-[#FF2E54] text-[11px] hover:bg-[#FF2E54]/15 transition-colors"
          >
            <Flame className="w-3 h-3" />
            <span>{maxViews === 1 ? t.form.burnOnReadTag : `${maxViews} views max`}</span>
          </button>

          {/* Expiration Tag */}
          <button
            type="button"
            onClick={() => setShowAdvanced(true)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#0D0E15] border border-white/10 hover:border-[#00F0FF]/30 text-zinc-300 text-[11px] transition-colors"
          >
            <Clock className="w-3 h-3 text-[#00F0FF]" />
            <span>
              {t.form.ttlTag}{' '}
              {expiresInHours < 1
                ? `${Math.round(expiresInHours * 60)}${t.modal.minSuffix}`
                : `${expiresInHours}${t.modal.hoursShortSuffix}`}
            </span>
          </button>

          {/* Password Status Tag */}
          <button
            type="button"
            onClick={handleTogglePassword}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-[11px] transition-colors ${
              enablePassword
                ? 'bg-[#00FF87]/15 border-[#00FF87]/40 text-[#00FF87]'
                : 'bg-[#0D0E15] border-white/10 text-zinc-400 hover:text-zinc-200 hover:border-white/20'
            }`}
          >
            <Lock className="w-3 h-3" />
            <span>{enablePassword ? t.form.passwordProtectedTag : t.form.addPasswordTag}</span>
            {!isPro && (
              <span className="text-[9px] text-[#00F0FF] uppercase font-bold ml-0.5">PRO</span>
            )}
          </button>

          {/* Advanced Settings Toggle */}
          <button
            type="button"
            onClick={() => setShowAdvanced(!showAdvanced)}
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] text-zinc-400 hover:text-[#00F0FF] transition-colors"
          >
            <span>{t.form.optionsBtn}</span>
            <ChevronDown className={`w-3 h-3 transition-transform ${showAdvanced ? 'rotate-180' : ''}`} />
          </button>
        </div>

        {/* Right: Astrix Cyber-Green Submit Button */}
        <button
          type="submit"
          disabled={isSubmitting}
          className="ml-auto inline-flex items-center gap-2.5 px-5 py-2.5 rounded-xl astrix-btn-primary text-xs font-mono disabled:opacity-50 disabled:cursor-not-allowed active:scale-[0.98]"
        >
          {isSubmitting ? (
            <>
              <div className="w-3.5 h-3.5 border-2 border-[#090A0F] border-t-transparent rounded-full animate-spin" />
              <span>{encryptionStatus || t.form.submitting}</span>
            </>
          ) : (
            <>
              <KeyRound className="w-3.5 h-3.5" />
              <span>{t.form.createNoteBtn}</span>
              <kbd className="hidden sm:inline-block px-1.5 py-0.5 text-[10px] font-mono bg-[#090A0F]/20 text-[#090A0F] rounded font-bold">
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
            className="border-t border-white/10 bg-[#090A0F]/95 p-5 space-y-4 overflow-hidden"
          >
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {/* TTL Selector */}
              <div className="space-y-1.5">
                <label className="text-xs font-mono text-zinc-300 flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-[#00F0FF]" />
                    {t.form.ttlBeforeOpening}
                  </span>
                  {!isPro && <span className="text-[10px] text-[#00F0FF] font-bold">PRO: 5m–24h</span>}
                </label>
                <select
                  value={expiresInHours}
                  onChange={(e) => handleTtlChange(Number(e.target.value))}
                  className="w-full bg-[#0D0E15] border border-white/10 rounded-lg px-3 py-2 text-xs font-mono text-zinc-200 focus:outline-none focus:border-[#00F0FF]"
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
                    <Eye className="w-3.5 h-3.5 text-[#00FF87]" />
                    Max Views
                  </span>
                  {!isPro && <span className="text-[10px] text-[#00FF87] font-bold">PRO: 1–5</span>}
                  {isPro && !isEnterprise && <span className="text-[10px] text-[#00F0FF] font-bold">ENT: up to 20</span>}
                </label>
                <select
                  value={maxViews}
                  onChange={(e) => handleMaxViewsChange(Number(e.target.value))}
                  className="w-full bg-[#0D0E15] border border-white/10 rounded-lg px-3 py-2 text-xs font-mono text-zinc-200 focus:outline-none focus:border-[#00FF87]"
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
                    <Flame className="w-3.5 h-3.5 text-[#FF2E54]" />
                    {t.form.screenCountdown}
                  </span>
                  {!isPro && <span className="text-[10px] text-[#FF2E54] font-bold">PRO: 1m, 1h</span>}
                </label>
                <select
                  value={burnAfterReadSeconds}
                  onChange={(e) => handleBurnAfterReadChange(Number(e.target.value))}
                  className="w-full bg-[#0D0E15] border border-white/10 rounded-lg px-3 py-2 text-xs font-mono text-zinc-200 focus:outline-none focus:border-[#FF2E54]"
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
            <div className="pt-3 border-t border-white/10 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-mono text-zinc-300 flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5 text-[#00FF87]" />
                  <span>PBKDF2-SHA256 Master Protection (600,000 iters)</span>
                </div>

                {/* 1-Click Cryptographic Password Generator */}
                <button
                  type="button"
                  onClick={handleGeneratePassword}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-mono border transition-all ${
                    generatedCopied
                      ? 'bg-[#00FF87]/15 border-[#00FF87]/40 text-[#00FF87]'
                      : 'bg-[#0D0E15] border-white/10 text-zinc-300 hover:text-white hover:border-[#00F0FF]/40'
                  }`}
                >
                  {generatedCopied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#00FF87]" />
                      <span>Copied 24-char password!</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3.5 h-3.5 text-[#00F0FF]" />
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
                      className="w-full bg-[#0D0E15] border border-white/10 rounded-lg px-3 py-2 text-xs font-mono text-zinc-200 focus:outline-none focus:border-[#00FF87]"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-mono text-zinc-400">{t.form.passphraseConfirmLabel}</label>
                    <input
                      type="password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder={t.form.passphraseRepeatPlaceholder}
                      className="w-full bg-[#0D0E15] border border-white/10 rounded-lg px-3 py-2 text-xs font-mono text-zinc-200 focus:outline-none focus:border-[#00FF87]"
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
