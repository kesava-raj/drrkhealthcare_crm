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
  Package,
  ShoppingCart,
  BookOpen,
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
    <div className="min-h-screen bg-gradient-to-br from-[#F4F7F5] via-[#F5F7F6] to-[#E9F1EC] flex items-center justify-center p-4 sm:p-8">
      <div className="w-full max-w-[920px] grid grid-cols-1 md:grid-cols-12 bg-white rounded-[28px] border border-gray-200/80 shadow-[0_24px_60px_-15px_rgba(19,42,36,0.14)] overflow-hidden">
        {/* Left Forest Brand Panel */}
        <div className="md:col-span-5 bg-gradient-to-br from-[#193B33] via-[#142F28] to-[#0E221D] text-white p-8 sm:p-9 flex flex-col justify-between gap-7 relative overflow-hidden">
          <div className="space-y-6 relative z-10">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#D9F378] text-[#132A24] flex items-center justify-center shadow-xs shrink-0">
                <Plus className="w-6 h-6 stroke-[3]" />
              </div>
              <div>
                <h1 className="text-lg font-black tracking-tight leading-none">DRRK Care</h1>
                <p className="text-[11px] text-[#9EB3AC] mt-1">Pharmacy Inventory &amp; POS</p>
              </div>
            </div>

            <div className="space-y-3">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 border border-white/10 text-[#D9F378] text-[10px] font-bold">
                <ShieldCheck className="w-3.5 h-3.5" />
                {isConfigured ? 'Supabase Auth Connected' : 'Local Mode Active'}
              </span>
              <h2 className="text-2xl font-black leading-tight tracking-tight">
                Smart Pharmacy Stock &amp; Billing
              </h2>
              <p className="text-xs text-[#B5C7C1] leading-relaxed">
                Real-time inventory tracking, FEFO batch dispensing, stock ledger analytics, and
                double-entry accounts in one workspace.
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2 pt-1">
              <div className="rounded-xl bg-white/8 border border-white/10 p-2.5 text-center">
                <Package className="w-4 h-4 text-[#D9F378] mx-auto mb-1" />
                <span className="text-[10px] font-bold text-white/90 block">Inventory</span>
              </div>
              <div className="rounded-xl bg-white/8 border border-white/10 p-2.5 text-center">
                <ShoppingCart className="w-4 h-4 text-[#D9F378] mx-auto mb-1" />
                <span className="text-[10px] font-bold text-white/90 block">FEFO POS</span>
              </div>
              <div className="rounded-xl bg-white/8 border border-white/10 p-2.5 text-center">
                <BookOpen className="w-4 h-4 text-[#D9F378] mx-auto mb-1" />
                <span className="text-[10px] font-bold text-white/90 block">Accounts</span>
              </div>
            </div>
          </div>

          <div className="rounded-2xl bg-white/8 border border-white/10 p-4 space-y-1.5 text-[11px] relative z-10">
            <p className="font-extrabold text-[#D9F378] text-[10px] uppercase tracking-wider mb-1">
              Authorized Roles
            </p>
            <p className="text-[#B5C7C1]">
              • <strong className="text-white">Admin</strong>: Dr. Ramkumar
            </p>
            <p className="text-[#B5C7C1]">
              • <strong className="text-white">Pharmacists</strong>: Uma, Abishek
            </p>
            <p className="text-[#B5C7C1]">
              • <strong className="text-white">Accountants</strong>: Ruba, Gokila
            </p>
          </div>
        </div>

        {/* Right Sign-In Form Panel */}
        <div className="md:col-span-7 p-8 sm:p-10 flex flex-col justify-center space-y-6 bg-white">
          <div className="space-y-1">
            <h2 className="text-2xl font-black text-[#132A24] tracking-tight">Staff Sign In</h2>
            <p className="text-xs text-gray-500">
              Sign in with your Supabase Authentication email and password.
            </p>
          </div>

          {errorMsg && (
            <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 flex items-center gap-2.5 text-xs text-rose-800">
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
                <Mail className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@drrkhealthcare.com"
                  className="w-full pl-10 pr-4 py-3 rounded-xl border border-gray-200 bg-[#F5F7F6] text-sm font-medium text-[#132A24] placeholder:text-gray-400 focus:outline-hidden focus:ring-2 focus:ring-[#D9F378] focus:border-[#132A24]/30 transition"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-extrabold text-[#132A24] mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full pl-10 pr-11 py-3 rounded-xl border border-gray-200 bg-[#F5F7F6] text-sm font-medium text-[#132A24] placeholder:text-gray-400 focus:outline-hidden focus:ring-2 focus:ring-[#D9F378] focus:border-[#132A24]/30 transition"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-[#132A24] transition"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3.5 rounded-xl bg-[#132A24] hover:bg-[#1D3E37] text-[#D9F378] text-xs font-black flex items-center justify-center gap-2 shadow-sm transition disabled:opacity-50 mt-2"
            >
              {submitting ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <LogIn className="w-4 h-4" />
              )}
              <span>{submitting ? 'Signing In...' : 'Sign In to DRRK Care'}</span>
            </button>
          </form>

          {/* Subtle Footer / Temporary Access */}
          <div className="pt-4 border-t border-gray-100 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setShowStaffQuickAccess((s) => !s)}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-gray-500 hover:text-[#132A24] transition"
              >
                <UserCheck className="w-3.5 h-3.5" />
                <span>
                  {showStaffQuickAccess ? 'Hide Quick Staff Access' : 'Quick Staff Access'}
                </span>
              </button>
              <span className="text-[11px] text-gray-400">DRRK Healthcare Pharmacy</span>
            </div>

            {showStaffQuickAccess && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {INITIAL_TEST_PROFILES.map((prof) => (
                  <button
                    key={prof.id}
                    type="button"
                    onClick={() => {
                      switchTestProfile(prof.id);
                      router.replace('/');
                    }}
                    className="text-left px-3 py-2.5 rounded-xl border border-gray-200 hover:border-[#132A24] hover:bg-[#F5F7F6] transition"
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
