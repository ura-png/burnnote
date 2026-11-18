'use client';

import React, { useState, useEffect, useRef } from 'react';
import { 
  Terminal as TerminalIcon, 
  Filter, 
  Zap, 
  Radio, 
  Trash2, 
  Pause, 
  Play 
} from 'lucide-react';
import { createSecurityPingAction } from '@/app/actions';
import { useLanguage } from '@/context/LanguageContext';

export interface SecurityLog {
  id: number | string;
  ip_address: string;
  action: string;
  details: string | null;
  created_at: string;
}

interface TerminalLogViewerProps {
  logs: SecurityLog[];
  isConnected: boolean;
  onClear: () => void;
}

export default function TerminalLogViewer({ logs, isConnected, onClear }: TerminalLogViewerProps) {
  const { t } = useLanguage();
  const [filter, setFilter] = useState<string>('ALL');
  const [autoScroll, setAutoScroll] = useState<boolean>(true);
  const [isPinging, setIsPinging] = useState<boolean>(false);
  const terminalEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (autoScroll && terminalEndRef.current) {
      terminalEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [logs, autoScroll]);

  const filteredLogs = logs.filter((log) => {
    if (filter === 'ALL') return true;
    if (filter === 'ALERTS') {
      return (
        log.action.includes('RATE_LIMIT') ||
        log.action.includes('BRUTEFORCE') ||
        log.action.includes('UNAUTHORIZED')
      );
    }
    if (filter === 'NOTES') return log.action.includes('NOTE_');
    if (filter === 'ADMIN') return log.action.includes('UNAUTHORIZED_ADMIN');
    return log.action === filter;
  });

  const getActionBadge = (action: string) => {
    switch (action) {
      case 'RATE_LIMIT_EXCEEDED':
        return (
          <span className="px-2 py-0.5 rounded bg-red-500/20 text-red-400 border border-red-500/40 text-[10px] font-mono font-bold">
            [RATE_LIMIT]
          </span>
        );
      case 'BRUTEFORCE_ATTEMPT':
        return (
          <span className="px-2 py-0.5 rounded bg-rose-600/20 text-rose-300 border border-rose-500/40 text-[10px] font-mono font-bold">
            [BRUTEFORCE]
          </span>
        );
      case 'UNAUTHORIZED_ADMIN_ATTEMPT':
        return (
          <span className="px-2 py-0.5 rounded bg-amber-500/25 text-amber-300 border border-amber-500/50 text-[10px] font-mono font-bold animate-pulse shadow-[0_0_8px_rgba(245,158,11,0.4)]">
            [ADMIN_BREACH_ATTEMPT]
          </span>
        );
      case 'NOTE_CREATED':
        return (
          <span className="px-2 py-0.5 rounded bg-cyan-500/20 text-cyan-400 border border-cyan-500/40 text-[10px] font-mono font-bold">
            [NOTE_CREATED]
          </span>
        );
      case 'NOTE_CONSUMED':
        return (
          <span className="px-2 py-0.5 rounded bg-orange-500/20 text-orange-400 border border-orange-500/40 text-[10px] font-mono font-bold">
            [NOTE_CONSUMED]
          </span>
        );
      default:
        return (
          <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 text-[10px] font-mono font-bold">
            [{action}]
          </span>
        );
    }
  };

  const handleTestPing = async () => {
    try {
      setIsPinging(true);
      await createSecurityPingAction(
        'SECURITY_AUDIT',
        'Ручна перевірка шифрування та цілісності каналу (Manual admin audit ping).'
      );
    } catch {
    } finally {
      setIsPinging(false);
    }
  };

  return (
    <div className="cyber-card rounded-2xl border border-zinc-800 overflow-hidden shadow-2xl flex flex-col">
      {/* Terminal Title Bar */}
      <div className="px-4 py-3 bg-[#080910] border-b border-zinc-800 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5">
            <div className="w-3 h-3 rounded-full bg-red-500/80" />
            <div className="w-3 h-3 rounded-full bg-yellow-500/80" />
            <div className="w-3 h-3 rounded-full bg-emerald-500/80" />
          </div>
          <div className="flex items-center gap-2 text-xs font-mono font-semibold text-zinc-300 pl-2">
            <TerminalIcon className="w-4 h-4 text-cyan-400" />
            <span>burnnote-sec-feed@realtime:~</span>
          </div>
        </div>

        {/* Realtime Status Indicator & Actions */}
        <div className="flex items-center gap-3 text-xs font-mono">
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-zinc-900 border border-zinc-700">
            <div className={`w-2 h-2 rounded-full ${isConnected ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'}`} />
            <span className={isConnected ? 'text-emerald-400' : 'text-amber-400'}>
              {isConnected ? 'LIVE FEED ONLINE' : 'STANDBY'}
            </span>
          </div>

          <button
            onClick={handleTestPing}
            disabled={isPinging}
            className="flex items-center gap-1.5 px-3 py-1 rounded-lg bg-cyan-950/60 hover:bg-cyan-900/60 border border-cyan-500/40 text-cyan-300 text-xs transition-colors"
          >
            <Zap className="w-3.5 h-3.5 text-cyan-400" />
            <span>{isPinging ? t.admin.pinging : t.admin.testPingBtn}</span>
          </button>
        </div>
      </div>

      {/* Terminal Sub-toolbar (Filters & Controls) */}
      <div className="px-4 py-2.5 bg-[#05060b] border-b border-zinc-900 flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
        <div className="flex items-center gap-1.5">
          <Filter className="w-3.5 h-3.5 text-zinc-400" />
          <span className="text-zinc-500">{t.admin.filterLabel}</span>
          <button
            onClick={() => setFilter('ALL')}
            className={`px-2 py-0.5 rounded transition-colors ${
              filter === 'ALL' ? 'bg-zinc-800 text-white font-bold' : 'text-zinc-400 hover:text-white'
            }`}
          >
            {t.admin.filterAll} ({logs.length})
          </button>
          <button
            onClick={() => setFilter('ALERTS')}
            className={`px-2 py-0.5 rounded transition-colors ${
              filter === 'ALERTS' ? 'bg-red-950 text-red-300 font-bold border border-red-800' : 'text-zinc-400 hover:text-red-400'
            }`}
          >
            {t.admin.filterAlerts}
          </button>
          <button
            onClick={() => setFilter('NOTES')}
            className={`px-2 py-0.5 rounded transition-colors ${
              filter === 'NOTES' ? 'bg-cyan-950 text-cyan-300 font-bold border border-cyan-800' : 'text-zinc-400 hover:text-cyan-400'
            }`}
          >
            {t.admin.filterNotes}
          </button>
          <button
            onClick={() => setFilter('ADMIN')}
            className={`px-2 py-0.5 rounded transition-colors ${
              filter === 'ADMIN' ? 'bg-amber-950 text-amber-300 font-bold border border-amber-800' : 'text-zinc-400 hover:text-amber-400'
            }`}
          >
            {t.admin.statsAdminBreaches}
          </button>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={() => setAutoScroll(!autoScroll)}
            className="flex items-center gap-1 text-zinc-400 hover:text-zinc-200 transition-colors"
          >
            {autoScroll ? <Pause className="w-3.5 h-3.5 text-orange-400" /> : <Play className="w-3.5 h-3.5 text-emerald-400" />}
            <span>{t.admin.autoScroll}: {autoScroll ? t.admin.on : t.admin.off}</span>
          </button>

          <button
            onClick={onClear}
            className="flex items-center gap-1 text-zinc-400 hover:text-red-400 transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>{t.admin.clearLogs}</span>
          </button>
        </div>
      </div>

      {/* Terminal Output Area with Scanline aesthetics */}
      <div className="relative bg-[#020205] p-4 h-[450px] overflow-y-auto font-mono text-xs text-zinc-300 space-y-2 select-text scanlines">
        {filteredLogs.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-zinc-500 space-y-2">
            <Radio className="w-8 h-8 text-zinc-600 animate-pulse" />
            <p className="font-mono text-xs">{t.admin.waitingEvents}</p>
            <p className="text-[11px] text-zinc-600">{t.admin.waitingHint}</p>
          </div>
        ) : (
          filteredLogs.map((log) => {
            const time = new Date(log.created_at).toLocaleTimeString('uk-UA', {
              hour12: false,
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
            });

            return (
              <div
                key={log.id}
                className="group flex flex-col sm:flex-row sm:items-baseline gap-2 py-1.5 px-2 rounded hover:bg-zinc-900/60 border border-transparent hover:border-zinc-800 transition-colors"
              >
                {/* Time & IP */}
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-zinc-500 font-mono text-[11px]">[{time}]</span>
                  <span className="text-amber-500/80 font-mono text-[11px] bg-amber-950/20 px-1 rounded border border-amber-500/20">
                    {log.ip_address}
                  </span>
                </div>

                {/* Badge */}
                <div className="shrink-0">
                  {getActionBadge(log.action)}
                </div>

                {/* Details */}
                <div className="text-zinc-300 break-words flex-1 font-mono text-[11px]">
                  {log.details || '—'}
                </div>
              </div>
            );
          })
        )}
        <div ref={terminalEndRef} />
      </div>

      {/* Terminal Footer Status Bar */}
      <div className="px-4 py-2 bg-[#080910] border-t border-zinc-800 flex items-center justify-between text-[11px] font-mono text-zinc-500">
        <span>{t.admin.footerEncryption}</span>
        <span>{t.admin.footerRateLimiter}</span>
      </div>
    </div>
  );
}
