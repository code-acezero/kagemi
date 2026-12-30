"use client";

import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { Eye, EyeOff, Mail, Lock, Loader2 } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import KagemiIcon from '@/components/UIx/KagemiIcons';
import ShadowLogo from '@/components/UIx/ShadowLogo';
import { AppUser, UserAPI } from '@/lib/api';
import { supabase } from '@/lib/supabase';
import { getDisplayName, validateUsername } from '@/lib/identity';
import {
  playVoice,
  unlockAudio,
  saveTravellerVoiceSettings,
  loadAccountVoice,
  restoreTravellerVoice,
  getVoiceSettings,
} from '@/lib/voice';
import { useAuth } from '@/context/AuthContext';
import { cn } from '@/lib/utils';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAuthSuccess: (user: AppUser) => void;
  initialView?: string;
}

type AuthView = 'SIGN_IN' | 'SIGN_UP' | 'OTP' | 'FORGOT';
type OtpPurpose = 'signup' | 'recovery';

const GoogleIcon = () => (
  <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" aria-hidden="true">
    <path
      fill="currentColor"
      d="M12.48 10.92v3.28h7.84c-.24 1.84-.853 3.187-1.787 4.133-1.147 1.147-2.933 2.4-6.053 2.4-4.827 0-8.6-3.893-8.6-8.72s3.773-8.72 8.6-8.72c2.6 0 4.507 1.027 5.907 2.347l2.307-2.307C18.747 1.44 16.133 0 12.48 0 5.867 0 .307 5.387.307 12s5.56 12 12.173 12c3.573 0 6.267-1.173 8.373-3.36 2.16-2.16 2.84-5.213 2.84-7.667 0-.76-.053-1.467-.173-2.053H12.48z"
    />
  </svg>
);

const DiscordIcon = () => (
  <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" aria-hidden="true">
    <path
      fill="currentColor"
      d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037 3.42 3.42 0 0 0-.68 1.405 18.355 18.355 0 0 0-5.344 0 3.42 3.42 0 0 0-.678-1.405.077.077 0 0 0-.08-.037 19.736 19.736 0 0 0-4.885 1.515.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028 14.09 14.09 0 0 0 1.226-1.994.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.086 2.157 2.419 0 1.334-.956 2.419-2.157 2.419zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.086 2.157 2.419 0 1.334-.946 2.419-2.157 2.419z"
    />
  </svg>
);

const AnilistIcon = () => (
  <svg viewBox="0 0 24 24" className="h-[18px] w-[18px] fill-current" aria-hidden="true">
    <path d="M6.361 2.841 0 18.26h4.03l1.197-2.973h5.589l1.198 2.973H16.05L9.689 2.841H6.361zm.39 9.176 1.272-3.158 1.271 3.158H6.751zM13.92 5.093h4.031v10.198h5.969V18.26H13.92V5.093z" />
  </svg>
);

const notifyIsland = (
  title: string,
  message: string,
  type: 'system' | 'warning' | 'error' = 'system'
) => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('shadow-whisper', {
        detail: { id: Date.now(), type, title, message },
      })
    );
  }
};

