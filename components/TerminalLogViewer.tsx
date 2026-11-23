'use client';

import React, { useState, useEffect, useRef } from 'react';
import {
  Terminal as TerminalIcon,
  Filter,
  Zap,
  Radio,
  Trash2,
  Pause,
  Play,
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
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [autoScroll, setAutoScroll] = useState<boolean>(true);
  const [isPinging, setIsPinging] = useState<boolean>(false);
  const terminalEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (autoScroll && terminalEndRef.current) {
      terminalEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [logs, autoScroll]);

  const filteredLogs = logs.filter((log) => {
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      const matchIp = (log.ip_address || '').toLowerCase().includes(q);
      const matchAction = (log.action || '').toLowerCase().includes(q);
      const matchDetails = (log.details || '').toLowerCase().includes(q);
      if (!matchIp && !matchAction && !matchDetails) return false;
    }
    if (filter === 'ALL') return true;
    if (filter === 'ALERTS') {
      return (
        log.action.includes('RATE_LIMIT') ||
        log.action.includes('BRUTEFORCE') ||
        log.action.includes('UNAUTHORIZED') ||
        log.action.includes('HONEYPOT') ||
        log.action.includes('BANNED') ||
        log.action.includes('AUTOBURNED') ||
        log.action.includes('INVALID_SIG') ||
        log.action.includes('TAMPERING')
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
          <span className="px-2 py-0.5 rounded-full astryx-badge-danger text-[10px] font-mono font-semibold">
            RATE_LIMIT
          </span>
        );
      case 'BRUTEFORCE_ATTEMPT':
        return (
          <span className="px-2 py-0.5 rounded-full astryx-badge-danger text-[10px] font-mono font-semibold">
            BRUTEFORCE
          </span>
        );
      case 'HONEYPOT_TRAP_TRIGGERED':
      case 'HONEYPOT_BOT_FIELD':
        return (
          <span className="px-2 py-0.5 rounded-full astryx-badge-danger text-[10px] font-mono font-semibold">
            {action === 'HONEYPOT_BOT_FIELD' ? 'BOT_HONEYPOT' : 'HONEYPOT_TRAP'}
          </span>
        );
      case 'AUTO_IP_BANNED':
        return (
          <span className="px-2 py-0.5 rounded-full astryx-badge-danger text-[10px] font-mono font-semibold">
            AUTO_IP_BAN
          </span>
        );
      case 'NOTE_AUTOBURNED_BRUTEFORCE':
        return (
          <span className="px-2 py-0.5 rounded-full astryx-badge-danger text-[10px] font-mono font-semibold">
            BOTNET_AUTOBURN
          </span>
        );
      case 'NOTE_REVOKED_BY_CREATOR':
        return (
          <span className="px-2 py-0.5 rounded-full astryx-badge-warning text-[10px] font-mono font-semibold">
            CREATOR_REVOKE
          </span>
        );
      case 'BILLING_WEBHOOK_INVALID_SIG':
        return (
          <span className="px-2 py-0.5 rounded-full astryx-badge-danger text-[10px] font-mono font-semibold">
            WEBHOOK_SPOOF
          </span>
        );
      case 'PARAMETER_TAMPERING':
        return (
          <span className="px-2 py-0.5 rounded-full astryx-badge-danger text-[10px] font-mono font-semibold">
            TAMPERING
          </span>
        );
      case 'UNAUTHORIZED_ADMIN_ATTEMPT':
        return (
          <span className="px-2 py-0.5 rounded-full astryx-badge-warning text-[10px] font-mono font-semibold">
            ADMIN_BREACH
          </span>
        );
      case 'NOTE_CREATED':
        return (
          <span className="px-2 py-0.5 rounded-full astryx-badge-brand text-[10px] font-mono font-semibold">
            NOTE_CREATED
          </span>
        );
      case 'NOTE_CONSUMED':
        return (
          <span className="px-2 py-0.5 rounded-full astryx-badge-warning text-[10px] font-mono font-semibold">
            NOTE_CONSUMED
          </span>
        );
      default:
        return (
          <span className="px-2 py-0.5 rounded-full astryx-badge-success text-[10px] font-mono font-semibold">
            {action}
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
    <div className="astryx-surface overflow-hidden flex flex-col">
      {/* Header Bar */}
      <div className="px-5 py-3.5 bg-[var(--color-background-subtle)] border-b border-[var(--color-border)] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs font-mono font-medium text-[var(--color-text-primary)]">
          <TerminalIcon className="w-4 h-4 text-[var(--color-text-secondary)]" />
          <span>burnnote-sec-feed · realtime</span>
        </div>

        <div className="flex items-center gap-2.5 text-xs">
          <div
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium ${
              isConnected ? 'astryx-badge-success' : 'astryx-badge-warning'
            }`}
          >
            <span
              className="w-1.5 h-1.5 rounded-full"
              style={{
                backgroundColor: isConnected ? 'var(--color-success)' : 'var(--color-warning)',
              }}
            />
            <span>{isConnected ? 'Live feed online' : 'Standby'}</span>
          </div>

          <button
            onClick={handleTestPing}
            disabled={isPinging}
            className="astryx-btn-secondary h-8 px-3 text-xs"
          >
            <Zap className="w-3.5 h-3.5" />
            <span>{isPinging ? t.admin.pinging : t.admin.testPingBtn}</span>
          </button>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="px-4 sm:px-5 py-2.5 bg-[var(--color-background-surface)] border-b border-[var(--color-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar max-w-full">
          <Filter className="w-3.5 h-3.5 text-[var(--color-text-tertiary)] shrink-0" />
          <span className="text-[var(--color-text-tertiary)] mr-1 shrink-0">{t.admin.filterLabel}</span>
          {[
            { id: 'ALL', label: `${t.admin.filterAll} (${logs.length})` },
            { id: 'ALERTS', label: t.admin.filterAlerts },
            { id: 'NOTES', label: t.admin.filterNotes },
            { id: 'ADMIN', label: t.admin.statsAdminBreaches },
          ].map((item) => (
            <button
              key={item.id}
              onClick={() => setFilter(item.id)}
              className={`shrink-0 whitespace-nowrap px-2.5 py-1 rounded-full text-xs transition-colors ${
                filter === item.id
                  ? 'bg-[var(--color-accent)] text-[var(--color-on-accent)] font-semibold'
                  : 'text-[var(--color-text-secondary)] hover:bg-[var(--color-overlay-hover)] hover:text-[var(--color-text-primary)]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between sm:justify-end gap-2 text-xs pt-2 sm:pt-0 border-t sm:border-t-0 border-[var(--color-border)] w-full sm:w-auto">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Пошук за IP або подією..."
            className="astryx-input px-3 py-1.5 sm:py-1 text-xs font-mono w-full sm:w-56"
          />

          <div className="flex items-center justify-between sm:justify-end gap-3">
            <button
              onClick={() => setAutoScroll(!autoScroll)}
              className="inline-flex items-center gap-1.5 py-1 text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] transition-colors"
            >
              {autoScroll ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              <span>
                {t.admin.autoScroll}: {autoScroll ? t.admin.on : t.admin.off}
              </span>
            </button>

            <button
              onClick={onClear}
              className="inline-flex items-center gap-1.5 py-1 text-[var(--color-text-secondary)] hover:text-[var(--color-error-text)] transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{t.admin.clearLogs}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Log Stream */}
      <div className="bg-[var(--color-background-code)] p-3 sm:p-4 h-[340px] sm:h-[440px] overflow-y-auto font-mono text-xs text-[var(--color-text-primary)] space-y-1.5 select-text">
        {filteredLogs.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-[var(--color-text-tertiary)] space-y-2">
            <Radio className="w-7 h-7 opacity-60" />
            <p className="text-xs">{t.admin.waitingEvents}</p>
            <p className="text-[11px] opacity-80">{t.admin.waitingHint}</p>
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
                className="flex flex-col sm:flex-row sm:items-baseline gap-2 py-1.5 px-2.5 rounded-[8px] hover:bg-[var(--color-overlay-hover)] transition-colors"
              >
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-[var(--color-text-tertiary)] text-[11px]">[{time}]</span>
                  <span className="text-[var(--color-text-secondary)] text-[11px] bg-[var(--color-background-muted)] px-1.5 py-0.5 rounded">
                    {log.ip_address}
                  </span>
                </div>

                <div className="shrink-0">{getActionBadge(log.action)}</div>

                <div className="text-[var(--color-text-primary)] break-words flex-1 text-[11px]">
                  {log.details || '—'}
                </div>
              </div>
            );
          })
        )}
        <div ref={terminalEndRef} />
      </div>

      {/* Footer Status Bar */}
      <div className="px-5 py-2.5 bg-[var(--color-background-subtle)] border-t border-[var(--color-border)] flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-[var(--color-text-tertiary)]">
        <span>{t.admin.footerEncryption}</span>
        <span>{t.admin.footerRateLimiter}</span>
      </div>
    </div>
  );
}
