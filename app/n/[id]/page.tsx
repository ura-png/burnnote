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
  FileText,
  KeyRound,
  ShieldCheck,
  ArrowLeft,
  Code2,
  Cpu,
  Eye,
  EyeOff,
  Zap,
} from 'lucide-react';
import {
  decryptNote,
  hashPassword,
  hashPasswordLegacy,
  decryptFileFromArrayBuffer,
  derivePasswordCombinedMasterKey,
  inspectFileSecurity,
  sanitizeAttachmentFilename,
  computeNoteFingerprint,
  computeContentIntegritySeal,
  normalizeSplitDecryptionKey,
  detectInvisibleTrojanChars,
  stripInvisibleTrojanChars,
  inspectViewerEnvironmentRisk,
} from '@/lib/security-and-crypto';
import { getNoteMetadataAction, consumeNoteAction } from '@/app/actions';
import { formatBytes, formatTimeRemaining } from '@/lib/utils';
import BurnAnimation from '@/components/BurnAnimation';
import { useLanguage } from '@/context/LanguageContext';

type ViewStage = 'CHECKING' | 'PREVIEW_PROTECTION' | 'DECRYPTING' | 'REVEALED' | 'BURNED' | 'ERROR';

export default function ViewNotePage() {
  const { t, lang } = useLanguage();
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
  const [showPassword, setShowPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [isVerifyingPbkdf2, setIsVerifyingPbkdf2] = useState(false);
  const [encryptionKey, setEncryptionKey] = useState<string | null>(null);
  const [manualKeyInput, setManualKeyInput] = useState<string>('');
  const [showManualKey, setShowManualKey] = useState(false);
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
  const [previewObjectUrl, setPreviewObjectUrl] = useState<string | null>(null);
  const [previewTextContent, setPreviewTextContent] = useState<string | null>(null);
  const [previewWarning, setPreviewWarning] = useState<string | null>(null);
  const [decryptedBlobCache, setDecryptedBlobCache] = useState<Blob | null>(null);

  const [copied, setCopied] = useState(false);
  const [clipboardWipeSeconds, setClipboardWipeSeconds] = useState<number | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [postReadSeconds, setPostReadSeconds] = useState<number | null>(null);
  const [initialPostReadSeconds, setInitialPostReadSeconds] = useState<number>(300);
  const [isBurningAnimation, setIsBurningAnimation] = useState(false);
  const [isScreenBlurred, setIsScreenBlurred] = useState(false);
  const [domTamperAlert, setDomTamperAlert] = useState<string | null>(null);
  const [linkFingerprint, setLinkFingerprint] = useState<string>('');
  const [contentSeal, setContentSeal] = useState<string>('');
  const [cipherProtocol, setCipherProtocol] = useState<string>('v4');
  // Phase 21 Fortress Viewer States
  const [noCopyEnforced, setNoCopyEnforced] = useState(false);
  const [holdToPeekMode, setHoldToPeekMode] = useState(false);
  const [isPeeking, setIsPeeking] = useState(false);
  const [decoyCoverText, setDecoyCoverText] = useState<string | null>(null);
  const [isDecoyActive, setIsDecoyActive] = useState(false);
  const [envRisk, setEnvRisk] = useState<{ isAutomated: boolean; isDevToolsSuspected: boolean }>({
    isAutomated: false,
    isDevToolsSuspected: false,
  });
  const [viewerSessionTag] = useState<string>(() => {
    if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
      const b = new Uint8Array(3);
      window.crypto.getRandomValues(b);
      return Array.from(b)
        .map((x) => x.toString(16).padStart(2, '0'))
        .join('')
        .toUpperCase();
    }
    return 'ZK0000';
  });
  const [revealUtcStamp, setRevealUtcStamp] = useState<string>('');
  const lastActivityRef = useRef<number>(Date.now());
  const broadcastRef = useRef<BroadcastChannel | null>(null);

  const hasCheckedRef = useRef(false);
  const isConsumingRef = useRef(false);
  const activeKeyRef = useRef<string | null>(null);
  const consumeTicketRef = useRef<string | null>(null);
  const burnWallDeadlineRef = useRef<number | null>(null);
  const burnMonoDeadlineRef = useRef<number | null>(null);
  const secretViewportRef = useRef<HTMLDivElement | null>(null);
  const fileAccessRef = useRef<{ token: string; isFinalView: boolean; burned: boolean } | null>(null);
  const clipboardWipeTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const hasCopiedSecretRef = useRef(false);

  const clearClipboardNow = useCallback(() => {
    if (clipboardWipeTimerRef.current) {
      clearInterval(clipboardWipeTimerRef.current);
      clipboardWipeTimerRef.current = null;
    }
    setClipboardWipeSeconds(null);
    // Clear browser text selection (closes Linux X11 middle-click primary selection leak)
    try {
      window.getSelection()?.removeAllRanges();
    } catch {}
    if (hasCopiedSecretRef.current && typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      hasCopiedSecretRef.current = false;
      navigator.clipboard.writeText('').catch(() => {});
    }
  }, []);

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

  // 1. Capture #key=... immediately on mount and on hashchange, BEFORE wiping anything
  const extractKeyFromBrowser = useCallback((): string | null => {
    if (typeof window === 'undefined') return null;
    const rawHash = window.location.hash || '';
    if (rawHash) {
      const cleaned = rawHash.startsWith('#') ? rawHash.slice(1) : rawHash;
      if (cleaned.startsWith('key=')) {
        const val = cleaned.slice(4);
        try {
          return decodeURIComponent(val);
        } catch {
          return val;
        }
      }
      const params = new URLSearchParams(cleaned);
      const fromParam = params.get('key');
      if (fromParam) return fromParam;
    }
    try {
      const storedKey = sessionStorage.getItem(`burnnote_key_${noteId}`);
      if (storedKey) return storedKey;
    } catch {}
    return null;
  }, [noteId]);

  // Auto-clear sessionStorage AND burn Storage blob ONLY on real page unload (never on React StrictMode dev remount!)
  useEffect(() => {
    if (!noteId) return;
    const handleTabClose = () => {
      try {
        sessionStorage.removeItem(`burnnote_key_${noteId}`);
      } catch {}
      clearClipboardNow();
      burnStorageFileIfFinal(true);
    };
    window.addEventListener('beforeunload', handleTabClose);
    window.addEventListener('pagehide', handleTabClose);
    return () => {
      window.removeEventListener('beforeunload', handleTabClose);
      window.removeEventListener('pagehide', handleTabClose);
      burnStorageFileIfFinal();
    };
  }, [noteId, burnStorageFileIfFinal, clearClipboardNow]);

  // Revoke any in-memory preview ObjectURL when it changes or when component unmounts
  useEffect(() => {
    return () => {
      if (previewObjectUrl) {
        try {
          URL.revokeObjectURL(previewObjectUrl);
        } catch {}
      }
    };
  }, [previewObjectUrl]);

  useEffect(() => {
    if (!noteId) return;

    const syncKey = () => {
      const keyFound = extractKeyFromBrowser();
      if (keyFound) {
        setEncryptionKey(keyFound);
        activeKeyRef.current = keyFound;
        setKeyMissingError(false);
        computeNoteFingerprint(noteId, keyFound).then((fp) => {
          if (fp) setLinkFingerprint(fp);
        });
        try {
          sessionStorage.setItem(`burnnote_key_${noteId}`, keyFound);
        } catch {}
        // Immediately scrub #key=... from browser address bar & URL history on load
        if (typeof window !== 'undefined' && window.location.hash) {
          try {
            history.replaceState(null, '', window.location.pathname);
          } catch {}
        }
      } else if (!activeKeyRef.current) {
        setKeyMissingError(true);
      }
    };

    syncKey();
    window.addEventListener('hashchange', syncKey);

    // 2. Only check note status ONCE on initial mount
    if (!hasCheckedRef.current) {
      hasCheckedRef.current = true;

      async function checkStatus() {
        try {
          const res = await getNoteMetadataAction(noteId);
          if (!res.exists) {
            setStage('ERROR');
            setErrorMessage(res.error || null);
          } else {
            if ((res as any).consumeTicket) {
              consumeTicketRef.current = (res as any).consumeTicket;
            }
            setMetadata(res);
            setStage('PREVIEW_PROTECTION');
          }
        } catch (err: any) {
          setStage('ERROR');
          setErrorMessage(err.message || null);
        }
      }

      checkStatus();
    }

    return () => {
      window.removeEventListener('hashchange', syncKey);
    };
  }, [noteId, extractKeyFromBrowser]);

  // Instant Panic Wipe (<10ms zero-animation RAM + Clipboard + Blob wipe & cross-tab broadcast)
  const triggerInstantPanicWipe = useCallback((fromBroadcast: boolean = false) => {
    burnStorageFileIfFinal(true);
    clearClipboardNow();
    try {
      navigator.clipboard?.writeText('').catch(() => {});
    } catch {}
    if (!fromBroadcast) {
      try {
        broadcastRef.current?.postMessage({ type: 'PANIC_WIPE', noteId });
      } catch {}
    }
    setDecryptedContent('');
    setPassword('');
    setManualKeyInput('');
    setAttachedFile(null);
    setDecryptedBlobCache(null);
    setPreviewTextContent(null);
    setPreviewWarning(null);
    setDecoyCoverText(null);
    setIsDecoyActive(false);
    setIsPeeking(false);
    if (previewObjectUrl) {
      try {
        URL.revokeObjectURL(previewObjectUrl);
      } catch {}
      setPreviewObjectUrl(null);
    }
    setEncryptionKey(null);
    activeKeyRef.current = null;
    fileAccessRef.current = null;
    wipeEphemeralStorage();
    setStage('BURNED');
    router.replace('/burned');
  }, [burnStorageFileIfFinal, clearClipboardNow, noteId, previewObjectUrl, router, wipeEphemeralStorage]);

  // Duress / Plausible Deniability Swap (Ctrl+Shift+D): silently wipes real secret & shows harmless decoy cover text
  const triggerDecoySwap = useCallback(() => {
    burnStorageFileIfFinal(true);
    clearClipboardNow();
    try {
      navigator.clipboard?.writeText('').catch(() => {});
    } catch {}
    const fallbackDecoy =
      lang === 'uk'
        ? 'Нотатки зустрічі (15:00):\n- Перевірити квартальний графік\n- Купити каву та папір для принтера\n- Узгодити відпустку на наступний місяць'
        : 'Meeting notes (3:00 PM):\n- Review Q4 schedule\n- Pick up coffee & printer paper\n- Confirm team off-site dates';
    setDecryptedContent(decoyCoverText || fallbackDecoy);
    setAttachedFile(null);
    setDecryptedBlobCache(null);
    setPreviewTextContent(null);
    setPreviewWarning(null);
    if (previewObjectUrl) {
      try {
        URL.revokeObjectURL(previewObjectUrl);
      } catch {}
      setPreviewObjectUrl(null);
    }
    setEncryptionKey(null);
    activeKeyRef.current = null;
    fileAccessRef.current = null;
    wipeEphemeralStorage();
    setIsDecoyActive(true);
    setIsScreenBlurred(false);
    setHoldToPeekMode(false);
  }, [burnStorageFileIfFinal, clearClipboardNow, decoyCoverText, lang, previewObjectUrl, wipeEphemeralStorage]);

  // Browser bfcache (Back/Forward Cache) Auto-Wipe + Cross-Tab BroadcastChannel Duplicate/Panic Guard
  useEffect(() => {
    if (typeof window === 'undefined' || !noteId) return;

    // 0. Scrub cross-origin window.name persistence channel
    try {
      window.name = '';
    } catch {}

    // 1. Inspect non-blocking environment risks (headless automation / docked DevTools)
    setEnvRisk(inspectViewerEnvironmentRisk());

    // 1B. Native browser Menu -> Print hard-unmount shield (closes bypassing Ctrl+P via browser menu)
    const handleBeforePrint = () => {
      setIsScreenBlurred(true);
      setIsPeeking(false);
    };
    window.addEventListener('beforeprint', handleBeforePrint);

    // 2. bfcache resurrection protection
    const handlePageShow = (e: PageTransitionEvent) => {
      if (e.persisted) {
        triggerInstantPanicWipe(true);
      }
    };
    window.addEventListener('pageshow', handlePageShow);

    // 3. Cross-tab BroadcastChannel sync (duplicate-tab detection & synchronized Panic Wipe)
    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        channel = new BroadcastChannel('burnnote_zk_guard');
        broadcastRef.current = channel;
        channel.onmessage = (ev) => {
          const msg = ev?.data;
          if (!msg || typeof msg !== 'object') return;
          if (msg.type === 'PANIC_WIPE') {
            triggerInstantPanicWipe(true);
          } else if (msg.type === 'TAB_OPEN' && msg.noteId === noteId) {
            setIsScreenBlurred(true);
            setDomTamperAlert(
              lang === 'uk'
                ? 'Виявлено відкриття цієї ж нотатки в іншій вкладці браузера — екран автоматично замасковано.'
                : 'Duplicate tab detected for this note — screen automatically masked.'
            );
          }
        };
        channel.postMessage({ type: 'TAB_OPEN', noteId });
      } catch {}
    }

    return () => {
      window.removeEventListener('beforeprint', handleBeforePrint);
      window.removeEventListener('pageshow', handlePageShow);
      try {
        window.name = '';
      } catch {}
      try {
        channel?.close();
      } catch {}
      broadcastRef.current = null;
    };
  }, [noteId, lang, triggerInstantPanicWipe]);

  // Burn sequence -> /burned (also immediately burns Storage blob & wipes clipboard/RAM)
  const triggerBurnSequence = useCallback(() => {
    if (isBurningAnimation) return;
    burnStorageFileIfFinal(false);
    clearClipboardNow();
    setIsBurningAnimation(true);
    setTimeout(() => {
      setDecryptedContent('');
      setPassword('');
      setAttachedFile(null);
      setDecryptedBlobCache(null);
      setPreviewTextContent(null);
      setPreviewWarning(null);
      if (previewObjectUrl) {
        try {
          URL.revokeObjectURL(previewObjectUrl);
        } catch {}
        setPreviewObjectUrl(null);
      }
      setEncryptionKey(null);
      activeKeyRef.current = null;
      fileAccessRef.current = null;
      wipeEphemeralStorage();
      setIsBurningAnimation(false);
      setStage('BURNED');
      router.replace('/burned');
    }, 700);
  }, [isBurningAnimation, router, wipeEphemeralStorage, burnStorageFileIfFinal, previewObjectUrl, clearClipboardNow]);

  // Anti-Tamper Screen Burn Countdown: Dual Wall-Clock + Monotonic performance.now() enforcement
  // Defeats DevTools timer throttling, laptop sleep pause, and OS system-clock rollback tampering.
  const hasActiveCountdown = stage === 'REVEALED' && postReadSeconds !== null;
  useEffect(() => {
    if (!hasActiveCountdown) return;
    const syncRemaining = () => {
      const wallDeadline = burnWallDeadlineRef.current;
      const monoDeadline = burnMonoDeadlineRef.current;
      if (wallDeadline === null && monoDeadline === null) return;
      const wallRemMs = wallDeadline !== null ? wallDeadline - Date.now() : Infinity;
      const monoRemMs = monoDeadline !== null ? monoDeadline - performance.now() : Infinity;
      const effectiveRemSec = Math.max(0, Math.ceil(Math.min(wallRemMs, monoRemMs) / 1000));
      setPostReadSeconds(effectiveRemSec);
    };
    syncRemaining();
    const timer = setInterval(syncRemaining, 500);
    window.addEventListener('focus', syncRemaining);
    document.addEventListener('visibilitychange', syncRemaining);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', syncRemaining);
      document.removeEventListener('visibilitychange', syncRemaining);
    };
  }, [hasActiveCountdown]);

  useEffect(() => {
    if (stage === 'REVEALED' && postReadSeconds === 0) {
      triggerBurnSequence();
    }
  }, [stage, postReadSeconds, triggerBurnSequence]);

  const handleDecryptAndRead = async () => {
    if (isConsumingRef.current) return;
    setPasswordError(null);
    setErrorMessage(null);

    let activeKey =
      encryptionKey ||
      activeKeyRef.current ||
      extractKeyFromBrowser() ||
      normalizeSplitDecryptionKey(manualKeyInput);
    if (!activeKey) {
      setKeyMissingError(true);
      setErrorMessage(
        manualKeyInput.trim()
          ? lang === 'uk'
            ? 'Некоректний 256-бітний ключ дешифрування. Перевірте скопійований ключ.'
            : 'Invalid 256-bit decryption key format. Please verify the key.'
          : t.view.keyMissingTitle
      );
      return;
    }
    setEncryptionKey(activeKey);
    activeKeyRef.current = activeKey;
    setKeyMissingError(false);
    computeNoteFingerprint(noteId, activeKey).then((fp) => {
      if (fp) setLinkFingerprint(fp);
    });

    let passwordHashAttempt: string | undefined = undefined;
    if (metadata?.hasPassword) {
      if (!password) {
        setPasswordError(t.view.passwordPrompt);
        return;
      }
      isConsumingRef.current = true;
      setIsVerifyingPbkdf2(true);
      try {
        passwordHashAttempt = metadata.passwordSalt
          ? await hashPassword(password, metadata.passwordSalt, metadata.passwordIterations)
          : await hashPasswordLegacy(password);
      } catch {
        isConsumingRef.current = false;
        setPasswordError(t.view.decryptionError);
        return;
      } finally {
        setIsVerifyingPbkdf2(false);
      }
    } else {
      isConsumingRef.current = true;
    }

    try {
      setStage('DECRYPTING');

      let result = await consumeNoteAction(noteId, passwordHashAttempt, consumeTicketRef.current);

      // If the page sat idle >30 min and the IP-bound ticket expired, perform one seamless refresh
      if (!result.success && (result as any).ticketExpired) {
        const refreshed = await getNoteMetadataAction(noteId);
        if (refreshed.exists && (refreshed as any).consumeTicket) {
          consumeTicketRef.current = (refreshed as any).consumeTicket;
          result = await consumeNoteAction(noteId, passwordHashAttempt, consumeTicketRef.current);
        }
      }

      if (!result.success) {
        if (result.passwordFailed) {
          if ((result as any).nextConsumeTicket) {
            consumeTicketRef.current = (result as any).nextConsumeTicket;
          }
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

      setCipherProtocol(
        result.ciphertext.startsWith('v4:')
          ? 'v4 AES-256-GCM + AAD'
          : result.ciphertext.startsWith('v3:')
          ? 'v3 AES-256-GCM'
          : 'AES-256-GCM'
      );

      if ((result as any).fileDownloadToken) {
        fileAccessRef.current = {
          token: (result as any).fileDownloadToken,
          isFinalView: Boolean((result as any).isFinalView ?? true),
          burned: false,
        };
      }

      // Resolve effective decryption key:
      // 1. Try dual-key (URL key XOR PBKDF2-derived password key) when password is set
      // 2. Fallback to URL key directly for backwards compatibility with pre-dual-key notes
      let effectiveKey = activeKey;
      let rawDecrypted: string;
      if (metadata?.hasPassword && password && metadata.passwordSalt) {
        try {
          const combinedKey = await derivePasswordCombinedMasterKey(
            activeKey,
            password,
            metadata.passwordSalt,
            metadata.passwordIterations
          );
          rawDecrypted = await decryptNote(result.ciphertext, combinedKey);
          effectiveKey = combinedKey;
        } catch {
          rawDecrypted = await decryptNote(result.ciphertext, activeKey);
          effectiveKey = activeKey;
        }
      } else {
        rawDecrypted = await decryptNote(result.ciphertext, activeKey);
      }
      activeKeyRef.current = effectiveKey;
      setEncryptionKey(effectiveKey);

      try {
        const parsed = JSON.parse(rawDecrypted);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          const textVal = typeof parsed.text === 'string' ? parsed.text : '';
          setDecryptedContent(textVal);
          if (textVal) {
            computeContentIntegritySeal(textVal).then((seal) => {
              if (seal) setContentSeal(seal);
            });
          }
          if (parsed.isCodeSnippet === true) {
            setIsCodeMode(true);
          }
          if (parsed.noCopy === true) {
            setNoCopyEnforced(true);
          }
          if (parsed.requireHoldToPeek === true) {
            setHoldToPeekMode(true);
            setIsPeeking(false);
          }
          if (typeof parsed.decoyText === 'string' && parsed.decoyText.trim()) {
            setDecoyCoverText(parsed.decoyText.trim().slice(0, 300));
          }
          setRevealUtcStamp(new Date().toISOString().slice(11, 19) + 'Z');
          // Security: ONLY attach a downloadable file when the server actually issued a signed Storage fileDownloadToken!
          // Closes FREE-tier inline Base64 file smuggling (`parsed.file`) and forged `fileMeta` UI spoofing.
          if (
            (result as any).fileDownloadToken &&
            parsed.fileMeta &&
            typeof parsed.fileMeta === 'object' &&
            parsed.fileMeta.storage === 'supabase'
          ) {
            setAttachedFile({
              storage: 'supabase',
              name: typeof parsed.fileMeta.name === 'string' ? parsed.fileMeta.name : 'attachment.bin',
              type: typeof parsed.fileMeta.type === 'string' ? parsed.fileMeta.type : 'application/octet-stream',
              size: Number.isFinite(Number(parsed.fileMeta.size)) ? Number(parsed.fileMeta.size) : 0,
            });
          }

          // Strict screen burn timer whitelist: rejects tampered values (e.g., 10,000 min = 600,000s, negative, or omitted)
          // and forces any unrecognized/tampered value safely to 300s (5 minutes).
          const ALLOWED_SCREEN_TIMERS = new Set([0, 60, 300, 900, 3600]);
          const rawTimer =
            typeof parsed.burnAfterReadTimer === 'number' && Number.isFinite(parsed.burnAfterReadTimer)
              ? Math.floor(parsed.burnAfterReadTimer)
              : 300;
          const safeTimer = ALLOWED_SCREEN_TIMERS.has(rawTimer) ? rawTimer : 300;
          if (safeTimer > 0) {
            burnWallDeadlineRef.current = Date.now() + safeTimer * 1000;
            burnMonoDeadlineRef.current = performance.now() + safeTimer * 1000;
            setPostReadSeconds(safeTimer);
            setInitialPostReadSeconds(safeTimer);
          }
        } else {
          setDecryptedContent(rawDecrypted);
          burnWallDeadlineRef.current = Date.now() + 300 * 1000;
          burnMonoDeadlineRef.current = performance.now() + 300 * 1000;
          setPostReadSeconds(300);
          setInitialPostReadSeconds(300);
        }
      } catch {
        setDecryptedContent(rawDecrypted);
        burnWallDeadlineRef.current = Date.now() + 300 * 1000;
        burnMonoDeadlineRef.current = performance.now() + 300 * 1000;
        setPostReadSeconds(300);
        setInitialPostReadSeconds(300);
      }

      // Immediately strip key from sessionStorage & URL hash and wipe plaintext password from RAM
      setPassword('');
      wipeEphemeralStorage();
      setStage('REVEALED');
    } catch {
      setStage('ERROR');
      setErrorMessage(t.view.decryptionError);
    } finally {
      isConsumingRef.current = false;
    }
  };

  // Keyboard shortcut listener: Ctrl+Enter to decrypt, Esc to burn, plus Anti-Screenshot / Window-Blur shield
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
          if (e.shiftKey) {
            triggerInstantPanicWipe();
          } else {
            triggerBurnSequence();
          }
        }
      }
      if (stage === 'REVEALED') {
        const lowerKey = (e.key || '').toLowerCase();
        // Duress / Plausible Deniability Swap (Ctrl+Shift+D or Cmd+Shift+D)
        if ((e.ctrlKey || e.metaKey) && e.shiftKey && lowerKey === 'd') {
          e.preventDefault();
          triggerDecoySwap();
          return;
        }
        // Intercept Print (Ctrl/Cmd+P) & Save Page (Ctrl/Cmd+S) so decrypted secrets are never dumped to PDF/HTML
        if ((e.ctrlKey || e.metaKey) && (lowerKey === 'p' || lowerKey === 's' || lowerKey === 'u')) {
          e.preventDefault();
          setIsScreenBlurred(true);
          setIsPeeking(false);
          return;
        }
        // Intercept DevTools hotkeys (F12, Ctrl/Cmd+Shift+I/J/C, Cmd+Opt+I/J/C) -> auto-unmount DOM secret
        if (
          e.key === 'F12' ||
          ((e.ctrlKey || e.metaKey) && (e.shiftKey || e.altKey) && ['i', 'j', 'c'].includes(lowerKey))
        ) {
          e.preventDefault();
          setIsScreenBlurred(true);
          setIsPeeking(false);
          return;
        }
        // Enforce Sender No-Copy Mode on keyboard shortcuts (Ctrl/Cmd + C / X / A)
        if (noCopyEnforced && (e.ctrlKey || e.metaKey) && ['c', 'x', 'a'].includes(lowerKey)) {
          e.preventDefault();
          return;
        }
        // Hold-to-Peek Spotlight Mode via Spacebar
        if (holdToPeekMode && e.code === 'Space' && !e.repeat) {
          const tag = (e.target as HTMLElement)?.tagName;
          if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'BUTTON') {
            e.preventDefault();
            setIsPeeking(true);
          }
        }
        // Anti-Screenshot: PrintScreen or macOS Cmd+Shift+3/4/5
        if (e.key === 'PrintScreen' || (e.metaKey && e.shiftKey)) {
          setIsScreenBlurred(true);
          setIsPeeking(false);
        }
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (stage === 'REVEALED' && holdToPeekMode && e.code === 'Space') {
        setIsPeeking(false);
      }
    };

    const handleWindowBlur = () => {
      if (stage === 'REVEALED') {
        setIsScreenBlurred(true);
        setIsPeeking(false);
        try {
          window.getSelection()?.removeAllRanges();
        } catch {}
      }
    };

    const handleVisibilityChange = () => {
      if (stage === 'REVEALED' && document.hidden) {
        setIsScreenBlurred(true);
        setIsPeeking(false);
        try {
          window.getSelection()?.removeAllRanges();
        } catch {}
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleWindowBlur);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleWindowBlur);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [
    stage,
    encryptionKey,
    password,
    metadata,
    noCopyEnforced,
    holdToPeekMode,
    triggerBurnSequence,
    triggerInstantPanicWipe,
    triggerDecoySwap,
  ]);

  // 30-Second Inactivity Dead-Man's Auto-Mask Timer (prevents shoulder-surfing if user walks away)
  useEffect(() => {
    if (stage !== 'REVEALED' || isScreenBlurred || isDecoyActive) return;
    lastActivityRef.current = Date.now();
    const markActive = () => {
      lastActivityRef.current = Date.now();
    };
    const events = ['mousemove', 'mousedown', 'keydown', 'touchstart', 'scroll'];
    for (const ev of events) {
      window.addEventListener(ev, markActive, { passive: true });
    }
    const idleTimer = setInterval(() => {
      if (Date.now() - lastActivityRef.current >= 30_000) {
        setIsScreenBlurred(true);
        setIsPeeking(false);
        try {
          window.getSelection()?.removeAllRanges();
        } catch {}
      }
    }, 3000);
    return () => {
      clearInterval(idleTimer);
      for (const ev of events) {
        window.removeEventListener(ev, markActive);
      }
    };
  }, [stage, isScreenBlurred, isDecoyActive]);

  // Real-Time DOM Injection / Malicious Extension Tamper Watcher while secret is visible
  useEffect(() => {
    if (stage !== 'REVEALED') return;
    const node = secretViewportRef.current;
    if (!node || typeof MutationObserver === 'undefined') return;
    const FORBIDDEN_INJECTED_TAGS = new Set([
      'SCRIPT',
      'IFRAME',
      'OBJECT',
      'EMBED',
      'IMG',
      'LINK',
      'AUDIO',
      'VIDEO',
      'FORM',
    ]);
    const observer = new MutationObserver((mutations) => {
      for (const m of mutations) {
        if (m.type === 'childList') {
          for (const added of Array.from(m.addedNodes)) {
            if (added.nodeType === 1) {
              const el = added as Element;
              if (FORBIDDEN_INJECTED_TAGS.has(el.tagName)) {
                setIsScreenBlurred(true);
                setIsPeeking(false);
                setDomTamperAlert(
                  lang === 'uk'
                    ? `Виявлено стороннє втручання в DOM (<${el.tagName.toLowerCase()}>) — секрет автоматично приховано!`
                    : `Foreign DOM injection detected (<${el.tagName.toLowerCase()}>) — secret automatically masked!`
                );
                try {
                  el.remove();
                } catch {}
                return;
              }
            }
          }
        }
      }
    });
    observer.observe(node, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'hidden'] });
    return () => observer.disconnect();
  }, [stage, lang]);

  // Cleanup clipboard auto-wipe timer on unmount
  useEffect(() => {
    return () => {
      clearClipboardNow();
    };
  }, [clearClipboardNow]);

  const isSecretHiddenFromDom = isScreenBlurred || (holdToPeekMode && !isPeeking);
  const trojanReport = React.useMemo(
    () => (stage === 'REVEALED' && !isDecoyActive ? detectInvisibleTrojanChars(decryptedContent) : { hasThreat: false, bidiCount: 0, zeroWidthCount: 0 }),
    [stage, isDecoyActive, decryptedContent]
  );

  const handleCopyText = async () => {
    if (noCopyEnforced || isSecretHiddenFromDom) return;
    try {
      await navigator.clipboard.writeText(decryptedContent);
      hasCopiedSecretRef.current = true;
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);

      if (clipboardWipeTimerRef.current) {
        clearInterval(clipboardWipeTimerRef.current);
      }
      setClipboardWipeSeconds(30);
      clipboardWipeTimerRef.current = setInterval(() => {
        setClipboardWipeSeconds((prev) => {
          if (prev === null || prev <= 1) {
            clearClipboardNow();
            return null;
          }
          return prev - 1;
        });
      }, 1000);
    } catch {}
  };

  // Fetch and decrypt the attached file once into browser RAM (shared by In-Memory Preview & Save)
  const fetchAndDecryptAttachmentBlob = async (): Promise<Blob | null> => {
    if (!attachedFile) return null;
    if (decryptedBlobCache) return decryptedBlobCache;

    const activeKey = encryptionKey || activeKeyRef.current;
    let blob: Blob;

    if (attachedFile.storage === 'supabase') {
      const access = fileAccessRef.current;
      if (!access || access.burned) {
        alert('Зашифрований файл уже знищено зі сховища.');
        return null;
      }
      if (!activeKey) {
        alert(t.view.keyMissingTitle);
        return null;
      }

      const dlRes = await fetch('/api/files/download', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: access.token }),
      });
      const dlJson = await dlRes.json().catch(() => ({}));
      if (
        !dlRes.ok ||
        !dlJson.success ||
        typeof dlJson.signedUrl !== 'string' ||
        !dlJson.signedUrl.startsWith('https://')
      ) {
        throw new Error(dlJson.error || 'Signed download URL unavailable.');
      }

      const blobRes = await fetch(dlJson.signedUrl);
      if (!blobRes.ok) {
        throw new Error('Failed to fetch encrypted blob from Storage.');
      }
      const encryptedArrayBuffer = await blobRes.arrayBuffer();

      blob = await decryptFileFromArrayBuffer(
        encryptedArrayBuffer,
        activeKey,
        attachedFile.type
      );

      if (access.isFinalView) {
        burnStorageFileIfFinal(false);
      }
    } else {
      return null;
    }

    setDecryptedBlobCache(blob);
    return blob;
  };

  const handleSecureInMemoryPreview = async () => {
    if (!attachedFile || isDownloadingFile) return;
    setPreviewWarning(null);
    setIsDownloadingFile(true);
    try {
      const blob = await fetchAndDecryptAttachmentBlob();
      if (!blob) return;

      const inspection = await inspectFileSecurity(blob, attachedFile.name);
      if (inspection.isDisguisedExecutable || inspection.hasDangerousExtension) {
        setPreviewWarning(
          inspection.warningReason ||
            'Увага! Файл має ознаки замаскованого виконуваного коду. Перегляд заблоковано.'
        );
        return;
      }

      if (inspection.safeForInlinePreview === 'image') {
        const safeBlob = new Blob([blob], { type: inspection.detectedMime });
        const objUrl = URL.createObjectURL(safeBlob);
        if (previewObjectUrl) {
          try {
            URL.revokeObjectURL(previewObjectUrl);
          } catch {}
        }
        setPreviewObjectUrl(objUrl);
        setPreviewTextContent(null);
      } else if (inspection.safeForInlinePreview === 'text') {
        const txt = await blob.text();
        setPreviewTextContent(txt);
        setPreviewObjectUrl(null);
      } else {
        setPreviewWarning(
          lang === 'uk'
            ? 'Для цього формату безпечний перегляд у пам’яті недоступний — скористайтеся кнопкою збереження.'
            : 'In-memory preview is only available for verified images and plain text files. Please use Save File.'
        );
      }
    } catch {
      alert(t.view.fileDownloadError);
    } finally {
      setIsDownloadingFile(false);
    }
  };

  const handleDownloadFile = async () => {
    if (!attachedFile || isDownloadingFile) return;

    setIsDownloadingFile(true);
    try {
      const blob = await fetchAndDecryptAttachmentBlob();
      if (!blob) return;

      const inspection = await inspectFileSecurity(blob, attachedFile.name);
      if (
        !inspection.safeToUpload ||
        inspection.isDisguisedExecutable ||
        inspection.hasDangerousExtension
      ) {
        setPreviewWarning(
          inspection.warningReason ||
            'Виявлено потенційно небезпечний або замаскований виконуваний файл. Завантаження заблоковано політикою безпеки.'
        );
        return;
      }

      const sanitizedFileName = sanitizeAttachmentFilename(attachedFile.name || 'decrypted-file');

      // Force opaque octet-stream MIME on disk download so browsers never execute active HTML/SVG payloads
      const safeDownloadBlob = new Blob([blob], { type: 'application/octet-stream' });
      const url = URL.createObjectURL(safeDownloadBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = sanitizedFileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      // Delay revoking ObjectURL so mobile/Safari browsers finish streaming the blob to disk
      setTimeout(() => {
        try {
          URL.revokeObjectURL(url);
        } catch {}
      }, 10_000);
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
    <div className="max-w-3xl mx-auto py-2">
      {/* 1. CHECKING STAGE */}
      {stage === 'CHECKING' && (
        <div className="astryx-surface p-12 text-center space-y-4">
          <div className="w-7 h-7 border-2 border-[var(--color-accent)] border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-xs text-[var(--color-text-secondary)]">
            {t.view.queryingStatus}
          </p>
        </div>
      )}

      {/* 2. SHIELD GATE (BOT PREVIEW PROTECTION) */}
      {stage === 'PREVIEW_PROTECTION' && (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="astryx-surface p-6 sm:p-8 max-w-2xl mx-auto space-y-6"
        >
          {/* Header */}
          <div className="flex flex-col items-center text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-[var(--color-background-muted)] border border-[var(--color-border-emphasized)] flex items-center justify-center text-[var(--color-text-primary)]">
              <ShieldAlert className="w-6 h-6" />
            </div>

            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full astryx-badge text-xs">
                <ShieldCheck className="w-3.5 h-3.5 text-[var(--color-success)]" />
                <span>{t.view.antiCrawlerShield}</span>
              </div>
              <h1 className="text-xl sm:text-2xl font-semibold tracking-[-0.02em] text-[var(--color-text-primary)]">
                {t.view.sealedTitle}
              </h1>
              <p className="text-sm text-[var(--color-text-secondary)] max-w-md leading-relaxed">
                {t.view.sealedDesc}
              </p>
            </div>
          </div>

          {/* Non-blocking Local Environment Risk Alert (Automation / Docked DevTools) */}
          {(envRisk.isAutomated || envRisk.isDevToolsSuspected) && (
            <div className="p-3 rounded-[var(--radius-element)] astryx-badge-warning flex items-start gap-2.5 text-xs leading-relaxed">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                {envRisk.isAutomated
                  ? lang === 'uk'
                    ? 'Виявлено автоматизований браузер (WebDriver). Переконайтеся, що сторонні скрипти не перехоплюють екран перед розшифруванням.'
                    : 'Automated browser environment (WebDriver) detected. Ensure no capture script is active before decrypting.'
                  : lang === 'uk'
                  ? 'Схоже, у браузері відкрито панель розробника (DevTools). Закрийте її перед розшифруванням для максимальної конфіденційності.'
                  : 'Browser Developer Tools appear to be open. Close DevTools before decrypting for maximum privacy.'}
              </span>
            </div>
          )}

          {/* Security Policy Table */}
          <div className="astryx-panel p-4 space-y-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-[var(--color-text-secondary)]">
                <Flame className="w-3.5 h-3.5 text-[var(--color-error)]" />
                {t.view.destructionRuleLabel}
              </span>
              <span className="font-semibold text-[var(--color-error-text)]">
                {metadata?.viewsRemaining && metadata.viewsRemaining > 1
                  ? lang === 'uk'
                    ? `Залишилось переглядів: ${metadata.viewsRemaining}`
                    : lang === 'pl'
                    ? `Pozostało odczytów: ${metadata.viewsRemaining}`
                    : lang === 'de'
                    ? `Verbleibende Aufrufe: ${metadata.viewsRemaining}`
                    : `${metadata.viewsRemaining} views remaining`
                  : t.view.strictOneView}
              </span>
            </div>

            {metadata?.expiresAt && (
              <div className="flex items-center justify-between gap-2 border-t border-[var(--color-border)] pt-2.5">
                <span className="flex items-center gap-2 text-[var(--color-text-secondary)]">
                  <Clock className="w-3.5 h-3.5 text-[var(--color-text-tertiary)]" />
                  {t.view.ttlRemainingLabel}
                </span>
                <span className="font-mono text-[var(--color-text-primary)] font-medium">
                  {formatTimeRemaining(new Date(metadata.expiresAt).getTime() - Date.now())}
                </span>
              </div>
            )}

            {metadata?.hasFile && (
              <div className="flex items-center justify-between gap-2 border-t border-[var(--color-border)] pt-2.5">
                <span className="flex items-center gap-2 text-[var(--color-text-secondary)]">
                  <Paperclip className="w-3.5 h-3.5 text-[var(--color-brand)]" />
                  {t.view.fileAttachmentLabel}
                </span>
                <span className="text-[var(--color-success-text)] font-semibold">
                  {t.view.fileAttachedStatus}
                </span>
              </div>
            )}

            {metadata?.hasPassword && (
              <div className="flex items-center justify-between gap-2 border-t border-[var(--color-border)] pt-2.5">
                <span className="flex items-center gap-2 text-[var(--color-text-secondary)]">
                  <Lock className="w-3.5 h-3.5 text-[var(--color-text-tertiary)]" />
                  {lang === 'uk'
                    ? 'Додатковий захист:'
                    : lang === 'pl'
                    ? 'Dodatkowa ochrona:'
                    : lang === 'de'
                    ? 'Zusätzlicher Schutz:'
                    : 'Additional protection:'}
                </span>
                <span className="text-[var(--color-text-primary)] font-semibold">
                  {lang === 'uk'
                    ? 'Захищено паролем'
                    : lang === 'pl'
                    ? 'Chronione hasłem'
                    : lang === 'de'
                    ? 'Passwortgeschützt'
                    : 'Password required'}
                </span>
              </div>
            )}

            {linkFingerprint && (
              <div className="flex items-center justify-between gap-2 border-t border-[var(--color-border)] pt-2.5">
                <span className="flex items-center gap-2 text-[var(--color-text-secondary)]">
                  <ShieldCheck className="w-3.5 h-3.5 text-[var(--color-success)]" />
                  {lang === 'uk' ? 'Код цілісності посилання:' : 'Link integrity ID:'}
                </span>
                <span className="font-mono font-semibold text-[var(--color-text-primary)] tracking-wider">
                  {linkFingerprint}
                </span>
              </div>
            )}
          </div>

          {/* Password Prompt */}
          {metadata?.hasPassword && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <label className="font-medium text-[var(--color-text-primary)] flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-[var(--color-text-secondary)]" />
                  {t.view.enterPassphraseLabel}
                </label>
                {isVerifyingPbkdf2 && (
                  <span className="text-[11px] font-medium text-[var(--color-brand-text)] flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 border-2 border-current border-t-transparent rounded-full animate-spin" />
                    {lang === 'uk' ? 'Перевірка пароля...' : 'Verifying password...'}
                  </span>
                )}
              </div>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (passwordError) setPasswordError(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleDecryptAndRead();
                  }}
                  autoComplete="off"
                  spellCheck={false}
                  data-1p-ignore="true"
                  data-lpignore="true"
                  data-bwignore="true"
                  placeholder={t.view.passphraseInputPlaceholder}
                  className="astryx-input w-full pl-4 pr-10 py-3 text-sm font-mono"
                  autoFocus
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  title={showPassword ? 'Сховати пароль' : 'Показати пароль'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-full text-[var(--color-text-tertiary)] hover:text-[var(--color-text-primary)] transition-colors"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {passwordError && (
                <p className="text-xs text-[var(--color-error-text)] flex items-center gap-1.5 pt-0.5">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  {passwordError}
                </p>
              )}
            </div>
          )}

          {/* Two-Channel Split-Key Mode Input (shown when URL was shared without #key=...) */}
          {!encryptionKey && !activeKeyRef.current && (
            <div className="astryx-panel p-4 space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <label className="font-semibold text-[var(--color-text-primary)] flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5 text-[var(--color-brand)]" />
                  <span>
                    {lang === 'uk'
                      ? 'Двоканальний режим: введіть окремий 256-бітний ключ дешифрування'
                      : 'Two-Channel Split-Key Mode: enter separate 256-bit decryption key'}
                  </span>
                </label>
                {normalizeSplitDecryptionKey(manualKeyInput) && (
                  <span className="astryx-badge-success px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold">
                    256-bit OK
                  </span>
                )}
              </div>
              <p className="text-[11px] text-[var(--color-text-secondary)] leading-relaxed">
                {lang === 'uk'
                  ? 'Це посилання передано без ключа у URL (Split-Key 2FA). Вставте другу частину (ключ дешифрування), отриману від відправника іншим каналом.'
                  : 'This link was shared without an embedded URL key (Split-Key 2FA). Paste the decryption key received via your second channel.'}
              </p>
              <div className="relative">
                <input
                  type={showManualKey ? 'text' : 'password'}
                  value={manualKeyInput}
                  autoComplete="off"
                  spellCheck={false}
                  data-1p-ignore="true"
                  data-lpignore="true"
                  onChange={(e) => {
                    const val = e.target.value;
                    setManualKeyInput(val);
                    const normalized = normalizeSplitDecryptionKey(val);
                    if (normalized) {
                      setKeyMissingError(false);
                      computeNoteFingerprint(noteId, normalized).then((fp) => {
                        if (fp) setLinkFingerprint(fp);
                      });
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleDecryptAndRead();
                  }}
                  placeholder={
                    lang === 'uk'
                      ? 'Вставте 256-бітний ключ дешифрування...'
                      : 'Paste 256-bit Base64 decryption key...'
                  }
                  className="astryx-input w-full pl-3.5 pr-10 py-2.5 text-xs font-mono"
                />
                <button
                  type="button"
                  onClick={() => setShowManualKey((v) => !v)}
                  aria-label={showManualKey ? 'Hide key' : 'Show key'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-full text-[var(--color-text-tertiary)] hover:text-[var(--color-text-primary)] transition-colors"
                >
                  {showManualKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {keyMissingError && !normalizeSplitDecryptionKey(manualKeyInput) && (
                <p className="text-[11px] text-[var(--color-error-text)] flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {errorMessage ||
                      (lang === 'uk'
                        ? 'Введіть коректний 256-бітний ключ дешифрування, щоб відкрити нотатку.'
                        : t.view.keyMissingText)}
                  </span>
                </p>
              )}
            </div>
          )}

          {/* Decrypt & Read Note CTA */}
          <div className="space-y-2.5 pt-1">
            <button
              onClick={handleDecryptAndRead}
              disabled={isVerifyingPbkdf2}
              className="astryx-btn-primary w-full h-11 px-6 text-sm disabled:opacity-60"
            >
              <KeyRound className="w-4 h-4" />
              <span>
                {isVerifyingPbkdf2
                  ? lang === 'uk'
                    ? 'Перевірка пароля...'
                    : 'Verifying password...'
                  : t.view.decryptReadBtn}
              </span>
              <kbd className="hidden sm:inline-block px-1.5 py-0.5 text-[10px] font-mono rounded-full bg-white/15 dark:bg-black/15">
                ⌘↵
              </kbd>
            </button>
            <p className="text-xs text-[var(--color-text-tertiary)] text-center">
              {t.view.permanentDeleteWarning}
            </p>
            <p className="text-[11px] text-[var(--color-text-tertiary)] text-center pt-1">
              {lang === 'uk'
                ? 'Розшифровується локально у вашому браузері · BurnNote не бачить вміст · '
                : lang === 'pl'
                ? 'Odszyfrowywane lokalnie w przeglądarce · BurnNote nie widzi treści · '
                : lang === 'de'
                ? 'Lokal im Browser entschlüsselt · BurnNote sieht den Inhalt nie · '
                : 'Decrypted locally in your browser · BurnNote never sees the content · '}
              <a
                href="/trust"
                target="_blank"
                rel="noopener noreferrer"
                className="text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] underline underline-offset-4 transition-colors"
              >
                {lang === 'uk'
                  ? 'Як перевірити →'
                  : lang === 'pl'
                  ? 'Jak zweryfikować →'
                  : lang === 'de'
                  ? 'Wie prüfen →'
                  : 'How to verify →'}
              </a>
            </p>
          </div>
        </motion.div>
      )}

      {/* 3. DECRYPTING LOADER */}
      {stage === 'DECRYPTING' && (
        <div className="astryx-surface p-12 text-center space-y-4">
          <div className="w-7 h-7 border-2 border-[var(--color-accent)] border-t-transparent rounded-full animate-spin mx-auto" />
          <div className="space-y-1">
            <p className="text-sm font-semibold text-[var(--color-text-primary)]">
              {t.view.consumingTitle}
            </p>
            <p className="text-xs text-[var(--color-text-secondary)]">
              {t.view.consumingSubtitle}
            </p>
          </div>
        </div>
      )}

      {/* 4. REVEALED NOTE SCREEN */}
      {stage === 'REVEALED' && (
        <motion.div
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          className={`astryx-surface p-6 sm:p-8 space-y-6 transition-all ${
            isBurningAnimation ? 'burn-erasure' : ''
          }`}
        >
          {/* Header Status Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-border)] pb-4">
            <div className="flex items-center gap-2 text-xs">
              <span className="w-2 h-2 rounded-full bg-[var(--color-success)]" />
              <span className="font-semibold text-[var(--color-success-text)]">
                {t.view.decryptedRecordPurged}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {postReadSeconds !== null && (
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full astryx-badge-danger text-xs font-mono font-semibold">
                  <Clock className="w-3.5 h-3.5" />
                  <span>
                    {t.view.autoDestructionScreen}{' '}
                    {Math.floor(postReadSeconds / 60)}:
                    {String(postReadSeconds % 60).padStart(2, '0')}
                  </span>
                </div>
              )}

              <div className="astryx-badge px-2.5 py-1 text-xs">
                <Flame className="w-3 h-3 text-[var(--color-error)]" />
                <span>{t.view.zeroDbFootprint}</span>
              </div>
            </div>
          </div>

          {/* Minimal Auto-Wipe Progress Track */}
          {postReadSeconds !== null && (
            <div className="w-full h-1 bg-[var(--color-background-muted)] rounded-full overflow-hidden">
              <div
                className="h-full bg-[var(--color-error)] transition-all duration-1000 ease-linear"
                style={{ width: `${countdownPercent}%` }}
              />
            </div>
          )}

          {/* Decrypted Note Content */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-1.5 font-medium text-[var(--color-text-secondary)]">
                {isCodeMode ? (
                  <>
                    <Code2 className="w-4 h-4 text-[var(--color-text-primary)]" />
                    <span className="text-[var(--color-text-primary)]">
                      {t.view.codeSnippetLabel}
                    </span>
                  </>
                ) : (
                  <>
                    <FileText className="w-4 h-4 text-[var(--color-text-primary)]" />
                    <span className="text-[var(--color-text-primary)]">
                      {t.view.decryptedPlaintextLabel}
                    </span>
                  </>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => {
                    setHoldToPeekMode((v) => !v);
                    setIsPeeking(false);
                  }}
                  title={
                    lang === 'uk'
                      ? 'Режим «Утримувати для перегляду»: секрет прибрано з DOM, поки ви не тримаєте кнопку або Пробіл'
                      : 'Hold-to-Peek: unmounts secret from DOM unless button or Space is held'
                  }
                  className={`flex-1 sm:flex-initial justify-center h-9 sm:h-8 px-3 text-xs ${
                    holdToPeekMode ? 'astryx-badge-brand rounded-[var(--radius-element)] inline-flex items-center gap-1.5 font-medium' : 'astryx-btn-secondary'
                  }`}
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>{lang === 'uk' ? 'Утримувати' : 'Hold-Peek'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setIsScreenBlurred((v) => !v);
                    setIsPeeking(false);
                  }}
                  className="astryx-btn-secondary flex-1 sm:flex-initial justify-center h-9 sm:h-8 px-3 text-xs"
                >
                  {isScreenBlurred
                    ? lang === 'uk'
                      ? 'Показати'
                      : 'Unblur'
                    : lang === 'uk'
                    ? 'Сховати'
                    : 'Blur'}
                </button>

                <button
                  type="button"
                  onClick={() => setIsCodeMode(!isCodeMode)}
                  className="astryx-btn-secondary flex-1 sm:flex-initial justify-center h-9 sm:h-8 px-3 text-xs"
                >
                  {isCodeMode
                    ? lang === 'uk'
                      ? 'Текст'
                      : 'Text'
                    : lang === 'uk'
                    ? 'Код'
                    : 'Code'}
                </button>

                {noCopyEnforced ? (
                  <span
                    title={
                      lang === 'uk'
                        ? 'Відправник заборонив копіювання цієї нотатки (E2EE Read-Only)'
                        : 'Sender enforced Read-Only No-Copy mode'
                    }
                    className="astryx-badge-danger flex-1 sm:flex-initial justify-center h-9 sm:h-8 px-3 text-xs rounded-[var(--radius-element)] inline-flex items-center gap-1.5 font-medium"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>{lang === 'uk' ? 'Без копіювання' : 'No-Copy'}</span>
                  </span>
                ) : (
                  <button
                    onClick={handleCopyText}
                    disabled={isSecretHiddenFromDom}
                    className={`flex-1 sm:flex-initial justify-center h-9 sm:h-8 px-3.5 text-xs rounded-[var(--radius-element)] inline-flex items-center gap-1.5 font-medium transition-colors disabled:opacity-40 ${
                      copied
                        ? 'astryx-badge-success'
                        : 'astryx-btn-secondary'
                    }`}
                  >
                    {copied ? (
                      <>
                        <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                        <span>
                          {isCodeMode ? t.view.copiedCodeBtn : t.view.copiedBtn}
                          {clipboardWipeSeconds !== null ? ` (${clipboardWipeSeconds}s)` : ''}
                        </span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>
                          {clipboardWipeSeconds !== null
                            ? lang === 'uk'
                              ? `Буфер: ${clipboardWipeSeconds}с`
                              : `Wipe in ${clipboardWipeSeconds}s`
                            : isCodeMode
                            ? t.view.copyCodeBtn
                            : t.view.copyBtn}
                        </span>
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>

            {domTamperAlert && (
              <div className="p-3 rounded-[var(--radius-element)] astryx-badge-danger flex items-center gap-2 text-xs font-medium">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span>{domTamperAlert}</span>
              </div>
            )}

            {trojanReport.hasThreat && (
              <div className="p-3 rounded-[var(--radius-element)] astryx-badge-warning flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>
                    {lang === 'uk'
                      ? `Увага: текст містить приховані керуючі Unicode-символи (BiDi: ${trojanReport.bidiCount}, Zero-Width: ${trojanReport.zeroWidthCount}).`
                      : `Warning: hidden Unicode control chars detected (BiDi: ${trojanReport.bidiCount}, Zero-Width: ${trojanReport.zeroWidthCount}).`}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setDecryptedContent((prev) => stripInvisibleTrojanChars(prev))}
                  className="astryx-btn-secondary h-7 px-2.5 text-[11px] shrink-0"
                >
                  {lang === 'uk' ? 'Очистити' : 'Sanitize'}
                </button>
              </div>
            )}

            <div
              className="relative"
              ref={secretViewportRef}
              translate="no"
              onDragStart={(e) => e.preventDefault()}
              onContextMenu={(e) => e.preventDefault()}
              onCopy={(e) => {
                if (noCopyEnforced || isSecretHiddenFromDom) e.preventDefault();
              }}
              onCut={(e) => {
                if (noCopyEnforced || isSecretHiddenFromDom) e.preventDefault();
              }}
            >
              <div className="print-blocked-notice">
                BurnNote Zero-Knowledge Security: printing or saving decrypted secrets to PDF is disabled.
              </div>

              {isSecretHiddenFromDom ? (
                /* ZERO-DOM-FOOTPRINT PRIVACY SHIELD: Plaintext is completely unmounted from the DOM!
                   Deleting CSS blur in DevTools Elements reveals 0 characters. */
                <div className="rounded-[12px] border border-[var(--color-border-emphasized)] bg-[var(--color-background-code)] p-6 sm:p-8 min-h-[168px] flex flex-col items-center justify-center text-center gap-4 select-none no-print-secret">
                  <div className="w-full max-w-md space-y-2 opacity-25 pointer-events-none" aria-hidden="true">
                    <div className="h-3 rounded bg-[var(--color-text-tertiary)] w-4/5 mx-auto" />
                    <div className="h-3 rounded bg-[var(--color-text-tertiary)] w-full" />
                    <div className="h-3 rounded bg-[var(--color-text-tertiary)] w-3/5 mx-auto" />
                  </div>

                  {holdToPeekMode && !isScreenBlurred ? (
                    <button
                      type="button"
                      onPointerDown={() => setIsPeeking(true)}
                      onPointerUp={() => setIsPeeking(false)}
                      onPointerLeave={() => setIsPeeking(false)}
                      onPointerCancel={() => setIsPeeking(false)}
                      className="astryx-btn-primary h-10 px-5 text-xs select-none touch-none"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>
                        {lang === 'uk'
                          ? 'Утримуйте кнопку (або Пробіл), щоб переглянути секрет'
                          : 'Hold button (or Spacebar) to peek at secret'}
                      </span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setIsScreenBlurred(false);
                        lastActivityRef.current = Date.now();
                      }}
                      className="astryx-btn-secondary h-10 px-4 text-xs shadow-sm"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      <span>
                        {lang === 'uk'
                          ? 'Секрет вивантажено з DOM (Zero-Footprint) — натисніть, щоб показати'
                          : 'Secret unmounted from DOM (Zero-Footprint) — click to reveal'}
                      </span>
                    </button>
                  )}
                </div>
              ) : (
                <div
                  style={{
                    userSelect: noCopyEnforced ? 'none' : 'auto',
                  }}
                  className="relative overflow-hidden transition-all duration-150 no-print-secret"
                >
                  {/* Dynamic Forensic Camera-Leak Watermark Overlay (pointer-events-none, select-none) */}
                  {!isDecoyActive && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none select-none absolute inset-0 z-10 overflow-hidden opacity-[0.055] flex flex-wrap items-center justify-around gap-8 -rotate-12 scale-125 font-mono text-[10px] font-semibold tracking-widest text-[var(--color-text-primary)]"
                    >
                      {Array.from({ length: 12 }).map((_, idx) => (
                        <span key={idx} className="whitespace-nowrap">
                          BURNNOTE · {contentSeal || 'ZK'} · {revealUtcStamp || 'UTC'} · {viewerSessionTag}
                        </span>
                      ))}
                    </div>
                  )}

                  {isCodeMode ? (
                    <div className="rounded-[12px] border border-[var(--color-border-emphasized)] bg-[var(--color-background-code)] overflow-hidden font-mono text-xs">
                      <div className="flex items-center justify-between px-4 py-2 border-b border-[var(--color-border)] bg-[var(--color-background-subtle)] text-[11px] text-[var(--color-text-secondary)]">
                        <span className="flex items-center gap-1.5 font-medium text-[var(--color-text-primary)]">
                          <Code2 className="w-3.5 h-3.5" />
                          {lang === 'uk' ? 'КОД / ТЕКСТ' : 'RAW / CODE'}
                        </span>
                        <span>{decryptedContent ? decryptedContent.split('\n').length : 0} lines</span>
                      </div>
                      <div className="flex overflow-x-auto p-4 leading-relaxed">
                        <div className="pr-4 select-none text-right text-[var(--color-text-tertiary)] border-r border-[var(--color-border)] min-w-[2.2rem]">
                          {(decryptedContent || '').split('\n').map((_, i) => (
                            <div key={i}>{i + 1}</div>
                          ))}
                        </div>
                        <pre
                          translate="no"
                          className={`pl-4 font-mono text-[var(--color-text-primary)] text-xs whitespace-pre overflow-x-auto flex-1 font-normal ${
                            noCopyEnforced ? 'select-none' : 'select-text'
                          }`}
                        >
                          {decryptedContent || t.view.noTextContent}
                        </pre>
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-[12px] border border-[var(--color-border-emphasized)] bg-[var(--color-background-code)] p-5">
                      <pre
                        translate="no"
                        className={`font-mono text-sm text-[var(--color-text-primary)] whitespace-pre-wrap break-words leading-relaxed font-normal ${
                          noCopyEnforced ? 'select-none' : 'select-text'
                        }`}
                      >
                        {decryptedContent || t.view.noTextContent}
                      </pre>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Cryptographic Verification Strip (Zero-Knowledge Integrity Seal) */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] font-mono text-[var(--color-text-tertiary)]">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 text-[var(--color-success-text)]">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>{cipherProtocol}</span>
                </span>
                {contentSeal && !isDecoyActive && (
                  <>
                    <span>·</span>
                    <span title="Local SHA-256 plaintext integrity seal">
                      SEAL {contentSeal}
                    </span>
                  </>
                )}
                <span>·</span>
                <span title="Zero-DOM-Footprint idle lock">IDLE 30s</span>
              </div>
              <span className="hidden sm:inline">
                {lang === 'uk'
                  ? 'Shift+Esc — миттєве стирання · Ctrl+Shift+D — прикриття'
                  : 'Shift+Esc — panic wipe · Ctrl+Shift+D — decoy swap'}
              </span>
            </div>
          </div>

          {/* Attached File + In-Memory Zero-Disk Preview */}
          {attachedFile && (
            <div className="astryx-panel p-4 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 overflow-hidden">
                  <Paperclip className="w-4 h-4 text-[var(--color-brand)] shrink-0" />
                  <div className="overflow-hidden">
                    <p className="text-sm font-medium text-[var(--color-text-primary)] truncate max-w-[220px] sm:max-w-xs">
                      {sanitizeAttachmentFilename(attachedFile.name)}
                    </p>
                    <p className="text-xs font-mono text-[var(--color-text-tertiary)]">
                      {formatBytes(attachedFile.size)} · {attachedFile.type || 'binary'}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={handleSecureInMemoryPreview}
                    disabled={
                      isDownloadingFile ||
                      (!decryptedBlobCache && attachedFile.storage === 'supabase' && fileBurnedInStorage)
                    }
                    className="astryx-btn-secondary flex-1 sm:flex-initial h-10 sm:h-9 px-3.5 text-xs disabled:opacity-50"
                  >
                    <span>
                      {isDownloadingFile
                        ? lang === 'uk'
                          ? 'Розшифрування...'
                          : 'Decrypting...'
                        : lang === 'uk'
                        ? 'Переглянути без збереження'
                        : 'Preview in RAM'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={handleDownloadFile}
                    disabled={
                      isDownloadingFile ||
                      (!decryptedBlobCache && attachedFile.storage === 'supabase' && fileBurnedInStorage)
                    }
                    className="astryx-btn-primary flex-1 sm:flex-initial h-10 sm:h-9 px-4 text-xs disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>
                      {isDownloadingFile
                        ? lang === 'uk'
                          ? 'Розшифрування...'
                          : lang === 'pl'
                          ? 'Odszyfrowywanie...'
                          : lang === 'de'
                          ? 'Entschlüsselung...'
                          : 'Decrypting...'
                        : !decryptedBlobCache && attachedFile.storage === 'supabase' && fileBurnedInStorage
                        ? lang === 'uk'
                          ? 'Завантажено та знищено'
                          : lang === 'pl'
                          ? 'Pobrano i usunięto'
                          : lang === 'de'
                          ? 'Geladen & gelöscht'
                          : 'Downloaded & purged'
                        : t.view.saveFileBtn}
                    </span>
                  </button>
                </div>
              </div>

              {previewWarning && (
                <div className="p-3 rounded-[10px] astryx-badge-danger text-xs flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{previewWarning}</span>
                </div>
              )}

              {previewObjectUrl && !isSecretHiddenFromDom && (
                <div className="rounded-[12px] border border-[var(--color-border)] bg-[var(--color-background-surface)] p-3 space-y-2 no-print-secret">
                  <div className="flex items-center justify-between text-[11px] text-[var(--color-text-tertiary)]">
                    <span>
                      {lang === 'uk'
                        ? 'Безпечний перегляд у пам’яті браузера (на диск не збережено)'
                        : 'In-memory secure preview (zero disk footprint)'}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        URL.revokeObjectURL(previewObjectUrl);
                        setPreviewObjectUrl(null);
                      }}
                      className="text-[var(--color-error-text)] hover:underline"
                    >
                      {lang === 'uk' ? 'Сховати' : 'Close'}
                    </button>
                  </div>
                  <img
                    src={previewObjectUrl}
                    alt="Decrypted preview"
                    className="max-h-[420px] w-auto mx-auto rounded-[8px] object-contain"
                  />
                </div>
              )}

              {previewTextContent !== null && !isSecretHiddenFromDom && (
                <div className="rounded-[12px] border border-[var(--color-border)] bg-[var(--color-background-code)] p-3.5 space-y-2 no-print-secret">
                  <div className="flex items-center justify-between text-[11px] text-[var(--color-text-tertiary)]">
                    <span>
                      {lang === 'uk'
                        ? 'Текстовий перегляд у пам’яті браузера'
                        : 'In-memory text preview'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setPreviewTextContent(null)}
                      className="text-[var(--color-error-text)] hover:underline"
                    >
                      {lang === 'uk' ? 'Сховати' : 'Close'}
                    </button>
                  </div>
                  <pre className="font-mono text-xs text-[var(--color-text-primary)] whitespace-pre-wrap break-words max-h-[320px] overflow-y-auto">
                    {previewTextContent}
                  </pre>
                </div>
              )}
            </div>
          )}

          {/* Destruction Toolbar */}
          <div className="pt-4 flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-[var(--color-border)]">
            <p className="text-xs text-[var(--color-text-tertiary)] text-center sm:text-left">
              {t.view.burnHint}
            </p>

            <div className="flex flex-col sm:flex-row items-center gap-2 w-full sm:w-auto">
              <button
                type="button"
                onClick={() => triggerInstantPanicWipe()}
                title={
                  lang === 'uk'
                    ? 'Миттєво стерти текст із оперативної пам’яті, очистити буфер обміну та закрити сторінку без анімації (<10 мс)'
                    : 'Instant zero-delay RAM + clipboard + blob wipe (<10ms)'
                }
                className="astryx-btn-secondary w-full sm:w-auto justify-center h-10 px-4 text-xs text-[var(--color-error-text)] border-[var(--color-error-border)]"
              >
                <Zap className="w-3.5 h-3.5" />
                <span>{lang === 'uk' ? 'Panic Wipe (Миттєво)' : 'Panic Wipe (Instant)'}</span>
              </button>

              <button
                onClick={triggerBurnSequence}
                className="astryx-btn-danger w-full sm:w-auto justify-center h-10 px-5 text-xs"
              >
                <Flame className="w-4 h-4" />
                <span>{t.view.burnNowWipeBtn}</span>
              </button>
            </div>
          </div>
        </motion.div>
      )}

      {/* 5. BURNED STAGE */}
      {stage === 'BURNED' && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="astryx-surface overflow-hidden"
        >
          <BurnAnimation noteId={noteId} />
        </motion.div>
      )}

      {/* 6. ERROR / NOT FOUND STAGE */}
      {stage === 'ERROR' && (
        <motion.div
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          className="astryx-surface p-8 sm:p-12 max-w-xl mx-auto text-center space-y-5"
        >
          <div className="w-12 h-12 rounded-2xl bg-[var(--color-error-bg)] border border-[var(--color-error-border)] flex items-center justify-center mx-auto text-[var(--color-error)]">
            <Flame className="w-6 h-6" />
          </div>

          <div className="space-y-1.5">
            <h1 className="text-xl font-semibold tracking-[-0.02em] text-[var(--color-text-primary)]">
              {t.view.error404Title}
            </h1>
            <p className="text-sm text-[var(--color-text-secondary)] max-w-md mx-auto leading-relaxed">
              {errorMessage || t.view.error404Desc}
            </p>
          </div>

          <div className="pt-1">
            <button
              onClick={() => router.push('/')}
              className="astryx-btn-primary h-10 px-5 text-sm"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>{t.view.createNewNoteBtn}</span>
            </button>
          </div>
        </motion.div>
      )}
    </div>
  );
}
