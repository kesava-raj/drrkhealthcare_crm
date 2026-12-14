'use client';

import { useEffect, useState } from 'react';

export const SETTINGS_STORAGE_KEY = 'drrk_pharmacy_settings';

export type ThemeMode = 'light' | 'dark';

export interface PharmacySettings {
  theme: ThemeMode;
  language: 'English (INR ₹)' | 'English (USD $)';
  pharmacyName: string;
  dlNumber: string;
  gstin: string;
  lowStockAlerts: boolean;
  expiryAlerts: boolean;
  emailNotifications: boolean;
  notificationEmail: string;
  lastEmailSentAt?: string;
}

export const DEFAULT_SETTINGS: PharmacySettings = {
  theme: 'light',
  language: 'English (INR ₹)',
  pharmacyName: 'DRRK Healthcare Pharmacy',
  dlNumber: 'DL-TN-CH-12345/20',
  gstin: '33AAAAA0000A1Z5',
  lowStockAlerts: true,
  expiryAlerts: true,
  emailNotifications: false,
  notificationEmail: 'admin@drrkhealthcare.com',
};

export function applyThemeToDocument(theme: ThemeMode) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (theme === 'dark') {
    root.classList.add('dark');
    root.setAttribute('data-theme', 'dark');
  } else {
    root.classList.remove('dark');
    root.setAttribute('data-theme', 'light');
  }
}

export function loadPharmacySettings(): PharmacySettings {
  if (typeof window === 'undefined') return DEFAULT_SETTINGS;
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw);
    // Migrate old `appearance` field gracefully if present
    const theme: ThemeMode =
      parsed.theme === 'dark' || parsed.appearance === 'Forest Contrast' ? 'dark' : 'light';
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      theme,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function savePharmacySettings(next: PharmacySettings) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  applyThemeToDocument(next.theme);
  queueMicrotask(() => {
    window.dispatchEvent(new CustomEvent('drrk-settings-updated', { detail: next }));
  });
}

export function getCurrencySymbolFromSettings(settings: PharmacySettings): string {
  return settings.language === 'English (USD $)' ? '$' : '₹';
}

export function usePharmacySettings() {
  const [settings, setSettings] = useState<PharmacySettings>(DEFAULT_SETTINGS);

  useEffect(() => {
    const initial = loadPharmacySettings();
    setSettings(initial);
    applyThemeToDocument(initial.theme);

    const onUpdated = () => {
      const latest = loadPharmacySettings();
      setSettings(latest);
      applyThemeToDocument(latest.theme);
    };
    window.addEventListener('drrk-settings-updated', onUpdated);
    window.addEventListener('storage', onUpdated);
    return () => {
      window.removeEventListener('drrk-settings-updated', onUpdated);
      window.removeEventListener('storage', onUpdated);
    };
  }, []);

  const updateSetting = <K extends keyof PharmacySettings>(
    key: K,
    value: PharmacySettings[K]
  ) => {
    const next = { ...loadPharmacySettings(), [key]: value };
    setSettings(next);
    savePharmacySettings(next);
  };

  return {
    settings,
    updateSetting,
    currencySymbol: getCurrencySymbolFromSettings(settings),
  };
}
