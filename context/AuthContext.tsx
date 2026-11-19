'use client';

import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import {
  UserSession,
  PlanType,
  PlanLimits,
  isPlanActive,
  getEffectiveLimits,
} from '@/lib/auth-and-subscription';
import {
  getCurrentUserAction,
  loginUserAction,
  registerUserAction,
  logoutUserAction,
  claimDailyCreditsAction,
} from '@/app/actions';

interface AuthContextType {
  user: UserSession | null;
  isLoading: boolean;
  isPro: boolean;
  isEnterprise: boolean;
  planLimits: PlanLimits;
  login: (email: string, pass: string) => Promise<{ success: boolean; error?: string }>;
  register: (email: string, pass: string) => Promise<{ success: boolean; error?: string }>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  claimDailyCredits: () => Promise<{ success: boolean; message?: string }>;
  // Modals state
  isAuthModalOpen: boolean;
  authModalMode: 'login' | 'register';
  openAuthModal: (mode?: 'login' | 'register') => void;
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
  const [authModalMode, setAuthModalMode] = useState<'login' | 'register'>('login');
  const [isAccountModalOpen, setIsAccountModalOpen] = useState(false);
  const [isCheckoutModalOpen, setIsCheckoutModalOpen] = useState(false);
  const [selectedPlanForCheckout, setSelectedPlanForCheckout] = useState<PlanType>('PRO');
  const [isProGateModalOpen, setIsProGateModalOpen] = useState(false);
  const [proGateReason, setProGateReason] = useState<string>('');

  const refreshUser = async () => {
    try {
      const res = await getCurrentUserAction();
      if (res.success && res.user) {
        setUser(res.user);
      } else {
        setUser(null);
      }
    } catch {
      setUser(null);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    refreshUser();
  }, []);

  const login = async (email: string, pass: string) => {
    try {
      const res = await loginUserAction({ email, password: pass });
      if (res.success && res.user) {
        setUser(res.user);
        setIsAuthModalOpen(false);
        return { success: true };
      }
      return { success: false, error: res.error || 'Login failed' };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  };

  const register = async (email: string, pass: string) => {
    try {
      const res = await registerUserAction({ email, password: pass });
      if (res.success && res.user) {
        setUser(res.user);
        setIsAuthModalOpen(false);
        return { success: true };
      }
      return { success: false, error: res.error || 'Registration failed' };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  };

  const logout = async () => {
    try {
      await logoutUserAction();
      setUser(null);
      setIsAccountModalOpen(false);
    } catch {}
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

  const openAuthModal = (mode: 'login' | 'register' = 'login') => {
    setAuthModalMode(mode);
    setIsAuthModalOpen(true);
  };

  const closeAuthModal = () => setIsAuthModalOpen(false);
  const openAccountModal = () => setIsAccountModalOpen(true);
  const closeAccountModal = () => setIsAccountModalOpen(false);

  const openCheckoutModal = (plan: PlanType = 'PRO') => {
    setSelectedPlanForCheckout(plan);
    setIsProGateModalOpen(false);
    setIsCheckoutModalOpen(true);
  };

  const closeCheckoutModal = () => setIsCheckoutModalOpen(false);

  const openProGateModal = (reason: string = '') => {
    setProGateReason(reason);
    setIsProGateModalOpen(true);
  };

  const closeProGateModal = () => setIsProGateModalOpen(false);

  const isPro = isPlanActive(user);
  const isEnterprise = isPro && user?.plan === 'ENTERPRISE';
  const planLimits = getEffectiveLimits(user);

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        isPro,
        isEnterprise,
        planLimits,
        login,
        register,
        logout,
        refreshUser,
        claimDailyCredits,
        isAuthModalOpen,
        authModalMode,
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
