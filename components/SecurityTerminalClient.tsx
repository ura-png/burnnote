'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import {
  ShieldCheck,
  Activity,
  Flame,
  Lock,
  AlertTriangle,
  Radio,
  Zap,
  LogOut,
  UserCheck,
  RefreshCw,
  Clock,
  Calendar,
  Database,
  BarChart3,
  Layers,
  ShieldAlert,
  Users,
  Building2,
  Cpu,
  KeyRound,
  CreditCard,
  TrendingUp,
  HardDrive,
  Check,
  Ban,
} from 'lucide-react';
import { supabaseBrowser } from '@/lib/supabase-client';
import {
  getRecentSecurityLogsAction,
  logoutAdminAction,
  getAdminTelemetryAction,
  adminUpdateUserPlanAction,
  adminBlockIpAction,
  adminUnblockIpAction,
  adminCleanupExpiredAction,
  adminForceBurnNoteAction,
  adminGrantPlanByEmailAction,
  adminClearSecurityLogsAction,
  adminSetDefenseShieldModeAction,
  adminApproveInvoiceAction,
  type AdminTelemetry,
} from '@/app/actions';
import { type PlanType, type BillingCycle } from '@/lib/auth-and-subscription';
import { formatBytes, formatTimeRemaining } from '@/lib/utils';
import TerminalLogViewer, { type SecurityLog } from '@/components/TerminalLogViewer';
import { useLanguage } from '@/context/LanguageContext';

