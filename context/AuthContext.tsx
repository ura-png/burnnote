'use client';

import React, { createContext, useContext, useState, useEffect, useCallback, ReactNode } from 'react';
import {
  UserSession,
  PlanType,
  PlanLimits,
  isPlanActive,
  getEffectiveLimits,
} from '@/lib/auth-and-subscription';
import { claimDailyCreditsAction } from '@/app/actions';

export interface LoginResult {
  success: boolean;
  error?: string;
  emailNotConfirmed?: boolean;
}

export interface RegisterResult {
  success: boolean;
  needsEmailVerification?: boolean;
  message?: string;
  error?: string;
}

interface AuthContextType {
  user: UserSession | null;
  isLoading: boolean;
  isEmailConfirmed: boolean;
  isPro: boolean;
  isEnterprise: boolean;
  planLimits: PlanLimits;
  login: (email: string, pass: string) => Promise<LoginResult>;
  register: (email: string, pass: string, website?: string) => Promise<RegisterResult>;
  loginWithOAuth: (provider: 'google' | 'apple', nextPath?: string) => Promise<{ success: boolean; error?: string }>;
  resendVerification: (email: string) => Promise<{ success: boolean; message?: string; error?: string }>;
  resetPassword: (email: string) => Promise<{ success: boolean; message?: string; error?: string }>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  claimDailyCredits: () => Promise<{ success: boolean; message?: string }>;
  // Modals state
  isAuthModalOpen: boolean;
  authModalMode: 'login' | 'register' | 'reset';
  authModalNotice: string | null;
  openAuthModal: (mode?: 'login' | 'register' | 'reset', notice?: string | null) => void;
  closeAuthModal: () => void;
  isAccountModalOpen: boolean;
  openAccountModal: () => void;
  closeAccountModal: () => void;
  isCheckoutModalOpen: boolean;
  selectedPlanForCheckout: PlanType;
  openCheckoutModal: (plan?: PlanType) => void;
  closeCheckoutModal: () => void;
  isProGateModalOpen: boolean;
  proGateReason: string;
  openProGateModal: (reason?: string) => void;
  closeProGateModal: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserSession | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  // Modals
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<'login' | 'register' | 'reset'>('login');
  const [authModalNotice, setAuthModalNotice] = useState<string | null>(null);
  const [isAccountModalOpen, setIsAccountModalOpen] = useState(false);
  const [isCheckoutModalOpen, setIsCheckoutModalOpen] = useState(false);
  const [selectedPlanForCheckout, setSelectedPlanForCheckout] = useState<PlanType>('PRO');
  const [isProGateModalOpen, setIsProGateModalOpen] = useState(false);
  const [proGateReason, setProGateReason] = useState<string>('');

  const lastRefreshAtRef = React.useRef<number>(0);

