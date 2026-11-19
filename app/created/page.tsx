'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ShieldAlert, PlusCircle } from 'lucide-react';
import CreatedNoteModal, { CreatedNotePayload } from '@/components/CreatedNoteModal';

const CREATED_NOTE_STORAGE_KEY = 'burnnote_created_payload';

export default function CreatedPage() {
  const router = useRouter();
  const [payload, setPayload] = useState<CreatedNotePayload | null>(null);
  const [checked, setChecked] = useState(false);

  useEffect(() => {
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

    // Auto-clear sessionStorage when tab closes
    const handleBeforeUnload = () => {
      try {
        sessionStorage.removeItem(CREATED_NOTE_STORAGE_KEY);
      } catch {}
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    window.addEventListener('pagehide', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.removeEventListener('pagehide', handleBeforeUnload);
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
        <div className="astrix-card rounded-2xl p-12 text-center space-y-4">
          <div className="w-8 h-8 border-2 border-[#00FF87] border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-xs font-mono text-zinc-400">Initializing Zero-Knowledge Vault...</p>
        </div>
      </div>
    );
  }

  if (!payload) {
    return (
      <div className="max-w-xl mx-auto py-12">
        <div className="astrix-card rounded-2xl p-8 sm:p-10 text-center space-y-5 font-mono">
          <div className="w-14 h-14 rounded-2xl bg-[#090A0F] border border-[#FF2E54]/30 flex items-center justify-center mx-auto">
            <ShieldAlert className="w-7 h-7 text-[#FF2E54]" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-xl font-bold text-white">No Active Secret in Session</h1>
            <p className="text-xs text-zinc-400 leading-relaxed">
              For Zero-Knowledge security, encryption keys only live in ephemeral browser memory and are wiped when you navigate away or close the tab.
            </p>
          </div>
          <Link
            href="/"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl astrix-btn-primary text-xs font-mono"
          >
            <PlusCircle className="w-4 h-4" />
            <span>Create New Secret</span>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="py-4">
      <CreatedNoteModal {...payload} onReset={handleReset} />
    </div>
  );
}
