'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Terminal, KeyRound, ArrowRight, ShieldCheck } from 'lucide-react';

export default function AdminPage() {
  const router = useRouter();
  const [key, setKey] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (key.trim()) {
      router.push(`/security?key=${encodeURIComponent(key.trim())}`);
    }
  };

  return (
    <div className="max-w-md mx-auto py-12 px-4">
      <div className="linear-card rounded-2xl border border-zinc-800 bg-[#0f0f12]/95 backdrop-blur-xl p-6 sm:p-8 space-y-6 shadow-2xl">
        <div className="flex flex-col items-center text-center space-y-2">
          <div className="w-12 h-12 rounded-xl bg-zinc-900 border border-zinc-800 flex items-center justify-center text-amber-400">
            <Terminal className="w-6 h-6" />
          </div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-zinc-900 border border-zinc-800 text-zinc-400 font-mono text-[10px]">
            <ShieldCheck className="w-3 h-3 text-emerald-400" />
            <span>ADMIN TELEMETRY GATEWAY</span>
          </div>
          <h1 className="text-xl font-bold font-mono text-white tracking-tight">
            Security Telemetry Console
          </h1>
          <p className="text-xs text-zinc-400 font-mono">
            Enter administrative secret key to authenticate session.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5 font-mono">
            <label className="text-xs text-zinc-300 flex items-center gap-1.5">
              <KeyRound className="w-3.5 h-3.5 text-zinc-400" />
              <span>Admin Secret Key</span>
            </label>
            <input
              type="password"
              value={key}
              onChange={(e) => setKey(e.target.value)}
              placeholder="Paste ADMIN_SECRET_KEY..."
              className="w-full bg-[#0a0a0d] border border-zinc-800 rounded-xl px-4 py-2.5 text-xs font-mono text-zinc-200 focus:outline-none focus:border-zinc-600"
              autoFocus
            />
          </div>

          <button
            type="submit"
            className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-zinc-100 hover:bg-white text-zinc-950 font-mono text-xs font-semibold transition-all active:scale-95"
          >
            <span>Authenticate Session</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </form>

        <div className="pt-2 text-center text-[11px] font-mono text-zinc-500 border-t border-zinc-900">
          Direct link: <code className="text-zinc-400">/security?key=...</code>
        </div>
      </div>
    </div>
  );
}