export default function SecurityTerminalClient() {
  const router = useRouter();
  const { t } = useLanguage();

  const [activeTab, setActiveTab] = useState<'OVERVIEW' | 'LOGS' | 'USERS' | 'SYSTEM'>('OVERVIEW');
  const [logs, setLogs] = useState<SecurityLog[]>([]);
  const [isConnected, setIsConnected] = useState<boolean>(false);
  const [isLoggingOut, setIsLoggingOut] = useState<boolean>(false);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [manualBlockIp, setManualBlockIp] = useState<string>('');
  const [adminActionNotice, setAdminActionNotice] = useState<string | null>(null);
  const [updatingUserId, setUpdatingUserId] = useState<string | null>(null);
  const [grantEmail, setGrantEmail] = useState<string>('');
  const [grantPlan, setGrantPlan] = useState<PlanType>('PRO');
  const [grantCycle, setGrantCycle] = useState<BillingCycle>('MONTHLY');
  const [isGrantingByEmail, setIsGrantingByEmail] = useState<boolean>(false);
  const [burningNoteId, setBurningNoteId] = useState<string | null>(null);
  const [isUpdatingShield, setIsUpdatingShield] = useState<boolean>(false);
  const [approvingInvoiceId, setApprovingInvoiceId] = useState<string | null>(null);

  const [telemetry, setTelemetry] = useState<AdminTelemetry>({
    activeNotes: 0,
    burnedNotes: 0,
    createdToday: 0,
    createdWeek: 0,
    rateLimitHits: 0,
    bruteforceHits: 0,
    adminBreaches: 0,
    totalEvents: 0,
    supabaseHealth: { status: 'ONLINE', latencyMs: 0 },
    redisHealth: { status: 'ARMORED', latencyMs: 0 },
    usersTelemetry: {
      totalUsers: 0,
      proUsers: 0,
      enterpriseUsers: 0,
      freeUsers: 0,
      estimatedMrrUsd: 0,
      recentSubscribers: [],
    },
    systemHealth: {
      cryptoEngine: 'Web Crypto API (SubtleCrypto) • AES-256-GCM',
      kdf: 'PBKDF2-SHA256 (600,000 iterations)',
      timingSafe: true,
      cspEnforced: true,
      serverUptimeSeconds: 120,
      nodeVersion: 'v20.x',
      environment: 'production',
    },
  });

  const fetchTelemetry = async () => {
    try {
      setIsRefreshing(true);
      const res = await getAdminTelemetryAction();
      if (res.success && res.telemetry) {
        setTelemetry(res.telemetry);
      }
    } catch {
    } finally {
      setIsRefreshing(false);
    }
  };

  const handlePlanChange = async (userId: string, newPlan: PlanType) => {
    setUpdatingUserId(userId);
    setAdminActionNotice(null);
    try {
      const res = await adminUpdateUserPlanAction({ userId, plan: newPlan });
      if (res.success) {
        setAdminActionNotice(
          `Subscription updated to ${newPlan} for ${userId.slice(0, 10)}... (logged to admin_audit_logs)`
        );
        await fetchTelemetry();
      } else {
        setAdminActionNotice(res.error || 'Failed to update plan.');
      }
    } finally {
      setUpdatingUserId(null);
    }
  };

  const handleBlockIp = async (ipToBlock: string) => {
    if (!ipToBlock.trim()) return;
    setAdminActionNotice(null);
    const res = await adminBlockIpAction(ipToBlock.trim());
    if (res.success) {
      setManualBlockIp('');
      setAdminActionNotice(
        `IP ${ipToBlock.trim()} blocked for 24h (recorded in admin_audit_logs).`
      );
      await fetchTelemetry();
    } else {
      setAdminActionNotice(res.error || 'Failed to block IP.');
    }
  };

  const handleUnblockIp = async (ipToUnblock: string) => {
    setAdminActionNotice(null);
    const res = await adminUnblockIpAction(ipToUnblock);
    if (res.success) {
      setAdminActionNotice(`IP ${ipToUnblock} unblocked (recorded in admin_audit_logs).`);
      await fetchTelemetry();
    } else {
      setAdminActionNotice(res.error || 'Failed to unblock IP.');
    }
  };

  const handleCleanupStorage = async () => {
    setAdminActionNotice(null);
    const res = await adminCleanupExpiredAction();
    if (res.success) {
      setAdminActionNotice(
        `Очищення сховища завершено: ${res.purgedNotes || 0} прострочених нотаток, ${
          res.deletedExpiredFiles || 0
        } файлів, ${res.deletedOrphanFiles || 0} залишкових блобів видалено.`
      );
      await fetchTelemetry();
    } else {
      setAdminActionNotice(res.error || 'Storage cleanup failed.');
    }
  };

  const handleForceBurnNote = async (noteId: string) => {
    setBurningNoteId(noteId);
    setAdminActionNotice(null);
    try {
      const res = await adminForceBurnNoteAction(noteId);
      if (res.success) {
        setAdminActionNotice(`Нотатку ${noteId.slice(0, 10)}... примусово знищено разом із зашифрованим файлом.`);
        await fetchTelemetry();
      } else {
        setAdminActionNotice(res.error || 'Не вдалося знищити нотатку.');
      }
    } finally {
      setBurningNoteId(null);
    }
  };

  const handleGrantByEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!grantEmail.trim()) return;
    setIsGrantingByEmail(true);
    setAdminActionNotice(null);
    try {
      const res = await adminGrantPlanByEmailAction({
        email: grantEmail.trim(),
        plan: grantPlan,
        billingCycle: grantCycle,
      });
      if (res.success) {
        setAdminActionNotice(
          `Тариф ${grantPlan} (${grantCycle}) успішно видано для ${grantEmail.trim()}!`
        );
        setGrantEmail('');
        await fetchTelemetry();
      } else {
        setAdminActionNotice(res.error || 'Помилка видачі тарифу.');
      }
    } finally {
      setIsGrantingByEmail(false);
    }
  };

  const handleSetShieldMode = async (mode: 'AUTO' | 'FORCE_ON' | 'FORCE_OFF') => {
    setIsUpdatingShield(true);
    setAdminActionNotice(null);
    try {
      const res = await adminSetDefenseShieldModeAction(mode);
      if (res.success) {
        setAdminActionNotice(
          mode === 'FORCE_ON'
            ? 'Щит «Під атакою» примусово УВІМКНЕНО (обмеження для анонімних гостей).'
            : mode === 'FORCE_OFF'
            ? 'Щит «Під атакою» примусово ВИМКНЕНО.'
            : 'Автономний режим самозахисту (AUTO IPS) активовано.'
        );
        await fetchTelemetry();
      } else {
        setAdminActionNotice(res.error || 'Помилка зміни режиму щита.');
      }
    } finally {
      setIsUpdatingShield(false);
    }
  };

  const handleApproveInvoice = async (invoiceId: string) => {
    setApprovingInvoiceId(invoiceId);
    setAdminActionNotice(null);
    try {
      const res = await adminApproveInvoiceAction(invoiceId);
      if (res.success) {
        setAdminActionNotice('Інвойс успішно підтверджено вручну — підписку активовано на +30 днів!');
        await fetchTelemetry();
      } else {
        setAdminActionNotice(res.error || 'Не вдалося підтвердити інвойс.');
      }
    } finally {
      setApprovingInvoiceId(null);
    }
  };

  const handleExportLogsJson = () => {
    const dataStr = JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        telemetrySummary: {
          activeNotes: telemetry.activeNotes,
          burnedNotes: telemetry.burnedNotes,
          rateLimitHits: telemetry.rateLimitHits,
          bruteforceHits: telemetry.bruteforceHits,
          blockedIps: telemetry.blockedIps || [],
        },
        securityLogs: logs,
        adminAuditLogs: telemetry.recentAuditLogs || [],
      },
      null,
      2
    );
    const blob = new Blob([dataStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `burnnote-security-audit-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  useEffect(() => {
    let isMounted = true;

    async function loadInitial() {
      const logRes = await getRecentSecurityLogsAction();
      if (logRes.success && isMounted) {
        setLogs(logRes.logs as SecurityLog[]);
      }

      const telRes = await getAdminTelemetryAction();
      if (telRes.success && telRes.telemetry && isMounted) {
        setTelemetry(telRes.telemetry);
      }
    }
    loadInitial();

    const channel = supabaseBrowser
      .channel('admin_security_telemetry')
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'security_logs',
        },
        (payload) => {
          if (!isMounted) return;
          const newLog = payload.new as SecurityLog;
          setLogs((prev) => [newLog, ...prev]);

          setTelemetry((prev) => {
            const next = { ...prev, totalEvents: prev.totalEvents + 1 };
            if (newLog.action === 'NOTE_CREATED') {
              next.createdToday += 1;
              next.createdWeek += 1;
              next.activeNotes += 1;
            } else if (newLog.action === 'NOTE_CONSUMED') {
              next.burnedNotes += 1;
              next.activeNotes = Math.max(0, next.activeNotes - 1);
            } else if (newLog.action === 'RATE_LIMIT_EXCEEDED') {
              next.rateLimitHits += 1;
            } else if (newLog.action === 'BRUTEFORCE_ATTEMPT') {
              next.bruteforceHits += 1;
            } else if (newLog.action === 'UNAUTHORIZED_ADMIN_ATTEMPT') {
              next.adminBreaches += 1;
            }
            return next;
          });
        }
      )
      .subscribe((status) => {
        if (!isMounted) return;
        if (status === 'SUBSCRIBED') {
          setIsConnected(true);
        } else if (status === 'CLOSED' || status === 'CHANNEL_ERROR') {
          setIsConnected(false);
        }
      });

    return () => {
      isMounted = false;
      supabaseBrowser.removeChannel(channel);
    };
  }, []);

  const handleClearLogs = async () => {
    setLogs([]);
    await adminClearSecurityLogsAction();
    await fetchTelemetry();
  };

  const handleLogout = async () => {
    try {
      setIsLoggingOut(true);
      await logoutAdminAction();
      router.push('/');
      router.refresh();
    } catch {
      router.push('/');
    } finally {
      setIsLoggingOut(false);
    }
  };

  const totalLifecycleNotes = telemetry.activeNotes + telemetry.burnedNotes;
  const burnedPercent =
    totalLifecycleNotes > 0 ? Math.round((telemetry.burnedNotes / totalLifecycleNotes) * 100) : 0;

  return (
    <div className="space-y-6 max-w-6xl mx-auto py-2">
      {/* Header & Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 sm:gap-4 border-b border-[var(--color-border)] pb-4 sm:pb-5">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-xs text-[var(--color-text-secondary)]">
            <span className="w-2 h-2 rounded-full bg-[var(--color-success)]" />
            <span className="font-medium uppercase tracking-wider text-[11px]">
              {t.admin.pageBadge}
            </span>
          </div>
          <h1 className="text-xl sm:text-3xl font-semibold tracking-[-0.025em] text-[var(--color-text-primary)]">
            {t.admin.pageTitle}
          </h1>
          <p className="text-xs text-[var(--color-text-secondary)] leading-relaxed">{t.admin.pageDesc}</p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <button
            onClick={fetchTelemetry}
            disabled={isRefreshing}
            className="astryx-btn-secondary h-9 px-3 sm:px-3.5 text-xs"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
            <span>{isRefreshing ? t.admin.refreshing : t.admin.refreshBtn}</span>
          </button>

          <div className="inline-flex items-center gap-1.5 h-9 px-2.5 sm:px-3 rounded-full astryx-badge-success text-xs font-medium">
            <UserCheck className="w-3.5 h-3.5 shrink-0" />
            <span>{t.admin.authenticated}</span>
          </div>

          <div className="inline-flex items-center gap-1.5 h-9 px-2.5 sm:px-3 rounded-full astryx-badge text-xs">
            <Radio
              className={`w-3.5 h-3.5 shrink-0 ${
                isConnected ? 'text-[var(--color-success)]' : 'text-[var(--color-warning)]'
              }`}
            />
            <span className="font-medium text-[var(--color-text-primary)]">
              {isConnected ? t.admin.liveWss : t.admin.standby}
            </span>
          </div>

          <button
            onClick={handleLogout}
            disabled={isLoggingOut}
            className="astryx-btn-secondary h-9 px-3 sm:px-3.5 text-xs text-[var(--color-error-text)] ml-auto sm:ml-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>{isLoggingOut ? t.admin.loggingOut : t.admin.logout}</span>
          </button>
        </div>
      </div>

      {/* Zero-Knowledge Compliance Banner */}
      <div className="astryx-panel p-4 flex items-start gap-3 text-xs">
        <ShieldCheck className="w-5 h-5 text-[var(--color-success)] shrink-0 mt-0.5" />
        <div className="space-y-1">
          <div className="font-semibold text-[var(--color-text-primary)] flex flex-wrap items-center gap-2">
            <span>{t.admin.zkDisclaimerBadge || 'Zero-Knowledge Architecture Compliance'}</span>
            <span className="text-[11px] font-mono text-[var(--color-text-tertiary)]">
              · Client-Side AES-256-GCM Boundary
            </span>
          </div>
          <p className="text-[var(--color-text-secondary)] leading-relaxed">
            {t.admin.zkDisclaimerText ||
              'Адміністратор має доступ лише до метаданих і стану системи. Зміст зашифрованих нотаток (AES-256-GCM) недоступний за архітектурним дизайном Zero-Knowledge.'}
          </p>
        </div>
      </div>

      {/* Segmented Navigation Tabs (horizontally scrollable on phones) */}
      <div className="flex sm:inline-flex items-center gap-1 p-1 rounded-full bg-[var(--color-background-muted)] border border-[var(--color-border)] overflow-x-auto no-scrollbar max-w-full">
        {[
          { id: 'OVERVIEW' as const, label: t.admin.tabOverview, icon: BarChart3 },
          { id: 'LOGS' as const, label: `${t.admin.tabLogs} (${logs.length})`, icon: Layers },
          { id: 'USERS' as const, label: t.admin.tabUsers || 'Users & Subscriptions', icon: Users },
          { id: 'SYSTEM' as const, label: t.admin.tabSystem || 'System Health', icon: Cpu },
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`shrink-0 whitespace-nowrap inline-flex items-center gap-2 px-3.5 sm:px-4 py-1.5 rounded-full text-xs transition-all ${
                isActive
                  ? 'bg-[var(--color-background-surface)] text-[var(--color-text-primary)] font-semibold shadow-sm'
                  : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] font-medium'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: OVERVIEW */}
      {activeTab === 'OVERVIEW' && (
        <div className="space-y-4 sm:space-y-6">
          {/* Autonomous Self-Defense Shield Control Strip */}
          <div className="astryx-surface p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 border border-[var(--color-border-emphasized)]">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[var(--color-success)]" />
                <span className="text-sm font-semibold text-[var(--color-text-primary)]">
                  Автономний самозахист (Autonomous Threat Shield)
                </span>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-semibold ${
                    telemetry.defenseShield?.isUnderAttackActive
                      ? 'astryx-badge-danger'
                      : 'astryx-badge-success'
                  }`}
                >
                  {telemetry.defenseShield?.isUnderAttackActive
                    ? 'UNDER-ATTACK SHIELD ACTIVE'
                    : 'NORMAL · AUTO-GUARD'}
                </span>
              </div>
              <p className="text-xs text-[var(--color-text-secondary)] leading-relaxed">
                Автоматично банить IP на 24 год після 3 порушень або спроби злому адмінки, а при хвилі
                атак (&ge;12 спалахів/5хв) сам вмикає захисний щит для анонімних ботів.{' '}
                <span className="font-mono text-[11px] text-[var(--color-text-tertiary)]">
                  Спалахів за 5 хв: {telemetry.defenseShield?.globalSpikesLast5m || 0}
                </span>
              </p>
            </div>

            <div className="inline-flex items-center gap-1 p-1 rounded-full bg-[var(--color-background-muted)] border border-[var(--color-border)] text-xs self-start md:self-center shrink-0">
              {(
                [
                  { id: 'AUTO', label: 'Авто (IPS)' },
                  { id: 'FORCE_ON', label: 'Щит ON' },
                  { id: 'FORCE_OFF', label: 'Щит OFF' },
                ] as const
              ).map((m) => {
                const currentMode = telemetry.defenseShield?.mode || 'AUTO';
                const active = currentMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    disabled={isUpdatingShield}
                    onClick={() => handleSetShieldMode(m.id)}
                    className={`px-3 py-1 rounded-full text-xs transition-all ${
                      active
                        ? m.id === 'FORCE_ON'
                          ? 'bg-[var(--color-error)] text-white font-semibold shadow-sm'
                          : 'bg-[var(--color-background-surface)] text-[var(--color-text-primary)] font-semibold shadow-sm'
                        : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] font-medium'
                    }`}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div className="astryx-surface p-3.5 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center gap-2.5 sm:gap-3.5">
              <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-[10px] sm:rounded-[12px] bg-[var(--color-background-muted)] flex items-center justify-center text-[var(--color-text-primary)] shrink-0">
                <Clock className="w-4 h-4 sm:w-5 sm:h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] sm:text-xs text-[var(--color-text-secondary)] leading-tight">
                  {t.admin.statsToday}
                </p>
                <p className="text-xl sm:text-2xl font-semibold font-mono text-[var(--color-text-primary)] mt-0.5">
                  {telemetry.createdToday}
                </p>
              </div>
            </div>

            <div className="astryx-surface p-3.5 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center gap-2.5 sm:gap-3.5">
              <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-[10px] sm:rounded-[12px] bg-[var(--color-background-muted)] flex items-center justify-center text-[var(--color-text-primary)] shrink-0">
                <Calendar className="w-4 h-4 sm:w-5 sm:h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] sm:text-xs text-[var(--color-text-secondary)] leading-tight">
                  {t.admin.statsWeek}
                </p>
                <p className="text-xl sm:text-2xl font-semibold font-mono text-[var(--color-text-primary)] mt-0.5">
                  {telemetry.createdWeek}
                </p>
              </div>
            </div>

            <div className="astryx-surface p-3.5 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center gap-2.5 sm:gap-3.5">
              <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-[10px] sm:rounded-[12px] bg-[var(--color-brand-bg)] flex items-center justify-center text-[var(--color-brand)] shrink-0">
                <Lock className="w-4 h-4 sm:w-5 sm:h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] sm:text-xs text-[var(--color-text-secondary)] leading-tight">
                  {t.admin.statsActive}
                </p>
                <p className="text-xl sm:text-2xl font-semibold font-mono text-[var(--color-brand-text)] mt-0.5">
                  {telemetry.activeNotes}
                </p>
              </div>
            </div>

            <div className="astryx-surface p-3.5 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center gap-2.5 sm:gap-3.5">
              <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-[10px] sm:rounded-[12px] bg-[var(--color-error-bg)] flex items-center justify-center text-[var(--color-error)] shrink-0">
                <Flame className="w-4 h-4 sm:w-5 sm:h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] sm:text-xs text-[var(--color-text-secondary)] leading-tight">
                  {t.admin.statsBurned}
                </p>
                <p className="text-xl sm:text-2xl font-semibold font-mono text-[var(--color-error-text)] mt-0.5">
                  {telemetry.burnedNotes}
                </p>
              </div>
            </div>
          </div>

          {/* Lifecycle Progress */}
          <div className="astryx-surface p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[var(--color-text-primary)] flex items-center gap-1.5">
                <Flame className="w-4 h-4 text-[var(--color-error)] shrink-0" />
                <span>{t.admin.lifecycleRatioTitle}</span>
              </span>
              <span className="font-mono text-[var(--color-text-secondary)]">
                {telemetry.burnedNotes} {t.admin.ratioBurned} / {telemetry.activeNotes}{' '}
                {t.admin.ratioActive} ({burnedPercent}%)
              </span>
            </div>

            <div className="h-2.5 w-full bg-[var(--color-background-muted)] rounded-full overflow-hidden flex">
              <div
                style={{ width: `${burnedPercent}%` }}
                className="h-full bg-[var(--color-error)] transition-all duration-500"
              />
              <div
                style={{ width: `${100 - burnedPercent}%` }}
                className="h-full bg-[var(--color-brand)] transition-all duration-500"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--color-text-secondary)]">
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[var(--color-error)] shrink-0" />
                <span>{t.admin.statsBurnedHint}</span>
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[var(--color-brand)] shrink-0" />
                <span>{t.admin.statsActiveHint}</span>
              </span>
            </div>
          </div>

          {/* Subscriptions Quick View */}
          <div className="astryx-surface p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[var(--color-text-primary)] flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-[var(--color-text-secondary)]" />
                <span>{t.admin.subscribersTitle || 'Subscriptions & Developer Community'}</span>
              </h3>
              <button
                onClick={() => setActiveTab('USERS')}
                className="text-xs font-medium text-[var(--color-brand-text)] hover:underline"
              >
                View full details →
              </button>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="astryx-panel p-4">
                <p className="text-xs text-[var(--color-text-secondary)]">
                  {t.admin.planFreeCount || 'Free Developers'}
                </p>
                <p className="text-2xl font-semibold font-mono text-[var(--color-text-primary)] mt-1">
                  {telemetry.usersTelemetry.freeUsers}
                </p>
              </div>
              <div className="astryx-panel p-4">
                <p className="text-xs text-[var(--color-brand-text)] font-medium">
                  {t.admin.planProCount || 'PRO Solo Devs'}
                </p>
                <p className="text-2xl font-semibold font-mono text-[var(--color-text-primary)] mt-1">
                  {telemetry.usersTelemetry.proUsers}
                </p>
              </div>
              <div className="astryx-panel p-4">
                <p className="text-xs text-[var(--color-text-secondary)] font-medium">
                  {t.admin.planEnterpriseCount || 'Enterprise Teams'}
                </p>
                <p className="text-2xl font-semibold font-mono text-[var(--color-text-primary)] mt-1">
                  {telemetry.usersTelemetry.enterpriseUsers}
                </p>
              </div>
              <div className="astryx-panel p-4">
                <p className="text-xs text-[var(--color-success-text)] font-medium">
                  {t.admin.mrrTitle || 'Estimated MRR'}
                </p>
                <p className="text-2xl font-semibold font-mono text-[var(--color-success-text)] mt-1">
                  ${telemetry.usersTelemetry.estimatedMrrUsd}
                </p>
              </div>
            </div>
          </div>

          {/* Threat Defenses Grid */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="astryx-surface p-4">
              <div className="flex items-center gap-2 text-[var(--color-text-secondary)] text-xs mb-1">
                <Activity className="w-3.5 h-3.5" />
                <span>{t.admin.statsTotalEvents}</span>
              </div>
              <p className="text-xl font-semibold font-mono text-[var(--color-text-primary)]">
                {telemetry.totalEvents}
              </p>
            </div>
            <div className="astryx-surface p-4">
              <div className="flex items-center gap-2 text-[var(--color-text-secondary)] text-xs mb-1">
                <AlertTriangle className="w-3.5 h-3.5 text-[var(--color-error)]" />
                <span>{t.admin.statsRateLimits}</span>
              </div>
              <p className="text-xl font-semibold font-mono text-[var(--color-error-text)]">
                {telemetry.rateLimitHits}
              </p>
            </div>
            <div className="astryx-surface p-4">
              <div className="flex items-center gap-2 text-[var(--color-text-secondary)] text-xs mb-1">
                <Lock className="w-3.5 h-3.5 text-[var(--color-error)]" />
                <span>{t.admin.statsBruteforce}</span>
              </div>
              <p className="text-xl font-semibold font-mono text-[var(--color-error-text)]">
                {telemetry.bruteforceHits}
              </p>
            </div>
            <div className="astryx-surface p-4">
              <div className="flex items-center gap-2 text-[var(--color-text-secondary)] text-xs mb-1">
                <ShieldAlert className="w-3.5 h-3.5 text-[var(--color-warning)]" />
                <span>{t.admin.statsAdminBreaches}</span>
              </div>
              <p className="text-xl font-semibold font-mono text-[var(--color-warning-text)]">
                {telemetry.adminBreaches}
              </p>
            </div>
          </div>

          {/* Active Notes Metadata Inspector & Emergency Force-Burn (Zero-Knowledge Compliant) */}
          <div className="astryx-surface p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[var(--color-text-primary)] flex items-center gap-2">
                <Flame className="w-4 h-4 text-[var(--color-error)]" />
                <span>Активні зашифровані нотатки (Zero-Knowledge Метадані)</span>
              </h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCleanupStorage}
                  className="astryx-btn-secondary h-8 px-3 text-xs"
                >
                  Очистити прострочені
                </button>
              </div>
            </div>

            {adminActionNotice && (
              <div className="p-3 rounded-[10px] astryx-badge-success text-xs font-medium">
                {adminActionNotice}
              </div>
            )}

            {!telemetry.activeNotesList || telemetry.activeNotesList.length === 0 ? (
              <div className="astryx-panel p-5 text-center text-xs text-[var(--color-text-tertiary)]">
                Наразі в базі немає активних непрочитаних нотаток.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {telemetry.activeNotesList.map((note) => {
                  const msRemaining = new Date(note.expiresAt).getTime() - Date.now();
                  return (
                    <div
                      key={note.id}
                      className="astryx-panel p-3.5 flex flex-col justify-between gap-3 text-xs"
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <code className="font-mono font-semibold text-[var(--color-text-primary)]">
                            {note.id.slice(0, 12)}...
                          </code>
                          <span className="px-2 py-0.5 rounded-full astryx-badge text-[10px] font-mono">
                            {note.viewsCount}/{note.maxViews} views
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                          {note.hasPassword && (
                            <span className="px-2 py-0.5 rounded-full astryx-badge-success text-[10px] font-medium">
                              Dual-Key Password
                            </span>
                          )}
                          {note.hasFile && (
                            <span className="px-2 py-0.5 rounded-full astryx-badge-brand text-[10px] font-medium">
                              File {note.fileSizeBytes ? `(${formatBytes(note.fileSizeBytes)})` : ''}
                            </span>
                          )}
                          <span className="text-[11px] font-mono text-[var(--color-text-tertiary)] ml-auto">
                            TTL: {msRemaining > 0 ? formatTimeRemaining(msRemaining) : 'Expired'}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-2 border-t border-[var(--color-border)]">
                        <span className="text-[10px] text-[var(--color-text-tertiary)] font-mono">
                          {new Date(note.createdAt).toLocaleTimeString('uk-UA', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                        <button
                          type="button"
                          disabled={burningNoteId === note.id}
                          onClick={() => handleForceBurnNote(note.id)}
                          className="astryx-btn-danger h-7 px-3 text-[11px] disabled:opacity-50"
                        >
                          <Flame className="w-3 h-3" />
                          <span>{burningNoteId === note.id ? 'Спалення...' : 'Примусово спалити'}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: LOGS */}
      {activeTab === 'LOGS' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-[var(--color-text-secondary)]">
              Події безпеки в реальному часі (Supabase Realtime + Upstash Rate-Limiter)
            </span>
            <button
              type="button"
              onClick={handleExportLogsJson}
              className="astryx-btn-secondary h-8 px-3.5 text-xs"
            >
              Експортувати аудит (.JSON)
            </button>
          </div>
          <TerminalLogViewer logs={logs} isConnected={isConnected} onClear={handleClearLogs} />
        </div>
      )}

      {/* TAB 3: USERS & SUBSCRIPTIONS */}
      {activeTab === 'USERS' && (
        <div className="space-y-6">
          <div className="astryx-panel p-4 flex items-start gap-3 text-xs text-[var(--color-text-secondary)]">
            <Lock className="w-4 h-4 text-[var(--color-text-primary)] shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              {t.admin.zkSegregationNotice ||
                'User identity and billing metadata are strictly segregated from encrypted payloads. The server cannot associate user accounts with note ciphertext or decryption keys.'}
            </p>
          </div>

          {/* Direct Grant Plan by Email Card */}
          <form
            onSubmit={handleGrantByEmail}
            className="astryx-surface p-4 sm:p-5 space-y-3.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[var(--color-text-primary)] flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-[var(--color-brand)]" />
                <span>Швидка видача тарифу за Email користувача</span>
              </h3>
              <span className="text-[11px] text-[var(--color-text-tertiary)]">
                Миттєва активація в profiles + subscriptions
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
              <input
                type="email"
                required
                value={grantEmail}
                onChange={(e) => setGrantEmail(e.target.value)}
                placeholder="user@gmail.com"
                className="astryx-input sm:col-span-2 px-3.5 py-2 text-xs font-mono"
              />
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={grantPlan}
                  onChange={(e) => setGrantPlan(e.target.value as PlanType)}
                  className="astryx-input px-2.5 py-2 text-xs font-mono"
                >
                  <option value="PRO">PRO</option>
                  <option value="ENTERPRISE">ENTERPRISE</option>
                  <option value="FREE">FREE</option>
                </select>
                <select
                  value={grantCycle}
                  onChange={(e) => setGrantCycle(e.target.value as BillingCycle)}
                  className="astryx-input px-2.5 py-2 text-xs font-mono"
                >
                  <option value="MONTHLY">30 днів</option>
                  <option value="YEARLY">365 днів</option>
                </select>
              </div>
              <button
                type="submit"
                disabled={isGrantingByEmail}
                className="astryx-btn-primary h-10 sm:h-9 px-4 text-xs disabled:opacity-50"
              >
                {isGrantingByEmail ? 'Оновлення...' : 'Видати тариф'}
              </button>
            </div>
          </form>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="astryx-surface p-5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs uppercase font-semibold text-[var(--color-text-secondary)]">
                  Free Community
                </span>
                <span className="astryx-badge px-2 py-0.5 text-[10px]">$0 / forever</span>
              </div>
              <div className="text-3xl font-semibold font-mono text-[var(--color-text-primary)]">
                {telemetry.usersTelemetry.freeUsers}
              </div>
              <p className="text-xs text-[var(--color-text-secondary)]">
                Anonymous devs &amp; standard single-view ephemeral sharing.
              </p>
            </div>

            <div className="astryx-surface p-5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs uppercase font-semibold text-[var(--color-brand-text)] flex items-center gap-1.5">
                  <Zap className="w-3.5 h-3.5" />
                  <span>Pro Solo Devs</span>
                </span>
                <span className="astryx-badge-brand px-2 py-0.5 rounded-full text-[10px] font-semibold">
                  $4.99 / mo
                </span>
              </div>
              <div className="text-3xl font-semibold font-mono text-[var(--color-text-primary)]">
                {telemetry.usersTelemetry.proUsers}
              </div>
              <p className="text-xs text-[var(--color-text-secondary)]">
                50 MB attachments, granular TTL, PBKDF2 custom password locks.
              </p>
            </div>

            <div className="astryx-surface p-5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs uppercase font-semibold text-[var(--color-text-primary)] flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5" />
                  <span>Enterprise Teams</span>
                </span>
                <span className="astryx-badge px-2 py-0.5 text-[10px]">$24.99 / mo</span>
              </div>
              <div className="text-3xl font-semibold font-mono text-[var(--color-text-primary)]">
                {telemetry.usersTelemetry.enterpriseUsers}
              </div>
              <p className="text-xs text-[var(--color-text-secondary)]">
                Team workspaces, audit logs, priority Upstash rate limits.
              </p>
            </div>
          </div>

          <div className="astryx-surface p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[var(--color-text-primary)] flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-[var(--color-text-secondary)]" />
                <span>{t.admin.recentSubscribers || 'Recent Subscription Activity'}</span>
              </h3>
              <span className="text-xs text-[var(--color-text-tertiary)]">Live Billing Telemetry</span>
            </div>

            {telemetry.usersTelemetry.recentSubscribers.length === 0 ? (
              <div className="astryx-panel p-6 text-center text-xs text-[var(--color-text-tertiary)]">
                Поки що немає зареєстрованих профілів у базі даних.
              </div>
            ) : (
              <>
                {/* Mobile Card List (< 768px) — zero horizontal scroll needed */}
                <div className="md:hidden space-y-2.5">
                  {telemetry.usersTelemetry.recentSubscribers.map((sub, idx) => (
                    <div
                      key={sub.id || idx}
                      className="astryx-panel p-3.5 space-y-3 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-mono font-medium text-[var(--color-text-primary)] truncate">
                            {sub.maskedEmail}
                          </p>
                          <p className="font-mono text-[11px] text-[var(--color-text-tertiary)]">
                            ID: {sub.id.slice(0, 12)}... · {new Date(sub.createdAt).toLocaleDateString()}
                          </p>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0 ${
                            sub.plan === 'ENTERPRISE'
                              ? 'astryx-badge-brand'
                              : sub.plan === 'PRO'
                              ? 'astryx-badge-success'
                              : 'astryx-badge'
                          }`}
                        >
                          {sub.plan}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-3 pt-2 border-t border-[var(--color-border)]">
                        <span className="inline-flex items-center gap-1.5 text-[var(--color-success-text)] text-[11px] font-medium">
                          <span className="w-1.5 h-1.5 rounded-full bg-[var(--color-success)]" />
                          <span>{sub.status} · {sub.billingCycle}</span>
                        </span>

                        <div className="flex items-center gap-2">
                          <span className="text-[11px] text-[var(--color-text-tertiary)]">Тариф:</span>
                          <select
                            value={sub.plan}
                            disabled={updatingUserId === sub.id}
                            onChange={(e) => handlePlanChange(sub.id, e.target.value as PlanType)}
                            className="astryx-input px-2.5 py-1 text-xs font-mono"
                          >
                            <option value="FREE">FREE</option>
                            <option value="PRO">PRO</option>
                            <option value="ENTERPRISE">ENTERPRISE</option>
                          </select>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Tablet & Desktop Table (>= 768px) */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[var(--color-border)] text-[var(--color-text-tertiary)] text-[11px] uppercase">
                        <th className="py-2.5 px-3">{t.admin.accountCol || 'Account ID'}</th>
                        <th className="py-2.5 px-3">{t.admin.emailCol || 'Masked Email'}</th>
                        <th className="py-2.5 px-3">{t.admin.planCol || 'Tier'}</th>
                        <th className="py-2.5 px-3">{t.admin.cycleCol || 'Cycle'}</th>
                        <th className="py-2.5 px-3">{t.admin.statusCol || 'Status'}</th>
                        <th className="py-2.5 px-3">{t.admin.dateCol || 'Subscribed'}</th>
                        <th className="py-2.5 px-3">Override Plan</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--color-border)]">
                      {telemetry.usersTelemetry.recentSubscribers.map((sub, idx) => (
                        <tr
                          key={sub.id || idx}
                          className="hover:bg-[var(--color-overlay-hover)] transition-colors"
                        >
                          <td className="py-3 px-3 text-[var(--color-text-tertiary)] font-mono text-[11px]">
                            <code>{sub.id.slice(0, 12)}...</code>
                          </td>
                          <td className="py-3 px-3 text-[var(--color-text-primary)] font-mono">
                            {sub.maskedEmail}
                          </td>
                          <td className="py-3 px-3">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                                sub.plan === 'ENTERPRISE'
                                  ? 'astryx-badge-brand'
                                  : sub.plan === 'PRO'
                                  ? 'astryx-badge-success'
                                  : 'astryx-badge'
                              }`}
                            >
                              {sub.plan}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-[var(--color-text-secondary)] text-[11px]">
                            {sub.billingCycle}
                          </td>
                          <td className="py-3 px-3">
                            <span className="inline-flex items-center gap-1.5 text-[var(--color-success-text)] text-[11px] font-medium">
                              <span className="w-1.5 h-1.5 rounded-full bg-[var(--color-success)]" />
                              <span>{sub.status}</span>
                            </span>
                          </td>
                          <td className="py-3 px-3 text-[var(--color-text-tertiary)] text-[11px] font-mono">
                            {new Date(sub.createdAt).toLocaleDateString()}
                          </td>
                          <td className="py-3 px-3">
                            <select
                              value={sub.plan}
                              disabled={updatingUserId === sub.id}
                              onChange={(e) => handlePlanChange(sub.id, e.target.value as PlanType)}
                              className="astryx-input px-2.5 py-1 text-[11px] font-mono"
                            >
                              <option value="FREE">FREE</option>
                              <option value="PRO">PRO</option>
                              <option value="ENTERPRISE">ENTERPRISE</option>
                            </select>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}

            {adminActionNotice && (
              <div className="p-3 rounded-[12px] astryx-badge-success text-xs font-medium">
                {adminActionNotice}
              </div>
            )}
          </div>

          {/* NOWPayments Crypto Billing Invoices Monitor */}
          <div className="astryx-surface p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[var(--color-text-primary)] flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-[var(--color-brand)]" />
                <span>Крипто-інвойси NOWPayments (payment_invoices)</span>
              </h3>
              <span className="text-xs text-[var(--color-text-tertiary)]">
                Останні 15 транзакцій
              </span>
            </div>

            {!telemetry.recentInvoices || telemetry.recentInvoices.length === 0 ? (
              <div className="astryx-panel p-5 text-center text-xs text-[var(--color-text-tertiary)]">
                Інвойсів ще не створено.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {telemetry.recentInvoices.map((inv) => (
                  <div
                    key={inv.id}
                    className="astryx-panel p-3.5 space-y-2 text-xs font-mono"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[var(--color-text-primary)] truncate">
                        {inv.orderId || inv.id.slice(0, 12)}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                          inv.status === 'FINISHED'
                            ? 'astryx-badge-success'
                            : inv.status === 'CONFIRMING' || inv.status === 'PENDING'
                            ? 'astryx-badge-brand'
                            : 'astryx-badge-danger'
                        }`}
                      >
                        {inv.status}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-[var(--color-text-secondary)]">
                      <span>{inv.plan}</span>
                      <span className="font-semibold text-[var(--color-text-primary)]">
                        ${inv.amountUsd.toFixed(2)} USD
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[10px] text-[var(--color-text-tertiary)] pt-1 border-t border-[var(--color-border)]">
                      <span>ID: {inv.providerPaymentId || '—'}</span>
                      <span>{new Date(inv.createdAt).toLocaleDateString()}</span>
                    </div>
                    {inv.status !== 'FINISHED' && (
                      <div className="pt-1.5 flex justify-end">
                        <button
                          type="button"
                          disabled={approvingInvoiceId === inv.id}
                          onClick={() => handleApproveInvoice(inv.id)}
                          className="astryx-btn-secondary h-7 px-3 text-[11px] text-[var(--color-success-text)] disabled:opacity-50"
                        >
                          <Check className="w-3 h-3" />
                          <span>
                            {approvingInvoiceId === inv.id
                              ? 'Активація...'
                              : 'Активувати вручну (+30д)'}
                          </span>
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: SYSTEM HEALTH */}
      {activeTab === 'SYSTEM' && (
        <div className="space-y-6">
          <div className="astryx-surface p-5 space-y-4">
            <h3 className="text-sm font-semibold text-[var(--color-text-primary)] flex items-center gap-2">
              <Database className="w-4 h-4 text-[var(--color-text-secondary)]" />
              <span>{t.admin.dbHealthTitle}</span>
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="astryx-panel p-4 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{
                      backgroundColor:
                        telemetry.supabaseHealth.status === 'ONLINE'
                          ? 'var(--color-success)'
                          : 'var(--color-error)',
                    }}
                  />
                  <div>
                    <p className="text-xs font-semibold text-[var(--color-text-primary)]">
                      {t.admin.supabaseTitle}
                    </p>
                    <p className="text-[11px] font-mono text-[var(--color-text-tertiary)]">
                      {t.admin.latency} {telemetry.supabaseHealth.latencyMs} ms · PostgreSQL RLS
                    </p>
                  </div>
                </div>

                <span
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                    telemetry.supabaseHealth.status === 'ONLINE'
                      ? 'astryx-badge-success'
                      : 'astryx-badge-danger'
                  }`}
                >
                  {telemetry.supabaseHealth.status === 'ONLINE'
                    ? t.admin.statusOnline
                    : t.admin.statusError}
                </span>
              </div>

              <div className="astryx-panel p-4 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{
                      backgroundColor:
                        telemetry.redisHealth.status === 'ONLINE' ||
                        telemetry.redisHealth.status === 'ARMORED'
                          ? 'var(--color-success)'
                          : 'var(--color-warning)',
                    }}
                  />
                  <div>
                    <p className="text-xs font-semibold text-[var(--color-text-primary)]">
                      {t.admin.upstashTitle}
                    </p>
                    <p className="text-[11px] font-mono text-[var(--color-text-tertiary)]">
                      {t.admin.latency} {telemetry.redisHealth.latencyMs} ms · Tiered 15/60/180
                    </p>
                  </div>
                </div>

                <span
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                    telemetry.redisHealth.status === 'ONLINE' ||
                    telemetry.redisHealth.status === 'ARMORED'
                      ? 'astryx-badge-brand'
                      : 'astryx-badge-warning'
                  }`}
                >
                  {telemetry.redisHealth.status === 'ONLINE' ||
                  telemetry.redisHealth.status === 'ARMORED'
                    ? t.admin.statusArmored
                    : t.admin.statusFallback}
                </span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="astryx-surface p-5 space-y-3">
              <h4 className="text-sm font-semibold text-[var(--color-text-primary)] flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-[var(--color-text-secondary)]" />
                <span>Cryptographic Primitives &amp; Shield</span>
              </h4>
              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between py-1.5 border-b border-[var(--color-border)]">
                  <span className="text-[var(--color-text-secondary)]">Cipher Engine</span>
                  <span className="font-mono text-[var(--color-text-primary)]">
                    AES-256-GCM (SubtleCrypto)
                  </span>
                </div>
                <div className="flex items-center justify-between py-1.5 border-b border-[var(--color-border)]">
                  <span className="text-[var(--color-text-secondary)]">Key Derivation</span>
                  <span className="font-mono text-[var(--color-text-primary)]">
                    PBKDF2-SHA256 (600,000 iters)
                  </span>
                </div>
                <div className="flex items-center justify-between py-1.5 border-b border-[var(--color-border)]">
                  <span className="text-[var(--color-text-secondary)]">Timing Attack Shield</span>
                  <span className="text-[var(--color-success-text)] font-medium flex items-center gap-1">
                    <Check className="w-3.5 h-3.5" />
                    <span>timingSafeEqual Active</span>
                  </span>
                </div>
                <div className="flex items-center justify-between py-1.5">
                  <span className="text-[var(--color-text-secondary)]">CSPRNG</span>
                  <span className="font-mono text-[var(--color-text-primary)]">
                    Web Crypto getRandomValues
                  </span>
                </div>
              </div>
            </div>

            <div className="astryx-surface p-5 space-y-3">
              <h4 className="text-sm font-semibold text-[var(--color-text-primary)] flex items-center gap-2">
                <HardDrive className="w-4 h-4 text-[var(--color-text-secondary)]" />
                <span>HTTP Security Headers &amp; Storage</span>
              </h4>
              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between py-1.5 border-b border-[var(--color-border)]">
                  <span className="text-[var(--color-text-secondary)]">Content-Security-Policy</span>
                  <span className="text-[var(--color-success-text)] font-medium">Active</span>
                </div>
                <div className="flex items-center justify-between py-1.5 border-b border-[var(--color-border)]">
                  <span className="text-[var(--color-text-secondary)]">Referrer-Policy</span>
                  <span className="font-mono text-[var(--color-text-primary)]">no-referrer</span>
                </div>
                <div className="flex items-center justify-between py-1.5 border-b border-[var(--color-border)]">
                  <span className="text-[var(--color-text-secondary)]">Runtime Engine</span>
                  <span className="font-mono text-[var(--color-text-primary)]">
                    Next.js ({telemetry.systemHealth.nodeVersion})
                  </span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                  <span className="text-[var(--color-text-secondary)]">Encrypted File Storage</span>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[var(--color-text-primary)]">
                      {formatBytes(telemetry.totalFileBytes || 0)}
                    </span>
                    <button
                      type="button"
                      onClick={handleCleanupStorage}
                      className="astryx-btn-secondary h-7 px-2.5 text-[11px]"
                    >
                      Purge Expired
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Abuse Prevention */}
            <div className="astryx-surface p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-sm font-semibold text-[var(--color-text-primary)] flex items-center gap-2">
                  <Ban className="w-4 h-4 text-[var(--color-error)] shrink-0" />
                  <span>Abuse Prevention &amp; IP Blocklist</span>
                </h4>
                <span className="text-[11px] font-mono text-[var(--color-text-tertiary)]">
                  {telemetry.securityPosture?.ipAllowlistEnabled ? 'Allowlist: ON' : 'Allowlist: OFF'}
                  {' · '}
                  {telemetry.securityPosture?.mfaTotpEnabled ? 'MFA: ON' : 'MFA: OFF'}
                </span>
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={manualBlockIp}
                  onChange={(e) => setManualBlockIp(e.target.value)}
                  placeholder="IPv4 / IPv6 to block (24h)..."
                  className="astryx-input flex-1 px-3 py-2 text-xs font-mono"
                />
                <button
                  type="button"
                  onClick={() => handleBlockIp(manualBlockIp)}
                  className="astryx-btn-danger w-full sm:w-auto h-10 sm:h-9 px-4 text-xs"
                >
                  Block IP
                </button>
              </div>

              {adminActionNotice && (
                <div className="p-3 rounded-[10px] astryx-badge-success text-xs font-medium">
                  {adminActionNotice}
                </div>
              )}

              {telemetry.topAbuseIps && telemetry.topAbuseIps.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[11px] uppercase font-semibold text-[var(--color-text-tertiary)]">
                    High-Frequency 429 Sources
                  </p>
                  {telemetry.topAbuseIps.map((item) => (
                    <div
                      key={item.ip}
                      className="flex items-center justify-between text-xs font-mono py-1.5 border-b border-[var(--color-border)]"
                    >
                      <span className="text-[var(--color-text-primary)]">
                        {item.ip}{' '}
                        <span className="text-[var(--color-warning-text)]">({item.hits} hits)</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => handleBlockIp(item.ip)}
                        className="astryx-btn-secondary h-7 px-2.5 text-[11px] text-[var(--color-error-text)]"
                      >
                        Block
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {telemetry.blockedIps && telemetry.blockedIps.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[11px] uppercase font-semibold text-[var(--color-error-text)]">
                    Active Blocked IPs
                  </p>
                  {telemetry.blockedIps.map((bip) => (
                    <div
                      key={bip}
                      className="flex items-center justify-between text-xs font-mono py-1.5 border-b border-[var(--color-border)]"
                    >
                      <span className="text-[var(--color-error-text)]">{bip}</span>
                      <button
                        type="button"
                        onClick={() => handleUnblockIp(bip)}
                        className="astryx-btn-secondary h-7 px-2.5 text-[11px]"
                      >
                        Unblock
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Admin Audit Log */}
            <div className="astryx-surface p-5 space-y-3">
              <h4 className="text-sm font-semibold text-[var(--color-text-primary)] flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[var(--color-success)]" />
                <span>Admin Audit Log (admin_audit_logs)</span>
              </h4>
              <div className="space-y-2 max-h-64 overflow-y-auto text-xs font-mono">
                {telemetry.recentAuditLogs && telemetry.recentAuditLogs.length > 0 ? (
                  telemetry.recentAuditLogs.map((entry) => (
                    <div
                      key={entry.id}
                      className="astryx-panel p-2.5 flex items-center justify-between gap-2"
                    >
                      <div className="truncate">
                        <span className="text-[var(--color-success-text)] font-semibold">
                          {entry.action}
                        </span>
                        {entry.target_id && (
                          <span className="text-[var(--color-text-secondary)]">
                            {' '}
                            → {entry.target_id}
                          </span>
                        )}
                        <div className="text-[10px] text-[var(--color-text-tertiary)]">
                          {entry.admin_id} · {entry.ip_address || 'n/a'}
                        </div>
                      </div>
                      <span className="text-[10px] text-[var(--color-text-tertiary)] shrink-0">
                        {new Date(entry.created_at).toLocaleTimeString()}
                      </span>
                    </div>
                  ))
                ) : (
                  <p className="text-[var(--color-text-tertiary)]">No admin actions recorded yet.</p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
