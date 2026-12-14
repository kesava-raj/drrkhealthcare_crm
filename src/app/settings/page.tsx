'use client';

import React, { useState, useEffect } from 'react';
import { useAuth } from '@/lib/auth-context';
import { CheckCircle2, Database, ShieldCheck } from 'lucide-react';
import Link from 'next/link';

const SETTINGS_STORAGE_KEY = 'drrk_pharmacy_settings';

interface PharmacySettings {
  appearance: 'Light' | 'Forest Contrast';
  language: string;
  pharmacyName: string;
  dlNumber: string;
  gstin: string;
  twoFactorAuth: boolean;
  lowStockAlerts: boolean;
  expiryAlerts: boolean;
  emailNotifications: boolean;
}

const DEFAULT_SETTINGS: PharmacySettings = {
  appearance: 'Light',
  language: 'English (INR ₹)',
  pharmacyName: 'DRRK Healthcare Pharmacy',
  dlNumber: 'DL-TN-CH-12345/20',
  gstin: '33AAAAA0000A1Z5',
  twoFactorAuth: true,
  lowStockAlerts: true,
  expiryAlerts: true,
  emailNotifications: false,
};

function Toggle({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
        checked ? 'bg-[#3B9B54]' : 'bg-gray-200'
      }`}
    >
      <span
        className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition ${
          checked ? 'translate-x-5' : 'translate-x-0'
        }`}
      />
    </button>
  );
}

export default function SettingsPage() {
  const { isConfigured } = useAuth();
  const [settings, setSettings] = useState<PharmacySettings>(DEFAULT_SETTINGS);
  const [savedToast, setSavedToast] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
      if (raw) setSettings({ ...DEFAULT_SETTINGS, ...JSON.parse(raw) });
    } catch {
      // ignore
    }
  }, []);

  const updateSetting = <K extends keyof PharmacySettings>(
    key: K,
    value: PharmacySettings[K]
  ) => {
    setSettings((prev) => {
      const next = { ...prev, [key]: value };
      try {
        localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      setSavedToast(true);
      setTimeout(() => setSavedToast(false), 1800);
      return next;
    });
  };

  return (
    <div className="space-y-5">
      {savedToast && (
        <div className="px-4 py-2.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          <span>Settings saved locally.</span>
        </div>
      )}

      {/* Main Settings List Card (Image 7 exact layout) */}
      <div className="bg-white rounded-2xl border border-gray-200/70 shadow-2xs divide-y divide-gray-100">
        <div className="p-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-extrabold text-[#132A24]">Appearance</h2>
            <p className="text-xs text-gray-400">Customize how your pharmacy workspace looks</p>
          </div>
          <select
            value={settings.appearance}
            onChange={(e) => updateSetting('appearance', e.target.value as any)}
            className="px-3.5 py-1.5 rounded-xl bg-[#F5F7F6] border border-gray-200 text-xs font-bold text-[#132A24]"
          >
            <option value="Light">Light</option>
            <option value="Forest Contrast">Forest Contrast</option>
          </select>
        </div>

        <div className="p-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-extrabold text-[#132A24]">Language &amp; Currency</h2>
            <p className="text-xs text-gray-400">Select display currency and locale</p>
          </div>
          <select
            value={settings.language}
            onChange={(e) => updateSetting('language', e.target.value)}
            className="px-3.5 py-1.5 rounded-xl bg-[#F5F7F6] border border-gray-200 text-xs font-bold text-[#132A24]"
          >
            <option value="English (INR ₹)">English (INR ₹)</option>
            <option value="English (USD $)">English (USD $)</option>
          </select>
        </div>

        <div className="p-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-extrabold text-[#132A24]">Pharmacy Name &amp; Drug License</h2>
            <p className="text-xs text-gray-400">Printed on POS counter receipts &amp; reports</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={settings.pharmacyName}
              onChange={(e) => updateSetting('pharmacyName', e.target.value)}
              className="px-3 py-1.5 rounded-xl bg-[#F5F7F6] border border-gray-200 text-xs font-bold text-[#132A24]"
            />
            <input
              type="text"
              value={settings.dlNumber}
              onChange={(e) => updateSetting('dlNumber', e.target.value)}
              className="px-3 py-1.5 rounded-xl bg-[#F5F7F6] border border-gray-200 text-xs font-mono text-[#132A24]"
            />
          </div>
        </div>

        <div className="p-5 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-extrabold text-[#132A24]">Two-Factor Authentication</h2>
            <p className="text-xs text-gray-400">Keep staff accounts secure via role verification</p>
          </div>
          <Toggle
            checked={settings.twoFactorAuth}
            onChange={(v) => updateSetting('twoFactorAuth', v)}
          />
        </div>

        <div className="p-5 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-extrabold text-[#132A24]">Low Stock Alerts</h2>
            <p className="text-xs text-gray-400">Notify when items fall below reorder level</p>
          </div>
          <Toggle
            checked={settings.lowStockAlerts}
            onChange={(v) => updateSetting('lowStockAlerts', v)}
          />
        </div>

        <div className="p-5 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-extrabold text-[#132A24]">FEFO &amp; Expiry Alerts</h2>
            <p className="text-xs text-gray-400">Highlight batches expiring within 90 days</p>
          </div>
          <Toggle
            checked={settings.expiryAlerts}
            onChange={(v) => updateSetting('expiryAlerts', v)}
          />
        </div>

        <div className="p-5 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-extrabold text-[#132A24]">Email Notifications</h2>
            <p className="text-xs text-gray-400">Receive daily stock register summary emails</p>
          </div>
          <Toggle
            checked={settings.emailNotifications}
            onChange={(v) => updateSetting('emailNotifications', v)}
          />
        </div>
      </div>

      {/* Notices & Database Status Section (Image 7 bottom card) */}
      <div className="space-y-3">
        <h2 className="text-base font-extrabold text-[#132A24]">Notices &amp; System Status</h2>
        <div className="bg-white rounded-2xl border border-gray-200/70 p-5 shadow-2xs space-y-2.5">
          <div className="flex items-center gap-2">
            <Database className="w-4 h-4 text-[#132A24]" />
            <h3 className="text-sm font-extrabold text-[#132A24]">
              Stock Register Imported (318 Items • 23,217 Units)
            </h3>
          </div>
          <p className="text-xs text-gray-400">
            Source: reference/STOCK REGISTER (1).xlsx • 3,149 date-wise register rows
          </p>
          <p className="text-xs text-gray-600 leading-relaxed">
            {isConfigured
              ? 'Supabase environment variables are set in .env.local. If your Supabase project URL changes, update .env.local and run "npm run import:stock-register" or execute supabase/seed_stock_register.sql.'
              : 'Currently running in offline local mode with your full Stock Register dataset.'}
          </p>
          <div className="pt-1 flex flex-wrap gap-2">
            <Link
              href="/inventory"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#D9F378] hover:bg-[#CBE961] text-[#132A24] text-xs font-extrabold transition"
            >
              <span>Open Inventory</span>
            </Link>
            <Link
              href="/audit"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#F5F7F6] hover:bg-gray-200/70 text-[#132A24] text-xs font-bold transition"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Date-Wise Stock Ledger</span>
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