export default function AuthModal({
  isOpen,
  onClose,
  onAuthSuccess,
  initialView,
}: AuthModalProps) {
  const { user: currentUser, signOut, profile: currentProfile } = useAuth();

  const [view, setView] = useState<AuthView>('SIGN_IN');
  const [otpPurpose, setOtpPurpose] = useState<OtpPurpose>('signup');
  const [isLoading, setIsLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  const [usernameAvailable, setUsernameAvailable] = useState<boolean | null>(null);
  const [usernameError, setUsernameError] = useState<string | null>(null);
  const [checkingUsername, setCheckingUsername] = useState(false);
  const usernameCheckTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [passwordStrength, setPasswordStrength] = useState(0);
  const [formData, setFormData] = useState({
    email: '',
    password: '',
    username: '',
    confirmPassword: '',
    otp: '',
  });

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg('');
    if (initialView === 'REGISTER' || initialView === 'SIGN_UP') {
      setView('SIGN_UP');
    } else if (initialView === 'FORGOT') {
      setView('FORGOT');
    } else {
      setView('SIGN_IN');
    }
  }, [isOpen, initialView]);

  // Lock background page & IosScrollGlide while modal is open
  useEffect(() => {
    if (!isOpen) return;
    const prevBody = document.body.style.overflow;
    const prevDoc = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevBody;
      document.documentElement.style.overflow = prevDoc;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, onClose]);

  const checkUsername = (raw: string) => {
    if (usernameCheckTimer.current) clearTimeout(usernameCheckTimer.current);
    const trimmed = raw.trim().toLowerCase();
    if (!trimmed) {
      setUsernameAvailable(null);
      setUsernameError(null);
      setCheckingUsername(false);
      return;
    }

    const validation = validateUsername(trimmed);
    if (!validation.ok) {
      setUsernameAvailable(false);
      setUsernameError(validation.error || 'Invalid username');
      setCheckingUsername(false);
      return;
    }

    setUsernameError(null);
    setCheckingUsername(true);
    usernameCheckTimer.current = setTimeout(async () => {
      try {
        const { data } = await supabase
          .from('profiles')
          .select('id')
          .ilike('username', trimmed)
          .maybeSingle();
        setUsernameAvailable(!data);
        setUsernameError(data ? 'Username is already taken' : null);
      } catch {
        setUsernameAvailable(true);
        setUsernameError(null);
      } finally {
        setCheckingUsername(false);
      }
    }, 300);
  };

  const evaluatePassword = (pass: string) => {
    let score = 0;
    if (pass.length >= 6) score += 25;
    if (pass.length >= 10) score += 15;
    if (/[A-Z]/.test(pass)) score += 20;
    if (/[0-9]/.test(pass)) score += 20;
    if (/[^A-Za-z0-9]/.test(pass)) score += 20;
    setPasswordStrength(Math.min(100, score));
  };

  const updateField = (field: keyof typeof formData, value: string) => {
    setErrorMsg('');
    setFormData((prev) => ({ ...prev, [field]: value }));
    if (field === 'username') checkUsername(value);
    if (field === 'password') evaluatePassword(value);
  };

  const passwordsMatch =
    formData.password.length > 0 && formData.password === formData.confirmPassword;

  const isSignInValid =
    formData.email.trim().includes('@') && formData.password.length >= 6;
  const isSignUpValid =
    formData.email.trim().includes('@') &&
    usernameAvailable === true &&
    formData.password.length >= 6 &&
    passwordsMatch;
  const isOtpValid = formData.otp.trim().length >= 6;

  // --- SIGN OUT ---
  const handleSignOut = async () => {
    setIsLoading(true);
    unlockAudio();
    sessionStorage.setItem('shadow_just_signed_out', 'true');
    sessionStorage.setItem('shadow_welcome_shown', 'true');
    const role = currentProfile?.role;
    const isMaster = role === 'admin' || role === 'moderator' || role === 'owner';
    const currentAccountVoice = getVoiceSettings();
    playVoice(isMaster ? 'BYE_MASTER' : 'BYE_ADVENTURER', undefined, currentAccountVoice);
    restoreTravellerVoice();
    onClose();
    await signOut();
    setIsLoading(false);
  };

  // --- SIGN IN ---
  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    const email = formData.email.trim();
    if (!email || !email.includes('@')) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }
    if (formData.password.length < 6) {
      setErrorMsg('Password must be at least 6 characters.');
      return;
    }

    unlockAudio();
    setIsLoading(true);

    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password: formData.password,
      });

      if (error) throw error;

      if (data?.user) {
        sessionStorage.setItem('shadow_welcome_shown', 'true');
        saveTravellerVoiceSettings(getVoiceSettings());

        const { data: profileData } = await supabase
          .from('profiles')
          .select('role, voice_pack, settings')
          .eq('id', data.user.id)
          .single();
        const role = profileData?.role || 'user';
        const isMaster = role === 'admin' || role === 'moderator' || role === 'owner';

        const accountVoice = await loadAccountVoice(data.user.id, profileData);
        playVoice(isMaster ? 'GREET_MASTER' : 'GREET_ADVENTURER', undefined, accountVoice);
        onAuthSuccess({ id: data.user.id, email: data.user.email });
        onClose();
      }
    } catch (error: any) {
      setErrorMsg(error?.message || 'Invalid email or password.');
    } finally {
      setIsLoading(false);
    }
  };

  // --- SIGN UP ---
  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    const email = formData.email.trim();
    const username = formData.username.trim().toLowerCase();

    if (!username || usernameAvailable !== true) {
      setErrorMsg(usernameError || 'Please choose an available username.');
      return;
    }
    if (!email || !email.includes('@')) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }
    if (formData.password.length < 6) {
      setErrorMsg('Password must be at least 6 characters.');
      return;
    }
    if (!passwordsMatch) {
      setErrorMsg('Passwords do not match.');
      return;
    }

    setIsLoading(true);
    try {
      const avatar = localStorage.getItem('shadow_traveller_avatar') || undefined;
      const gender = localStorage.getItem('shadow_traveller_gender') || undefined;
      const { data, error } = await UserAPI.signUp(
        email,
        formData.password,
        username,
        avatar,
        gender
      );
      if (error) throw error;
      if (data?.user) {
        setOtpPurpose('signup');
        setView('OTP');
        notifyIsland('Kagemi', 'Verification code sent to your email.', 'system');
      }
    } catch (error: any) {
      setErrorMsg(error?.message || 'Could not create account.');
    } finally {
      setIsLoading(false);
    }
  };

  // --- VERIFY OTP (fixed signup vs recovery bug!) ---
  const handleVerifyOTP = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!isOtpValid) {
      setErrorMsg('Enter the verification code from your email.');
      return;
    }
    setIsLoading(true);
    try {
      const { data, error } = await supabase.auth.verifyOtp({
        email: formData.email.trim(),
        token: formData.otp.trim(),
        type: otpPurpose,
      });
      if (error) throw error;
      if (data.session) {
        notifyIsland(
          'Kagemi',
          otpPurpose === 'signup' ? 'Welcome to Kagemi.' : 'Access recovered.',
          'system'
        );
        if (typeof window !== 'undefined') window.location.href = '/home';
      }
    } catch {
      setErrorMsg('Invalid or expired verification code.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleResendToken = async () => {
    const email = formData.email.trim();
    if (!email) return;
    setIsLoading(true);
    setErrorMsg('');
    try {
      if (otpPurpose === 'recovery') {
        await supabase.auth.resetPasswordForEmail(email);
      } else {
        await supabase.auth.resend({ type: 'signup', email });
      }
      notifyIsland('Kagemi', 'Verification code resent.', 'system');
    } catch (e: any) {
      setErrorMsg(e?.message || 'Could not resend code.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleForgotPass = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    const email = formData.email.trim();
    if (!email || !email.includes('@')) {
      setErrorMsg('Please enter your account email address.');
      return;
    }
    setIsLoading(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email);
      if (error) throw error;
      setOtpPurpose('recovery');
      setView('OTP');
      notifyIsland('Kagemi', 'Recovery code sent to your email.', 'system');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not send recovery email.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleSocial = async (provider: 'google' | 'discord') => {
    try {
      await supabase.auth.signInWithOAuth({
        provider,
        options: { redirectTo: `${window.location.origin}/auth/callback` },
      });
    } catch (e: any) {
      setErrorMsg(e?.message || 'OAuth sign-in failed.');
    }
  };

  const handleAnilistSignIn = () => {
    const clientId = '46235';
    try {
      localStorage.setItem('anilist_auth_redirect', window.location.pathname);
    } catch {}
    window.location.href = `https://anilist.co/api/v2/oauth/authorize?client_id=${clientId}&response_type=code`;
  };

  const inputBase =
    'h-12 w-full rounded-[20px] bg-white/[0.06] pl-11 pr-4 text-[14px] text-white placeholder:text-white/32 outline-none transition-colors focus:bg-white/[0.1]';

  if (!isOpen || typeof window === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      <div
        className="fixed inset-0 z-[100020] flex items-center justify-center bg-black/75 p-4 backdrop-blur-xl font-sans overscroll-contain"
        role="dialog"
        aria-modal="true"
        aria-label="Kagemi account access"
      >
        {/* Backdrop click to dismiss */}
        <div className="absolute inset-0" onClick={onClose} />

        <motion.div
          initial={{ scale: 0.96, opacity: 0, y: 12 }}
          animate={{ scale: 1, opacity: 1, y: 0 }}
          exit={{ scale: 0.96, opacity: 0, y: 12 }}
          transition={{ duration: 0.24, ease: [0.32, 0.72, 0, 1] }}
          className="relative z-10 w-full max-w-[400px] overflow-hidden rounded-[34px] bg-[#101014]/95 p-7 text-white shadow-[0_32px_96px_rgba(0,0,0,0.85)] backdrop-blur-2xl sm:p-8"
          style={{ maxHeight: 'calc(100dvh - 32px)' }}
        >
          {/* Close button */}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="absolute right-5 top-5 flex h-9 w-9 items-center justify-center rounded-full bg-white/[0.06] text-white/60 transition-colors hover:bg-white/[0.14] hover:text-white cursor-pointer"
          >
            <KagemiIcon name="close" size={16} />
          </button>

          {/* Clean Brand Header */}
          <div className="mb-7 flex flex-col items-center text-center">
            <div className="mb-3">
              <ShadowLogo size="w-12 h-12" />
            </div>
            <h2 className="text-[24px] font-semibold leading-tight tracking-tight text-white">
              {currentUser
                ? 'Your Account'
                : view === 'SIGN_IN'
                  ? 'Welcome back'
                  : view === 'SIGN_UP'
                    ? 'Create account'
                    : view === 'FORGOT'
                      ? 'Reset password'
                      : 'Check your email'}
            </h2>
            <p className="mt-1 text-[13.5px] text-white/45">
              {currentUser
                ? 'Signed in to Kagemi'
                : view === 'SIGN_IN'
                  ? 'Sign in to continue to Kagemi'
                  : view === 'SIGN_UP'
                    ? 'Join the community & sync your watchlist'
                    : view === 'FORGOT'
                      ? 'Enter your email to get a recovery code'
                      : `We sent a code to ${formData.email}`}
            </p>
          </div>

          <AnimatePresence mode="wait">
            {/* Already Signed In */}
            {currentUser ? (
              <motion.div
                key="signed-in"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.18 }}
                className="space-y-5"
              >
                <div className="rounded-[24px] bg-white/[0.05] px-5 py-4 text-center">
                  <p className="text-[16px] font-semibold text-white">
                    {getDisplayName(currentProfile, currentUser.email?.split('@')[0] || 'Member')}
                  </p>
                  <p className="mt-0.5 text-[12.5px] text-white/45">{currentUser.email}</p>
                </div>

                <button
                  type="button"
                  onClick={handleSignOut}
                  disabled={isLoading}
                  className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-rose-500/15 text-[14px] font-semibold text-rose-300 transition-colors hover:bg-rose-500/25 disabled:opacity-50 cursor-pointer"
                >
                  {isLoading ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <>
                      <KagemiIcon name="log-out" size={16} />
                      <span>Sign out</span>
                    </>
                  )}
                </button>
              </motion.div>
            ) : view === 'SIGN_IN' || view === 'SIGN_UP' ? (
              <motion.div
                key="auth-tabs"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.18 }}
                className="space-y-5"
              >
                {/* Segmented Pill Toggle */}
                <div className="grid grid-cols-2 rounded-full bg-white/[0.06] p-1">
                  <button
                    type="button"
                    onClick={() => {
                      setView('SIGN_IN');
                      setErrorMsg('');
                    }}
                    className={cn(
                      'h-10 rounded-full text-[13.5px] font-semibold transition-colors cursor-pointer',
                      view === 'SIGN_IN'
                        ? 'bg-white text-[#09090b]'
                        : 'text-white/55 hover:text-white'
                    )}
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setView('SIGN_UP');
                      setErrorMsg('');
                    }}
                    className={cn(
                      'h-10 rounded-full text-[13.5px] font-semibold transition-colors cursor-pointer',
                      view === 'SIGN_UP'
                        ? 'bg-white text-[#09090b]'
                        : 'text-white/55 hover:text-white'
                    )}
                  >
                    Sign Up
                  </button>
                </div>

                {/* Inline Error Banner (replaces ugly native browser popups) */}
                {errorMsg && (
                  <div className="rounded-[16px] bg-rose-500/12 px-4 py-2.5 text-[12.5px] font-medium text-rose-300">
                    {errorMsg}
                  </div>
                )}

                {view === 'SIGN_IN' ? (
                  <form onSubmit={handleSignIn} noValidate className="space-y-3">
                    <div className="relative">
                      <Mail className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-white/38" />
                      <input
                        type="email"
                        autoComplete="email"
                        placeholder="Email address"
                        value={formData.email}
                        onChange={(e) => updateField('email', e.target.value)}
                        className={inputBase}
                      />
                    </div>

                    <div className="relative">
                      <Lock className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-white/38" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        placeholder="Password"
                        value={formData.password}
                        onChange={(e) => updateField('password', e.target.value)}
                        className={cn(inputBase, 'pr-11')}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((p) => !p)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-3.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-white/40 transition-colors hover:text-white cursor-pointer"
                      >
                        {showPassword ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>

                    <div className="flex items-center justify-between px-1 pt-0.5">
                      <button
                        type="button"
                        onClick={() => setRememberMe((v) => !v)}
                        className="flex items-center gap-2 text-[12.5px] text-white/55 transition-colors hover:text-white/85 cursor-pointer"
                      >
                        <span
                          className={cn(
                            'flex h-[18px] w-[18px] items-center justify-center rounded-[6px] transition-colors',
                            rememberMe
                              ? 'bg-white text-[#09090b]'
                              : 'bg-white/[0.1] text-transparent'
                          )}
                        >
                          <KagemiIcon name="check" size={11} strokeWidth={3} />
                        </span>
                        <span>Remember me</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setView('FORGOT');
                          setErrorMsg('');
                        }}
                        className="text-[12.5px] font-medium text-white/55 transition-colors hover:text-[#f3e6cc] cursor-pointer"
                      >
                        Forgot password?
                      </button>
                    </div>

                    <button
                      type="submit"
                      disabled={isLoading || !isSignInValid}
                      className="mt-2 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-white text-[14px] font-semibold text-[#09090b] transition-all hover:bg-white/92 active:scale-[0.985] disabled:bg-white/25 disabled:text-white/45 cursor-pointer disabled:cursor-not-allowed"
                    >
                      {isLoading ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        'Sign In'
                      )}
                    </button>
                  </form>
                ) : (
                  <form onSubmit={handleSignUp} noValidate className="space-y-3">
                    <div>
                      <div className="relative">
                        <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-white/38">
                          <KagemiIcon name="user" size={16} />
                        </span>
                        <input
                          type="text"
                          autoComplete="username"
                          placeholder="Username"
                          value={formData.username}
                          onChange={(e) => updateField('username', e.target.value)}
                          className={cn(inputBase, 'pr-10')}
                        />
                        {checkingUsername && (
                          <Loader2 className="absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-white/40" />
                        )}
                        {!checkingUsername && usernameAvailable === true && (
                          <span className="absolute right-4 top-1/2 -translate-y-1/2 text-[#5eead4]">
                            <KagemiIcon name="check" size={15} strokeWidth={2.5} />
                          </span>
                        )}
                      </div>
                      {usernameError && (
                        <p className="mt-1 px-3 text-[11.5px] text-rose-300">{usernameError}</p>
                      )}
                    </div>

                    <div className="relative">
                      <Mail className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-white/38" />
                      <input
                        type="email"
                        autoComplete="email"
                        placeholder="Email address"
                        value={formData.email}
                        onChange={(e) => updateField('email', e.target.value)}
                        className={inputBase}
                      />
                    </div>

                    <div className="space-y-2">
                      <div className="grid grid-cols-2 gap-2.5">
                        <input
                          type="password"
                          autoComplete="new-password"
                          placeholder="Password"
                          value={formData.password}
                          onChange={(e) => updateField('password', e.target.value)}
                          className="h-12 w-full rounded-[20px] bg-white/[0.06] px-4 text-[14px] text-white placeholder:text-white/32 outline-none transition-colors focus:bg-white/[0.1]"
                        />
                        <div className="relative">
                          <input
                            type="password"
                            autoComplete="new-password"
                            placeholder="Confirm"
                            value={formData.confirmPassword}
                            onChange={(e) => updateField('confirmPassword', e.target.value)}
                            className="h-12 w-full rounded-[20px] bg-white/[0.06] px-4 pr-9 text-[14px] text-white placeholder:text-white/32 outline-none transition-colors focus:bg-white/[0.1]"
                          />
                          {passwordsMatch && formData.confirmPassword && (
                            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[#5eead4]">
                              <KagemiIcon name="check" size={14} strokeWidth={2.5} />
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Subtle Monochrome → Mint strength bar */}
                      {formData.password.length > 0 && (
                        <div className="flex items-center gap-2 px-1">
                          <div className="grid flex-1 grid-cols-4 gap-1.5">
                            {[25, 50, 75, 100].map((step) => (
                              <div
                                key={step}
                                className={cn(
                                  'h-1 rounded-full transition-colors',
                                  passwordStrength >= step
                                    ? passwordStrength >= 75
                                      ? 'bg-[#5eead4]'
                                      : 'bg-white/75'
                                    : 'bg-white/[0.08]'
                                )}
                              />
                            ))}
                          </div>
                          <span className="text-[11px] font-medium text-white/40">
                            {passwordStrength >= 80
                              ? 'Strong'
                              : passwordStrength >= 50
                                ? 'Good'
                                : 'Weak'}
                          </span>
                        </div>
                      )}
                    </div>

                    <button
                      type="submit"
                      disabled={isLoading || !isSignUpValid}
                      className="mt-2 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-white text-[14px] font-semibold text-[#09090b] transition-all hover:bg-white/92 active:scale-[0.985] disabled:bg-white/25 disabled:text-white/45 cursor-pointer disabled:cursor-not-allowed"
                    >
                      {isLoading ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        'Create Account'
                      )}
                    </button>
                  </form>
                )}

                {/* Social OAuth */}
                <div className="pt-1">
                  <div className="mb-4 flex items-center gap-3">
                    <div className="h-px flex-1 bg-white/[0.07]" />
                    <span className="text-[11.5px] font-medium text-white/35">
                      Or continue with
                    </span>
                    <div className="h-px flex-1 bg-white/[0.07]" />
                  </div>

                  <div className="grid grid-cols-3 gap-2.5">
                    <button
                      type="button"
                      onClick={() => handleSocial('google')}
                      className="flex h-11 items-center justify-center gap-2 rounded-full bg-white/[0.06] text-white/80 transition-colors hover:bg-white/[0.12] hover:text-white cursor-pointer"
                      aria-label="Continue with Google"
                      title="Google"
                    >
                      <GoogleIcon />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSocial('discord')}
                      className="flex h-11 items-center justify-center gap-2 rounded-full bg-white/[0.06] text-white/80 transition-colors hover:bg-white/[0.12] hover:text-white cursor-pointer"
                      aria-label="Continue with Discord"
                      title="Discord"
                    >
                      <DiscordIcon />
                    </button>
                    <button
                      type="button"
                      onClick={handleAnilistSignIn}
                      className="flex h-11 items-center justify-center gap-2 rounded-full bg-white/[0.06] text-white/80 transition-colors hover:bg-white/[0.12] hover:text-white cursor-pointer"
                      aria-label="Continue with AniList"
                      title="AniList"
                    >
                      <AnilistIcon />
                    </button>
                  </div>
                </div>
              </motion.div>
            ) : (
              <motion.div
                key="auth-sub"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.18 }}
                className="space-y-4"
              >
                <button
                  type="button"
                  onClick={() => {
                    setView('SIGN_IN');
                    setErrorMsg('');
                  }}
                  className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-white/55 transition-colors hover:text-white cursor-pointer"
                >
                  <KagemiIcon name="chevron-left" size={15} />
                  <span>Back to sign in</span>
                </button>

                {errorMsg && (
                  <div className="rounded-[16px] bg-rose-500/12 px-4 py-2.5 text-[12.5px] font-medium text-rose-300">
                    {errorMsg}
                  </div>
                )}

                {view === 'OTP' ? (
                  <>
                    <form onSubmit={handleVerifyOTP} noValidate className="space-y-3.5">
                      <input
                        type="text"
                        inputMode="numeric"
                        placeholder="00000000"
                        value={formData.otp}
                        onChange={(e) =>
                          updateField('otp', e.target.value.replace(/\D/g, '').slice(0, 8))
                        }
                        maxLength={8}
                        className="h-14 w-full rounded-[22px] bg-white/[0.06] text-center text-[22px] font-semibold tracking-[0.38em] text-white placeholder:text-white/20 outline-none focus:bg-white/[0.1]"
                      />
                      <button
                        type="submit"
                        disabled={!isOtpValid || isLoading}
                        className="flex h-12 w-full items-center justify-center rounded-full bg-white text-[14px] font-semibold text-[#09090b] transition-all hover:bg-white/92 disabled:bg-white/25 disabled:text-white/45 cursor-pointer disabled:cursor-not-allowed"
                      >
                        {isLoading ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : otpPurpose === 'recovery' ? (
                          'Verify & continue'
                        ) : (
                          'Verify email'
                        )}
                      </button>
                    </form>
                    <p className="text-center text-[12.5px] text-white/45">
                      Didn&apos;t receive a code?{' '}
                      <button
                        type="button"
                        onClick={handleResendToken}
                        disabled={isLoading}
                        className="font-semibold text-[#f3e6cc] hover:underline cursor-pointer"
                      >
                        Resend
                      </button>
                    </p>
                  </>
                ) : (
                  <form onSubmit={handleForgotPass} noValidate className="space-y-3.5">
                    <div className="relative">
                      <Mail className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-white/38" />
                      <input
                        type="email"
                        autoComplete="email"
                        placeholder="Email address"
                        value={formData.email}
                        onChange={(e) => updateField('email', e.target.value)}
                        className={inputBase}
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={!formData.email.includes('@') || isLoading}
                      className="flex h-12 w-full items-center justify-center rounded-full bg-white text-[14px] font-semibold text-[#09090b] transition-all hover:bg-white/92 disabled:bg-white/25 disabled:text-white/45 cursor-pointer disabled:cursor-not-allowed"
                    >
                      {isLoading ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        'Send recovery code'
                      )}
                    </button>
                  </form>
                )}
              </motion.div>
            )}
          </AnimatePresence>

          <p className="mt-6 text-center text-[11.5px] text-white/35">
            By continuing, you agree to Kagemi&apos;s{' '}
            <Link
              href="/terms"
              onClick={onClose}
              className="text-white/55 underline-offset-2 transition-colors hover:text-[#f3e6cc] hover:underline"
            >
              Terms
            </Link>
            .
          </p>
        </motion.div>
      </div>
    </AnimatePresence>,
    document.body
  );
}
