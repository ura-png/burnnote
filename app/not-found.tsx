'use client';

import React from 'react';
import Link from 'next/link';
import { Home, AlertCircle } from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';

export default function NotFound() {
  const { t } = useLanguage();

  return (
    <div className="min-h-[60vh] flex flex-col items-center justify-center text-center p-6 space-y-6">
      <div className="w-16 h-16 rounded-2xl bg-zinc-900/80 border border-zinc-800 flex items-center justify-center text-zinc-500 shadow-lg">
        <AlertCircle className="w-8 h-8 text-orange-500" />
      </div>

      <div className="space-y-2">
        <p className="text-xs font-mono font-bold tracking-widest text-orange-500 uppercase">
          {t.notFound.badge}
        </p>
        <h1 className="text-3xl sm:text-4xl font-extrabold font-mono text-white tracking-tight">
          {t.notFound.title}
        </h1>
        <p className="text-xs text-zinc-400 max-w-sm mx-auto">
          {t.notFound.desc}
        </p>
      </div>

      <Link
        href="/"
        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border border-zinc-800 text-xs font-mono transition-colors"
      >
        <Home className="w-4 h-4 text-orange-400" />
        <span>{t.notFound.backHome}</span>
      </Link>
    </div>
  );
}
