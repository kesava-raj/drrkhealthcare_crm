'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { fetchMedicines, subscribeToRealtimeUpdates } from '@/lib/data-service';
import { usePharmacySettings } from '@/lib/settings-service';
import { INITIAL_TEST_PROFILES } from '@/lib/mockData';
import { AppRole, Medicine } from '@/types/database';
import {
  LayoutGrid,
  Package,
  ShoppingCart,
  History,
  BookOpen,
  Users,
  Settings,
  HelpCircle,
  Search,
  Bell,
  Menu,
  X,
  PanelLeftClose,
  PanelLeftOpen,
  ChevronDown,
  UserCheck,
  AlertTriangle,
  Database,
  LogOut,
  Plus,
  CheckCircle2,
  FileSpreadsheet,
  Sun,
  Moon,
} from 'lucide-react';

const PAGE_META: Record<string, { title: string; subtitle: string }> = {
  '/': { title: 'Overview', subtitle: 'Pharmacy summary, sales & stock analytics' },
  '/inventory': { title: 'Product List', subtitle: "Let's check your pharmacy inventory today" },
  '/stock-entry': { title: 'Stock Entry', subtitle: 'Restock existing medicines or add new medicines to live inventory' },
  '/billing': { title: 'Orders & POS Billing', subtitle: 'FEFO counter billing & recent invoices' },
  '/audit': { title: 'Stock Ledger & Audit', subtitle: 'Date-wise stock movements & audit trail' },
  '/accounts': { title: 'Accounts & Payments', subtitle: 'Chart of accounts, stock valuation & payments' },
  '/users': { title: 'Staff & Access Control', subtitle: 'Manage pharmacy team roles & permissions' },
  '/settings': { title: 'Settings', subtitle: 'Pharmacy details, appearance & system notices' },
};

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const {
    user,
    role,
    isLoading,
    switchTestProfile,
    logout,
    canManageUsers,
    canViewAudit,
    canViewAccounts,
    isConfigured,
  } = useAuth();

  const { settings, updateSetting } = usePharmacySettings();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [roleMenuOpen, setRoleMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [globalSearch, setGlobalSearch] = useState('');
  const [alerts, setAlerts] = useState<{
    lowStock: Medicine[];
    outOfStock: Medicine[];
    expiringSoon: Medicine[];
  }>({
    lowStock: [],
    outOfStock: [],
    expiringSoon: [],
  });

  useEffect(() => {
    if (!isLoading && !user && pathname !== '/login') {
      router.replace('/login');
    }
  }, [isLoading, user, pathname, router]);

  useEffect(() => {
    if (pathname === '/login' || !user) return;
    let active = true;
    const refreshAlerts = () => {
      fetchMedicines()
        .then((meds) => {
          if (!active) return;
          const outOfStock = meds.filter((m) => (m.total_stock || 0) <= 0);
          const lowStock = meds.filter((m) => (m.total_stock || 0) > 0 && m.is_low_stock);
          const expiringSoon = meds.filter(
            (m) => (m.total_stock || 0) > 0 && (m.has_expired || m.has_expiring_soon)
          );
          setAlerts({ lowStock, outOfStock, expiringSoon });
        })
        .catch(() => { });
    };
    refreshAlerts();
    const unsubscribe = subscribeToRealtimeUpdates(refreshAlerts);
    return () => {
      active = false;
      unsubscribe();
    };
  }, [pathname, user]);

  const meta = PAGE_META[pathname] || {
    title: 'DRRK Healthcare',
    subtitle: 'Pharmacy Inventory & CRM',
  };

  const navItems = useMemo(
    () => [
      { label: 'Overview', href: '/', icon: LayoutGrid, show: true },
      { label: 'Products', href: '/inventory', icon: Package, show: true },
      { label: 'Stock Entry', href: '/stock-entry', icon: FileSpreadsheet, show: true },
      { label: 'POS & Orders', href: '/billing', icon: ShoppingCart, show: true },
      { label: 'Stock Ledger', href: '/audit', icon: History, show: canViewAudit },
      { label: 'Accounts', href: '/accounts', icon: BookOpen, show: canViewAccounts },
      { label: 'Staff & Roles', href: '/users', icon: Users, show: canManageUsers },
    ],
    [canViewAudit, canViewAccounts, canManageUsers]
  );

  const secondaryItems = [
    { label: 'Settings', href: '/settings', icon: Settings },
  ];

  const handleGlobalSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = globalSearch.trim();
    if (q) {
      router.push(`/inventory?q=${encodeURIComponent(q)}`);
    } else {
      router.push('/inventory');
    }
  };

  const roleBadgeLabel: Record<AppRole, string> = {
    admin: 'Admin',
    pharmacist: 'Pharmacist',
    accountant: 'Accountant',
  };

  const initials = (user?.full_name || 'DR')
    .split(' ')
    .map((p) => p[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase();

  const totalAlerts =
    (settings.lowStockAlerts ? alerts.outOfStock.length + alerts.lowStock.length : 0) +
    (settings.expiryAlerts ? alerts.expiringSoon.length : 0);

  const SidebarContent = ({ isMobile = false }: { isMobile?: boolean }) => (
    <div className="flex flex-col h-full text-white select-none">
      {/* Brand Row */}
      <div className="flex items-center justify-between px-4 pt-5 pb-4">
        <Link
          href="/"
          onClick={() => isMobile && setMobileOpen(false)}
          className="flex items-center gap-2.5 min-w-0"
        >
          <div className="w-9 h-9 rounded-xl bg-[#D9F378] flex items-center justify-center text-[#132A24] font-black shadow-xs shrink-0">
            <Plus className="w-5 h-5 stroke-[3]" />
          </div>
          {(!collapsed || isMobile) && (
            <div className="min-w-0">
              <span className="text-lg font-extrabold tracking-tight text-white block leading-none">
                DRRK Care
              </span>
              <span className="text-[10px] text-[#9EB3AC] font-medium block mt-0.5 truncate">
                Pharmacy CRM
              </span>
            </div>
          )}
        </Link>

        {isMobile ? (
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="p-1.5 rounded-lg text-white/70 hover:text-white hover:bg-white/10"
            aria-label="Close navigation"
          >
            <X className="w-5 h-5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="p-1.5 rounded-lg text-white/70 hover:text-white hover:bg-white/10 transition"
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? (
              <PanelLeftOpen className="w-4 h-4" />
            ) : (
              <PanelLeftClose className="w-4 h-4" />
            )}
          </button>
        )}
      </div>

      {/* Primary Nav */}
      <nav className="flex-1 px-3 space-y-1 overflow-y-auto no-scrollbar">
        {navItems
          .filter((item) => item.show)
          .map((item) => {
            const isActive = pathname === item.href;
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => isMobile && setMobileOpen(false)}
                className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition ${isActive
                    ? 'bg-[#D9F378] text-[#132A24] shadow-sm'
                    : 'text-[#B5C7C1] hover:text-white hover:bg-white/8'
                  }`}
                title={collapsed && !isMobile ? item.label : undefined}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${isActive ? 'text-[#132A24]' : 'text-[#9EB3AC]'
                    }`}
                />
                {(!collapsed || isMobile) && <span className="truncate">{item.label}</span>}
              </Link>
            );
          })}

        <div className="pt-4 mt-4 border-t border-white/10 space-y-1">
          {secondaryItems.map((item) => {
            const isActive = pathname === item.href;
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => isMobile && setMobileOpen(false)}
                className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition ${isActive
                    ? 'bg-[#D9F378] text-[#132A24] shadow-sm'
                    : 'text-[#B5C7C1] hover:text-white hover:bg-white/8'
                  }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${isActive ? 'text-[#132A24]' : 'text-[#9EB3AC]'
                    }`}
                />
                {(!collapsed || isMobile) && <span>{item.label}</span>}
              </Link>
            );
          })}

          <button
            type="button"
            onClick={() => {
              setGuideOpen(true);
              if (isMobile) setMobileOpen(false);
            }}
            className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold text-[#B5C7C1] hover:text-white hover:bg-white/8 transition text-left"
          >
            <HelpCircle className="w-4 h-4 shrink-0 text-[#9EB3AC]" />
            {(!collapsed || isMobile) && <span>Register Guide</span>}
          </button>
        </div>
      </nav>

      {/* Bottom Stock Register / Sync Card (Pharmly Upgrade Card equivalent) */}
      {(!collapsed || isMobile) && (
        <div className="p-3">
          <div className="rounded-2xl bg-[#1D3E37] border border-white/10 p-3.5 space-y-2.5">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-white/10 flex items-center justify-center">
                <Database className="w-4 h-4 text-[#D9F378]" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-white leading-tight">Stock Register</p>
                <p className="text-[10px] text-[#9EB3AC]">
                  {isConfigured ? 'Supabase Configured' : 'Local Mode Active'}
                </p>
              </div>
            </div>
            <p className="text-[11px] text-[#B5C7C1] leading-snug">
              Live pharmacy inventory &amp; stock ledger maintained in real time.
            </p>
            <Link
              href="/settings"
              onClick={() => isMobile && setMobileOpen(false)}
              className="block w-full text-center py-2 rounded-xl bg-[#D9F378] hover:bg-[#CBE961] text-[#132A24] text-xs font-bold transition"
            >
              System Settings
            </Link>
          </div>
        </div>
      )}

      {/* Sign Out Footer */}
      <div className="px-4 py-3 border-t border-white/10 flex items-center justify-between text-xs text-[#9EB3AC]">
        {(!collapsed || isMobile) ? (
          <button
            type="button"
            onClick={async () => {
              await logout();
              if (isMobile) setMobileOpen(false);
              router.push('/login');
            }}
            className="flex items-center gap-2 hover:text-white transition w-full"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={async () => {
              await logout();
              router.push('/login');
            }}
            title="Sign Out"
            className="mx-auto p-1 hover:text-white"
          >
            <LogOut className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );

  if (pathname === '/login') {
    return <>{children}</>;
  }

  return (
    <>
      {(isLoading || !user) && (
        <div className="fixed inset-0 z-[100] min-h-screen bg-[#F5F7F6] flex flex-col items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-gray-200/80 p-8 shadow-sm text-center max-w-sm w-full space-y-3">
            <div className="w-11 h-11 rounded-2xl bg-[#132A24] text-[#D9F378] flex items-center justify-center mx-auto font-black">
              <Plus className="w-6 h-6 stroke-[3]" />
            </div>
            <p className="text-sm font-extrabold text-[#132A24]">
              {isLoading ? 'Checking session...' : 'Sign in required'}
            </p>
            <p className="text-xs text-gray-400">
              Redirecting to DRRK Care login...
            </p>
            {!isLoading && (
              <Link
                href="/login"
                className="inline-block px-5 py-2.5 rounded-xl bg-[#D9F378] text-[#132A24] text-xs font-extrabold"
              >
                Go to Login Page →
              </Link>
            )}
          </div>
        </div>
      )}

      <div
        className={
          isLoading || !user
            ? 'hidden'
            : 'min-h-screen bg-[#F5F7F6] text-[#132A24] flex'
        }
      >
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:block shrink-0 p-3 transition-all duration-200 ${collapsed ? 'w-[92px]' : 'w-[252px]'
          }`}
      >
        <div className="sticky top-3 h-[calc(100vh-1.5rem)] rounded-3xl bg-[#132A24] shadow-xl overflow-hidden">
          <SidebarContent />
        </div>
      </aside>

      {/* Mobile Drawer Overlay */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative w-72 max-w-[82vw] h-full bg-[#132A24] shadow-2xl z-10">
            <SidebarContent isMobile />
          </aside>
        </div>
      )}

      {/* Main Content Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar (Desktop & Mobile) */}
        <header className="sticky top-0 z-30 px-3 sm:px-6 pt-3 pb-2 bg-[#F5F7F6]/90 backdrop-blur-md">
          <div className="bg-white rounded-2xl border border-gray-200/70 px-4 py-3 shadow-2xs flex items-center justify-between gap-3">
            {/* Mobile Hamburger + Desktop Title */}
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="lg:hidden p-2 -ml-1 rounded-xl text-[#132A24] hover:bg-gray-100"
                aria-label="Open navigation menu"
              >
                <Menu className="w-5 h-5" />
              </button>

              <div className="hidden sm:block min-w-0">
                <h1 className="text-lg font-extrabold text-[#132A24] tracking-tight leading-tight truncate">
                  {meta.title}
                </h1>
                <p className="text-xs text-gray-400 font-medium truncate">{meta.subtitle}</p>
              </div>
              <div className="sm:hidden min-w-0">
                <span className="text-sm font-extrabold text-[#132A24] truncate block">
                  DRRK Care
                </span>
              </div>
            </div>

            {/* Global Search (Desktop/Tablet) */}
            <form
              onSubmit={handleGlobalSearch}
              className="hidden md:flex items-center flex-1 max-w-md relative"
            >
              <Search className="w-4 h-4 text-gray-400 absolute left-3.5 pointer-events-none" />
              <input
                type="text"
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                placeholder="Search medicine, batch, or register..."
                className="w-full pl-10 pr-4 py-2 rounded-full bg-[#F5F7F6] border border-gray-200/70 text-xs text-[#132A24] placeholder-gray-400 focus:outline-hidden focus:ring-2 focus:ring-[#D9F378] focus:bg-white transition"
              />
            </form>

            {/* Right Controls: Theme Toggle + Notification Bell + Profile/Role Pill */}
            <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
              {/* Quick Light / Dark Theme Toggle */}
              <button
                type="button"
                onClick={() => updateSetting('theme', settings.theme === 'light' ? 'dark' : 'light')}
                className="w-9 h-9 rounded-full bg-[#F5F7F6] hover:bg-gray-200/70 flex items-center justify-center text-[#132A24] transition"
                aria-label="Toggle light and dark theme"
                title={settings.theme === 'light' ? 'Switch to Dark Mode' : 'Switch to Light Mode'}
              >
                {settings.theme === 'light' ? (
                  <Moon className="w-4 h-4" />
                ) : (
                  <Sun className="w-4 h-4 text-[#D9F378]" />
                )}
              </button>

              {/* Alerts Bell */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setNotifOpen((o) => !o);
                    setRoleMenuOpen(false);
                  }}
                  className="relative w-9 h-9 rounded-full bg-[#F5F7F6] hover:bg-gray-200/70 flex items-center justify-center text-[#132A24] transition"
                  aria-label="Stock alerts"
                >
                  <Bell className="w-4 h-4" />
                  {totalAlerts > 0 && (
                    <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-rose-500 ring-2 ring-white" />
                  )}
                </button>

                {notifOpen && (
                  <div className="absolute right-0 mt-2 w-80 bg-white rounded-2xl shadow-xl border border-gray-200 p-3 z-50">
                    <div className="flex items-center justify-between pb-2 border-b border-gray-100">
                      <span className="text-xs font-extrabold text-[#132A24]">
                        Pharmacy Alerts ({totalAlerts})
                      </span>
                      <Link
                        href="/inventory"
                        onClick={() => setNotifOpen(false)}
                        className="text-[11px] font-bold text-emerald-700 hover:underline"
                      >
                        View Inventory
                      </Link>
                    </div>
                    <div className="max-h-64 overflow-y-auto divide-y divide-gray-100 mt-1">
                      {settings.lowStockAlerts &&
                        alerts.outOfStock.slice(0, 4).map((m) => (
                          <div key={`oos-${m.id}`} className="py-2 flex items-center justify-between text-xs">
                            <span className="font-semibold text-gray-800 truncate pr-2">{m.name}</span>
                            <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 text-[10px] font-bold shrink-0">
                              Out of Stock
                            </span>
                          </div>
                        ))}
                      {settings.lowStockAlerts &&
                        alerts.lowStock.slice(0, 4).map((m) => (
                          <div key={`low-${m.id}`} className="py-2 flex items-center justify-between text-xs">
                            <span className="font-semibold text-gray-800 truncate pr-2">{m.name}</span>
                            <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold shrink-0">
                              Low: {m.total_stock}
                            </span>
                          </div>
                        ))}
                      {settings.expiryAlerts &&
                        alerts.expiringSoon.slice(0, 4).map((m) => (
                          <div key={`exp-${m.id}`} className="py-2 flex items-center justify-between text-xs">
                            <span className="font-semibold text-gray-800 truncate pr-2">{m.name}</span>
                            <span className="px-2 py-0.5 rounded-full bg-orange-100 text-orange-800 text-[10px] font-bold shrink-0">
                              {m.has_expired ? 'Expired Batch' : 'Expiring ≤90d'}
                            </span>
                          </div>
                        ))}
                      {totalAlerts === 0 && (
                        <div className="py-6 text-center text-xs text-gray-400 flex flex-col items-center gap-1">
                          <CheckCircle2 className="w-5 h-5 text-emerald-500" />
                          <span>
                            {!settings.lowStockAlerts && !settings.expiryAlerts
                              ? 'Alerts muted in Settings'
                              : 'All stock levels healthy'}
                          </span>
                        </div>
                      )}
                    </div>
                    <div className="border-t border-gray-100 mt-1 pt-1 px-2">
                      <button
                        type="button"
                        onClick={async () => {
                          setRoleMenuOpen(false);
                          await logout();
                          router.push('/login');
                        }}
                        className="w-full text-left px-2.5 py-2 rounded-xl text-xs font-bold text-rose-600 hover:bg-rose-50 flex items-center gap-2"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        <span>Sign Out</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Profile & Role Switcher */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setRoleMenuOpen((o) => !o);
                    setNotifOpen(false);
                  }}
                  className="flex items-center gap-2 pl-1.5 pr-2.5 py-1 rounded-full bg-[#F5F7F6] hover:bg-gray-200/70 border border-gray-200/60 transition"
                >
                  <div className="w-7 h-7 rounded-full bg-[#132A24] text-[#D9F378] flex items-center justify-center text-[11px] font-extrabold shrink-0">
                    {initials}
                  </div>
                  <div className="hidden sm:block text-left leading-tight">
                    <p className="text-xs font-bold text-[#132A24] truncate max-w-[120px]">
                      {user?.full_name || 'Staff'}
                    </p>
                    <p className="text-[10px] text-gray-400 capitalize">{role}</p>
                  </div>
                  <ChevronDown className="w-3.5 h-3.5 text-gray-400" />
                </button>

                {roleMenuOpen && (
                  <div className="absolute right-0 mt-2 w-72 bg-white rounded-2xl shadow-xl border border-gray-200 py-2 z-50">
                    <div className="px-3.5 py-2 border-b border-gray-100">
                      <p className="text-[11px] font-bold text-gray-400 uppercase tracking-wider">
                        Switch Active Staff / Role
                      </p>
                    </div>
                    {INITIAL_TEST_PROFILES.map((prof) => {
                      const isSelected = user?.id === prof.id;
                      const desc =
                        prof.role === 'admin'
                          ? 'Doctor / Admin • Full access'
                          : prof.role === 'pharmacist'
                            ? 'Pharmacist • Inventory, Stock Entry & POS'
                            : 'Accountant • Ledger, Audit & Accounts';
                      return (
                        <button
                          key={prof.id}
                          type="button"
                          onClick={() => {
                            switchTestProfile(prof.id);
                            setRoleMenuOpen(false);
                          }}
                          className={`w-full text-left px-3.5 py-2 text-xs flex items-center justify-between hover:bg-gray-50 ${
                            isSelected ? 'bg-[#D9F378]/25 font-bold text-[#132A24]' : 'text-gray-700'
                          }`}
                        >
                          <div>
                            <p className="font-semibold">{prof.full_name}</p>
                            <p className="text-[10px] text-gray-400">{desc}</p>
                          </div>
                          {isSelected && <UserCheck className="w-4 h-4 text-[#132A24] shrink-0" />}
                        </button>
                      );
                    })}
                    <div className="border-t border-gray-100 mt-1 pt-1 px-2">
                      <button
                        type="button"
                        onClick={async () => {
                          setRoleMenuOpen(false);
                          await logout();
                          router.push('/login');
                        }}
                        className="w-full text-left px-2.5 py-2 rounded-xl text-xs font-bold text-rose-600 hover:bg-rose-50 flex items-center gap-2"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        <span>Sign Out</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Mobile Page Title */}
          <div className="sm:hidden px-1 pt-2.5 flex items-center justify-between">
            <div>
              <h1 className="text-lg font-extrabold text-[#132A24] tracking-tight">{meta.title}</h1>
              <p className="text-[11px] text-gray-500">{meta.subtitle}</p>
            </div>
            {alerts.outOfStock.length > 0 && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                <AlertTriangle className="w-3 h-3" />
                {alerts.outOfStock.length} out
              </span>
            )}
          </div>
        </header>

        {/* Page Body */}
        <main className="flex-1 px-3 sm:px-6 pb-8 pt-2">{children}</main>
      </div>

      {/* Interactive Stock Register & CRM Guide Modal */}
      {guideOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setGuideOpen(false)}
        >
          <div
            className="bg-white rounded-3xl max-w-2xl w-full max-h-[88vh] overflow-y-auto shadow-2xl border border-gray-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-[#132A24] text-white px-6 py-5 flex items-center justify-between sticky top-0 z-10">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-[#D9F378] text-[#132A24] flex items-center justify-center shrink-0">
                  <HelpCircle className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-black">DRRK Stock Register &amp; CRM Guide</h2>
                  <p className="text-[11px] text-[#9EB3AC]">
                    Live pharmacy workflow synced with Supabase
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setGuideOpen(false)}
                className="p-1.5 rounded-full bg-white/10 hover:bg-white/20 text-white transition"
                aria-label="Close guide"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-5 text-xs text-gray-700">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-4 rounded-2xl bg-[#F5F7F6] border border-gray-200/70 space-y-1.5">
                  <p className="font-black text-[#132A24] text-sm">1. Add / Restock Stock</p>
                  <p className="text-gray-600 leading-relaxed">
                    Open <strong>Stock Entry</strong>, pick <strong>Category → Medicine</strong> (or choose{' '}
                    <strong>Add New Medicine</strong>), enter <code>RECEIVED</code>, <code>AMOUNT</code>,{' '}
                    <code>MRP</code>, <code>FREE</code>, <code>USED</code>, <code>BILL</code>, <code>SELL</code>, click{' '}
                    <strong>+ Add to List</strong>, and hit <strong>Save Stock Entry</strong>.
                  </p>
                </div>

                <div className="p-4 rounded-2xl bg-[#F5F7F6] border border-gray-200/70 space-y-1.5">
                  <p className="font-black text-[#132A24] text-sm">2. Counter POS Billing</p>
                  <p className="text-gray-600 leading-relaxed">
                    Open <strong>POS &amp; Orders</strong>. Use <strong>Quick Add Medicine</strong> inside{' '}
                    <strong>Current Bill</strong> or click <strong>+ Add to Bill</strong> on any medicine card. FEFO
                    automatically selects the earliest-expiring batch and updates the register.
                  </p>
                </div>

                <div className="p-4 rounded-2xl bg-[#F5F7F6] border border-gray-200/70 space-y-1.5">
                  <p className="font-black text-[#132A24] text-sm">3. Register Analytics &amp; Export</p>
                  <p className="text-gray-600 leading-relaxed">
                    Open <strong>Stock Ledger</strong> (Admin / Accountant) to filter by Category or Medicine Drop Box,
                    inspect Bought vs Sold growth/downfall graphs, and export live <code>.xlsx</code> reports.
                  </p>
                </div>

                <div className="p-4 rounded-2xl bg-[#F5F7F6] border border-gray-200/70 space-y-1.5">
                  <p className="font-black text-[#132A24] text-sm">4. Team Roles &amp; Permissions</p>
                  <p className="text-gray-600 leading-relaxed">
                    Switch profiles in the top-right menu: <strong>Dr. Ramkumar</strong> (Admin/Full Access),{' '}
                    <strong>Uma &amp; Abishek</strong> (Pharmacists: Products, Stock Entry, POS),{' '}
                    <strong>Ruba &amp; Gokila</strong> (Accountants: Ledger, Audit, Accounts).
                  </p>
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-[#132A24]/5 border border-[#132A24]/15">
                <p className="font-extrabold text-[#132A24] mb-1">10-Column Register Formula</p>
                <p className="font-mono text-[11px] text-gray-600">
                  BALANCE = Previous Balance + RECEIVED + FREE − USED &nbsp;|&nbsp; BILL = RECEIVED × AMOUNT &nbsp;|&nbsp;
                  SELL = USED × MRP
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-gray-100">
                <Link
                  href="/stock-entry"
                  onClick={() => setGuideOpen(false)}
                  className="px-4 py-2 rounded-xl bg-[#D9F378] hover:bg-[#CBE961] text-[#132A24] font-extrabold transition"
                >
                  Open Stock Entry
                </Link>
                <Link
                  href="/billing"
                  onClick={() => setGuideOpen(false)}
                  className="px-4 py-2 rounded-xl bg-[#132A24] hover:bg-[#1D3E37] text-white font-extrabold transition"
                >
                  Open POS Billing
                </Link>
                {canViewAudit && (
                  <Link
                    href="/audit"
                    onClick={() => setGuideOpen(false)}
                    className="px-4 py-2 rounded-xl border border-gray-200 hover:bg-gray-50 text-[#132A24] font-extrabold transition"
                  >
                    Open Stock Ledger
                  </Link>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
      </div>
    </>
  );
}
