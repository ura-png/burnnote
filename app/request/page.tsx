'use client';

import React, { Suspense, useState, useEffect, useRef } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { motion } from 'framer-motion';
import {
  Send,
  Copy,
  Check,
  ShieldCheck,
  KeyRound,
  Flame,
  ArrowLeft,
  Lock,
  Loader2,
} from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';
import { useAuth } from '@/context/AuthContext';
import { useModals, TERMS_STORAGE_KEY } from '@/context/ModalContext';
import {
  encryptNote,
  generateMasterKey,
  detectSensitiveSecrets,
  detectInvisibleTrojanChars,
  stripInvisibleTrojanChars,
} from '@/lib/security-and-crypto';
import { fetchAndSolvePowChallenge } from '@/lib/pow-client';
import { acceptTermsAction, createBurnNoteAction, revokeOwnNoteAction } from '@/app/actions';

function RequestSecretContent() {
  const { lang } = useLanguage();
  const { user } = useAuth();
  const { openTermsGate } = useModals();
  const searchParams = useSearchParams();

  const r = {
    en: {
      emptyErr: 'Enter the secret to encrypt.',
      createErr: 'Failed to create encrypted reply.',
      encryptErr: 'Error encrypting secret.',
      secureReqBadge: 'Secure Secret Request',
      requestedFrom: (name: string) => `${name} requested a secure secret`,
      shareOneTimeTitle: 'Share a one-time encrypted secret',
      requestedItem: 'Requested item: ',
      fulfillDesc: 'Your data is encrypted directly in your browser (AES-256-GCM) and permanently deleted after one view.',
      secretPlaceholder: 'Paste password, API token, or sensitive credentials...',
      encrypting: 'Encrypting...',
      encryptBtn: 'Encrypt & generate one-time reply link',
      replyDoneTitle: 'Secret encrypted! Send this one-time link back:',
      replyDoneDesc: 'This link works only once and self-destructs immediately upon reading.',
      linkCopied: 'Link copied!',
      copyReply: 'Copy reply link',
      backHome: 'Back to Create Note',
      badge: 'Secret Request',
      pageTitle: 'Request a secret securely',
      pageDesc: 'Send this link to someone. They open it, write their secret, and you receive a one-time encrypted link with it.',
      fromLabel: 'Your name or team (optional)',
      fromPlaceholder: 'e.g. Alex / Support Team',
      whatLabel: 'What secret are you requesting?',
      whatPlaceholder: 'e.g. Staging DB password or API key',
      readyLink: 'Shareable request link:',
      reqCopied: 'Request link copied!',
      copyReq: 'Copy request link',
      footerNote: 'Secrets sent back to you automatically self-destruct after 1 view.',
    },
    uk: {
      emptyErr: 'Введіть секретні дані для шифрування.',
      createErr: 'Не вдалося створити зашифровану відповідь.',
      encryptErr: 'Помилка шифрування секрету.',
      secureReqBadge: 'Захищений запит секрету',
      requestedFrom: (name: string) => `${name} просить безпечно передати дані`,
      shareOneTimeTitle: 'Безпечна одноразова передача даних',
      requestedItem: 'Що потрібно передати: ',
      fulfillDesc: 'Ваші дані шифруються безпосередньо у вашому браузері (AES-256-GCM) та видаляються назавжди після одного прочитання.',
      secretPlaceholder: 'Вставте пароль, ключ доступу, токен або конфіденційну інформацію...',
      encrypting: 'Шифрування...',
      encryptBtn: 'Зашифрувати та створити одноразове посилання',
      replyDoneTitle: 'Секрет зашифровано! Надішліть це посилання у відповідь:',
      replyDoneDesc: 'Посилання спрацює лише 1 раз і самознищиться одразу після відкриття.',
      linkCopied: 'Посилання скопійовано!',
      copyReply: 'Скопіювати посилання для відповіді',
      backHome: 'Назад до створення нотатки',
      badge: 'Зворотна передача',
      pageTitle: 'Запросити секрет у клієнта чи колеги',
      pageDesc: 'Надішліть це посилання людині. Вона відкриє його, напише секрет — і ви отримаєте одноразове зашифроване посилання з ним.',
      fromLabel: 'Ваше ім’я або команда (опційно)',
      fromPlaceholder: 'Наприклад: Олександр / DevOps',
      whatLabel: 'Що саме потрібно передати?',
      whatPlaceholder: 'Наприклад: Доступи до сервера / API ключ',
      readyLink: 'Готове посилання-запит:',
      reqCopied: 'Посилання-запит скопійовано!',
      copyReq: 'Скопіювати посилання-запит',
      footerNote: 'Надіслані вам дані автоматично самознищаться після 1 перегляду.',
    },
    pl: {
      emptyErr: 'Wpisz tajne dane do zaszyfrowania.',
      createErr: 'Nie udało się utworzyć zaszyfrowanej odpowiedzi.',
      encryptErr: 'Błąd podczas szyfrowania sekretu.',
      secureReqBadge: 'Bezpieczna prośba o sekret',
      requestedFrom: (name: string) => `${name} prosi o bezpieczne przekazanie danych`,
      shareOneTimeTitle: 'Bezpieczne jednorazowe przekazanie danych',
      requestedItem: 'Czego dotyczy prośba: ',
      fulfillDesc: 'Twoje dane zostaną zaszyfrowane bezpośrednio w przeglądarce (AES-256-GCM) i trwale usunięte po jednym odczytaniu.',
      secretPlaceholder: 'Wklej hasło, klucz dostępu, token lub poufne informacje...',
      encrypting: 'Szyfrowanie...',
      encryptBtn: 'Zaszyfruj i utwórz jednorazowy link',
      replyDoneTitle: 'Sekret zaszyfrowany! Odeślij ten jednorazowy link:',
      replyDoneDesc: 'Ten link zadziała tylko raz i ulegnie samozniszczeniu zaraz po otwarciu.',
      linkCopied: 'Link skopiowany!',
      copyReply: 'Kopiuj link odpowiedzi',
      backHome: 'Powrót do tworzenia notatki',
      badge: 'Prośba o sekret',
      pageTitle: 'Poproś klienta lub współpracownika o sekret',
      pageDesc: 'Wyślij ten link wybranej osobie. Otworzy go, wpisze sekret, a Ty otrzymasz jednorazowy zaszyfrowany link z jego treścią.',
      fromLabel: 'Twoje imię lub zespół (opcjonalnie)',
      fromPlaceholder: 'Np. Jan / Zespół DevOps',
      whatLabel: 'Jakie dane chcesz otrzymać?',
      whatPlaceholder: 'Np. Hasło do serwera / klucz API',
      readyLink: 'Gotowy link z prośbą:',
      reqCopied: 'Link z prośbą skopiowany!',
      copyReq: 'Kopiuj link z prośbą',
      footerNote: 'Przesłane dane automatycznie znikną na zawsze po 1 odczytaniu.',
    },
    de: {
      emptyErr: 'Geben Sie das zu verschlüsselnde Geheimnis ein.',
      createErr: 'Verschlüsselte Antwort konnte nicht erstellt werden.',
      encryptErr: 'Fehler beim Verschlüsseln des Geheimnisses.',
      secureReqBadge: 'Sichere Geheimnis-Anfrage',
      requestedFrom: (name: string) => `${name} bittet um eine sichere Datenübermittlung`,
      shareOneTimeTitle: 'Einmalig verschlüsseltes Geheimnis teilen',
      requestedItem: 'Angeforderte Daten: ',
      fulfillDesc: 'Ihre Daten werden direkt in Ihrem Browser (AES-256-GCM) verschlüsselt und nach einem Aufruf für immer gelöscht.',
      secretPlaceholder: 'Passwort, API-Token oder vertrauliche Zugangsdaten einfügen...',
      encrypting: 'Verschlüsselung läuft...',
      encryptBtn: 'Verschlüsseln & Einmal-Link erstellen',
      replyDoneTitle: 'Geheimnis verschlüsselt! Senden Sie diesen Einmal-Link zurück:',
      replyDoneDesc: 'Dieser Link funktioniert nur einmal und wird direkt nach dem Lesen gelöscht.',
      linkCopied: 'Link kopiert!',
      copyReply: 'Antwort-Link kopieren',
      backHome: 'Zurück zur Notizerstellung',
      badge: 'Geheimnis anfragen',
      pageTitle: 'Geheimnis sicher anfragen',
      pageDesc: 'Senden Sie diesen Link an eine Person. Sie öffnet ihn, schreibt das Geheimnis hinein und Sie erhalten einen verschlüsselten Einmal-Link.',
      fromLabel: 'Ihr Name oder Team (optional)',
      fromPlaceholder: 'z. B. Alex / Support-Team',
      whatLabel: 'Welche Daten fordern Sie an?',
      whatPlaceholder: 'z. B. Server-Passwort oder API-Schlüssel',
      readyLink: 'Fertiger Anfrage-Link:',
      reqCopied: 'Anfrage-Link kopiert!',
      copyReq: 'Anfrage-Link kopieren',
      footerNote: 'Zurückgesendete Daten werden nach 1 Aufruf automatisch gelöscht.',
    },
  }[lang];

  const stripDangerousChars = (raw: string | null, maxLen: number) =>
    (raw || '')
      .replace(/[\u200E\u200F\u202A-\u202E\u2066-\u2069\u0000-\u001F\u007F]/g, '')
      .trim()
      .slice(0, maxLen);

  const promptParam = stripDangerousChars(searchParams.get('label'), 120);
  const senderParam = stripDangerousChars(searchParams.get('from'), 60);
  const isFulfillMode = Boolean(promptParam || senderParam || searchParams.get('mode') === 'reply');

  // Creator mode (generating a request link)
  const [reqFrom, setReqFrom] = useState('');
  const [reqLabel, setReqLabel] = useState('');
  const [copiedRequestUrl, setCopiedRequestUrl] = useState(false);

  // Fulfill mode (recipient encrypting a secret back to requester)
  const [secretText, setSecretText] = useState('');
  const [honeypotWebsite, setHoneypotWebsite] = useState('');
  const [isEncrypting, setIsEncrypting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [generatedReplyUrl, setGeneratedReplyUrl] = useState<string | null>(null);
  const [replyNoteId, setReplyNoteId] = useState<string | null>(null);
  const [replyBurnToken, setReplyBurnToken] = useState<string | null>(null);
  const [replyRevoked, setReplyRevoked] = useState(false);
  const [isRevokingReply, setIsRevokingReply] = useState(false);
  const [isReplyMasked, setIsReplyMasked] = useState(false);
  const [copiedReply, setCopiedReply] = useState(false);
  const clipboardTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const detectedReplySecrets = React.useMemo(() => detectSensitiveSecrets(secretText), [secretText]);
  const trojanReplyChars = React.useMemo(() => detectInvisibleTrojanChars(secretText), [secretText]);

  // Auto-mask generated reply link on focus loss / PrintScreen
  useEffect(() => {
    if (!generatedReplyUrl) return;
    const hideLink = () => setIsReplyMasked(true);
    const onVis = () => {
      if (document.hidden) setIsReplyMasked(true);
    };
    const onKey = (e: KeyboardEvent) => {
      const lower = (e.key || '').toLowerCase();
      if (e.key === 'PrintScreen' || ((e.ctrlKey || e.metaKey) && (lower === 'p' || lower === 's'))) {
        if ((e.ctrlKey || e.metaKey) && (lower === 'p' || lower === 's')) e.preventDefault();
        setIsReplyMasked(true);
      }
    };
    window.addEventListener('blur', hideLink);
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('blur', hideLink);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('keydown', onKey);
    };
  }, [generatedReplyUrl]);

  // Wipe secret draft, reply #key link, and copied clipboard on unmount
  useEffect(() => {
    return () => {
      if (clipboardTimerRef.current) {
        clearTimeout(clipboardTimerRef.current);
        clipboardTimerRef.current = null;
        navigator.clipboard?.writeText('').catch(() => {});
      }
      setSecretText('');
      setGeneratedReplyUrl(null);
    };
  }, []);

  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://burnnote-vault.vercel.app';

  const buildRequestUrl = () => {
    const params = new URLSearchParams();
    params.set('mode', 'reply');
    if (reqFrom.trim()) params.set('from', reqFrom.trim().slice(0, 60));
    if (reqLabel.trim()) params.set('label', reqLabel.trim().slice(0, 120));
    return `${origin}/request?${params.toString()}`;
  };

  const handleCopyRequestUrl = async () => {
    const url = buildRequestUrl();
    try {
      await navigator.clipboard.writeText(url);
      setCopiedRequestUrl(true);
      setTimeout(() => setCopiedRequestUrl(false), 2000);
    } catch {}
  };

  const submitEncryptedReply = async () => {
    setError(null);
    if (!secretText.trim()) {
      setError(r.emptyErr);
      return;
    }
    if (secretText.length > 10000) {
      setError(
        lang === 'uk'
          ? 'Максимальна довжина секрету у швидкій відповіді — 10 000 символів.'
          : lang === 'pl'
          ? 'Maksymalna długość sekretu w szybkiej odpowiedzi to 10 000 znaków.'
          : lang === 'de'
          ? 'Die maximale Länge einer Schnellantwort beträgt 10.000 Zeichen.'
          : 'Maximum secret length for quick reply is 10,000 characters.'
      );
      return;
    }

    if (!user) {
      try {
        localStorage.setItem(TERMS_STORAGE_KEY, 'true');
      } catch {}
    }

    setIsEncrypting(true);
    try {
      const masterKey = await generateMasterKey();
      const payload = {
        text: secretText,
        isCodeSnippet: false,
        timestamp: new Date().toISOString(),
        burnAfterReadTimer: 300,
        fileMeta: null,
      };
      const [{ ciphertext }, powResult] = await Promise.all([
        encryptNote(JSON.stringify(payload), masterKey),
        !user ? fetchAndSolvePowChallenge() : Promise.resolve(null),
      ]);
      let res = await createBurnNoteAction({
        ciphertext,
        maxViews: 1,
        expiresInHours: 24,
        powChallenge: powResult?.powChallenge,
        powSolution: powResult?.powSolution,
        website: honeypotWebsite || undefined,
      });

      if (!res.success && (res as any).termsRequired) {
        let acceptedLocally = false;
        try {
          acceptedLocally = localStorage.getItem(TERMS_STORAGE_KEY) === 'true';
        } catch {}
        if (acceptedLocally) {
          await acceptTermsAction().catch(() => {});
          res = await createBurnNoteAction({
            ciphertext,
            maxViews: 1,
            expiresInHours: 24,
            powChallenge: powResult?.powChallenge,
            powSolution: powResult?.powSolution,
            website: honeypotWebsite || undefined,
          });
        }
      }

      if (!res.success || !res.noteId) {
        if ((res as any).termsRequired) {
          openTermsGate();
        }
        throw new Error(res.error || r.createErr);
      }

      const replyUrl = `${origin}/n/${res.noteId}#key=${encodeURIComponent(masterKey)}`;
      setGeneratedReplyUrl(replyUrl);
      setReplyNoteId(res.noteId);
      setReplyBurnToken((res as any).burnToken || null);
      setReplyRevoked(false);
      setIsReplyMasked(false);
      setSecretText('');
    } catch (err: any) {
      setError(err?.message || r.encryptErr);
    } finally {
      setIsEncrypting(false);
    }
  };

  const handleEncryptReply = (e: React.FormEvent) => {
    e.preventDefault();
    void submitEncryptedReply();
  };

  const handleCopyReply = async () => {
    if (!generatedReplyUrl) return;
    try {
      await navigator.clipboard.writeText(generatedReplyUrl);
      setCopiedReply(true);
      setTimeout(() => setCopiedReply(false), 2000);
      if (clipboardTimerRef.current) clearTimeout(clipboardTimerRef.current);
      clipboardTimerRef.current = setTimeout(() => {
        navigator.clipboard?.writeText('').catch(() => {});
        clipboardTimerRef.current = null;
      }, 30_000);
    } catch {}
  };

  if (isFulfillMode) {
    return (
      <div className="max-w-xl mx-auto py-4 sm:py-8 space-y-6">
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="astryx-surface p-6 sm:p-8 space-y-6"
        >
          <div className="space-y-2">
            <div className="inline-flex items-center gap-1.5 astryx-badge-success px-2.5 py-0.5 rounded-full text-xs font-medium">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>{r.secureReqBadge}</span>
            </div>

            <h1 className="text-xl sm:text-2xl font-semibold tracking-[-0.02em] text-[var(--color-text-primary)]">
              {senderParam ? r.requestedFrom(senderParam) : r.shareOneTimeTitle}
            </h1>

            {promptParam && (
              <div className="astryx-panel p-3.5 text-sm text-[var(--color-text-primary)] font-medium">
                {r.requestedItem}
                <span className="text-[var(--color-brand-text)]">{promptParam}</span>
              </div>
            )}

            <p className="text-xs text-[var(--color-text-secondary)] leading-relaxed">
              {r.fulfillDesc}
            </p>

            <div className="p-3 rounded-[10px] astryx-badge-warning text-[11px] leading-relaxed">
              {lang === 'uk'
                ? 'Увага: ім’я та опис запиту задані в зовнішньому посиланні й не перевіряються сервером. Переконайтеся, що ви дійсно знаєте одержувача, перш ніж надсилати паролі чи ключі.'
                : lang === 'pl'
                ? 'Uwaga: nazwa i opis pochodzą z zewnętrznego linku i nie są weryfikowane. Upewnij się, że znasz odbiorcę przed wysłaniem haseł lub kluczy.'
                : lang === 'de'
                ? 'Hinweis: Absendername und Beschreibung stammen aus dem Link und sind nicht verifiziert. Prüfen Sie den Empfänger, bevor Sie Passwörter senden.'
                : 'Notice: The requester name and prompt come from the URL and are unverified. Verify who sent this link before sharing passwords or keys.'}
            </div>
          </div>

          {!generatedReplyUrl ? (
            <form onSubmit={handleEncryptReply} className="space-y-4">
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
              {error && (
                <div className="p-3 rounded-[12px] astryx-badge-danger text-xs font-medium">
                  {error}
                </div>
              )}

              <textarea
                rows={6}
                value={secretText}
                onChange={(e) => setSecretText(e.target.value)}
                placeholder={r.secretPlaceholder}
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
                className="astryx-input w-full p-4 text-sm font-mono resize-y"
                required
              />

              {detectedReplySecrets.length > 0 && (
                <div className="p-2.5 rounded-[10px] astryx-badge-warning text-[11px] flex items-center gap-2">
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {lang === 'uk' ? 'Локально виявлено: ' : 'Detected locally: '}
                    <strong>
                      {detectedReplySecrets
                        .slice(0, 2)
                        .map((s) => (lang === 'uk' ? s.labelUk : s.labelEn))
                        .join(' · ')}
                    </strong>
                  </span>
                </div>
              )}

              {trojanReplyChars.hasThreat && (
                <div className="p-2.5 rounded-[10px] astryx-badge-danger text-[11px] flex items-center justify-between gap-2">
                  <span>
                    {lang === 'uk'
                      ? `Виявлено приховані керуючі Unicode-символи (BiDi: ${trojanReplyChars.bidiCount}, ZW: ${trojanReplyChars.zeroWidthCount}).`
                      : `Hidden Unicode control chars detected (BiDi: ${trojanReplyChars.bidiCount}, ZW: ${trojanReplyChars.zeroWidthCount}).`}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSecretText((prev) => stripInvisibleTrojanChars(prev))}
                    className="astryx-btn-secondary h-7 px-2 text-[10px] shrink-0"
                  >
                    {lang === 'uk' ? 'Очистити' : 'Strip'}
                  </button>
                </div>
              )}

              <button
                type="submit"
                disabled={isEncrypting}
                className="astryx-btn-primary w-full h-11 px-5 text-sm disabled:opacity-50"
              >
                {isEncrypting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{r.encrypting}</span>
                  </>
                ) : (
                  <>
                    <KeyRound className="w-4 h-4" />
                    <span>{r.encryptBtn}</span>
                  </>
                )}
              </button>

              <p className="text-[11px] text-[var(--color-text-tertiary)] text-center leading-relaxed">
                {lang === 'uk'
                  ? 'Шифрується локально у вашому браузері (AES-256-GCM) · Сервер ніколи не бачить ваш текст · '
                  : lang === 'pl'
                  ? 'Szyfrowane lokalnie w przeglądarce (AES-256-GCM) · Serwer nigdy nie widzi treści · '
                  : lang === 'de'
                  ? 'Lokal im Browser verschlüsselt (AES-256-GCM) · Der Server sieht den Inhalt nie · '
                  : 'Encrypted locally in your browser (AES-256-GCM) · Server never sees your text · '}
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
            </form>
          ) : (
            <div className="space-y-4">
              <div className="p-4 rounded-[12px] astryx-badge-success text-xs space-y-1">
                <p className="font-semibold">{r.replyDoneTitle}</p>
                <p className="opacity-90">{r.replyDoneDesc}</p>
              </div>

              <div
                onClick={() => isReplyMasked && setIsReplyMasked(false)}
                className={`astryx-panel p-3.5 font-mono text-xs break-all text-[var(--color-text-primary)] no-print-secret ${
                  isReplyMasked ? 'cursor-pointer select-none' : 'select-all'
                }`}
              >
                {replyRevoked
                  ? lang === 'uk'
                    ? 'Посилання відкликано та остаточно знищено.'
                    : 'Link revoked and permanently destroyed.'
                  : isReplyMasked
                  ? lang === 'uk'
                    ? '•••••••••••••••••••••••••••••• (натисніть, щоб показати)'
                    : '•••••••••••••••••••••••••••••• (click to reveal)'
                  : generatedReplyUrl}
              </div>

              {!replyRevoked && (
                <div className="flex flex-col sm:flex-row gap-2">
                  <button
                    type="button"
                    onClick={handleCopyReply}
                    className={`flex-1 h-11 px-5 text-sm ${
                      copiedReply
                        ? 'rounded-full bg-[var(--color-success)] text-white font-semibold inline-flex items-center justify-center gap-2'
                        : 'astryx-btn-primary'
                    }`}
                  >
                    {copiedReply ? (
                      <>
                        <Check className="w-4 h-4" />
                        <span>{r.linkCopied}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-4 h-4" />
                        <span>{r.copyReply}</span>
                      </>
                    )}
                  </button>

                  {replyNoteId && replyBurnToken && (
                    <button
                      type="button"
                      disabled={isRevokingReply}
                      onClick={async () => {
                        setIsRevokingReply(true);
                        try {
                          const revokeRes = await revokeOwnNoteAction(replyNoteId, replyBurnToken);
                          if (revokeRes.success) {
                            setReplyRevoked(true);
                            setGeneratedReplyUrl('');
                            navigator.clipboard?.writeText('').catch(() => {});
                          }
                        } finally {
                          setIsRevokingReply(false);
                        }
                      }}
                      className="astryx-btn-secondary h-11 px-4 text-xs text-[var(--color-error-text)] border-[var(--color-error-border)] disabled:opacity-50"
                    >
                      <Flame className="w-3.5 h-3.5" />
                      <span>{lang === 'uk' ? 'Спалити до прочитання' : 'Revoke & burn'}</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </motion.div>
      </div>
    );
  }

  return (
    <div className="max-w-xl mx-auto py-4 sm:py-8 space-y-6">
      <Link
        href="/"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] transition-colors"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        <span>{r.backHome}</span>
      </Link>

      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        className="astryx-surface p-6 sm:p-8 space-y-6"
      >
        <div className="space-y-2">
          <div className="inline-flex items-center gap-1.5 astryx-badge px-2.5 py-0.5 text-xs">
            <Send className="w-3.5 h-3.5" />
            <span>{r.badge}</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-semibold tracking-[-0.02em] text-[var(--color-text-primary)]">
            {r.pageTitle}
          </h1>
          <p className="text-sm text-[var(--color-text-secondary)] leading-relaxed">
            {r.pageDesc}
          </p>
        </div>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[var(--color-text-primary)]">
              {r.fromLabel}
            </label>
            <input
              type="text"
              maxLength={60}
              value={reqFrom}
              onChange={(e) => setReqFrom(e.target.value)}
              placeholder={r.fromPlaceholder}
              className="astryx-input w-full px-3.5 py-2.5 text-sm"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[var(--color-text-primary)]">
              {r.whatLabel}
            </label>
            <input
              type="text"
              maxLength={120}
              value={reqLabel}
              onChange={(e) => setReqLabel(e.target.value)}
              placeholder={r.whatPlaceholder}
              className="astryx-input w-full px-3.5 py-2.5 text-sm"
            />
          </div>

          <div className="astryx-panel p-3.5 space-y-1.5">
            <span className="text-[11px] font-medium text-[var(--color-text-tertiary)] flex items-center gap-1.5">
              <Lock className="w-3 h-3" />
              <span>{r.readyLink}</span>
            </span>
            <p className="font-mono text-xs text-[var(--color-text-primary)] break-all select-all">
              {buildRequestUrl()}
            </p>
          </div>

          <button
            type="button"
            onClick={handleCopyRequestUrl}
            className={`w-full h-11 px-5 text-sm ${
              copiedRequestUrl
                ? 'rounded-full bg-[var(--color-success)] text-white font-semibold inline-flex items-center justify-center gap-2'
                : 'astryx-btn-primary'
            }`}
          >
            {copiedRequestUrl ? (
              <>
                <Check className="w-4 h-4" />
                <span>{r.reqCopied}</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4" />
                <span>{r.copyReq}</span>
              </>
            )}
          </button>
        </div>

        <div className="pt-3 border-t border-[var(--color-border)] flex items-center gap-2 text-xs text-[var(--color-text-tertiary)]">
          <Flame className="w-3.5 h-3.5 text-[var(--color-error)] shrink-0" />
          <span>{r.footerNote}</span>
        </div>
      </motion.div>
    </div>
  );
}

export default function RequestSecretPage() {
  return (
    <Suspense
      fallback={
        <div className="max-w-xl mx-auto py-16 flex items-center justify-center gap-2 text-xs text-[var(--color-text-secondary)]">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Loading...</span>
        </div>
      }
    >
      <RequestSecretContent />
    </Suspense>
  );
}
