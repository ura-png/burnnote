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
  FileText,
  AlertCircle,
  UploadCloud,
  KeyRound,
  Eye,
  EyeOff,
  ChevronDown,
  Sparkles,
  Check,
  Code2,
  ShieldCheck,
} from 'lucide-react';
import {
  encryptNote,
  hashPassword,
  encryptFileToBlob,
  generateMasterKey,
  generateSecurePassword,
  derivePasswordCombinedMasterKey,
  extractSaltFromPasswordHash,
  inspectFileSecurity,
  sanitizeAttachmentFilename,
  detectSensitiveSecrets,
  evaluatePasswordStrength,
  detectInvisibleTrojanChars,
  stripInvisibleTrojanChars,
} from '@/lib/security-and-crypto';
import { createBurnNoteAction, acceptTermsAction } from '@/app/actions';
import { fetchAndSolvePowChallenge } from '@/lib/pow-client';
import { formatBytes } from '@/lib/utils';
import CreatedNoteModal from './CreatedNoteModal';
import { useLanguage } from '@/context/LanguageContext';
import { useAuth } from '@/context/AuthContext';
import { useModals, TERMS_STORAGE_KEY } from '@/context/ModalContext';

export default function CreateNoteForm() {
  const router = useRouter();
  const { t, lang } = useLanguage();
  const { user, isPro, isEnterprise, planLimits, openProGateModal } = useAuth();
  const { openTerms, openTermsGate } = useModals();
  const [content, setContent] = useState('');
  const [honeypotWebsite, setHoneypotWebsite] = useState('');
  const [isCodeSnippet, setIsCodeSnippet] = useState(false);
  const [isPrivacyMasked, setIsPrivacyMasked] = useState(false);
  const [expiresInHours, setExpiresInHours] = useState(24);
  const [burnAfterReadSeconds, setBurnAfterReadSeconds] = useState<number>(300); // 5 minutes default
  const [maxViews, setMaxViews] = useState<number>(1); // Free: 1, Pro: 1-5, Enterprise: 1-20
  const [enablePassword, setEnablePassword] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNotePassword, setShowNotePassword] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [generatedCopied, setGeneratedCopied] = useState(false);
  // Sender-enforced recipient viewer policies (encrypted end-to-end inside v4 AAD payload)
  const [noCopyMode, setNoCopyMode] = useState(false);
  const [requireHoldToPeek, setRequireHoldToPeek] = useState(false);
  const [decoyText, setDecoyText] = useState('');

  // Status & states
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [encryptionStatus, setEncryptionStatus] = useState<string>('');
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Result state
  const [createdResult, setCreatedResult] = useState<{
    noteId: string;
    encryptionKey: string;
    burnToken?: string;
    maxViews: number;
    expiresInHours: number;
    hasPassword: boolean;
    hasFile: boolean;
    notice?: string;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const isSubmittingRef = useRef(false);
  const generatedPassTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    try {
      const prefill = sessionStorage.getItem('burnnote_prefill_draft');
      if (prefill) {
        sessionStorage.removeItem('burnnote_prefill_draft');
        setContent(prefill);
      }
    } catch {}
    return () => {
      if (generatedPassTimerRef.current) {
        clearTimeout(generatedPassTimerRef.current);
        generatedPassTimerRef.current = null;
      }
    };
  }, []);

  // Keep form state within current plan limits if the user logs out or downgrades plan
  useEffect(() => {
    if (expiresInHours > planLimits.maxTtlHours) {
      setExpiresInHours(planLimits.maxTtlHours);
    }
    const maxAllowedViews = planLimits.allowedViews[planLimits.allowedViews.length - 1] || 1;
    if (maxViews > maxAllowedViews) {
      setMaxViews(maxAllowedViews);
    }
    if (!planLimits.allowPassword && enablePassword) {
      setEnablePassword(false);
      setPassword('');
      setConfirmPassword('');
    }
    if (selectedFile && selectedFile.size > planLimits.maxFileSizeBytes) {
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }, [planLimits]);

  const validateAndSetFile = async (file: File) => {
    if (planLimits.maxFileSizeBytes <= 0) {
      openProGateModal(t.proGate.reasonFile);
      return;
    }
    if (file.size > planLimits.maxFileSizeBytes) {
      const maxMb = Math.round(planLimits.maxFileSizeBytes / (1024 * 1024));
      setErrorMessage(
        lang === 'uk'
          ? `Розмір файлу перевищує ліміт вашого тарифу (макс. ${maxMb} МБ).`
          : lang === 'pl'
          ? `Rozmiar pliku przekracza limit planu (maks. ${maxMb} MB).`
          : lang === 'de'
          ? `Dateigröße überschreitet das Tariflimit (max. ${maxMb} MB).`
          : `File size exceeds your plan limit (max ${maxMb} MB).`
      );
      if (!isPro) {
        openProGateModal(t.proGate.reasonFile);
      }
      return;
    }

    // Security inspection: Magic Bytes + dangerous executable / extension spoofing shield (fail-closed)
    try {
      const inspection = await inspectFileSecurity(file, file.name);
      if (!inspection.safeToUpload) {
        setErrorMessage(
          inspection.warningReason ||
            'Цей тип файлу заблоковано політикою безпеки (потенційно небезпечний виконуваний файл).'
        );
        if (fileInputRef.current) fileInputRef.current.value = '';
        return;
      }
    } catch {
      setErrorMessage(
        lang === 'uk'
          ? 'Не вдалося перевірити безпеку файлу. Завантаження заблоковано.'
          : 'Unable to verify file security. Upload blocked.'
      );
      if (fileInputRef.current) fileInputRef.current.value = '';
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
    setBurnAfterReadSeconds(seconds);
  };

  const handleTogglePassword = () => {
    if (!planLimits.allowPassword && !enablePassword) {
      openProGateModal(t.proGate.reasonPassword);
      return;
    }
    setEnablePassword(!enablePassword);
    if (!enablePassword) {
      setShowAdvanced(true);
    }
  };

  const handleGeneratePassword = () => {
    if (!planLimits.allowPassword) {
      openProGateModal(t.proGate.reasonPassword);
      return;
    }
    const generated = generateSecurePassword(24);
    setPassword(generated);
    setConfirmPassword(generated);
    setEnablePassword(true);
    setShowAdvanced(true);
    navigator.clipboard?.writeText(generated).catch(() => {});
    // Auto-clear generated password from OS clipboard after 30 seconds
    if (generatedPassTimerRef.current) clearTimeout(generatedPassTimerRef.current);
    generatedPassTimerRef.current = setTimeout(() => {
      navigator.clipboard?.writeText('').catch(() => {});
      generatedPassTimerRef.current = null;
    }, 30_000);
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
        if (!planLimits.allowPassword) {
          openProGateModal(t.proGate.reasonPassword);
          return;
        }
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
  }, [planLimits.allowPassword, openProGateModal, t.proGate.reasonPassword]);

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
  }, [
    content,
    selectedFile,
    isSubmitting,
    enablePassword,
    password,
    confirmPassword,
    expiresInHours,
    burnAfterReadSeconds,
    isCodeSnippet,
    maxViews,
  ]);

  const uploadEncryptedBlobToSignedUrl = (
    signedUrl: string,
    blob: Blob,
    onProgress: (pct: number) => void
  ): Promise<void> => {
    return new Promise((resolve, reject) => {
      if (typeof signedUrl !== 'string' || !signedUrl.startsWith('https://')) {
        reject(new Error('Invalid encrypted storage upload URL.'));
        return;
      }
      const xhr = new XMLHttpRequest();
      xhr.open('PUT', signedUrl, true);
      xhr.timeout = 120_000;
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
      xhr.ontimeout = () => reject(new Error('Timed out uploading encrypted blob to Storage.'));
      xhr.onerror = () => reject(new Error('Network error uploading encrypted blob to Storage.'));
      xhr.send(blob);
    });
  };

  const executeSubmit = async () => {
    if (isSubmittingRef.current) return;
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
        setErrorMessage(
          `Максимальна довжина нотатки для вашого плану: ${planLimits.maxChars.toLocaleString()} символів.`
        );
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

    // Implicit Terms acceptance: mark locally on submit without blocking first-time guests
    if (!user) {
      try {
        localStorage.setItem(TERMS_STORAGE_KEY, 'true');
      } catch {}
    }

    try {
      isSubmittingRef.current = true;
      setIsSubmitting(true);
      setEncryptionStatus(t.form.statusGeneratingKey);

      // 1. Generate a single 256-bit URL master key for the shareable link (#key= fragment)
      const masterKey = await generateMasterKey();

      // 1B. If password protection is enabled, derive the password verification hash + cryptographically
      //     mix the password into the AES-256-GCM encryption key so decryption is mathematically impossible without the password
      let passwordHash: string | undefined = undefined;
      let effectiveEncryptionKey = masterKey;
      if (enablePassword && password) {
        setEncryptionStatus(t.form.statusHashingPassword);
        passwordHash = await hashPassword(password);
        const saltInfo = extractSaltFromPasswordHash(passwordHash);
        if (saltInfo) {
          effectiveEncryptionKey = await derivePasswordCombinedMasterKey(
            masterKey,
            password,
            saltInfo.saltB64,
            saltInfo.iterations
          );
        }
      }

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
        const encryptedFileResult = await encryptFileToBlob(selectedFile, effectiveEncryptionKey);

        // 1B. Request short-lived Signed Upload URL from server (enforces plan, Terms Gate, Upstash RL)
        setEncryptionStatus(
          lang === 'uk'
            ? 'Підготовка захищеного сховища...'
            : lang === 'pl'
            ? 'Przygotowanie bezpiecznego magazynu...'
            : lang === 'de'
            ? 'Sicherer Speicher wird vorbereitet...'
            : 'Preparing encrypted storage...'
        );
        let uploadRes = await fetch('/api/files/upload-url', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ fileSizeBytes: encryptedFileResult.encryptedSizeBytes }),
        });
        let uploadJson = await uploadRes.json().catch(() => ({}));

        if ((!uploadRes.ok || !uploadJson.success) && uploadJson.termsRequired) {
          let acceptedLocally = false;
          try {
            acceptedLocally = localStorage.getItem(TERMS_STORAGE_KEY) === 'true';
          } catch {}
          if (acceptedLocally) {
            await acceptTermsAction().catch(() => {});
            uploadRes = await fetch('/api/files/upload-url', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ fileSizeBytes: encryptedFileResult.encryptedSizeBytes }),
            });
            uploadJson = await uploadRes.json().catch(() => ({}));
          }
        }

        if (!uploadRes.ok || !uploadJson.success || !uploadJson.signedUrl) {
          if (uploadJson.termsRequired) {
            openTermsGate();
          }
          throw new Error(uploadJson.error || 'Failed to obtain encrypted Storage upload URL.');
        }

        // 1C. Upload encrypted binary blob DIRECTLY to Supabase Storage (bypasses Vercel 4.5MB limit)
        setUploadProgress(0);
        const uploadLabel =
          lang === 'uk'
            ? 'Завантаження зашифрованого файлу'
            : lang === 'pl'
            ? 'Przesyłanie zaszyfrowanego pliku'
            : lang === 'de'
            ? 'Verschlüsselte Datei wird hochgeladen'
            : 'Uploading encrypted file';
        setEncryptionStatus(`${uploadLabel} (0%)...`);
        await uploadEncryptedBlobToSignedUrl(
          uploadJson.signedUrl,
          encryptedFileResult.encryptedBlob,
          (pct) => {
            setUploadProgress(pct);
            setEncryptionStatus(`${uploadLabel} (${pct}%)...`);
          }
        );

        storageNoteId = uploadJson.noteId;
        storageFilePath = uploadJson.filePath;
        storageFileSizeBytes = encryptedFileResult.encryptedSizeBytes;
        uploadProofToken = uploadJson.uploadProofToken;

        fileMetaPayload = {
          storage: 'supabase',
          name: sanitizeAttachmentFilename(encryptedFileResult.fileName),
          type: encryptedFileResult.fileType,
          size: encryptedFileResult.fileSize,
          encryptedSize: encryptedFileResult.encryptedSizeBytes,
        };
      }

      // 2. Build lightweight payload (file binary is already in Storage; only encrypted metadata & viewer policies go in DB)
      const trimmedDecoy = decoyText.trim().slice(0, 300);
      const payloadToEncrypt = {
        text: content,
        isCodeSnippet,
        timestamp: new Date().toISOString(),
        burnAfterReadTimer: burnAfterReadSeconds,
        fileMeta: fileMetaPayload,
        ...(noCopyMode ? { noCopy: true } : {}),
        ...(requireHoldToPeek ? { requireHoldToPeek: true } : {}),
        ...(trimmedDecoy ? { decoyText: trimmedDecoy } : {}),
      };

      // 3. Encrypt the note JSON with the effective AES-256-GCM key (dual-key when password is set)
      const [{ ciphertext }, powResult] = await Promise.all([
        encryptNote(JSON.stringify(payloadToEncrypt), effectiveEncryptionKey),
        !user ? fetchAndSolvePowChallenge() : Promise.resolve(null),
      ]);

      setEncryptionStatus(t.form.statusSending);

      let response = await createBurnNoteAction({
        ciphertext,
        maxViews: Number(maxViews),
        expiresInHours: Number(expiresInHours),
        passwordHash,
        filePath: storageFilePath,
        fileSizeBytes: storageFileSizeBytes,
        preAllocatedNoteId: storageNoteId,
        uploadProofToken,
        powChallenge: powResult?.powChallenge,
        powSolution: powResult?.powSolution,
        website: honeypotWebsite || undefined,
      });

      // If user already accepted Terms in localStorage but the HttpOnly cookie wasn't synced yet,
      // silently sync the server cookie and retry once without annoying them with the modal again.
      if (!response.success && (response as any).termsRequired) {
        let acceptedLocally = false;
        try {
          acceptedLocally = localStorage.getItem(TERMS_STORAGE_KEY) === 'true';
        } catch {}

        if (acceptedLocally) {
          await acceptTermsAction().catch(() => {});
          response = await createBurnNoteAction({
            ciphertext,
            maxViews: Number(maxViews),
            expiresInHours: Number(expiresInHours),
            passwordHash,
            filePath: storageFilePath,
            fileSizeBytes: storageFileSizeBytes,
            preAllocatedNoteId: storageNoteId,
            uploadProofToken,
            powChallenge: powResult?.powChallenge,
            powSolution: powResult?.powSolution,
            website: honeypotWebsite || undefined,
          });
        }
      }

      if (!response.success || !response.noteId) {
        if ((response as any).termsRequired) {
          openTermsGate();
        }
        throw new Error(response.error || 'Failed to create note.');
      }

      const payload = {
        noteId: response.noteId,
        encryptionKey: masterKey,
        burnToken: (response as any).burnToken || undefined,
        maxViews: Number(maxViews),
        expiresInHours: Number(expiresInHours),
        hasPassword: enablePassword,
        hasFile: !!selectedFile,
        notice: response.notice,
      };

      // Wipe plaintext secrets from React state RAM immediately upon successful encryption & storage
      setContent('');
      setPassword('');
      setConfirmPassword('');
      setDecoyText('');
      setNoCopyMode(false);
      setRequireHoldToPeek(false);
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';

      // Route to /created via ephemeral sessionStorage (key & burnToken never touch server)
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
      isSubmittingRef.current = false;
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
    setDecoyText('');
    setNoCopyMode(false);
    setRequireHoldToPeek(false);
    setEnablePassword(false);
    setSelectedFile(null);
    setCreatedResult(null);
    setErrorMessage(null);
    setIsCodeSnippet(false);
    setIsPrivacyMasked(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const detectedSecrets = React.useMemo(() => detectSensitiveSecrets(content), [content]);
  const trojanUnicode = React.useMemo(() => detectInvisibleTrojanChars(content), [content]);
  const passwordStrength = React.useMemo(
    () => (enablePassword && password ? evaluatePasswordStrength(password) : null),
    [enablePassword, password]
  );

  if (createdResult) {
    return <CreatedNoteModal {...createdResult} onReset={handleReset} />;
  }

  const lineCount = content ? content.split('\n').length : 1;
  const charRatio = Math.min(100, (content.length / Math.max(1, planLimits.maxChars)) * 100);
  const isOverLimit = content.length > planLimits.maxChars;

  const handleApplyMaxProtection = () => {
    setMaxViews(1);
    setIsCodeSnippet(true);
    setIsPrivacyMasked(true);
    setExpiresInHours(0.25); // 15 min
    setBurnAfterReadSeconds(60); // 1 min screen wipe
    setEnablePassword(true);
    setShowAdvanced(true);
  };

  const handleInsertDemoEnv = () => {
    setContent(
      '# Demo secret — test self-destruction\nDATABASE_URL=postgres://app:demo_pass@db.internal:5432/prod\nSTRIPE_SECRET_KEY=sk_test_51DemoBurnNoteKey99\nJWT_SECRET=demo_ephemeral_secret_256bit'
    );
    setIsCodeSnippet(true);
    setErrorMessage(null);
    textareaRef.current?.focus();
  };

  const handleInsertRandomPassword = () => {
    setContent(generateSecurePassword(24));
    setErrorMessage(null);
    textareaRef.current?.focus();
  };

  return (
    <form
      onSubmit={handleSubmit}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`astryx-surface max-w-4xl mx-auto overflow-hidden relative transition-colors ${
        isDragging ? 'border-[var(--color-brand)] ring-2 ring-[var(--color-brand-bg)]' : ''
      }`}
    >
      {/* Hidden Bot Honeypot Field (invisible to humans) */}
      <input
        type="text"
        name="website"
        value={honeypotWebsite}
        onChange={(e) => setHoneypotWebsite(e.target.value)}
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
        className="hidden"
      />
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleFileChange}
        className="hidden"
      />

      {/* Drag-and-Drop Overlay (only shown while dragging a file over the sheet) */}
      {isDragging && (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-[var(--color-background-surface)]/92 border-2 border-dashed border-[var(--color-brand)]">
          <div className="flex items-center gap-2.5 text-sm font-medium text-[var(--color-brand-text)]">
            <UploadCloud className="w-5 h-5" />
            <span>{t.form.dropzonePrompt}</span>
          </div>
        </div>
      )}

      {/* Top Toolbar — Flush Astryx Neutral Tabs (zero pill-soup) */}
      <div className="flex items-center justify-between gap-3 px-4 sm:px-6 border-b border-[var(--color-border)] bg-[var(--color-background-subtle)]">
        {/* Left: Flush Tab Switcher */}
        <div className="flex items-center gap-5">
          <button
            type="button"
            onClick={() => setIsCodeSnippet(false)}
            className={`inline-flex items-center gap-1.5 py-3 text-xs border-b-2 -mb-px transition-colors ${
              !isCodeSnippet
                ? 'border-[var(--color-accent)] text-[var(--color-text-primary)] font-semibold'
                : 'border-transparent text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] font-medium'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>{t.form.modePlainText}</span>
          </button>
          <button
            type="button"
            onClick={() => setIsCodeSnippet(true)}
            className={`inline-flex items-center gap-1.5 py-3 text-xs border-b-2 -mb-px transition-colors ${
              isCodeSnippet
                ? 'border-[var(--color-accent)] text-[var(--color-text-primary)] font-semibold'
                : 'border-transparent text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] font-medium'
            }`}
          >
            <Code2 className="w-3.5 h-3.5" />
            <span>{t.form.modeCodeSnippet}</span>
          </button>
        </div>

        {/* Right: Quiet Privacy Mask Toggle */}
        <div className="flex items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => setIsPrivacyMasked(!isPrivacyMasked)}
            title={t.form.privacyMaskTitle}
            className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-[var(--radius-inner)] border text-xs font-medium transition-colors ${
              isPrivacyMasked
                ? 'astryx-badge-danger'
                : 'bg-[var(--color-background-surface)] border-[var(--color-border-emphasized)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
            }`}
          >
            {isPrivacyMasked ? (
              <>
                <EyeOff className="w-3.5 h-3.5" />
                <span>{lang === 'uk' ? 'Приховано' : lang === 'pl' ? 'Ukryto' : lang === 'de' ? 'Verdeckt' : 'Masked'}</span>
              </>
            ) : (
              <>
                <Eye className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">
                  {lang === 'uk' ? 'Приховати' : lang === 'pl' ? 'Ukryj' : lang === 'de' ? 'Verdecken' : 'Mask'}
                </span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Error Alert */}
      {errorMessage && (
        <motion.div
          initial={{ opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          className="mx-4 sm:mx-6 mt-4 px-3.5 py-2.5 rounded-[6px] astryx-badge-danger flex items-center gap-2.5 text-xs font-medium"
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span className="flex-1">{errorMessage}</span>
          <button
            type="button"
            onClick={() => setErrorMessage(null)}
            className="p-1 rounded-[4px] hover:bg-black/10 transition-colors"
            aria-label="Dismiss error"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </motion.div>
      )}

      {/* Distraction-Free Cryptographic Writing Sheet */}
      <div className="relative bg-[var(--color-background-surface)]">
        <textarea
          ref={textareaRef}
          id="note-content"
          value={content}
          onChange={(e) => setContent(e.target.value)}
          spellCheck={false}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          translate="no"
          data-gramm="false"
          data-gramm_editor="false"
          data-enable-grammarly="false"
          data-1p-ignore="true"
          data-lpignore="true"
          data-bwignore="true"
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
              e.preventDefault();
              e.stopPropagation();
              executeSubmit();
            }
          }}
          rows={9}
          placeholder={
            isCodeSnippet
              ? '# Paste API keys, .env secrets, or code snippet...\nDATABASE_URL=postgres://...\nJWT_SECRET=super_secret_key'
              : t.form.bodyPlaceholder
          }
          style={{
            filter: isPrivacyMasked ? 'blur(7px)' : 'none',
            userSelect: isPrivacyMasked ? 'none' : 'auto',
          }}
          className={`w-full bg-transparent px-4 sm:px-6 py-4 sm:py-5 pb-11 text-[var(--color-text-primary)] placeholder-[var(--color-text-tertiary)] focus:outline-none resize-y min-h-[200px] sm:min-h-[245px] transition-all ${
            isCodeSnippet
              ? 'font-mono text-[13.5px] leading-[1.65] tracking-tight'
              : 'font-sans text-[15px] leading-[1.65]'
          }`}
        />

        {/* Privacy Mask Overlay */}
        {isPrivacyMasked && (
          <div
            onClick={() => setIsPrivacyMasked(false)}
            className="absolute inset-0 flex items-center justify-center bg-[var(--color-background-surface)]/80 backdrop-blur-[2px] cursor-pointer"
          >
            <div className="astryx-btn-secondary h-9 px-3.5 text-xs">
              <Eye className="w-3.5 h-3.5" />
              <span>
                {lang === 'uk'
                  ? 'Текст приховано — натисніть, щоб показати'
                  : lang === 'pl'
                  ? 'Tekst ukryty — kliknij, aby pokazać'
                  : lang === 'de'
                  ? 'Text verborgen — zum Anzeigen klicken'
                  : 'Text hidden — click to reveal'}
              </span>
            </div>
          </div>
        )}

        {/* 1-Click Quick-Start Starter Chips when sheet is empty */}
        {!content && !selectedFile && !isPrivacyMasked && (
          <div className="px-4 sm:px-6 pb-9 -mt-2 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleInsertDemoEnv}
              className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-[6px] border border-[var(--color-border)] bg-[var(--color-background-subtle)] text-[11px] font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:border-[var(--color-border-emphasized)] transition-colors"
            >
              <Code2 className="w-3 h-3 text-[var(--color-brand)]" />
              <span>
                {lang === 'uk'
                  ? 'Спробувати тестовий .env'
                  : lang === 'pl'
                  ? 'Przykładowy .env'
                  : lang === 'de'
                  ? 'Beispiel-.env testen'
                  : 'Try sample .env'}
              </span>
            </button>
            <button
              type="button"
              onClick={handleInsertRandomPassword}
              className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-[6px] border border-[var(--color-border)] bg-[var(--color-background-subtle)] text-[11px] font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:border-[var(--color-border-emphasized)] transition-colors"
            >
              <Sparkles className="w-3 h-3 text-[var(--color-brand)]" />
              <span>
                {lang === 'uk'
                  ? 'Згенерувати пароль'
                  : lang === 'pl'
                  ? 'Wstaw losowe hasło'
                  : lang === 'de'
                  ? 'Zufallspasswort einfügen'
                  : 'Insert random password'}
              </span>
            </button>
          </div>
        )}

        {/* Quiet Monospace Meter */}
        <div className="absolute bottom-3 left-4 sm:left-6 right-4 sm:right-6 flex items-center justify-between gap-4 text-[11px] text-[var(--color-text-tertiary)] select-none pointer-events-none">
          <div className="hidden sm:flex items-center gap-2.5 flex-1 max-w-[140px]">
            <div className="w-full h-[3px] bg-[var(--color-background-muted)] overflow-hidden">
              <div
                className="h-full transition-all duration-150"
                style={{
                  width: `${charRatio}%`,
                  backgroundColor: isOverLimit
                    ? 'var(--color-error)'
                    : charRatio > 80
                    ? 'var(--color-warning)'
                    : 'var(--color-text-primary)',
                }}
              />
            </div>
          </div>
          <div className="ml-auto flex items-center gap-2 font-mono">
            <span>
              {t.form.linesPrefix} {lineCount}
            </span>
            <span>/</span>
            <span
              className={
                isOverLimit
                  ? 'text-[var(--color-error)] font-semibold'
                  : 'text-[var(--color-text-secondary)]'
              }
            >
              {content.length.toLocaleString()} / {planLimits.maxChars.toLocaleString()}
            </span>
          </div>
        </div>
      </div>

      {/* 100% Local Zero-Knowledge Sensitive Credential Auto-Detector */}
      {detectedSecrets.length > 0 && (
        <div className="px-4 sm:px-6 py-2.5 border-t border-[var(--color-border)] bg-[var(--color-warning-bg)] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
          <div className="flex items-start sm:items-center gap-2 text-[var(--color-text-primary)] min-w-0">
            <ShieldCheck className="w-4 h-4 text-[var(--color-brand)] shrink-0 mt-0.5 sm:mt-0" />
            <span className="leading-snug break-words">
              {lang === 'uk' ? 'Локально виявлено: ' : 'Detected locally: '}
              <strong>
                {detectedSecrets
                  .slice(0, 2)
                  .map((s) => (lang === 'uk' ? s.labelUk : s.labelEn))
                  .join(' · ')}
              </strong>
            </span>
          </div>
          <button
            type="button"
            onClick={handleApplyMaxProtection}
            className="astryx-btn-secondary w-full sm:w-auto justify-center h-8 px-3 text-[11px] shrink-0"
          >
            <Lock className="w-3 h-3" />
            <span>
              {lang === 'uk'
                ? 'Макс. захист (15 хв + пароль)'
                : lang === 'pl'
                ? 'Maks. ochrona (15 min + hasło)'
                : lang === 'de'
                ? 'Max. Schutz (15 Min. + Passwort)'
                : 'Max protection (15m + password)'}
            </span>
          </button>
        </div>
      )}

      {/* Local BiDi Trojan-Source (CVE-2021-42574) & Hidden Zero-Width Unicode Guard */}
      {trojanUnicode.hasThreat && (
        <div className="px-4 sm:px-6 py-2.5 border-t border-[var(--color-border)] bg-[var(--color-error-bg)] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
          <div className="flex items-start sm:items-center gap-2 text-[var(--color-error-text)] min-w-0">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 sm:mt-0" />
            <span className="leading-snug">
              {lang === 'uk'
                ? `Виявлено приховані керуючі Unicode-символи (BiDi: ${trojanUnicode.bidiCount}, Zero-Width: ${trojanUnicode.zeroWidthCount}), які можуть маскувати шкідливий код.`
                : `Hidden Unicode control characters detected (BiDi: ${trojanUnicode.bidiCount}, Zero-Width: ${trojanUnicode.zeroWidthCount}) — possible Trojan-Source spoofing.`}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setContent((prev) => stripInvisibleTrojanChars(prev))}
            className="astryx-btn-secondary w-full sm:w-auto justify-center h-8 px-3 text-[11px] shrink-0"
          >
            {lang === 'uk' ? 'Очистити невидимі символи' : 'Strip hidden chars'}
          </button>
        </div>
      )}

      {/* Selected File Strip (only visible when a file is attached — keeps editor ultra-clean) */}
      {selectedFile && (
        <div className="px-4 sm:px-6 py-3 border-t border-[var(--color-border)] bg-[var(--color-background-subtle)] space-y-2">
          <div className="flex items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 overflow-hidden">
              <Paperclip className="w-3.5 h-3.5 text-[var(--color-brand)] shrink-0" />
              <span className="text-[var(--color-text-primary)] font-medium truncate max-w-[240px] sm:max-w-md">
                {selectedFile.name}
              </span>
              <span className="text-[11px] font-mono text-[var(--color-text-tertiary)] shrink-0">
                {formatBytes(selectedFile.size)}
              </span>
            </div>

            <button
              type="button"
              disabled={isSubmitting}
              onClick={handleRemoveFile}
              className="p-1 rounded-[4px] text-[var(--color-text-secondary)] hover:text-[var(--color-error)] hover:bg-[var(--color-error-bg)] transition-colors disabled:opacity-40"
              aria-label="Remove attachment"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {uploadProgress !== null && (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] font-mono text-[var(--color-text-secondary)]">
                <span>
                  {lang === 'uk'
                    ? 'Завантаження зашифрованого файлу'
                    : lang === 'pl'
                    ? 'Przesyłanie zaszyfrowanego pliku'
                    : lang === 'de'
                    ? 'Verschlüsselte Datei wird hochgeladen'
                    : 'Uploading encrypted file'}
                </span>
                <span>{uploadProgress}%</span>
              </div>
              <div className="h-[3px] bg-[var(--color-background-muted)] overflow-hidden">
                <div
                  className="h-full bg-[var(--color-brand)] transition-all duration-150"
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Bottom Policy Bar & Crisp Mechanical Submit Button */}
      <div className="px-4 sm:px-6 py-3.5 border-t border-[var(--color-border)] bg-[var(--color-background-subtle)] flex flex-wrap items-center justify-between gap-3">
        {/* Left: Sharp Utility Controls */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowAdvanced(true)}
            className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-[6px] bg-[var(--color-background-surface)] border border-[var(--color-border-emphasized)] text-xs font-medium text-[var(--color-text-primary)] hover:border-[var(--color-text-tertiary)] transition-colors"
          >
            <Flame className="w-3.5 h-3.5 text-[var(--color-brand)]" />
            <span>
              {maxViews === 1
                ? t.form.burnOnReadTag
                : `${maxViews} ${t.modal.viewsSuffix}`}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setShowAdvanced(true)}
            className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-[6px] bg-[var(--color-background-surface)] border border-[var(--color-border-emphasized)] text-xs font-mono font-medium text-[var(--color-text-primary)] hover:border-[var(--color-text-tertiary)] transition-colors"
          >
            <Clock className="w-3.5 h-3.5 text-[var(--color-text-secondary)]" />
            <span>
              {expiresInHours < 1
                ? `${Math.round(expiresInHours * 60)} ${t.modal.minSuffix}`
                : `${expiresInHours} ${t.modal.hoursShortSuffix}`}
            </span>
          </button>

          <button
            type="button"
            onClick={handleTogglePassword}
            className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-[6px] border text-xs font-medium transition-colors ${
              enablePassword
                ? 'astryx-badge-success'
                : 'bg-[var(--color-background-surface)] border-[var(--color-border-emphasized)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:border-[var(--color-text-tertiary)]'
            }`}
          >
            <Lock className="w-3.5 h-3.5" />
            <span>{enablePassword ? t.form.passwordProtectedTag : t.form.addPasswordTag}</span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-[6px] border text-xs font-medium transition-colors ${
              selectedFile
                ? 'astryx-badge-brand'
                : 'bg-[var(--color-background-surface)] border-[var(--color-border-emphasized)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:border-[var(--color-text-tertiary)]'
            }`}
            title={
              isEnterprise
                ? 'Enterprise: до 250 МБ'
                : isPro
                ? `Pro: ${t.form.dropzoneProLimit}`
                : lang === 'uk'
                ? 'Free: до 5 МБ (Pro: 50 МБ)'
                : lang === 'pl'
                ? 'Free: do 5 MB (Pro: 50 MB)'
                : lang === 'de'
                ? 'Free: bis 5 MB (Pro: 50 MB)'
                : 'Free: up to 5 MB (Pro: 50 MB)'
            }
          >
            <Paperclip className="w-3.5 h-3.5" />
            <span>
              {lang === 'uk' ? 'Файл' : lang === 'pl' ? 'Plik' : lang === 'de' ? 'Datei' : 'File'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setShowAdvanced(!showAdvanced)}
            className="astryx-btn-ghost h-8 px-2.5 text-xs"
          >
            <span>{t.form.optionsBtn}</span>
            <ChevronDown
              className={`w-3.5 h-3.5 transition-transform duration-150 ${
                showAdvanced ? 'rotate-180' : ''
              }`}
            />
          </button>
        </div>

        {/* Right: Authoritative Carbon Ink CTA */}
        <button
          type="submit"
          disabled={isSubmitting}
          className="w-full sm:w-auto sm:ml-auto astryx-btn-primary h-10 px-5 text-sm disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {isSubmitting ? (
            <>
              <div className="w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin" />
              <span>{encryptionStatus || t.form.submitting}</span>
            </>
          ) : (
            <>
              <KeyRound className="w-4 h-4" />
              <span>{t.form.createNoteBtn}</span>
              <kbd className="hidden sm:inline-block px-1.5 py-0.5 text-[10px] font-mono rounded-[4px] bg-white/15 dark:bg-black/15">
                ⌘↵
              </kbd>
            </>
          )}
        </button>
      </div>

      {/* Subtle Implicit Terms & Local Encryption Caption */}
      <div className="px-4 sm:px-6 py-2 border-t border-[var(--color-border)] bg-[var(--color-background-surface)] text-[11px] text-[var(--color-text-tertiary)] flex flex-wrap items-center justify-between gap-2">
        <span>
          {lang === 'uk' ? (
            <>
              Створюючи нотатку, ви приймаєте{' '}
              <button
                type="button"
                onClick={openTerms}
                className="underline underline-offset-2 text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] transition-colors"
              >
                Умови використання
              </button>{' '}
              · Шифрування відбувається локально у браузері.
            </>
          ) : lang === 'pl' ? (
            <>
              Tworząc notatkę, akceptujesz{' '}
              <button
                type="button"
                onClick={openTerms}
                className="underline underline-offset-2 text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] transition-colors"
              >
                Warunki korzystania
              </button>{' '}
              · Szyfrowanie odbywa się lokalnie w przeglądarce.
            </>
          ) : lang === 'de' ? (
            <>
              Mit dem Erstellen akzeptieren Sie die{' '}
              <button
                type="button"
                onClick={openTerms}
                className="underline underline-offset-2 text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] transition-colors"
              >
                Nutzungsbedingungen
              </button>{' '}
              · Verschlüsselung erfolgt lokal im Browser.
            </>
          ) : (
            <>
              By creating a note, you agree to the{' '}
              <button
                type="button"
                onClick={openTerms}
                className="underline underline-offset-2 text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] transition-colors"
              >
                Terms of Use
              </button>{' '}
              · Encryption happens locally in your browser.
            </>
          )}
        </span>
      </div>

      {/* Expandable Security Options Drawer */}
      <AnimatePresence>
        {showAdvanced && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="border-t border-[var(--color-border)] bg-[var(--color-background-subtle)] px-5 sm:px-6 py-5 space-y-5 overflow-hidden"
          >
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {/* TTL Selector */}
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--color-text-primary)] flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-[var(--color-text-secondary)]" />
                    {t.form.ttlBeforeOpening}
                  </span>
                  {!isEnterprise && (
                    <span className="text-[10px] font-semibold text-[var(--color-brand-text)]">
                      {lang === 'uk'
                        ? 'Enterprise: 48–72 год'
                        : lang === 'pl'
                        ? 'Enterprise: 48–72 godz.'
                        : lang === 'de'
                        ? 'Enterprise: 48–72 Std.'
                        : 'Enterprise: 48h–72h'}
                    </span>
                  )}
                </label>
                <select
                  value={expiresInHours}
                  onChange={(e) => handleTtlChange(Number(e.target.value))}
                  className="astryx-input w-full px-3 py-2 text-xs"
                >
                  <option value={24}>{t.form.ttlOption24h}</option>
                  <option value={0.0833}>{t.form.ttl5m}</option>
                  <option value={0.25}>{t.form.ttl15m}</option>
                  <option value={1}>{t.form.ttl1h}</option>
                  <option value={6}>{t.form.ttl6h}</option>
                  <option value={12}>{t.form.ttl12h}</option>
                  <option value={48}>
                    {lang === 'uk'
                      ? `48 годин${!isEnterprise ? ' (Enterprise)' : ''}`
                      : lang === 'pl'
                      ? `48 godzin${!isEnterprise ? ' (Enterprise)' : ''}`
                      : lang === 'de'
                      ? `48 Stunden${!isEnterprise ? ' (Enterprise)' : ''}`
                      : `48 hours${!isEnterprise ? ' (Enterprise)' : ''}`}
                  </option>
                  <option value={72}>
                    {lang === 'uk'
                      ? `72 години${!isEnterprise ? ' (Enterprise)' : ''}`
                      : lang === 'pl'
                      ? `72 godziny${!isEnterprise ? ' (Enterprise)' : ''}`
                      : lang === 'de'
                      ? `72 Stunden${!isEnterprise ? ' (Enterprise)' : ''}`
                      : `72 hours${!isEnterprise ? ' (Enterprise)' : ''}`}
                  </option>
                </select>
              </div>

              {/* Max Views Selector */}
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--color-text-primary)] flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <Eye className="w-3.5 h-3.5 text-[var(--color-text-secondary)]" />
                    {lang === 'uk'
                      ? 'Кількість переглядів'
                      : lang === 'pl'
                      ? 'Liczba odczytów'
                      : lang === 'de'
                      ? 'Maximale Aufrufe'
                      : 'Max views'}
                  </span>
                  {!isPro && (
                    <span className="text-[10px] font-semibold text-[var(--color-brand-text)]">
                      PRO: 1–5
                    </span>
                  )}
                  {isPro && !isEnterprise && (
                    <span className="text-[10px] font-semibold text-[var(--color-brand-text)]">
                      Enterprise: 1–20
                    </span>
                  )}
                </label>
                <select
                  value={maxViews}
                  onChange={(e) => handleMaxViewsChange(Number(e.target.value))}
                  className="astryx-input w-full px-3 py-2 text-xs"
                >
                  <option value={1}>
                    {lang === 'uk'
                      ? '1 перегляд (знищити одразу)'
                      : lang === 'pl'
                      ? '1 odczyt (samozniszczenie)'
                      : lang === 'de'
                      ? '1 Aufruf (sofort löschen)'
                      : '1 view (self-destruct)'}
                  </option>
                  <option value={2}>2 {!isPro ? t.form.proBadgeShort : ''}</option>
                  <option value={3}>3 {!isPro ? t.form.proBadgeShort : ''}</option>
                  <option value={5}>5 {!isPro ? t.form.proBadgeShort : ''}</option>
                  <option value={10}>10 {!isEnterprise ? '(Enterprise)' : ''}</option>
                  <option value={20}>20 {!isEnterprise ? '(Enterprise)' : ''}</option>
                </select>
              </div>

              {/* Screen Burn After Read Timer */}
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--color-text-primary)] flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <Flame className="w-3.5 h-3.5 text-[var(--color-error)]" />
                    {t.form.screenCountdown}
                  </span>
                </label>
                <select
                  value={burnAfterReadSeconds}
                  onChange={(e) => handleBurnAfterReadChange(Number(e.target.value))}
                  className="astryx-input w-full px-3 py-2 text-xs"
                >
                  <option value={300}>{t.form.postReadOption5m}</option>
                  <option value={60}>{t.form.postReadOption1m}</option>
                  <option value={900}>{t.form.postReadOption15m}</option>
                  <option value={3600}>{t.form.postReadOption1h}</option>
                  <option value={0}>{t.form.postReadOptionManual}</option>
                </select>
              </div>
            </div>

            {/* Password Generator & Inputs */}
            <div className="pt-4 border-t border-[var(--color-border)] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-medium text-[var(--color-text-primary)] flex items-center gap-2">
                  <KeyRound className="w-3.5 h-3.5 text-[var(--color-text-secondary)]" />
                  <span>{t.form.passwordToggleTitle}</span>
                </div>

                <button
                  type="button"
                  onClick={handleGeneratePassword}
                  className={`inline-flex items-center gap-1.5 h-8 px-3.5 rounded-full text-xs font-medium border transition-colors ${
                    generatedCopied
                      ? 'astryx-badge-success'
                      : 'bg-[var(--color-background-surface)] border-[var(--color-border-emphasized)] text-[var(--color-text-primary)] hover:bg-[var(--color-overlay-hover)]'
                  }`}
                >
                  {generatedCopied ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>{t.form.passwordCopiedNotice}</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3.5 h-3.5 text-[var(--color-brand)]" />
                      <span>{t.form.generatePasswordBtn}</span>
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
                    <label className="text-xs font-medium text-[var(--color-text-secondary)]">
                      {t.form.passphraseLabel}
                    </label>
                    <div className="relative">
                      <input
                        type={showNotePassword ? 'text' : 'password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder={t.form.passphrasePlaceholder}
                        autoComplete="new-password"
                        spellCheck={false}
                        data-1p-ignore="true"
                        data-lpignore="true"
                        className="astryx-input w-full pl-3.5 pr-9 py-2 text-xs font-mono"
                      />
                      <button
                        type="button"
                        onClick={() => setShowNotePassword((v) => !v)}
                        aria-label={showNotePassword ? 'Hide password' : 'Show password'}
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-full text-[var(--color-text-tertiary)] hover:text-[var(--color-text-primary)] transition-colors"
                      >
                        {showNotePassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                    {passwordStrength && (
                      <div className="pt-1 space-y-1">
                        <div className="grid grid-cols-4 gap-1 h-1">
                          {[1, 2, 3, 4].map((idx) => (
                            <div
                              key={idx}
                              className="rounded-full transition-colors"
                              style={{
                                backgroundColor:
                                  idx <= passwordStrength.score
                                    ? passwordStrength.level === 'weak'
                                      ? 'var(--color-error)'
                                      : passwordStrength.level === 'fair'
                                      ? 'var(--color-warning)'
                                      : 'var(--color-success)'
                                    : 'var(--color-background-muted)',
                              }}
                            />
                          ))}
                        </div>
                        <p className="text-[10px] font-mono text-[var(--color-text-tertiary)] flex items-center justify-between">
                          <span>
                            {passwordStrength.level === 'weak'
                              ? lang === 'uk'
                                ? 'Слабкий пароль'
                                : 'Weak password'
                              : passwordStrength.level === 'fair'
                              ? lang === 'uk'
                                ? 'Середня надійність'
                                : 'Fair strength'
                              : passwordStrength.level === 'strong'
                              ? lang === 'uk'
                                ? 'Надійний пароль'
                                : 'Strong password'
                              : lang === 'uk'
                              ? 'Максимальна криптостійкість'
                              : 'Excellent entropy'}
                          </span>
                          <span>~{passwordStrength.entropyBits} bits</span>
                        </p>
                      </div>
                    )}
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-medium text-[var(--color-text-secondary)]">
                      {t.form.passphraseConfirmLabel}
                    </label>
                    <div className="relative">
                      <input
                        type={showNotePassword ? 'text' : 'password'}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder={t.form.passphraseRepeatPlaceholder}
                        autoComplete="new-password"
                        spellCheck={false}
                        data-1p-ignore="true"
                        data-lpignore="true"
                        className="astryx-input w-full pl-3.5 pr-9 py-2 text-xs font-mono"
                      />
                      <button
                        type="button"
                        onClick={() => setShowNotePassword((v) => !v)}
                        aria-label={showNotePassword ? 'Hide password' : 'Show password'}
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-full text-[var(--color-text-tertiary)] hover:text-[var(--color-text-primary)] transition-colors"
                      >
                        {showNotePassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>
                </motion.div>
              )}
            </div>
            {/* Encrypted Recipient Viewer Policies (Zero-Knowledge E2EE) */}
            <div className="pt-4 border-t border-[var(--color-border)] space-y-3">
              <div className="text-xs font-medium text-[var(--color-text-primary)] flex items-center gap-2">
                <ShieldCheck className="w-3.5 h-3.5 text-[var(--color-brand)]" />
                <span>
                  {lang === 'uk'
                    ? 'Захист екрана отримувача (шифрується в E2EE)'
                    : 'Recipient screen protection (E2EE enforced)'}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <label className="flex items-start gap-2.5 p-2.5 rounded-[var(--radius-inner)] border border-[var(--color-border)] bg-[var(--color-background-surface)] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={noCopyMode}
                    onChange={(e) => setNoCopyMode(e.target.checked)}
                    className="mt-0.5 w-3.5 h-3.5 accent-[var(--color-accent)]"
                  />
                  <span className="space-y-0.5">
                    <span className="block font-medium text-[var(--color-text-primary)]">
                      {lang === 'uk' ? 'Заборонити копіювання (Read-Only)' : 'Disable copy & selection'}
                    </span>
                    <span className="block text-[11px] text-[var(--color-text-tertiary)]">
                      {lang === 'uk'
                        ? 'Блокує кнопку Копіювати, Ctrl+C та виділення тексту'
                        : 'Blocks Copy button, Ctrl+C, cut & text selection'}
                    </span>
                  </span>
                </label>

                <label className="flex items-start gap-2.5 p-2.5 rounded-[var(--radius-inner)] border border-[var(--color-border)] bg-[var(--color-background-surface)] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={requireHoldToPeek}
                    onChange={(e) => setRequireHoldToPeek(e.target.checked)}
                    className="mt-0.5 w-3.5 h-3.5 accent-[var(--color-accent)]"
                  />
                  <span className="space-y-0.5">
                    <span className="block font-medium text-[var(--color-text-primary)]">
                      {lang === 'uk' ? 'Режим «Утримувати для перегляду»' : 'Hold-to-Peek spotlight mode'}
                    </span>
                    <span className="block text-[11px] text-[var(--color-text-tertiary)]">
                      {lang === 'uk'
                        ? 'Текст зникає з DOM тієї ж мілісекунди, як відпустити кнопку'
                        : 'Unmounts text from DOM the millisecond pointer/Space is released'}
                    </span>
                  </span>
                </label>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-medium text-[var(--color-text-secondary)]">
                  {lang === 'uk'
                    ? 'Текст-прикриття / Decoy (опційно — миттєва підміна за Ctrl+Shift+D)'
                    : 'Decoy cover message (optional — instant Ctrl+Shift+D plausible deniability swap)'}
                </label>
                <input
                  type="text"
                  maxLength={300}
                  value={decoyText}
                  onChange={(e) => setDecoyText(e.target.value)}
                  spellCheck={false}
                  autoComplete="off"
                  placeholder={
                    lang === 'uk'
                      ? 'Напр.: Список покупок — молоко, хліб, кава, зустріч о 15:00'
                      : 'e.g. Meeting notes — sync at 3pm, review Q4 roadmap'
                  }
                  className="astryx-input w-full px-3 py-2 text-xs"
                />
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </form>
  );
}
