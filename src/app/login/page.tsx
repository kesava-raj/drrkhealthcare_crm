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
  LogIn,
  AlertTriangle,
  RefreshCw,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';

export default function LoginPage() {
  const router = useRouter();
  const { user, isLoading, isConfigured, login, switchTestProfile } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showStaffQuickAccess, setShowStaffQuickAccess] = useState(false);

  useEffect(() => {
    if (!isLoading && user) {
      router.replace('/');
    }
  }, [isLoading, user, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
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
    <div className="min-h-screen bg-[#F5F7F6] flex items-center justify-center p-4">
      <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 bg-white rounded-3xl border border-gray-200/80 shadow-xl overflow-hidden">
        {/* Left Forest Green Panel */}
        <div className="lg:col-span-5 bg-gradient-to-br from-[#193B33] to-[#112621] text-white p-7 sm:p-9 flex flex-col justify-between gap-8">
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#D9F378] text-[#132A24] flex items-center justify-center shadow-xs">
                <Plus className="w-6 h-6 stroke-[3]" />
              </div>
              <div>
                <h1 className="text-xl font-black tracking-tight leading-none">DRRK Care</h1>
                <p className="text-[11px] text-[#9EB3AC] mt-1">Pharmacy Inventory &amp; POS CRM</p>
              </div>
            </div>

            <div className="pt-2 space-y-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/10 text-[#D9F378] text-[10px] font-bold">
                <ShieldCheck className="w-3.5 h-3.5" />
                {isConfigured ? 'Supabase Authentication Active' : 'Offline Mode Active'}
              </span>
              <h2 className="text-xl sm:text-2xl font-black leading-snug">
                Welcome back to DRRK Healthcare CRM
              </h2>
              <p className="text-xs text-[#B5C7C1] leading-relaxed">
                Sign in with your Supabase staff account to manage live inventory, stock entries,
                FEFO billing, and accounting ledgers.
              </p>
            </div>
          </div>

          <div className="rounded-2xl bg-white/8 border border-white/10 p-4 space-y-1.5 text-xs">
            <p className="font-bold text-[#D9F378] text-[11px] uppercase tracking-wider">
              Team Role Structure
            </p>
            <p className="text-[#B5C7C1]">• <strong className="text-white">Doctor / Admin</strong>: Dr. Ramkumar</p>
            <p className="text-[#B5C7C1]">• <strong className="text-white">Pharmacists</strong>: Uma, Abishek</p>
            <p className="text-[#B5C7C1]">• <strong className="text-white">Accountants</strong>: Ruba, Gokila</p>
          </div>
        </div>

        {/* Right Sign-In Form */}
        <div className="lg:col-span-7 p-6 sm:p-10 flex flex-col justify-center space-y-6">
          <div>
            <h2 className="text-xl font-black text-[#132A24]">Staff Sign In</h2>
            <p className="text-xs text-gray-400 mt-1">
              Enter your email and password configured in Supabase Authentication.
            </p>
          </div>

          {errorMsg && (
            <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 flex items-center gap-2 text-xs text-rose-800">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
              <span className="font-semibold">{errorMsg}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-extrabold text-[#132A24] mb-1.5">
                Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="e.g. admin@drrkhealthcare.com"
                  className="w-full pl-10 pr-4 py-3 rounded-xl border border-gray-200 bg-[#F5F7F6] text-xs font-semibold text-[#132A24] focus:outline-hidden focus:ring-2 focus:ring-[#D9F378] focus:bg-white transition"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-extrabold text-[#132A24] mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full pl-10 pr-10 py-3 rounded-xl border border-gray-200 bg-[#F5F7F6] text-xs font-semibold text-[#132A24] focus:outline-hidden focus:ring-2 focus:ring-[#D9F378] focus:bg-white transition"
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

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 rounded-xl bg-[#132A24] hover:bg-[#1D3E37] text-[#D9F378] text-xs font-black flex items-center justify-center gap-2 shadow-sm transition disabled:opacity-50"
            >
              {submitting ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <LogIn className="w-4 h-4" />
              )}
              <span>{submitting ? 'Signing In...' : 'Sign In to CRM'}</span>
            </button>
          </form>

          {/* Optional Temporary Staff Quick Access (while setting up passwords in Supabase) */}
          <div className="pt-3 border-t border-gray-100">
            <button
              type="button"
              onClick={() => setShowStaffQuickAccess((s) => !s)}
              className="text-xs font-bold text-gray-500 hover:text-[#132A24] transition flex items-center gap-1.5"
            >
              <UserCheck className="w-3.5 h-3.5" />
              <span>
                {showStaffQuickAccess
                  ? 'Hide Quick Staff Access'
                  : 'Setting up Supabase users later? Quick Staff Access'}
              </span>
            </button>

            {showStaffQuickAccess && (
              <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2">
                {INITIAL_TEST_PROFILES.map((prof) => (
                  <button
                    key={prof.id}
                    type="button"
                    onClick={() => {
                      switchTestProfile(prof.id);
                      router.replace('/');
                    }}
                    className="text-left px-3 py-2 rounded-xl border border-gray-200 hover:border-[#132A24] hover:bg-[#F5F7F6] transition"
                  >
                    <p className="text-xs font-extrabold text-[#132A24]">{prof.full_name}</p>
                    <p className="text-[10px] text-gray-400 truncate">{prof.email}</p>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
