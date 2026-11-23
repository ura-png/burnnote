'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { QRCodeSVG } from 'qrcode.react';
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
  ExternalLink,
  Download,
  Radar,
  Shield,
  Sparkles,
  Copy,
  Smartphone,
} from 'lucide-react';
import {
  getRecentSecurityLogsAction,
  logoutAdminAction,
  getAdminTelemetryAction,
  adminUpdateUserPlanAction,
  adminBlockIpAction,
  adminBlockIpWithDurationAction,
  adminUnblockIpAction,
  adminUnblockAllIpsAction,
  adminCleanupExpiredAction,
  adminGrantPlanByEmailAction,
  adminClearSecurityLogsAction,
  adminSetDefenseShieldModeAction,
  adminApproveInvoiceAction,
  adminRevokeAllSessionsAction,
  adminRunSecuritySelfTestAction,
  type AdminTelemetry,
  type SecuritySelfTestItem,
} from '@/app/actions';
import { type PlanType, type BillingCycle } from '@/lib/auth-and-subscription';
import { formatBytes } from '@/lib/utils';
import TerminalLogViewer, { type SecurityLog } from '@/components/TerminalLogViewer';
import { useLanguage } from '@/context/LanguageContext';

export default function SecurityTerminalClient() {
  const router = useRouter();
  const { t } = useLanguage();

  const [activeTab, setActiveTab] = useState<'OVERVIEW' | 'THREATS' | 'LOGS' | 'USERS' | 'SYSTEM'>('OVERVIEW');
  const [logs, setLogs] = useState<SecurityLog[]>([]);
  const [isConnected, setIsConnected] = useState<boolean>(false);
  const [isLoggingOut, setIsLoggingOut] = useState<boolean>(false);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [manualBlockIp, setManualBlockIp] = useState<string>('');
  const [manualBlockHours, setManualBlockHours] = useState<number>(24);
  const [manualBlockReason, setManualBlockReason] = useState<string>('ADMIN_MANUAL_BLOCK');
  const [confirmUnblockAll, setConfirmUnblockAll] = useState<boolean>(false);
  const [isUnblockingAll, setIsUnblockingAll] = useState<boolean>(false);
  const [selfTestItems, setSelfTestItems] = useState<SecuritySelfTestItem[] | null>(null);
  const [selfTestCheckedAt, setSelfTestCheckedAt] = useState<string | null>(null);
  const [isRunningSelfTest, setIsRunningSelfTest] = useState<boolean>(false);
  const [adminActionNotice, setAdminActionNotice] = useState<string | null>(null);
  const [updatingUserId, setUpdatingUserId] = useState<string | null>(null);
  const [grantEmail, setGrantEmail] = useState<string>('');
  const [grantPlan, setGrantPlan] = useState<PlanType>('PRO');
  const [grantCycle, setGrantCycle] = useState<BillingCycle>('MONTHLY');
  const [isGrantingByEmail, setIsGrantingByEmail] = useState<boolean>(false);
  const [isUpdatingShield, setIsUpdatingShield] = useState<boolean>(false);
  const [approvingInvoiceId, setApprovingInvoiceId] = useState<string | null>(null);
  const [isRevokingAll, setIsRevokingAll] = useState<boolean>(false);
  const [confirmRevokeAll, setConfirmRevokeAll] = useState<boolean>(false);
  const [selectedBucketIdx, setSelectedBucketIdx] = useState<number | null>(null);
  const [generatedTotpSecret, setGeneratedTotpSecret] = useState<string | null>(null);
  const [copiedTotpSecret, setCopiedTotpSecret] = useState<boolean>(false);

  // Wipe locally generated TOTP secret from RAM whenever switching away from SYSTEM tab or unmounting
  useEffect(() => {
    if (activeTab !== 'SYSTEM' && generatedTotpSecret) {
      setGeneratedTotpSecret(null);
      setCopiedTotpSecret(false);
    }
  }, [activeTab, generatedTotpSecret]);

  useEffect(() => {
    return () => {
      setGeneratedTotpSecret(null);
    };
  }, []);

  const handleGenerateLocalTotpSecret = () => {
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    const bytes = new Uint8Array(32);
    window.crypto.getRandomValues(bytes);
    let secret = '';
    for (let i = 0; i < 32; i++) {
      secret += alphabet[bytes[i] % alphabet.length];
    }
    setGeneratedTotpSecret(secret);
    setCopiedTotpSecret(false);
  };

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
        `IP ${ipToBlock.trim()} заблоковано на 24 год (записано в admin_audit_logs).`
      );
      await fetchTelemetry();
    } else {
      setAdminActionNotice(res.error || 'Failed to block IP.');
    }
  };

  const handleBlockIpWithDuration = async (
    ipToBlock: string,
    hours: number = manualBlockHours,
    reason: string = manualBlockReason
  ) => {
    if (!ipToBlock.trim()) return;
    setAdminActionNotice(null);
    const res = await adminBlockIpWithDurationAction({
      ip: ipToBlock.trim(),
      hours,
      reason,
    });
    if (res.success) {
      setManualBlockIp('');
      setAdminActionNotice(
        `IP ${ipToBlock.trim()} заблоковано на ${hours >= 24 ? `${Math.round(hours / 24)} дн.` : `${hours} год.`} (причина: ${reason}).`
      );
      await fetchTelemetry();
    } else {
      setAdminActionNotice(res.error || 'Не вдалося заблокувати IP.');
    }
  };

  const handleUnblockAllIps = async () => {
    if (!confirmUnblockAll) {
      setConfirmUnblockAll(true);
      setTimeout(() => setConfirmUnblockAll(false), 5000);
      return;
    }
    setIsUnblockingAll(true);
    setAdminActionNotice(null);
    try {
      const res = await adminUnblockAllIpsAction();
      if (res.success) {
        setConfirmUnblockAll(false);
        setAdminActionNotice(`Розблоковано всі активні IP-бани (очищено: ${res.clearedCount || 0}).`);
        await fetchTelemetry();
      } else {
        setAdminActionNotice(res.error || 'Не вдалося очистити список банів.');
      }
    } finally {
      setIsUnblockingAll(false);
    }
  };

  const handleRunSelfTest = async () => {
    setIsRunningSelfTest(true);
    setAdminActionNotice(null);
    try {
      const res = await adminRunSecuritySelfTestAction();
      if (res.success && res.items) {
        setSelfTestItems(res.items);
        setSelfTestCheckedAt(res.checkedAt || new Date().toISOString());
      } else {
        setAdminActionNotice(res.error || 'Не вдалося виконати діагностику.');
      }
    } finally {
      setIsRunningSelfTest(false);
    }
  };

  const handleExportLogsCsv = () => {
    // Neutralize Excel/Sheets CSV Formula Injection (=, +, -, @)
    const csvCell = (val: unknown) => {
      let str = String(val ?? '').replace(/\r?\n/g, ' ');
      if (/^[=+\-@\t\r]/.test(str)) {
        str = `'${str}`;
      }
      return `"${str.replace(/"/g, '""')}"`;
    };
    const header = ['id', 'created_at', 'action', 'ip_address', 'details'].join(',');
    const rows = logs.map((l) =>
      [csvCell(l.id), csvCell(l.created_at), csvCell(l.action), csvCell(l.ip_address), csvCell(l.details)].join(',')
    );
    const blob = new Blob([[header, ...rows].join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `burnnote-security-logs-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => {
      try {
        URL.revokeObjectURL(url);
      } catch {}
    }, 5_000);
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
    setTimeout(() => {
      try {
        URL.revokeObjectURL(url);
      } catch {}
    }, 5_000);
  };

  useEffect(() => {
    let isMounted = true;

    async function loadInitial() {
      const logRes = await getRecentSecurityLogsAction();
      if (logRes.success && isMounted) {
        setLogs(logRes.logs as SecurityLog[]);
        setIsConnected(true);
      }

      const telRes = await getAdminTelemetryAction();
      if (telRes.success && telRes.telemetry && isMounted) {
        setTelemetry(telRes.telemetry);
      }
    }
    loadInitial();

    // Poll recent security logs via authenticated admin Server Action (every 20s while visible, max 30 polls)
    // instead of opening a public anon-key Realtime WebSocket on `public.security_logs`.
    let pollCount = 0;
    const interval = setInterval(async () => {
      if (!isMounted || (typeof document !== 'undefined' && document.hidden)) return;
      pollCount += 1;
      if (pollCount > 30) {
        clearInterval(interval);
        return;
      }
      try {
        const logRes = await getRecentSecurityLogsAction();
        if (logRes.success && isMounted) {
          setLogs(logRes.logs as SecurityLog[]);
          setIsConnected(true);
        }
      } catch {
        if (isMounted) setIsConnected(false);
      }
    }, 20000);

    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, []);

  const handleClearLogs = async () => {
    setLogs([]);
    await adminClearSecurityLogsAction();
    await fetchTelemetry();
  };

  const handleRevokeAllAdminSessions = async () => {
    if (!confirmRevokeAll) {
      setConfirmRevokeAll(true);
      setTimeout(() => setConfirmRevokeAll(false), 5000);
      return;
    }
    try {
      setIsRevokingAll(true);
      await adminRevokeAllSessionsAction();
      router.push('/security/gate');
      router.refresh();
    } catch {
      router.push('/');
    } finally {
      setIsRevokingAll(false);
    }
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
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3.5 sm:gap-4 border-b border-[var(--color-border)] pb-4 sm:pb-5">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--color-text-secondary)]">
            <span className="w-2 h-2 rounded-full bg-[var(--color-success)]" />
            <span className="font-medium uppercase tracking-wider text-[11px]">
              {t.admin.pageBadge}
            </span>
            <span className="inline-flex sm:hidden items-center gap-1 px-2 py-0.5 rounded-full astryx-badge-success text-[10px] font-medium ml-auto">
              <UserCheck className="w-3 h-3 shrink-0" />
              <span>{t.admin.authenticated}</span>
            </span>
          </div>
          <h1 className="text-xl sm:text-3xl font-semibold tracking-[-0.025em] text-[var(--color-text-primary)]">
            {t.admin.pageTitle}
          </h1>
          <p className="text-xs text-[var(--color-text-secondary)] leading-relaxed">{t.admin.pageDesc}</p>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
          <button
            onClick={fetchTelemetry}
            disabled={isRefreshing}
            className="astryx-btn-secondary h-9 px-3 sm:px-3.5 text-xs justify-center"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
            <span>{isRefreshing ? t.admin.refreshing : t.admin.refreshBtn}</span>
          </button>

          <div className="hidden sm:inline-flex items-center gap-1.5 h-9 px-2.5 sm:px-3 rounded-full astryx-badge-success text-xs font-medium">
            <UserCheck className="w-3.5 h-3.5 shrink-0" />
            <span>{t.admin.authenticated}</span>
          </div>

          <div className="inline-flex items-center justify-center gap-1.5 h-9 px-2.5 sm:px-3 rounded-full astryx-badge text-xs">
            <Radio
              className={`w-3.5 h-3.5 shrink-0 ${
                isConnected ? 'text-[var(--color-success)]' : 'text-[var(--color-warning)]'
              }`}
            />
            <span className="font-medium text-[var(--color-text-primary)] truncate">
              {isConnected ? t.admin.liveWss : t.admin.standby}
            </span>
          </div>

          <button
            onClick={handleRevokeAllAdminSessions}
            disabled={isRevokingAll}
            title="Аварійно анулювати всі активні адмін-сесії на всіх пристроях (Global Kill-Switch)"
            className={`h-9 px-3 sm:px-3.5 text-xs justify-center ${
              confirmRevokeAll
                ? 'astryx-btn-danger'
                : 'astryx-btn-secondary text-[var(--color-error-text)]'
            }`}
          >
            <Ban className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">
              {isRevokingAll
                ? 'Скидання...'
                : confirmRevokeAll
                ? 'Kill-Switch!'
                : 'Скинути сесії'}
            </span>
          </button>

          <button
            onClick={handleLogout}
            disabled={isLoggingOut}
            className="astryx-btn-secondary h-9 px-3 sm:px-3.5 text-xs text-[var(--color-error-text)] justify-center"
          >
            <LogOut className="w-3.5 h-3.5 shrink-0" />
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

      {/* Segmented Navigation Tabs (horizontally scrollable on phones with snap) */}
      <div className="flex sm:inline-flex items-center gap-1 p-1 rounded-full bg-[var(--color-background-muted)] border border-[var(--color-border)] overflow-x-auto no-scrollbar max-w-full snap-x">
        {[
          { id: 'OVERVIEW' as const, label: t.admin.tabOverview, icon: BarChart3 },
          {
            id: 'THREATS' as const,
            label: `Загрози та Аудит (${telemetry.blockedIpDetails?.length ?? telemetry.blockedIps?.length ?? 0})`,
            icon: Radar,
          },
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
              className={`snap-start shrink-0 whitespace-nowrap inline-flex items-center gap-2 h-9 px-3.5 sm:px-4 rounded-full text-xs transition-all ${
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

            <div className="grid grid-cols-3 sm:inline-flex items-center gap-1 p-1 rounded-full bg-[var(--color-background-muted)] border border-[var(--color-border)] text-xs w-full sm:w-auto self-stretch md:self-center shrink-0">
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
                    className={`px-3 py-1.5 sm:py-1 rounded-full text-xs text-center transition-all ${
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

          {/* Threat Defenses Grid + Resource Quotas + 24h Traffic & Threats Chart */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div className="astryx-surface p-4">
              <div className="flex items-center gap-2 text-[var(--color-text-secondary)] text-xs mb-1">
                <Shield className="w-3.5 h-3.5 text-[var(--color-success)]" />
                <span>Індекс безпеки (SOC)</span>
              </div>
              <div className="flex items-baseline gap-2">
                <p className="text-xl font-semibold font-mono text-[var(--color-success-text)]">
                  {telemetry.securityPosture?.securityGrade || 'A+'}
                </p>
                <span className="text-xs font-mono text-[var(--color-text-tertiary)]">
                  {telemetry.securityPosture?.securityScore ?? 90}/100
                </span>
              </div>
            </div>
            <div className="astryx-surface p-4">
              <div className="flex items-center gap-2 text-[var(--color-text-secondary)] text-xs mb-1">
                <Radar className="w-3.5 h-3.5 text-[var(--color-error)]" />
                <span>Honeypot-пастки</span>
              </div>
              <p className="text-xl font-semibold font-mono text-[var(--color-error-text)]">
                {telemetry.threatBreakdown?.honeypotTraps ?? 0}
              </p>
            </div>
            <div className="astryx-surface p-4">
              <div className="flex items-center gap-2 text-[var(--color-text-secondary)] text-xs mb-1">
                <Ban className="w-3.5 h-3.5 text-[var(--color-error)]" />
                <span>Авто-бани IP (24г)</span>
              </div>
              <p className="text-xl font-semibold font-mono text-[var(--color-error-text)]">
                {telemetry.threatBreakdown?.autoIpBans ?? 0}
              </p>
            </div>
            <div className="astryx-surface p-4">
              <div className="flex items-center gap-2 text-[var(--color-text-secondary)] text-xs mb-1">
                <Flame className="w-3.5 h-3.5 text-[var(--color-warning)]" />
                <span>Botnet Auto-Burn / Revoke</span>
              </div>
              <p className="text-xl font-semibold font-mono text-[var(--color-text-primary)]">
                {(telemetry.threatBreakdown?.bruteforceAutoBurns ?? 0)} /{' '}
                {(telemetry.threatBreakdown?.creatorRevokes ?? 0)}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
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

          {/* 24h Anonymous Activity & Threat Pulse Chart + Live Storage/Notes Quotas */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="astryx-surface p-4 sm:p-5 lg:col-span-2 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-[var(--color-text-primary)] flex items-center gap-2">
                  <Activity className="w-4 h-4 text-[var(--color-brand)]" />
                  <span>Активність та відбиті загрози (останні 24 год)</span>
                </h3>
                <div className="flex items-center gap-3 text-[11px] text-[var(--color-text-secondary)]">
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-[var(--color-brand)]" /> Створено
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-[var(--color-success)]" /> Спалено
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-[var(--color-error)]" /> Загрози
                  </span>
                </div>
              </div>

              {(() => {
                const buckets = telemetry.activity24h || [];
                const maxVal = Math.max(
                  1,
                  ...buckets.map((b) => Math.max(b.created, b.burned, b.threats))
                );
                const activeIdx =
                  selectedBucketIdx !== null && buckets[selectedBucketIdx]
                    ? selectedBucketIdx
                    : buckets.length > 0
                    ? buckets.length - 1
                    : null;
                const activeBucket = activeIdx !== null ? buckets[activeIdx] : null;

                return (
                  <div className="space-y-2.5">
                    <div className="grid grid-cols-12 gap-1 sm:gap-2 items-end h-32 pt-2">
                      {buckets.map((b, idx) => {
                        const isSelected = activeIdx === idx;
                        return (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => setSelectedBucketIdx(idx)}
                            title={`${b.hourLabel} — Створено: ${b.created} | Спалено: ${b.burned} | Загрози: ${b.threats}`}
                            className={`flex flex-col items-center gap-1.5 h-full justify-end rounded-[8px] px-0.5 py-1 transition-colors ${
                              isSelected
                                ? 'bg-[var(--color-background-muted)] ring-1 ring-[var(--color-border-emphasized)]'
                                : 'hover:bg-[var(--color-overlay-hover)]'
                            }`}
                          >
                            <div className="w-full flex items-end justify-center gap-0.5 flex-1">
                              <div
                                className="w-1.5 sm:w-2 rounded-t bg-[var(--color-brand)] transition-all"
                                style={{
                                  height: `${b.created > 0 ? Math.max(10, Math.round((b.created / maxVal) * 100)) : 4}%`,
                                  opacity: b.created > 0 ? 1 : 0.22,
                                }}
                              />
                              <div
                                className="w-1.5 sm:w-2 rounded-t bg-[var(--color-success)] transition-all"
                                style={{
                                  height: `${b.burned > 0 ? Math.max(10, Math.round((b.burned / maxVal) * 100)) : 4}%`,
                                  opacity: b.burned > 0 ? 1 : 0.22,
                                }}
                              />
                              <div
                                className="w-1.5 sm:w-2 rounded-t bg-[var(--color-error)] transition-all"
                                style={{
                                  height: `${b.threats > 0 ? Math.max(10, Math.round((b.threats / maxVal) * 100)) : 4}%`,
                                  opacity: b.threats > 0 ? 1 : 0.22,
                                }}
                              />
                            </div>
                            <span
                              className={`text-[9px] font-mono leading-none ${
                                isSelected
                                  ? 'text-[var(--color-text-primary)] font-semibold'
                                  : 'text-[var(--color-text-tertiary)]'
                              }`}
                            >
                              {idx % 2 === 0 || isSelected ? b.hourLabel.slice(0, 2) : '·'}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {activeBucket && (
                      <div className="astryx-panel px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
                        <span className="text-[var(--color-text-secondary)]">
                          Інтервал: <strong className="text-[var(--color-text-primary)]">{activeBucket.hourLabel}</strong>
                        </span>
                        <div className="flex flex-wrap items-center gap-3">
                          <span className="text-[var(--color-brand-text)]">
                            Створено: <strong>{activeBucket.created}</strong>
                          </span>
                          <span className="text-[var(--color-success-text)]">
                            Спалено: <strong>{activeBucket.burned}</strong>
                          </span>
                          <span className="text-[var(--color-error-text)]">
                            Загрози: <strong>{activeBucket.threats}</strong>
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}
              <p className="text-[11px] text-[var(--color-text-tertiary)]">
                Агреговані метадані подій безпеки — без жодного доступу до вмісту чи ID нотаток.
              </p>
            </div>

            <div className="astryx-surface p-4 sm:p-5 space-y-4 flex flex-col justify-between">
              <div className="space-y-3.5">
                <h3 className="text-sm font-semibold text-[var(--color-text-primary)] flex items-center gap-2">
                  <HardDrive className="w-4 h-4 text-[var(--color-text-secondary)]" />
                  <span>Квоти сховища та БД</span>
                </h3>

                {(() => {
                  const usedB = telemetry.storageQuota?.usedBytes ?? telemetry.totalFileBytes ?? 0;
                  const maxB = telemetry.storageQuota?.maxBytes ?? 750 * 1024 * 1024;
                  const storagePct = Math.min(100, Math.round((usedB / Math.max(1, maxB)) * 100));
                  const notesCap = telemetry.storageQuota?.activeNotesCap ?? 5000;
                  const notesPct = Math.min(100, Math.round((telemetry.activeNotes / Math.max(1, notesCap)) * 100));

                  return (
                    <div className="space-y-3 text-xs">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between font-mono text-[11px]">
                          <span className="text-[var(--color-text-secondary)]">Файли (burnnote-files)</span>
                          <span className="text-[var(--color-text-primary)]">
                            {formatBytes(usedB)} / {formatBytes(maxB)}
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-[var(--color-background-muted)] overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all"
                            style={{
                              width: `${Math.max(2, storagePct)}%`,
                              backgroundColor: storagePct > 80 ? 'var(--color-error)' : 'var(--color-brand)',
                            }}
                          />
                        </div>
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-center justify-between font-mono text-[11px]">
                          <span className="text-[var(--color-text-secondary)]">Активні нотатки</span>
                          <span className="text-[var(--color-text-primary)]">
                            {telemetry.activeNotes} / {notesCap.toLocaleString()}
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-[var(--color-background-muted)] overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all"
                            style={{
                              width: `${Math.max(2, notesPct)}%`,
                              backgroundColor: notesPct > 80 ? 'var(--color-warning)' : 'var(--color-success)',
                            }}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })()}
              </div>

              <div className="flex flex-wrap gap-2 pt-2 border-t border-[var(--color-border)]">
                <button
                  type="button"
                  onClick={handleCleanupStorage}
                  className="astryx-btn-secondary flex-1 h-8 px-3 text-xs"
                >
                  Очистити прострочені
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('THREATS');
                    handleRunSelfTest();
                  }}
                  className="astryx-btn-primary flex-1 h-8 px-3 text-xs"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Діагностика</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: THREATS, IP FIREWALL & SECURITY AUDIT */}
      {activeTab === 'THREATS' && (
        <div className="space-y-6">
          {adminActionNotice && (
            <div className="p-3 rounded-[12px] astryx-badge-success text-xs font-medium">
              {adminActionNotice}
            </div>
          )}

          {/* Live Security Self-Audit Card */}
          <div className="astryx-surface p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <h3 className="text-sm font-semibold text-[var(--color-text-primary)] flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[var(--color-success)]" />
                  <span>Живий аудит інфраструктури захисту (Zero-Knowledge Self-Test)</span>
                </h3>
                <p className="text-xs text-[var(--color-text-secondary)]">
                  Перевіряє приватність Storage, таблиці розподіленого IPS, ентропію ключів, MFA, CSP та RFC 9116 без доступу до нотаток.
                </p>
              </div>
              <button
                type="button"
                disabled={isRunningSelfTest}
                onClick={handleRunSelfTest}
                className="astryx-btn-primary w-full sm:w-auto h-10 sm:h-9 px-4 text-xs disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isRunningSelfTest ? 'animate-spin' : ''}`} />
                <span>{isRunningSelfTest ? 'Перевірка...' : 'Запустити діагностику'}</span>
              </button>
            </div>

            {selfTestItems ? (
              <div className="space-y-2">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {selfTestItems.map((item) => (
                    <div
                      key={item.id}
                      className="astryx-panel p-3 flex items-start justify-between gap-3 text-xs"
                    >
                      <div className="space-y-0.5 min-w-0">
                        <p className="font-semibold text-[var(--color-text-primary)]">{item.name}</p>
                        <p className="text-[11px] text-[var(--color-text-secondary)] leading-relaxed">
                          {item.detail}
                        </p>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0 ${
                          item.status === 'PASS'
                            ? 'astryx-badge-success'
                            : item.status === 'WARN'
                            ? 'astryx-badge-warning'
                            : 'astryx-badge-danger'
                        }`}
                      >
                        {item.status}
                      </span>
                    </div>
                  ))}
                </div>
                {selfTestCheckedAt && (
                  <p className="text-[11px] font-mono text-[var(--color-text-tertiary)]">
                    Остання перевірка: {new Date(selfTestCheckedAt).toLocaleTimeString()}
                  </p>
                )}
              </div>
            ) : (
              <div className="astryx-panel p-4 text-xs text-[var(--color-text-secondary)]">
                Натисніть «Запустити діагностику», щоб у реальному часі перевірити стан бакета Storage, розподіленого IPS, секретів та заголовків.
              </div>
            )}
          </div>

          {/* Advanced IP Firewall Manager (Custom Duration + Reason + Unblock All) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="astryx-surface p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-sm font-semibold text-[var(--color-text-primary)] flex items-center gap-2">
                  <Ban className="w-4 h-4 text-[var(--color-error)] shrink-0" />
                  <span>Менеджер блокування IP (IPv4 / IPv6 /64)</span>
                </h4>
                {(telemetry.blockedIpDetails?.length || 0) > 0 && (
                  <button
                    type="button"
                    disabled={isUnblockingAll}
                    onClick={handleUnblockAllIps}
                    className={`h-7 px-3 rounded-full text-[11px] font-medium transition-colors ${
                      confirmUnblockAll
                        ? 'astryx-btn-danger'
                        : 'astryx-btn-secondary text-[var(--color-error-text)]'
                    }`}
                  >
                    {isUnblockingAll
                      ? 'Очищення...'
                      : confirmUnblockAll
                      ? 'Підтвердити очищення всіх!'
                      : 'Розблокувати всі'}
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  value={manualBlockIp}
                  onChange={(e) => setManualBlockIp(e.target.value)}
                  placeholder="IPv4 або IPv6..."
                  className="astryx-input sm:col-span-2 px-3 py-2 text-xs font-mono"
                />
                <select
                  value={manualBlockHours}
                  onChange={(e) => setManualBlockHours(Number(e.target.value))}
                  className="astryx-input px-2.5 py-2 text-xs font-mono"
                >
                  <option value={1}>1 година</option>
                  <option value={24}>24 години</option>
                  <option value={168}>7 днів</option>
                  <option value={720}>30 днів</option>
                </select>
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={manualBlockReason}
                  onChange={(e) => setManualBlockReason(e.target.value)}
                  placeholder="Причина (напр. SPAM_BOT / SCANNER)..."
                  className="astryx-input flex-1 px-3 py-2 text-xs font-mono"
                />
                <button
                  type="button"
                  onClick={() => handleBlockIpWithDuration(manualBlockIp, manualBlockHours, manualBlockReason)}
                  className="astryx-btn-danger w-full sm:w-auto h-10 sm:h-9 px-4 text-xs"
                >
                  Заблокувати IP
                </button>
              </div>

              <div className="space-y-2 pt-2 border-t border-[var(--color-border)]">
                <p className="text-[11px] uppercase font-semibold text-[var(--color-error-text)]">
                  Активні заблоковані IP ({telemetry.blockedIpDetails?.length || 0})
                </p>
                {!telemetry.blockedIpDetails || telemetry.blockedIpDetails.length === 0 ? (
                  <p className="text-xs text-[var(--color-text-tertiary)] py-2">
                    Немає активних заблокованих IP-адрес.
                  </p>
                ) : (
                  <div className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
                    {telemetry.blockedIpDetails.map((b) => (
                      <div
                        key={b.ip}
                        className="astryx-panel p-2.5 flex items-center justify-between gap-2 text-xs font-mono"
                      >
                        <div className="min-w-0">
                          <p className="text-[var(--color-error-text)] font-semibold truncate">{b.ip}</p>
                          <p className="text-[10px] text-[var(--color-text-tertiary)] truncate">
                            {b.reason}
                            {b.expiresAt ? ` · до ${new Date(b.expiresAt).toLocaleString()}` : ''}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleUnblockIp(b.ip)}
                          className="astryx-btn-secondary h-8 px-3 text-[11px] shrink-0"
                        >
                          Зняти
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Top Attackers + External Security Scanners Launcher */}
            <div className="space-y-4">
              <div className="astryx-surface p-4 sm:p-5 space-y-3">
                <h4 className="text-sm font-semibold text-[var(--color-text-primary)] flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-[var(--color-warning)]" />
                  <span>Топ джерел атак (429 / Honeypot / Bruteforce)</span>
                </h4>
                {!telemetry.topAbuseIps || telemetry.topAbuseIps.length === 0 ? (
                  <p className="text-xs text-[var(--color-text-tertiary)]">
                    Підозрілих джерел не зафіксовано.
                  </p>
                ) : (
                  <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                    {telemetry.topAbuseIps.map((item) => (
                      <div
                        key={item.ip}
                        className="flex items-center justify-between gap-2 text-xs font-mono py-1.5 border-b border-[var(--color-border)]"
                      >
                        <span className="text-[var(--color-text-primary)] truncate">
                          {item.ip}{' '}
                          <span className="text-[var(--color-warning-text)]">({item.hits})</span>
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleBlockIpWithDuration(item.ip, 24, 'TOP_ABUSE_24H')}
                            className="astryx-btn-secondary h-8 px-2.5 text-[11px] text-[var(--color-error-text)]"
                          >
                            24г
                          </button>
                          <button
                            type="button"
                            onClick={() => handleBlockIpWithDuration(item.ip, 168, 'TOP_ABUSE_7D')}
                            className="astryx-btn-secondary h-8 px-2.5 text-[11px] text-[var(--color-error-text)]"
                          >
                            7д
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* External Security Auditors Quick Links */}
              <div className="astryx-surface p-4 sm:p-5 space-y-3">
                <div className="space-y-0.5">
                  <h4 className="text-sm font-semibold text-[var(--color-text-primary)] flex items-center gap-2">
                    <ExternalLink className="w-4 h-4 text-[var(--color-brand)]" />
                    <span>Зовнішні незалежні сканери безпеки</span>
                  </h4>
                  <p className="text-[11px] text-[var(--color-text-secondary)]">
                    Примітка: якщо у Vercel Firewall активний Bot Challenge, частина автоматичних сканерів отримуватиме 429 Challenge (що є ознакою активного захисту).
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  {[
                    {
                      name: 'SSL Labs (TLS)',
                      url: 'https://www.ssllabs.com/ssltest/analyze.html?d=burnnote-vault.vercel.app',
                    },
                    {
                      name: 'SecurityHeaders',
                      url: 'https://securityheaders.com/?q=https%3A%2F%2Fburnnote-vault.vercel.app&followRedirects=on',
                    },
                    {
                      name: 'Mozilla Observatory',
                      url: 'https://developer.mozilla.org/en-US/observatory/analyze?host=burnnote-vault.vercel.app',
                    },
                    {
                      name: 'Hardenize (SSL+DNS)',
                      url: 'https://www.hardenize.com/report/burnnote-vault.vercel.app',
                    },
                    {
                      name: 'Sucuri SiteCheck',
                      url: 'https://sitecheck.sucuri.net/results/burnnote-vault.vercel.app',
                    },
                    {
                      name: 'RFC 9116 security.txt',
                      url: '/.well-known/security.txt',
                    },
                  ].map((scanner) => (
                    <a
                      key={scanner.name}
                      href={scanner.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="astryx-panel px-3 py-2 flex items-center justify-between gap-2 hover:border-[var(--color-brand)] transition-colors text-[var(--color-text-primary)] font-medium"
                    >
                      <span className="truncate">{scanner.name}</span>
                      <ExternalLink className="w-3 h-3 text-[var(--color-text-tertiary)] shrink-0" />
                    </a>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: LOGS */}
      {activeTab === 'LOGS' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <span className="text-xs text-[var(--color-text-secondary)]">
              Події безпеки в реальному часі (Zero-Knowledge: без вмісту й ID нотаток)
            </span>
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <button
                type="button"
                onClick={handleExportLogsCsv}
                className="astryx-btn-secondary flex-1 sm:flex-initial justify-center h-9 sm:h-8 px-3.5 text-xs"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Експорт .CSV</span>
              </button>
              <button
                type="button"
                onClick={handleExportLogsJson}
                className="astryx-btn-secondary flex-1 sm:flex-initial justify-center h-9 sm:h-8 px-3.5 text-xs"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Експорт .JSON</span>
              </button>
            </div>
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
            {/* Zero-Knowledge SOC Perimeter & Firewall Posture Summary */}
            <div className="astryx-surface p-4 sm:p-5 space-y-4 flex flex-col justify-between">
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-sm font-semibold text-[var(--color-text-primary)] flex items-center gap-2">
                    <Shield className="w-4 h-4 text-[var(--color-success)] shrink-0" />
                    <span>Периметр SOC та політики доступу</span>
                  </h4>
                  <span className="astryx-badge-success px-2.5 py-0.5 rounded-full text-[10px] font-mono font-semibold">
                    Grade {telemetry.securityPosture?.securityGrade || 'A+'} ({telemetry.securityPosture?.securityScore ?? 90}/100)
                  </span>
                </div>

                <div className="space-y-2 text-xs">
                  <div className="flex items-center justify-between py-1.5 border-b border-[var(--color-border)]">
                    <span className="text-[var(--color-text-secondary)]">Admin IP Allowlist</span>
                    <span className="font-mono text-[var(--color-text-primary)]">
                      {telemetry.securityPosture?.ipAllowlistEnabled ? 'ENABLED (Strict)' : 'Dynamic / MFA-gated'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-1.5 border-b border-[var(--color-border)]">
                    <span className="text-[var(--color-text-secondary)]">RFC 6238 TOTP Anti-Replay</span>
                    <span className="font-mono text-[var(--color-text-primary)]">
                      {telemetry.securityPosture?.mfaTotpEnabled ? 'ACTIVE (Single-Use)' : 'Standby'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-1.5 border-b border-[var(--color-border)]">
                    <span className="text-[var(--color-text-secondary)]">Активні IP-блокування</span>
                    <span className="font-mono font-semibold text-[var(--color-error-text)]">
                      {telemetry.blockedIpDetails?.length ?? telemetry.blockedIps?.length ?? 0} IP
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-1.5">
                    <span className="text-[var(--color-text-secondary)]">RFC 9116 Disclosure</span>
                    <a
                      href="/.well-known/security.txt"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-mono text-[var(--color-brand-text)] hover:underline"
                    >
                      /.well-known/security.txt
                    </a>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setActiveTab('THREATS')}
                className="astryx-btn-secondary w-full h-9 px-4 text-xs justify-center"
              >
                <Radar className="w-3.5 h-3.5" />
                <span>Відкрити менеджер IP-фаєрволу та аудит →</span>
              </button>
            </div>

            {/* Admin Audit Log */}
            <div className="astryx-surface p-4 sm:p-5 space-y-3">
              <h4 className="text-sm font-semibold text-[var(--color-text-primary)] flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[var(--color-success)]" />
                <span>Admin Audit Log (admin_audit_logs)</span>
              </h4>
              <div className="space-y-2 max-h-64 overflow-y-auto text-xs font-mono">
                {telemetry.recentAuditLogs && telemetry.recentAuditLogs.length > 0 ? (
                  telemetry.recentAuditLogs.map((entry) => (
                    <div
                      key={entry.id}
                      className="astryx-panel p-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 sm:gap-2"
                    >
                      <div className="min-w-0 break-words">
                        <span className="text-[var(--color-success-text)] font-semibold">
                          {entry.action}
                        </span>
                        {entry.target_id && (
                          <span className="text-[var(--color-text-secondary)] break-all">
                            {' '}
                            → {entry.target_id}
                          </span>
                        )}
                        <div className="text-[10px] text-[var(--color-text-tertiary)] truncate">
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

          {/* 1-Click Local TOTP 2FA (Google Authenticator) Setup Generator */}
          {!telemetry.securityPosture?.mfaTotpEnabled && (
            <div className="astryx-surface p-4 sm:p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <h4 className="text-sm font-semibold text-[var(--color-text-primary)] flex items-center gap-2">
                    <Smartphone className="w-4 h-4 text-[var(--color-brand)]" />
                    <span>Налаштувати 2FA для адмінки (Google Authenticator / TOTP)</span>
                  </h4>
                  <p className="text-xs text-[var(--color-text-secondary)]">
                    Згенеруйте локальний 160-бітний Base32 секрет прямо в браузері, відскануйте QR-код у Google Authenticator та додайте <code className="font-mono">ADMIN_TOTP_SECRET</code> у Vercel.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleGenerateLocalTotpSecret}
                  className="astryx-btn-primary w-full sm:w-auto h-10 sm:h-9 px-4 text-xs shrink-0"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>{generatedTotpSecret ? 'Згенерувати новий секрет' : 'Згенерувати TOTP QR-код'}</span>
                </button>
              </div>

              {generatedTotpSecret && (
                <div className="astryx-panel p-4 flex flex-col sm:flex-row items-center gap-5 no-print-secret">
                  <div className="p-3 bg-white rounded-[12px] border border-[var(--color-border)] shrink-0">
                    <QRCodeSVG
                      value={`otpauth://totp/BurnNote:Admin?secret=${generatedTotpSecret}&issuer=BurnNote&algorithm=SHA1&digits=6&period=30`}
                      size={140}
                      level="M"
                    />
                  </div>
                  <div className="space-y-2.5 flex-1 min-w-0 w-full text-xs">
                    <p className="font-semibold text-[var(--color-text-primary)]">
                      1. Відскануйте QR-код у Google Authenticator / Apple Passwords / 1Password
                    </p>
                    <p className="text-[var(--color-text-secondary)] leading-relaxed">
                      2. Додайте змінну середовища <code className="font-mono font-semibold text-[var(--color-text-primary)]">ADMIN_TOTP_SECRET</code> у Vercel → Settings → Environment Variables та зробіть Redeploy:
                    </p>
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                      <code className="astryx-input flex-1 px-3 py-2 text-xs font-mono break-all select-all">
                        {generatedTotpSecret}
                      </code>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(generatedTotpSecret);
                            setCopiedTotpSecret(true);
                            setTimeout(() => setCopiedTotpSecret(false), 2000);
                            setTimeout(() => {
                              navigator.clipboard?.writeText('').catch(() => {});
                            }, 45_000);
                          } catch {}
                        }}
                        className={`h-9 px-3.5 rounded-full text-xs font-medium inline-flex items-center justify-center gap-1.5 shrink-0 ${
                          copiedTotpSecret ? 'astryx-badge-success' : 'astryx-btn-secondary'
                        }`}
                      >
                        {copiedTotpSecret ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedTotpSecret ? 'Скопійовано!' : 'Копіювати секрет'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
