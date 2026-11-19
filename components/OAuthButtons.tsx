'use client';

import React, { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';

interface OAuthButtonsProps {
  nextPath?: string;
  onError?: (msg: string) => void;
}

const APPLE_AUTH_ENABLED =
  (process.env.NEXT_PUBLIC_ENABLE_APPLE_AUTH || 'false').trim().toLowerCase() === 'true';

export default function OAuthButtons({ nextPath = '/', onError }: OAuthButtonsProps) {
  const { loginWithOAuth } = useAuth();
  const { lang } = useLanguage();
  const [loadingProvider, setLoadingProvider] = useState<'google' | 'apple' | null>(null);

  const handleOAuth = async (provider: 'google' | 'apple') => {
    setLoadingProvider(provider);
    const res = await loginWithOAuth(provider, nextPath);
    if (!res.success) {
      setLoadingProvider(null);
      onError?.(res.error || 'Не вдалося розпочати OAuth-авторизацію.');
    }
  };

  return (
    <div className="space-y-2.5">
      {/* Google OAuth (Active) */}
      <button
        type="button"
        disabled={loadingProvider !== null}
        onClick={() => handleOAuth('google')}
        className="astryx-btn-secondary w-full h-10 px-4 text-sm disabled:opacity-60"
      >
        {loadingProvider === 'google' ? (
          <Loader2 className="w-4 h-4 animate-spin" />
        ) : (
          <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#4285F4"
              d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
            />
            <path
              fill="#34A853"
              d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
            />
            <path
              fill="#FBBC05"
              d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
            />
            <path
              fill="#EA4335"
              d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
            />
          </svg>
        )}
        <span>{lang === 'uk' ? 'Продовжити з Google' : 'Continue with Google'}</span>
      </button>

      {/* Apple OAuth (Wired to signInWithOAuth({ provider: 'apple' }), toggled by NEXT_PUBLIC_ENABLE_APPLE_AUTH) */}
      <button
        type="button"
        disabled={!APPLE_AUTH_ENABLED || loadingProvider !== null}
        onClick={() => APPLE_AUTH_ENABLED && handleOAuth('apple')}
        title={
          APPLE_AUTH_ENABLED
            ? 'Continue with Apple'
            : 'Enable NEXT_PUBLIC_ENABLE_APPLE_AUTH=true once Apple Developer ID is configured'
        }
        className="astryx-btn-secondary w-full h-10 px-4 text-sm disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {loadingProvider === 'apple' ? (
          <Loader2 className="w-4 h-4 animate-spin" />
        ) : (
          <svg className="w-4 h-4 shrink-0 fill-current" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M17.05 20.28c-.98.95-2.05.88-3.08.4-1.09-.5-2.08-.48-3.24 0-1.44.62-2.2.44-3.06-.4C2.79 15.25 3.51 7.59 9.05 7.31c1.35.07 2.29.74 3.08.8 1.18-.24 2.31-.93 3.57-.84 1.51.12 2.65.72 3.4 1.8-3.12 1.87-2.38 5.98.48 7.13-.57 1.5-1.31 2.99-2.54 4.09zM12.03 7.25c-.15-2.23 1.66-4.07 3.74-4.25.29 2.58-2.34 4.5-3.74 4.25z" />
          </svg>
        )}
        <span>{lang === 'uk' ? 'Продовжити з Apple' : 'Continue with Apple'}</span>
        {!APPLE_AUTH_ENABLED && (
          <span className="ml-1 text-[10px] px-1.5 py-0.5 rounded-full bg-[var(--color-background-muted)] text-[var(--color-text-tertiary)]">
            {lang === 'uk' ? 'Скоро' : 'Soon'}
          </span>
        )}
      </button>
    </div>
  );
}