  const refreshUser = useCallback(async (force: boolean = false) => {
    const now = Date.now();
    if (!force && now - lastRefreshAtRef.current < 1500) {
      return;
    }
    lastRefreshAtRef.current = now;
    try {
      const res = await fetch('/api/auth/session', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        setUser(data?.user || null);
      } else {
        setUser(null);
      }
    } catch {
      setUser(null);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    // Safety net: if Supabase OAuth / email link falls back to Site URL or any non-callback route with `?code=...`,
    // forward it immediately to `/auth/callback?code=...` BEFORE loading `supabaseBrowser` so the browser client
    // never races or consumes the single-use PKCE `code_verifier` cookie.
    if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/auth/callback')) {
      const params = new URLSearchParams(window.location.search);
      const code = params.get('code');
      if (code) {
        let savedNext = '';
        try {
          savedNext = sessionStorage.getItem('burnnote_oauth_next') || '';
          sessionStorage.removeItem('burnnote_oauth_next');
        } catch {}
        if (
          savedNext &&
          savedNext.startsWith('/') &&
          !savedNext.startsWith('//') &&
          !savedNext.includes('\\') &&
          !savedNext.toLowerCase().startsWith('/auth/') &&
          !params.get('next')
        ) {
          params.set('next', savedNext);
        }
        window.location.replace(`/auth/callback?${params.toString()}`);
        return;
      }
    }

    // Fast-path: anonymous visitors without any Supabase auth cookie do not need a server session round-trip
    const hasPotentialAuthCookie =
      typeof document !== 'undefined' &&
      /(?:^|;\s*)(sb-|[^;=]*auth-token)/.test(document.cookie);

    if (!hasPotentialAuthCookie) {
      setIsLoading(false);
      return;
    }

    refreshUser(true);

    let unsubscribe: (() => void) | null = null;
    let active = true;

    import('@/lib/supabase-client')
      .then(({ supabaseBrowser, isSupabaseClientConfigured }) => {
        if (!active || !isSupabaseClientConfigured()) return;
        const {
          data: { subscription },
        } = supabaseBrowser.auth.onAuthStateChange((event) => {
          if (event === 'INITIAL_SESSION') return;
          refreshUser(true);
        });
        unsubscribe = () => subscription.unsubscribe();
      })
      .catch(() => {});

    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [refreshUser]);

  const login = async (email: string, password: string): Promise<LoginResult> => {
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success && data.user) {
        setUser(data.user);
        setIsAuthModalOpen(false);
        setAuthModalNotice(null);
        return { success: true };
      }
      return {
        success: false,
        emailNotConfirmed: Boolean(data.emailNotConfirmed),
        error: data.error || 'Невірний email або пароль.',
      };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Помилка мережі.' };
    }
  };

  const register = async (
    email: string,
    password: string,
    website?: string
  ): Promise<RegisterResult> => {
    try {
      const res = await fetch('/api/auth/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          password,
          ...(website ? { website } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        if (!data.needsEmailVerification) {
          await refreshUser(true);
          setIsAuthModalOpen(false);
          setAuthModalNotice(null);
        }
        return {
          success: true,
          needsEmailVerification: Boolean(data.needsEmailVerification ?? false),
          message: data.message,
        };
      }
      return {
        success: false,
        error: data.error || 'Не вдалося зареєструвати акаунт.',
      };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Помилка мережі.' };
    }
  };

  const loginWithOAuth = async (
    provider: 'google' | 'apple',
    nextPath: string = '/'
  ): Promise<{ success: boolean; error?: string }> => {
    try {
      // Pre-flight check so users never get redirected to a raw Supabase 400 JSON page
      try {
        const provRes = await fetch('/api/auth/providers', { cache: 'no-store' });
        if (provRes.ok) {
          const provData = await provRes.json();
          if (provider === 'google' && provData.google === false) {
            return {
              success: false,
              error:
                'Google OAuth ще не увімкнено у Supabase Dashboard (Authentication → Providers → Google). Поки що можна увійти через Email.',
            };
          }
          if (provider === 'apple' && provData.apple === false) {
            return {
              success: false,
              error: 'Apple OAuth ще не увімкнено у Supabase Dashboard.',
            };
          }
        }
      } catch {}

      const { supabaseBrowser, isSupabaseClientConfigured } = await import('@/lib/supabase-client');
      if (!isSupabaseClientConfigured()) {
        return { success: false, error: 'Supabase Auth не налаштовано.' };
      }
      const rawOrigin = typeof window !== 'undefined' ? window.location.origin : '';
      const configuredProdOrigin = (process.env.NEXT_PUBLIC_APP_URL || '').trim().replace(/\/+$/, '');
      const isBrowserLocal =
        typeof window !== 'undefined' &&
        (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');
      const origin =
        rawOrigin && (!isBrowserLocal || process.env.NODE_ENV !== 'production')
          ? rawOrigin
          : configuredProdOrigin || 'https://burnnote-vault.vercel.app';
      const normalizedNext =
        nextPath &&
        nextPath.startsWith('/') &&
        !nextPath.startsWith('//') &&
        !nextPath.startsWith('/auth/')
          ? nextPath
          : '/';
      try {
        if (normalizedNext !== '/') {
          sessionStorage.setItem('burnnote_oauth_next', normalizedNext);
        } else {
          sessionStorage.removeItem('burnnote_oauth_next');
        }
      } catch {}
      // Always pass a clean callback URL without query parameters so it matches exact Supabase Redirect URL rules
      const callbackUrl = `${origin}/auth/callback`;
      const { error } = await supabaseBrowser.auth.signInWithOAuth({
        provider,
        options: {
          redirectTo: callbackUrl,
          queryParams: provider === 'google' ? { prompt: 'select_account' } : undefined,
        },
      });
      if (error) {
        return { success: false, error: error.message };
      }
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'OAuth помилка.' };
    }
  };

  const resendVerification = async (email: string) => {
    try {
      const res = await fetch('/api/auth/resend-verification', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        return { success: true, message: data.message };
      }
      return { success: false, error: data.error || 'Не вдалося надіслати лист.' };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Помилка мережі.' };
    }
  };

  const resetPassword = async (email: string) => {
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        return { success: true, message: data.message };
      }
      return { success: false, error: data.error || 'Не вдалося надіслати запит.' };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Помилка мережі.' };
    }
  };

  const logout = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
      const { supabaseBrowser, isSupabaseClientConfigured } = await import('@/lib/supabase-client');
      if (isSupabaseClientConfigured()) {
        await supabaseBrowser.auth.signOut();
      }
    } catch {}
    // Wipe any ephemeral note keys / OAuth state from browser sessionStorage on sign-out
    try {
      const keysToRemove: string[] = [];
      for (let i = 0; i < sessionStorage.length; i++) {
        const k = sessionStorage.key(i);
        if (
          k &&
          (k.startsWith('burnnote_key_') ||
            k === 'burnnote_created_payload' ||
            k === 'burnnote_oauth_next')
        ) {
          keysToRemove.push(k);
        }
      }
      keysToRemove.forEach((k) => sessionStorage.removeItem(k));
    } catch {}
    setUser(null);
    setIsAccountModalOpen(false);
  };

  const claimDailyCredits = async () => {
    try {
      const res = await claimDailyCreditsAction();
      if (res.success && res.credits !== undefined && user) {
        setUser({ ...user, credits: res.credits });
      }
      return res;
    } catch (err: any) {
      return { success: false, message: err.message };
    }
  };

  const openAuthModal = (
    mode: 'login' | 'register' | 'reset' = 'login',
    notice: string | null = null
  ) => {
    setAuthModalMode(mode);
    setAuthModalNotice(notice);
    setIsAuthModalOpen(true);
  };

  const closeAuthModal = () => {
    setIsAuthModalOpen(false);
    setAuthModalNotice(null);
  };

  const openAccountModal = () => setIsAccountModalOpen(true);
  const closeAccountModal = () => setIsAccountModalOpen(false);

  const openCheckoutModal = (plan: PlanType = 'PRO') => {
    setSelectedPlanForCheckout(plan);
    setIsProGateModalOpen(false);

    // Require verified authenticated account before Pro/Enterprise Checkout
    if (!user) {
      openAuthModal(
        'login',
        'Увійдіть або зареєструйтеся перед оформленням Pro/Enterprise, щоб підписка надійно збереглася за вашим акаунтом.'
      );
      return;
    }

    if (user.emailConfirmed === false) {
      setIsAccountModalOpen(true);
      return;
    }

    setIsCheckoutModalOpen(true);
  };

  const closeCheckoutModal = () => setIsCheckoutModalOpen(false);

  const openProGateModal = (reason: string = '') => {
    setProGateReason(reason);
    setIsProGateModalOpen(true);
  };

  const closeProGateModal = () => setIsProGateModalOpen(false);

  const isEmailConfirmed = Boolean(user && user.emailConfirmed !== false);
  const isPro = isPlanActive(user);
  const isEnterprise = isPro && user?.plan === 'ENTERPRISE';
  const planLimits = getEffectiveLimits(user);

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        isEmailConfirmed,
        isPro,
        isEnterprise,
        planLimits,
        login,
        register,
        loginWithOAuth,
        resendVerification,
        resetPassword,
        logout,
        refreshUser,
        claimDailyCredits,
        isAuthModalOpen,
        authModalMode,
        authModalNotice,
        openAuthModal,
        closeAuthModal,
        isAccountModalOpen,
        openAccountModal,
        closeAccountModal,
        isCheckoutModalOpen,
        selectedPlanForCheckout,
        openCheckoutModal,
        closeCheckoutModal,
        isProGateModalOpen,
        proGateReason,
        openProGateModal,
        closeProGateModal,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
