'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/lib/auth-context';
import { usePharmacySettings } from '@/lib/settings-service';
import { CheckCircle2, Database, ShieldCheck } from 'lucide-react';

function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-label={label}
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
        checked ? 'bg-[#3B9B54]' : 'bg-gray-300'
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
  const { settings, updateSetting } = usePharmacySettings();
  const [savedToast, setSavedToast] = useState(false);

  const handleUpdate = <K extends keyof typeof settings>(
    key: K,
    value: (typeof settings)[K]
  ) => {
    updateSetting(key, value);
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 1800);
  };

  return (
    <div className="space-y-5">
      {savedToast && (
        <div className="px-4 py-2.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          <span>Settings updated &amp; applied across CRM.</span>
        </div>
      )}

      {/* Main Settings List Card */}
      <div className="bg-white rounded-2xl border border-gray-200/70 shadow-2xs divide-y divide-gray-100">
        {/* Pharmacy Name, Drug License & GSTIN */}
        <div className="p-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-extrabold text-[#132A24]">
              Pharmacy Name, Drug License &amp; GSTIN
            </h2>
            <p className="text-xs text-gray-400">Printed directly on POS counter receipts</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={settings.pharmacyName}
              onChange={(e) => handleUpdate('pharmacyName', e.target.value)}
              placeholder="Pharmacy Name"
              className="px-3 py-2 rounded-xl bg-[#F5F7F6] border border-gray-200 text-xs font-bold text-[#132A24]"
            />
            <input
              type="text"
              value={settings.dlNumber}
              onChange={(e) => handleUpdate('dlNumber', e.target.value)}
              placeholder="Drug License #"
              className="px-3 py-2 rounded-xl bg-[#F5F7F6] border border-gray-200 text-xs font-mono text-[#132A24]"
            />
            <input
              type="text"
              value={settings.gstin}
              onChange={(e) => handleUpdate('gstin', e.target.value)}
              placeholder="GSTIN"
              className="px-3 py-2 rounded-xl bg-[#F5F7F6] border border-gray-200 text-xs font-mono text-[#132A24]"
            />
          </div>
        </div>

        {/* Low Stock Alerts */}
        <div className="p-5 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-extrabold text-[#132A24]">Low Stock Alerts</h2>
            <p className="text-xs text-gray-400">
              Show low &amp; out-of-stock notifications in the top alert bell
            </p>
          </div>
          <Toggle
            label="Toggle Low Stock Alerts"
            checked={settings.lowStockAlerts}
            onChange={(v) => handleUpdate('lowStockAlerts', v)}
          />
        </div>

        {/* FEFO & Expiry Alerts */}
        <div className="p-5 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-extrabold text-[#132A24]">FEFO &amp; Expiry Alerts</h2>
            <p className="text-xs text-gray-400">
              Include batches expiring within 90 days in the top alert bell
            </p>
          </div>
          <Toggle
            label="Toggle FEFO and Expiry Alerts"
            checked={settings.expiryAlerts}
            onChange={(v) => handleUpdate('expiryAlerts', v)}
          />
        </div>
      </div>

      {/* Notices & Database Status Section */}
      <div className="space-y-3">
        <h2 className="text-base font-extrabold text-[#132A24]">Notices &amp; System Status</h2>
        <div className="bg-white rounded-2xl border border-gray-200/70 p-5 shadow-2xs space-y-2.5">
          <div className="flex items-center gap-2">
            <Database className="w-4 h-4 text-[#132A24]" />
            <h3 className="text-sm font-extrabold text-[#132A24]">
              Live Stock Register &amp; Database Connected
            </h3>
          </div>
          <p className="text-xs text-gray-400">
            Date-wise stock register, FEFO batches, and counter POS billing synced live
          </p>
          <p className="text-xs text-gray-600 leading-relaxed">
            {isConfigured
              ? 'Supabase database and real-time sync are configured for your pharmacy inventory, sales, and ledger.'
              : 'Currently running in offline local storage mode.'}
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
