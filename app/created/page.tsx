'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ShieldAlert, PlusCircle } from 'lucide-react';
import CreatedNoteModal, { CreatedNotePayload } from '@/components/CreatedNoteModal';
import { useLanguage } from '@/context/LanguageContext';

const CREATED_NOTE_STORAGE_KEY = 'burnnote_created_payload';

export default function CreatedPage() {
  const router = useRouter();
  const { lang, t } = useLanguage();
  const [payload, setPayload] = useState<CreatedNotePayload | null>(null);
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    try {
      window.name = '';
    } catch {}
    try {
      const raw = sessionStorage.getItem(CREATED_NOTE_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as CreatedNotePayload;
        if (parsed && parsed.noteId && parsed.encryptionKey) {
          setPayload(parsed);
        }
      }
    } catch {}
    setChecked(true);

    // Auto-clear sessionStorage when tab closes, hides, or unmounts
    const handleClearStorage = () => {
      try {
        sessionStorage.removeItem(CREATED_NOTE_STORAGE_KEY);
      } catch {}
    };
    const handleVisibilityChange = () => {
      if (document.hidden) {
        handleClearStorage();
      }
    };
    const handlePageShow = (e: PageTransitionEvent) => {
      if (e.persisted) {
        handleClearStorage();
        setPayload(null);
      }
    };
    window.addEventListener('beforeunload', handleClearStorage);
    window.addEventListener('pagehide', handleClearStorage);
    window.addEventListener('pageshow', handlePageShow);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.removeEventListener('beforeunload', handleClearStorage);
      window.removeEventListener('pagehide', handleClearStorage);
      window.removeEventListener('pageshow', handlePageShow);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      // Immediately wipe encryptionKey & burnToken from sessionStorage on SPA route unmount
      handleClearStorage();
    };
  }, []);

  const handleReset = () => {
    try {
      sessionStorage.removeItem(CREATED_NOTE_STORAGE_KEY);
    } catch {}
    setPayload(null);
    router.push('/');
  };

  if (!checked) {
    return (
      <div className="max-w-2xl mx-auto py-12">
        <div className="astryx-surface p-12 text-center space-y-4">
          <div className="w-7 h-7 border-2 border-[var(--color-accent)] border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-xs text-[var(--color-text-secondary)]">
            Initializing zero-knowledge session...
          </p>
        </div>
      </div>
    );
  }

  if (!payload) {
    return (
      <div className="max-w-lg mx-auto py-12">
        <div className="astryx-surface p-8 sm:p-10 text-center space-y-5">
          <div className="w-12 h-12 rounded-full bg-[var(--color-error-bg)] border border-[var(--color-error-border)] flex items-center justify-center mx-auto text-[var(--color-error)]">
            <ShieldAlert className="w-5 h-5" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-xl font-semibold tracking-[-0.02em] text-[var(--color-text-primary)]">
              {lang === 'uk' ? 'У сесії немає активної нотатки' : 'No active secret in session'}
            </h1>
            <p className="text-sm text-[var(--color-text-secondary)] leading-relaxed">
              {lang === 'uk'
                ? 'Ключі шифрування зберігаються лише в тимчасовій пам’яті браузера та автоматично стираються після переходу або закриття вкладки.'
                : 'Encryption keys only live in temporary browser memory and are cleared when you navigate away or close the tab.'}
            </p>
          </div>
          <Link href="/" className="astryx-btn-primary h-10 px-5 text-sm">
            <PlusCircle className="w-4 h-4" />
            <span>{t.modal.newNoteBtn}</span>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="py-2">
      <CreatedNoteModal {...payload} onReset={handleReset} />
    </div>
  );
}
