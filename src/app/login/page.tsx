'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { INITIAL_TEST_PROFILES } from '@/lib/mockData';
import {
  Plus,
  Mail,
  Lock,
  Eye,
  EyeOff,
  AlertTriangle,
  RefreshCw,
  UserCheck,
  ShieldCheck,
} from 'lucide-react';

export default function LoginPage() {
  const router = useRouter();
  const { user, isLoading, isConfigured, login, switchTestProfile } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [forgotNotice, setForgotNotice] = useState(false);
  const [showStaffQuickAccess, setShowStaffQuickAccess] = useState(false);

  useEffect(() => {
    if (!isLoading && user) {
      router.replace('/');
    }
  }, [isLoading, user, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setForgotNotice(false);
    setSubmitting(true);
    try {
      const res = await login(email, password);
      if (res.success) {
        router.replace('/');
      } else {
        setErrorMsg(res.error || 'Invalid email or password.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#DCE8E1] via-[#F2F6F4] to-[#E3EDE7] flex items-center justify-center p-4 sm:p-8">
      <div className="w-full max-w-[940px] bg-white rounded-[28px] border border-white/80 shadow-[0_28px_70px_-15px_rgba(19,42,36,0.18)] overflow-hidden grid grid-cols-1 lg:grid-cols-12 lg:min-h-[580px]">
        {/* Mobile Top Illustration Banner (hidden on Desktop) */}
        <div className="lg:hidden relative h-52 sm:h-64 bg-[#132A24] overflow-hidden">
          <img
            src="/images/pharmacy-login-hero.jpg"
            alt="DRRK Care Pharmacy Illustration"
            className="w-full h-full object-cover object-center"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#132A24]/45 via-transparent to-transparent" />
          <div className="absolute top-4 left-4 flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#132A24]/80 backdrop-blur-xs border border-white/15 text-white">
            <span className="w-5 h-5 rounded-md bg-[#D9F378] text-[#132A24] flex items-center justify-center">
              <Plus className="w-3.5 h-3.5 stroke-[3]" />
            </span>
            <span className="text-xs font-black tracking-tight">DRRK Care</span>
          </div>
        </div>

        {/* Left Side: Clean Sign-In Form (overlaps rounded-top on Mobile matching reference) */}
        <div className="lg:col-span-6 -mt-6 lg:mt-0 relative z-10 rounded-t-[28px] lg:rounded-none bg-white px-6 pt-7 pb-8 sm:px-10 sm:py-10 lg:px-12 flex flex-col justify-center">
          <div className="w-full max-w-sm mx-auto space-y-5">
            {/* Brand & Heading */}
            <div className="space-y-3">
              <div className="hidden lg:inline-flex items-center gap-2">
                <span className="w-8 h-8 rounded-xl bg-[#D9F378] text-[#132A24] flex items-center justify-center shadow-2xs">
                  <Plus className="w-5 h-5 stroke-[3]" />
                </span>
                <span className="text-sm font-black tracking-tight text-[#132A24]">
                  DRRK Care
                </span>
                <span className="ml-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 text-[10px] font-bold">
                  <ShieldCheck className="w-3 h-3" />
                  {isConfigured ? 'Supabase Auth' : 'Local Mode'}
                </span>
              </div>

              <div className="text-center lg:text-left">
                <h1 className="text-xl sm:text-2xl font-black text-[#132A24] tracking-tight">
                  Sign In to your Account
                </h1>
                <p className="text-xs text-gray-400 mt-1">
                  Manage pharmacy stock, register analytics, and counter billing.
                </p>
              </div>
            </div>

            {errorMsg && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 flex items-center gap-2 text-xs text-rose-800">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                <span className="font-semibold">{errorMsg}</span>
              </div>
            )}

            {forgotNotice && (
              <div className="p-3 rounded-xl bg-[#F5F7F6] border border-gray-200 text-[11px] text-[#132A24]">
                Password resets are managed by <strong>Dr. Ramkumar (Admin)</strong> inside Supabase
                Authentication or the Staff &amp; Roles console.
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-extrabold text-[#132A24] mb-1.5">
                  Email
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Enter Email"
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-gray-200 bg-[#F5F7F6] text-xs font-semibold text-[#132A24] placeholder:text-gray-400 focus:outline-hidden focus:ring-2 focus:ring-[#D9F378] focus:bg-white transition"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-extrabold text-[#132A24]">
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => setForgotNotice((v) => !v)}
                    className="text-[11px] font-bold text-emerald-700 hover:underline"
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter Password"
                    className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-gray-200 bg-[#F5F7F6] text-xs font-semibold text-[#132A24] placeholder:text-gray-400 focus:outline-hidden focus:ring-2 focus:ring-[#D9F378] focus:bg-white transition"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-[#132A24]"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-gray-600 font-medium cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="rounded border-gray-300 text-[#132A24] focus:ring-[#D9F378]"
                />
                <span>Remember me</span>
              </label>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 rounded-xl bg-[#132A24] hover:bg-[#1D3E37] text-[#D9F378] text-xs font-black tracking-wide uppercase flex items-center justify-center gap-2 shadow-md transition disabled:opacity-50"
              >
                {submitting && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                <span>{submitting ? 'Signing In...' : 'Sign In'}</span>
              </button>
            </form>

            {/* Quick Staff Access toggle (while creating users in Supabase) */}
            <div className="pt-2 text-center lg:text-left">
              <button
                type="button"
                onClick={() => setShowStaffQuickAccess((s) => !s)}
                className="inline-flex items-center gap-1.5 text-[11px] font-bold text-gray-500 hover:text-[#132A24] transition"
              >
                <UserCheck className="w-3.5 h-3.5" />
                <span>
                  {showStaffQuickAccess ? 'Hide Quick Staff Access' : 'Quick Staff Access'}
                </span>
              </button>

              {showStaffQuickAccess && (
                <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-left">
                  {INITIAL_TEST_PROFILES.map((prof) => (
                    <button
                      key={prof.id}
                      type="button"
                      onClick={() => {
                        switchTestProfile(prof.id);
                        router.replace('/');
                      }}
                      className="px-2.5 py-2 rounded-xl border border-gray-200 hover:border-[#132A24] hover:bg-[#F5F7F6] transition"
                    >
                      <p className="text-[11px] font-extrabold text-[#132A24] truncate">
                        {prof.full_name}
                      </p>
                      <p className="text-[9px] text-gray-400 truncate">{prof.email}</p>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right Side (Desktop): Curved Oval Medical Illustration matching reference */}
        <div className="hidden lg:block lg:col-span-6 relative bg-white overflow-hidden">
          <div className="absolute -inset-y-10 left-3 -right-4 rounded-l-[999px] overflow-hidden bg-[#132A24] shadow-inner">
            <img
              src="/images/pharmacy-login-hero.jpg"
              alt="DRRK Care Medical Pharmacy Illustration"
              className="w-full h-full object-cover object-center"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
