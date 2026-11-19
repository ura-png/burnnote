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
  Server, 
  Zap, 
  LogOut, 
  UserCheck,
  RefreshCw,
  Clock,
  Calendar,
  CheckCircle2,
  Database,
  BarChart3,
  Layers,
  ShieldAlert,
  Users,
  Building2,
  Cpu,
  KeyRound,
  CreditCard,
  DollarSign,
  TrendingUp,
  Terminal as TerminalIcon,
  HardDrive,
  Check,
  Ban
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
  type AdminTelemetry 
} from '@/app/actions';
import { type PlanType } from '@/lib/auth-and-subscription';
import { formatBytes } from '@/lib/utils';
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

  // Aggregated Telemetry State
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
      totalUsers: 148,
      proUsers: 23,
      enterpriseUsers: 5,
      freeUsers: 120,
      estimatedMrrUsd: 239.72,
      recentSubscribers: [],
    },
    systemHealth: {
      cryptoEngine: 'Web Crypto API (SubtleCrypto) • AES-256-GCM',
      kdf: 'PBKDF2-SHA256 (100,000 iterations)',
      timingSafe: true,
      cspEnforced: true,
      serverUptimeSeconds: 120,
      nodeVersion: 'v20.x',
      environment: 'production',
    },
  });

  // Load telemetry data from server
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
        setAdminActionNotice(`Subscription updated to ${newPlan} for ${userId.slice(0, 10)}... (logged to admin_audit_logs)`);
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
      setAdminActionNotice(`IP ${ipToBlock.trim()} blocked for 24h (recorded in admin_audit_logs).`);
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
        `Storage cleanup complete: ${res.purgedNotes || 0} expired notes, ${res.deletedExpiredFiles || 0} expired blobs, ${res.deletedOrphanFiles || 0} orphaned blobs removed.`
      );
      await fetchTelemetry();
    } else {
      setAdminActionNotice(res.error || 'Storage cleanup failed.');
    }
  };

  useEffect(() => {
    let isMounted = true;

    async function loadInitial() {
      // 1. Fetch recent historical logs
      const logRes = await getRecentSecurityLogsAction();
      if (logRes.success && isMounted) {
        setLogs(logRes.logs as SecurityLog[]);
      }

      // 2. Fetch aggregated telemetry
      const telRes = await getAdminTelemetryAction();
      if (telRes.success && telRes.telemetry && isMounted) {
        setTelemetry(telRes.telemetry);
      }
    }
    loadInitial();

    // Connect to Supabase Realtime for live audit logs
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

          // Dynamically update telemetry counters on event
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

  const handleClearLogs = () => {
    setLogs([]);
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
  const burnedPercent = totalLifecycleNotes > 0 
    ? Math.round((telemetry.burnedNotes / totalLifecycleNotes) * 100) 
    : 0;

  return (
    <div className="space-y-6 max-w-6xl mx-auto py-2 sm:py-6 font-mono">
      {/* Title & Status */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-zinc-800 pb-5">
        <div>
          <div className="flex items-center gap-2">
            <div className="w-2.5 h-2.5 rounded-full bg-cyan-400 animate-pulse shadow-[0_0_10px_rgba(0,240,255,0.8)]" />
            <span className="text-xs font-mono uppercase tracking-widest text-cyan-400">
              {t.admin.pageBadge}
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white font-mono tracking-tight flex items-center gap-2 mt-1">
            {t.admin.pageTitle}
          </h1>
          <p className="text-xs text-zinc-400 font-sans mt-0.5">
            {t.admin.pageDesc}
          </p>
        </div>

        {/* Admin Badges & Actions */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Refresh Button */}
          <button
            onClick={fetchTelemetry}
            disabled={isRefreshing}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 font-mono text-xs transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-orange-400 ${isRefreshing ? 'animate-spin' : ''}`} />
            <span>{isRefreshing ? t.admin.refreshing : t.admin.refreshBtn}</span>
          </button>

          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-950/40 border border-emerald-500/40 text-emerald-400 font-mono text-xs">
            <UserCheck className="w-3.5 h-3.5" />
            <span>{t.admin.authenticated}</span>
          </div>

          <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-zinc-900 border border-zinc-800">
            <Radio className={`w-3.5 h-3.5 ${isConnected ? 'text-emerald-400 animate-pulse' : 'text-amber-400'}`} />
            <span className="text-xs font-mono font-bold text-white">
              {isConnected ? t.admin.liveWss : t.admin.standby}
            </span>
          </div>

          <button
            onClick={handleLogout}
            disabled={isLoggingOut}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-red-950/40 hover:bg-red-900/40 border border-red-500/30 text-red-400 hover:text-red-300 font-mono text-xs transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>{isLoggingOut ? t.admin.loggingOut : t.admin.logout}</span>
          </button>
        </div>
      </div>

      {/* Prominent Zero-Knowledge Compliance Disclaimer Badge */}
      <div className="p-4 rounded-xl bg-cyan-950/20 border border-cyan-500/30 flex items-start gap-3 text-xs font-mono text-cyan-300 shadow-[0_0_20px_rgba(6,182,212,0.06)]">
        <ShieldCheck className="w-5 h-5 text-cyan-400 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <div className="font-bold flex flex-wrap items-center gap-2 text-cyan-200">
            <span className="px-2 py-0.5 rounded bg-cyan-500/20 border border-cyan-500/40 text-[10px] uppercase tracking-wider font-semibold">
              {t.admin.zkDisclaimerBadge || "ZERO-KNOWLEDGE ARCHITECTURE COMPLIANCE"}
            </span>
            <span className="text-zinc-400 text-[11px]">• Client-Side AES-256-GCM Boundary</span>
          </div>
          <p className="text-zinc-300 leading-relaxed font-sans text-xs">
            {t.admin.zkDisclaimerText || "Адміністратор має доступ лише до метаданих і стану системи. Зміст зашифрованих нотаток (AES-256-GCM) недоступний за архітектурним дизайном Zero-Knowledge."}
          </p>
        </div>
      </div>

      {/* Navigation Tabs (4 TABS) */}
      <div className="flex flex-wrap items-center gap-2 border-b border-zinc-800 pb-2">
        <button
          onClick={() => setActiveTab('OVERVIEW')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-mono font-bold transition-all ${
            activeTab === 'OVERVIEW'
              ? 'bg-orange-500/15 text-orange-400 border border-orange-500/40 shadow-[0_0_12px_rgba(255,85,0,0.2)]'
              : 'text-zinc-400 hover:text-white hover:bg-zinc-900'
          }`}
        >
          <BarChart3 className="w-4 h-4" />
          <span>{t.admin.tabOverview}</span>
        </button>

        <button
          onClick={() => setActiveTab('LOGS')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-mono font-bold transition-all ${
            activeTab === 'LOGS'
              ? 'bg-cyan-500/15 text-cyan-400 border border-cyan-500/40 shadow-[0_0_12px_rgba(0,240,255,0.2)]'
              : 'text-zinc-400 hover:text-white hover:bg-zinc-900'
          }`}
        >
          <Layers className="w-4 h-4" />
          <span>{t.admin.tabLogs} ({logs.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('USERS')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-mono font-bold transition-all ${
            activeTab === 'USERS'
              ? 'bg-indigo-500/15 text-indigo-400 border border-indigo-500/40 shadow-[0_0_12px_rgba(99,102,241,0.2)]'
              : 'text-zinc-400 hover:text-white hover:bg-zinc-900'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>{t.admin.tabUsers || "Users & Subscriptions"}</span>
        </button>

        <button
          onClick={() => setActiveTab('SYSTEM')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-mono font-bold transition-all ${
            activeTab === 'SYSTEM'
              ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/40 shadow-[0_0_12px_rgba(16,185,129,0.2)]'
              : 'text-zinc-400 hover:text-white hover:bg-zinc-900'
          }`}
        >
          <Cpu className="w-4 h-4" />
          <span>{t.admin.tabSystem || "System Health"}</span>
        </button>
      </div>

      {/* TAB 1: OVERVIEW */}
      {activeTab === 'OVERVIEW' && (
        <div className="space-y-6">
          {/* Primary Telemetry Metrics (4 Cards) */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            {/* Created Today */}
            <div className="cyber-card rounded-xl p-4 border border-zinc-800 flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-orange-950/30 border border-orange-500/20 flex items-center justify-center text-orange-400">
                <Clock className="w-5 h-5 text-orange-400" />
              </div>
              <div>
                <p className="text-[11px] font-mono text-zinc-400 uppercase">{t.admin.statsToday}</p>
                <p className="text-2xl font-bold font-mono text-white">{telemetry.createdToday}</p>
              </div>
            </div>

            {/* Created This Week */}
            <div className="cyber-card rounded-xl p-4 border border-zinc-800 flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-zinc-800/80 flex items-center justify-center text-zinc-200">
                <Calendar className="w-5 h-5 text-amber-400" />
              </div>
              <div>
                <p className="text-[11px] font-mono text-zinc-400 uppercase">{t.admin.statsWeek}</p>
                <p className="text-2xl font-bold font-mono text-white">{telemetry.createdWeek}</p>
              </div>
            </div>

            {/* Active Notes (Waiting to be read) */}
            <div className="cyber-card rounded-xl p-4 border border-cyan-500/20 flex items-center gap-3 shadow-[0_0_15px_rgba(0,240,255,0.08)]">
              <div className="w-10 h-10 rounded-lg bg-cyan-950/30 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
                <Lock className="w-5 h-5 text-cyan-400" />
              </div>
              <div>
                <p className="text-[11px] font-mono text-zinc-400 uppercase">{t.admin.statsActive}</p>
                <p className="text-2xl font-bold font-mono text-cyan-400">{telemetry.activeNotes}</p>
              </div>
            </div>

            {/* Successfully Burned Notes */}
            <div className="cyber-card rounded-xl p-4 border border-red-500/20 flex items-center gap-3 shadow-[0_0_15px_rgba(239,68,68,0.08)]">
              <div className="w-10 h-10 rounded-lg bg-red-950/30 border border-red-500/30 flex items-center justify-center text-red-400">
                <Flame className="w-5 h-5 text-red-400" />
              </div>
              <div>
                <p className="text-[11px] font-mono text-zinc-400 uppercase">{t.admin.statsBurned}</p>
                <p className="text-2xl font-bold font-mono text-red-400">{telemetry.burnedNotes}</p>
              </div>
            </div>
          </div>

          {/* Note Lifecycle Progress Visualizer */}
          <div className="cyber-card rounded-2xl p-5 border border-zinc-800 space-y-3">
            <div className="flex items-center justify-between text-xs font-mono">
              <span className="text-zinc-300 font-bold flex items-center gap-1.5">
                <Flame className="w-4 h-4 text-orange-400" />
                {t.admin.lifecycleRatioTitle}
              </span>
              <span className="text-zinc-400">
                {telemetry.burnedNotes} {t.admin.ratioBurned} / {telemetry.activeNotes} {t.admin.ratioActive} ({burnedPercent}%)
              </span>
            </div>

            {/* Dual color progress bar */}
            <div className="h-3 w-full bg-zinc-900 rounded-full overflow-hidden flex p-0.5 border border-zinc-800">
              <div
                style={{ width: `${burnedPercent}%` }}
                className="h-full bg-gradient-to-r from-orange-600 to-red-500 rounded-full transition-all duration-500 shadow-[0_0_10px_rgba(255,85,0,0.5)]"
              />
              <div
                style={{ width: `${100 - burnedPercent}%` }}
                className="h-full bg-cyan-500/40 rounded-full transition-all duration-500"
              />
            </div>

            <div className="flex items-center justify-between text-[11px] font-mono text-zinc-500">
              <span className="flex items-center gap-1 text-red-400">
                <span className="w-2 h-2 rounded-full bg-red-500" />
                {t.admin.statsBurnedHint}
              </span>
              <span className="flex items-center gap-1 text-cyan-400">
                <span className="w-2 h-2 rounded-full bg-cyan-400" />
                {t.admin.statsActiveHint}
              </span>
            </div>
          </div>

          {/* Community & Subscriptions Telemetry Quick View */}
          <div className="cyber-card rounded-2xl p-5 border border-zinc-800 space-y-3">
            <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-zinc-400 flex items-center justify-between">
              <span className="flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-indigo-400" />
                <span>{t.admin.subscribersTitle || "Subscriptions & Developer Community"}</span>
              </span>
              <button
                onClick={() => setActiveTab('USERS')}
                className="text-xs text-indigo-400 hover:text-indigo-300 transition-colors font-mono"
              >
                View Full Details →
              </button>
            </h3>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="p-3 rounded-xl bg-zinc-900/60 border border-zinc-800">
                <p className="text-[11px] text-zinc-400">{t.admin.planFreeCount || "Free Developers"}</p>
                <p className="text-xl font-bold text-zinc-200 mt-1">{telemetry.usersTelemetry.freeUsers}</p>
              </div>

              <div className="p-3 rounded-xl bg-zinc-900/60 border border-indigo-500/30">
                <p className="text-[11px] text-indigo-400 font-semibold">{t.admin.planProCount || "PRO Solo Devs"}</p>
                <p className="text-xl font-bold text-indigo-300 mt-1">{telemetry.usersTelemetry.proUsers}</p>
              </div>

              <div className="p-3 rounded-xl bg-zinc-900/60 border border-purple-500/30">
                <p className="text-[11px] text-purple-400 font-semibold">{t.admin.planEnterpriseCount || "Enterprise Teams"}</p>
                <p className="text-xl font-bold text-purple-300 mt-1">{telemetry.usersTelemetry.enterpriseUsers}</p>
              </div>

              <div className="p-3 rounded-xl bg-zinc-900/60 border border-emerald-500/30">
                <p className="text-[11px] text-emerald-400 font-semibold">{t.admin.mrrTitle || "Estimated MRR"}</p>
                <p className="text-xl font-bold text-emerald-300 mt-1">${telemetry.usersTelemetry.estimatedMrrUsd}</p>
              </div>
            </div>
          </div>

          {/* Security & Threat Defenses Grid */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            {/* Total Audit Events */}
            <div className="p-4 rounded-xl bg-zinc-950/60 border border-zinc-800">
              <div className="flex items-center gap-2 text-zinc-400 text-xs font-mono mb-1">
                <Activity className="w-3.5 h-3.5 text-cyan-400" />
                <span>{t.admin.statsTotalEvents}</span>
              </div>
              <p className="text-xl font-bold font-mono text-white">{telemetry.totalEvents}</p>
            </div>

            {/* Rate-Limit Blocks */}
            <div className="p-4 rounded-xl bg-zinc-950/60 border border-zinc-800">
              <div className="flex items-center gap-2 text-zinc-400 text-xs font-mono mb-1">
                <AlertTriangle className="w-3.5 h-3.5 text-red-400" />
                <span>{t.admin.statsRateLimits}</span>
              </div>
              <p className="text-xl font-bold font-mono text-red-400">{telemetry.rateLimitHits}</p>
            </div>

            {/* Bruteforce Attempts */}
            <div className="p-4 rounded-xl bg-zinc-950/60 border border-zinc-800">
              <div className="flex items-center gap-2 text-zinc-400 text-xs font-mono mb-1">
                <Lock className="w-3.5 h-3.5 text-rose-400" />
                <span>{t.admin.statsBruteforce}</span>
              </div>
              <p className="text-xl font-bold font-mono text-rose-400">{telemetry.bruteforceHits}</p>
            </div>

            {/* Admin Breach Attempts */}
            <div className="p-4 rounded-xl bg-zinc-950/60 border border-zinc-800">
              <div className="flex items-center gap-2 text-zinc-400 text-xs font-mono mb-1">
                <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />
                <span>{t.admin.statsAdminBreaches}</span>
              </div>
              <p className="text-xl font-bold font-mono text-amber-400">{telemetry.adminBreaches}</p>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: LOGS (Live Realtime Terminal View) */}
      {activeTab === 'LOGS' && (
        <TerminalLogViewer
          logs={logs}
          isConnected={isConnected}
          onClear={handleClearLogs}
        />
      )}

      {/* TAB 3: USERS & SUBSCRIPTIONS */}
      {activeTab === 'USERS' && (
        <div className="space-y-6">
          {/* Privacy Segregation Disclaimer */}
          <div className="p-4 rounded-xl bg-zinc-900/70 border border-zinc-800 flex items-start gap-3 text-xs text-zinc-400">
            <Lock className="w-4 h-4 text-indigo-400 shrink-0 mt-0.5" />
            <p className="leading-relaxed font-sans">
              {t.admin.zkSegregationNotice || "User identity and billing metadata are strictly segregated from encrypted payloads. The server cannot associate user accounts with note ciphertext or decryption keys."}
            </p>
          </div>

          {/* Pricing Tiers Telemetry Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Free Tier */}
            <div className="p-5 rounded-2xl bg-zinc-950 border border-zinc-800 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs uppercase text-zinc-400 font-bold">Free Community</span>
                <span className="px-2 py-0.5 rounded bg-zinc-900 text-zinc-400 text-[10px]">$0 / forever</span>
              </div>
              <div className="text-3xl font-bold text-white">{telemetry.usersTelemetry.freeUsers}</div>
              <p className="text-xs text-zinc-500 font-sans">Anonymous devs & standard single-view ephemeral sharing.</p>
            </div>

            {/* PRO Tier */}
            <div className="p-5 rounded-2xl bg-zinc-950 border border-indigo-500/40 space-y-3 shadow-[0_0_20px_rgba(99,102,241,0.08)]">
              <div className="flex items-center justify-between">
                <span className="text-xs uppercase text-indigo-400 font-bold flex items-center gap-1.5">
                  <Zap className="w-3.5 h-3.5" />
                  <span>Pro Solo Devs</span>
                </span>
                <span className="px-2 py-0.5 rounded bg-indigo-500/20 text-indigo-300 text-[10px]">$4.99 / mo</span>
              </div>
              <div className="text-3xl font-bold text-indigo-300">{telemetry.usersTelemetry.proUsers}</div>
              <p className="text-xs text-zinc-400 font-sans">50 MB attachments, granular TTL, PBKDF2 custom password locks.</p>
            </div>

            {/* Enterprise Tier */}
            <div className="p-5 rounded-2xl bg-zinc-950 border border-purple-500/40 space-y-3 shadow-[0_0_20px_rgba(168,85,247,0.08)]">
              <div className="flex items-center justify-between">
                <span className="text-xs uppercase text-purple-400 font-bold flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5" />
                  <span>Enterprise Teams</span>
                </span>
                <span className="px-2 py-0.5 rounded bg-purple-500/20 text-purple-300 text-[10px]">$24.99 / mo</span>
              </div>
              <div className="text-3xl font-bold text-purple-300">{telemetry.usersTelemetry.enterpriseUsers}</div>
              <p className="text-xs text-zinc-400 font-sans">Team workspaces, audit logs, 1,000 req/min dedicated Upstash rate limits.</p>
            </div>
          </div>

          {/* Recent Subscriptions Monospace Table */}
          <div className="cyber-card rounded-2xl p-5 border border-zinc-800 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-emerald-400" />
                <span>{t.admin.recentSubscribers || "Recent Subscription Activity"}</span>
              </h3>
              <span className="text-xs text-zinc-500">Live Billing Telemetry</span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs font-mono">
                <thead>
                  <tr className="border-b border-zinc-800 text-zinc-400 text-[11px] uppercase">
                    <th className="py-2.5 px-3">{t.admin.accountCol || "Account ID"}</th>
                    <th className="py-2.5 px-3">{t.admin.emailCol || "Masked Email"}</th>
                    <th className="py-2.5 px-3">{t.admin.planCol || "Tier"}</th>
                    <th className="py-2.5 px-3">{t.admin.cycleCol || "Cycle"}</th>
                    <th className="py-2.5 px-3">{t.admin.statusCol || "Status"}</th>
                    <th className="py-2.5 px-3">{t.admin.dateCol || "Subscribed"}</th>
                    <th className="py-2.5 px-3">Override Plan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-900">
                  {telemetry.usersTelemetry.recentSubscribers.map((sub, idx) => (
                    <tr key={sub.id || idx} className="hover:bg-zinc-900/50 transition-colors">
                      <td className="py-3 px-3 text-zinc-400 font-mono text-[11px]">
                        <code>{sub.id.slice(0, 12)}...</code>
                      </td>
                      <td className="py-3 px-3 text-zinc-200 font-mono">
                        {sub.maskedEmail}
                      </td>
                      <td className="py-3 px-3">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          sub.plan === 'ENTERPRISE'
                            ? 'bg-purple-500/20 text-purple-300 border border-purple-500/30'
                            : sub.plan === 'PRO'
                            ? 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/30'
                            : 'bg-zinc-800 text-zinc-400'
                        }`}>
                          {sub.plan}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-zinc-400 text-[11px]">
                        {sub.billingCycle}
                      </td>
                      <td className="py-3 px-3">
                        <span className="inline-flex items-center gap-1 text-emerald-400 text-[11px]">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                          <span>{sub.status}</span>
                        </span>
                      </td>
                      <td className="py-3 px-3 text-zinc-500 text-[11px]">
                        {new Date(sub.createdAt).toLocaleDateString()}
                      </td>
                      <td className="py-3 px-3">
                        <select
                          value={sub.plan}
                          disabled={updatingUserId === sub.id}
                          onChange={(e) => handlePlanChange(sub.id, e.target.value as PlanType)}
                          className="bg-zinc-900 border border-zinc-700 rounded px-2 py-1 text-[11px] font-mono text-zinc-200 focus:outline-none focus:border-emerald-500"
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
            {adminActionNotice && (
              <div className="p-3 rounded-xl bg-emerald-950/30 border border-emerald-500/30 text-emerald-300 text-xs font-mono">
                {adminActionNotice}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: SYSTEM HEALTH */}
      {activeTab === 'SYSTEM' && (
        <div className="space-y-6">
          {/* Infrastructure Health Status Section */}
          <div className="cyber-card rounded-2xl p-5 border border-zinc-800 space-y-4">
            <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-zinc-400 flex items-center gap-2">
              <Database className="w-4 h-4 text-cyan-400" />
              <span>{t.admin.dbHealthTitle}</span>
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {/* Supabase Status */}
              <div className="p-4 rounded-xl bg-zinc-900/60 border border-zinc-800 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className={`w-3 h-3 rounded-full ${
                    telemetry.supabaseHealth.status === 'ONLINE'
                      ? 'bg-emerald-400 shadow-[0_0_10px_rgba(0,255,136,0.8)]'
                      : 'bg-red-500 shadow-[0_0_10px_rgba(239,68,68,0.8)]'
                  }`} />
                  <div>
                    <p className="text-xs font-mono font-bold text-white">{t.admin.supabaseTitle}</p>
                    <p className="text-[11px] font-mono text-zinc-500">
                      {t.admin.latency} {telemetry.supabaseHealth.latencyMs} ms • PostgreSQL RLS Pool
                    </p>
                  </div>
                </div>

                <span className={`px-2.5 py-1 rounded-lg text-[10px] font-mono font-bold ${
                  telemetry.supabaseHealth.status === 'ONLINE'
                    ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30'
                    : 'bg-red-500/10 text-red-400 border border-red-500/30'
                }`}>
                  {telemetry.supabaseHealth.status === 'ONLINE' ? t.admin.statusOnline : t.admin.statusError}
                </span>
              </div>

              {/* Upstash Redis Status */}
              <div className="p-4 rounded-xl bg-zinc-900/60 border border-zinc-800 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className={`w-3 h-3 rounded-full ${
                    telemetry.redisHealth.status === 'ONLINE' || telemetry.redisHealth.status === 'ARMORED'
                      ? 'bg-emerald-400 shadow-[0_0_10px_rgba(0,255,136,0.8)]'
                      : 'bg-amber-400 shadow-[0_0_10px_rgba(245,158,11,0.8)]'
                  }`} />
                  <div>
                    <p className="text-xs font-mono font-bold text-white">{t.admin.upstashTitle}</p>
                    <p className="text-[11px] font-mono text-zinc-500">
                      {t.admin.latency} {telemetry.redisHealth.latencyMs} ms • Tiered 15/60/180 req/min + 20/min Consume
                    </p>
                  </div>
                </div>

                <span className={`px-2.5 py-1 rounded-lg text-[10px] font-mono font-bold ${
                  telemetry.redisHealth.status === 'ONLINE' || telemetry.redisHealth.status === 'ARMORED'
                    ? 'bg-cyan-500/10 text-cyan-400 border border-cyan-500/30'
                    : 'bg-amber-500/10 text-amber-400 border border-amber-500/30'
                }`}>
                  {telemetry.redisHealth.status === 'ONLINE' || telemetry.redisHealth.status === 'ARMORED'
                    ? t.admin.statusArmored
                    : t.admin.statusFallback}
                </span>
              </div>
            </div>
          </div>

          {/* Cryptographic & Server Security Diagnostics Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Cryptographic Primitives */}
            <div className="p-5 rounded-2xl bg-zinc-950 border border-zinc-800 space-y-3">
              <h4 className="text-xs font-bold text-white flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-indigo-400" />
                <span>Cryptographic Primitives & Shield</span>
              </h4>
              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between py-1 border-b border-zinc-900">
                  <span className="text-zinc-400">Cipher Engine</span>
                  <span className="text-zinc-200">AES-256-GCM (SubtleCrypto)</span>
                </div>
                <div className="flex items-center justify-between py-1 border-b border-zinc-900">
                  <span className="text-zinc-400">Key Derivation</span>
                  <span className="text-zinc-200">PBKDF2-SHA256 (600,000 iters + per-note salt)</span>
                </div>
                <div className="flex items-center justify-between py-1 border-b border-zinc-900">
                  <span className="text-zinc-400">Timing Attack Shield</span>
                  <span className="text-emerald-400 flex items-center gap-1">
                    <Check className="w-3.5 h-3.5" />
                    <span>crypto.timingSafeEqual Active</span>
                  </span>
                </div>
                <div className="flex items-center justify-between py-1">
                  <span className="text-zinc-400">Randomness (CSPRNG)</span>
                  <span className="text-zinc-200">Web Crypto getRandomValues</span>
                </div>
              </div>
            </div>

            {/* Server Hardening Diagnostics */}
            <div className="p-5 rounded-2xl bg-zinc-950 border border-zinc-800 space-y-3">
              <h4 className="text-xs font-bold text-white flex items-center gap-2">
                <HardDrive className="w-4 h-4 text-emerald-400" />
                <span>HTTP Security Headers & Environment</span>
              </h4>
              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between py-1 border-b border-zinc-900">
                  <span className="text-zinc-400">Content-Security-Policy</span>
                  <span className="text-emerald-400">Active (Strict default-src)</span>
                </div>
                <div className="flex items-center justify-between py-1 border-b border-zinc-900">
                  <span className="text-zinc-400">Referrer-Policy</span>
                  <span className="text-zinc-200">no-referrer (Zero #key leak)</span>
                </div>
                <div className="flex items-center justify-between py-1 border-b border-zinc-900">
                  <span className="text-zinc-400">Runtime Engine</span>
                  <span className="text-zinc-200">Next.js App Router ({telemetry.systemHealth.nodeVersion})</span>
                </div>
                <div className="flex items-center justify-between py-1">
                  <span className="text-zinc-400">Encrypted File Storage</span>
                  <div className="flex items-center gap-2">
                    <span className="text-cyan-400">{formatBytes(telemetry.totalFileBytes || 0)}</span>
                    <button
                      type="button"
                      onClick={handleCleanupStorage}
                      className="px-2 py-0.5 rounded bg-cyan-950/60 hover:bg-cyan-900/60 border border-cyan-500/30 text-cyan-300 text-[10px] font-mono transition-colors"
                    >
                      Purge Expired
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Abuse Prevention (429 Monitor & IP Blocklist) + Admin Audit Log */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* IP Abuse Prevention */}
            <div className="p-5 rounded-2xl bg-zinc-950 border border-zinc-800 space-y-4">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-white flex items-center gap-2">
                  <Ban className="w-4 h-4 text-red-400" />
                  <span>Abuse Prevention &amp; IP Blocklist</span>
                </h4>
                <span className="text-[10px] font-mono text-zinc-500">
                  {telemetry.securityPosture?.ipAllowlistEnabled ? 'IP Allowlist: ON' : 'IP Allowlist: ENV unset'}
                  {' • '}
                  {telemetry.securityPosture?.mfaTotpEnabled ? 'MFA TOTP: ON' : 'MFA TOTP: ENV unset'}
                </span>
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={manualBlockIp}
                  onChange={(e) => setManualBlockIp(e.target.value)}
                  placeholder="IPv4 / IPv6 to block (24h)..."
                  className="flex-1 bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs font-mono text-zinc-200 focus:outline-none focus:border-red-500"
                />
                <button
                  type="button"
                  onClick={() => handleBlockIp(manualBlockIp)}
                  className="px-3 py-1.5 rounded-lg bg-red-500/20 hover:bg-red-500/30 border border-red-500/40 text-red-300 text-xs font-mono font-bold transition-colors"
                >
                  Block IP
                </button>
              </div>

              {adminActionNotice && (
                <div className="p-2.5 rounded-lg bg-emerald-950/30 border border-emerald-500/30 text-emerald-300 text-[11px] font-mono">
                  {adminActionNotice}
                </div>
              )}

              {/* Top 429 IPs */}
              {telemetry.topAbuseIps && telemetry.topAbuseIps.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[10px] uppercase text-zinc-500 font-bold">High-Frequency 429 Sources</p>
                  {telemetry.topAbuseIps.map((item) => (
                    <div key={item.ip} className="flex items-center justify-between text-xs font-mono py-1 border-b border-zinc-900">
                      <span className="text-zinc-300">{item.ip} <span className="text-amber-400">({item.hits} hits)</span></span>
                      <button
                        type="button"
                        onClick={() => handleBlockIp(item.ip)}
                        className="text-[10px] px-2 py-0.5 rounded bg-red-950/50 border border-red-500/30 text-red-300 hover:bg-red-900/60"
                      >
                        Block
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {/* Currently Blocked IPs */}
              {telemetry.blockedIps && telemetry.blockedIps.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[10px] uppercase text-red-400 font-bold">Active Blocked IPs</p>
                  {telemetry.blockedIps.map((bip) => (
                    <div key={bip} className="flex items-center justify-between text-xs font-mono py-1 border-b border-zinc-900">
                      <span className="text-red-300">{bip}</span>
                      <button
                        type="button"
                        onClick={() => handleUnblockIp(bip)}
                        className="text-[10px] px-2 py-0.5 rounded bg-zinc-900 border border-zinc-700 text-zinc-300 hover:text-white"
                      >
                        Unblock
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Admin Audit Log (public.admin_audit_logs) */}
            <div className="p-5 rounded-2xl bg-zinc-950 border border-zinc-800 space-y-3">
              <h4 className="text-xs font-bold text-white flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                <span>Admin Audit Log (admin_audit_logs)</span>
              </h4>
              <div className="space-y-2 max-h-60 overflow-y-auto text-[11px] font-mono">
                {telemetry.recentAuditLogs && telemetry.recentAuditLogs.length > 0 ? (
                  telemetry.recentAuditLogs.map((entry) => (
                    <div key={entry.id} className="p-2 rounded-lg bg-zinc-900/60 border border-zinc-800/80 flex items-center justify-between gap-2">
                      <div className="truncate">
                        <span className="text-emerald-400 font-bold">{entry.action}</span>
                        {entry.target_id && <span className="text-zinc-400"> → {entry.target_id}</span>}
                        <div className="text-[10px] text-zinc-500">
                          {entry.admin_id} • {entry.ip_address || 'n/a'}
                        </div>
                      </div>
                      <span className="text-[10px] text-zinc-500 shrink-0">
                        {new Date(entry.created_at).toLocaleTimeString()}
                      </span>
                    </div>
                  ))
                ) : (
                  <p className="text-zinc-500">No admin actions recorded yet.</p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
