'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/lib/auth-context';
import { usePharmacySettings } from '@/lib/settings-service';
import {
  CheckCircle2,
  Database,
  ShieldCheck,
  Sun,
  Moon,
  Mail,
  Send,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react';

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
  const { settings, updateSetting, currencySymbol } = usePharmacySettings();
  const [savedToast, setSavedToast] = useState(false);

  const [sendingEmail, setSendingEmail] = useState(false);
  const [emailStatus, setEmailStatus] = useState<{
    type: 'success' | 'info' | 'error';
    text: string;
    mailtoUrl?: string;
    preview?: string;
  } | null>(null);

  const handleUpdate = <K extends keyof typeof settings>(
    key: K,
    value: (typeof settings)[K]
  ) => {
    updateSetting(key, value);
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 1800);
  };

  const handleSendSummaryEmail = async () => {
    setEmailStatus(null);
    if (!settings.notificationEmail.trim() || !settings.notificationEmail.includes('@')) {
      setEmailStatus({
        type: 'error',
        text: 'Please enter a valid recipient email address first.',
      });
      return;
    }

    setSendingEmail(true);
    try {
      const res = await fetch('/api/notifications/email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          toEmail: settings.notificationEmail.trim(),
          pharmacyName: settings.pharmacyName,
          currencySymbol,
        }),
      });
      const json = await res.json();

      if (!res.ok) {
        setEmailStatus({
          type: 'error',
          text: json.error || 'Failed to prepare summary email.',
        });
        return;
      }

      handleUpdate('lastEmailSentAt', new Date().toISOString());

      if (json.delivered) {
        setEmailStatus({
          type: 'success',
          text: `Daily stock register summary sent cleanly to ${settings.notificationEmail}!`,
          preview: json.summaryText,
        });
      } else {
        setEmailStatus({
          type: 'info',
          text: `Live summary prepared for ${settings.notificationEmail}. Click "Open in Email App" below (or add RESEND_API_KEY in .env.local for direct background sending).`,
          mailtoUrl: json.mailtoUrl,
          preview: json.summaryText,
        });
      }
    } catch (err: unknown) {
      setEmailStatus({
        type: 'error',
        text: err instanceof Error ? err.message : 'Network error sending email.',
      });
    } finally {
      setSendingEmail(false);
    }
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
        {/* Appearance: Real Light / Dark Toggle Button */}
        <div className="p-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-extrabold text-[#132A24]">Appearance</h2>
            <p className="text-xs text-gray-400">
              Switch workspace theme between Light and Dark mode
            </p>
          </div>
          <div className="inline-flex rounded-xl bg-[#F5F7F6] p-1 border border-gray-200 gap-1">
            <button
              type="button"
              onClick={() => handleUpdate('theme', 'light')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-extrabold transition ${
                settings.theme === 'light'
                  ? 'bg-[#132A24] text-[#D9F378] shadow-xs'
                  : 'text-gray-600 hover:text-[#132A24]'
              }`}
            >
              <Sun className="w-3.5 h-3.5" />
              <span>Light</span>
            </button>
            <button
              type="button"
              onClick={() => handleUpdate('theme', 'dark')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-extrabold transition ${
                settings.theme === 'dark'
                  ? 'bg-[#D9F378] text-[#132A24] shadow-xs'
                  : 'text-gray-600 hover:text-[#132A24]'
              }`}
            >
              <Moon className="w-3.5 h-3.5" />
              <span>Dark</span>
            </button>
          </div>
        </div>

        {/* Language & Currency */}
        <div className="p-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-extrabold text-[#132A24]">Language &amp; Currency</h2>
            <p className="text-xs text-gray-400">
              Applied live across POS receipts and currency displays
            </p>
          </div>
          <select
            value={settings.language}
            onChange={(e) =>
              handleUpdate('language', e.target.value as 'English (INR ₹)' | 'English (USD $)')
            }
            className="px-3.5 py-2 rounded-xl bg-[#F5F7F6] border border-gray-200 text-xs font-bold text-[#132A24]"
          >
            <option value="English (INR ₹)">English (INR ₹)</option>
            <option value="English (USD $)">English (USD $)</option>
          </select>
        </div>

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

        {/* Email Notifications (Real Working Endpoint + Recipient Address) */}
        <div className="p-5 space-y-3">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-sm font-extrabold text-[#132A24]">Email Notifications</h2>
              <p className="text-xs text-gray-400">
                Receive daily stock register summary, low-stock, and expiry alerts via email
              </p>
            </div>
            <Toggle
              label="Toggle Email Notifications"
              checked={settings.emailNotifications}
              onChange={(v) => handleUpdate('emailNotifications', v)}
            />
          </div>

          {settings.emailNotifications && (
            <div className="pt-2 flex flex-col sm:flex-row sm:items-center gap-2.5">
              <div className="relative flex-1 max-w-sm">
                <Mail className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="email"
                  value={settings.notificationEmail}
                  onChange={(e) => handleUpdate('notificationEmail', e.target.value)}
                  placeholder="Recipient email (e.g. admin@drrkhealthcare.com)"
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#F5F7F6] border border-gray-200 text-xs font-semibold text-[#132A24]"
                />
              </div>
              <button
                type="button"
                onClick={handleSendSummaryEmail}
                disabled={sendingEmail}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#132A24] hover:bg-[#1D3E37] text-[#D9F378] text-xs font-extrabold transition disabled:opacity-50"
              >
                {sendingEmail ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                <span>{sendingEmail ? 'Preparing...' : 'Send Summary Email Now'}</span>
              </button>
            </div>
          )}

          {emailStatus && (
            <div
              className={`p-3.5 rounded-2xl border text-xs space-y-2 ${
                emailStatus.type === 'error'
                  ? 'bg-rose-50 border-rose-200 text-rose-800'
                  : emailStatus.type === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-[#F5F7F6] border-gray-200 text-[#132A24]'
              }`}
            >
              <div className="flex items-start gap-2 font-semibold">
                {emailStatus.type === 'error' ? (
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                )}
                <span>{emailStatus.text}</span>
              </div>

              {emailStatus.preview && (
                <pre className="p-2.5 rounded-xl bg-white/80 border border-gray-200 text-[11px] font-mono whitespace-pre-wrap text-gray-700">
                  {emailStatus.preview}
                </pre>
              )}

              {emailStatus.mailtoUrl && (
                <a
                  href={emailStatus.mailtoUrl}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#D9F378] hover:bg-[#CBE961] text-[#132A24] text-xs font-extrabold transition"
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span>Open in Email App</span>
                </a>
              )}
            </div>
          )}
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
