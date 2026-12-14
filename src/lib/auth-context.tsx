'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { Profile, AppRole } from '@/types/database';
import { createClient } from './supabase/client';
import { isSupabaseConfigured } from './data-service';
import { INITIAL_TEST_PROFILES } from './mockData';

interface AuthContextType {
  user: Profile | null;
  role: AppRole;
  isLoading: boolean;
  isConfigured: boolean;
  canEditInventory: boolean;
  canDelete: boolean;
  canManageUsers: boolean;
  canViewAudit: boolean;
  canViewAccounts: boolean;
  login: (email: string, password?: string) => Promise<{ success: boolean; error?: string }>;
  switchTestRole: (role: AppRole) => void;
  switchTestProfile: (profileId: string) => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const CURRENT_ROLE_STORAGE_KEY = 'drrk_current_test_role';
const CURRENT_PROFILE_STORAGE_KEY = 'drrk_current_test_profile';

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<Profile | null>(null);
  const [role, setRole] = useState<AppRole>('admin'); // Default to Admin for first-time owner testing
  const [isLoading, setIsLoading] = useState(true);
  const [isConfigured, setIsConfigured] = useState(false);

  useEffect(() => {
    const configured = isSupabaseConfigured();
    setIsConfigured(configured);

    if (configured) {
      const supabase = createClient();
      if (supabase) {
        // Check active session
        supabase.auth.getSession().then(({ data: { session } }) => {
          if (session?.user) {
            // Fetch profile
            supabase
              .from('profiles')
              .select('*')
              .eq('id', session.user.id)
              .single()
              .then(({ data, error }) => {
                if (data && !error) {
                  setUser(data);
                  setRole(data.role);
                } else {
                  // Fallback to meta role
                  const fallbackRole = (session.user.user_metadata?.role as AppRole) || 'pharmacist';
                  setUser({
                    id: session.user.id,
                    email: session.user.email || '',
                    full_name: session.user.user_metadata?.full_name || 'Staff Member',
                    role: fallbackRole,
                    is_active: true,
                    created_at: session.user.created_at,
                    updated_at: session.user.created_at,
                  });
                  setRole(fallbackRole);
                }
                setIsLoading(false);
              });
          } else {
            // No active session in Supabase, load test user default
            loadLocalTestUser();
          }
        });

        // Listen for auth changes
        const { data: authListener } = supabase.auth.onAuthStateChange((event, session) => {
          if (event === 'SIGNED_OUT') {
            loadLocalTestUser();
          } else if (session?.user) {
            supabase
              .from('profiles')
              .select('*')
              .eq('id', session.user.id)
              .single()
              .then(({ data }) => {
                if (data) {
                  setUser(data);
                  setRole(data.role);
                }
              });
          }
        });

        return () => {
          authListener?.subscription.unsubscribe();
        };
      }
    }

    // Offline / Demo mode
    loadLocalTestUser();
  }, []);

  function loadLocalTestUser() {
    const savedProfileId =
      typeof window !== 'undefined' ? localStorage.getItem(CURRENT_PROFILE_STORAGE_KEY) : null;
    if (!savedProfileId) {
      setUser(null);
      setIsLoading(false);
      return;
    }
    const profile =
      INITIAL_TEST_PROFILES.find((p) => p.id === savedProfileId) || INITIAL_TEST_PROFILES[0];
    setUser(profile);
    setRole(profile.role);
    setIsLoading(false);
  }

  const switchTestRole = (newRole: AppRole) => {
    const profile =
      INITIAL_TEST_PROFILES.find((p) => p.role === newRole) || INITIAL_TEST_PROFILES[0];
    if (typeof window !== 'undefined') {
      localStorage.setItem(CURRENT_ROLE_STORAGE_KEY, profile.role);
      localStorage.setItem(CURRENT_PROFILE_STORAGE_KEY, profile.id);
    }
    setUser(profile);
    setRole(profile.role);
  };

  const switchTestProfile = (profileId: string) => {
    const profile =
      INITIAL_TEST_PROFILES.find((p) => p.id === profileId) || INITIAL_TEST_PROFILES[0];
    if (typeof window !== 'undefined') {
      localStorage.setItem(CURRENT_ROLE_STORAGE_KEY, profile.role);
      localStorage.setItem(CURRENT_PROFILE_STORAGE_KEY, profile.id);
    }
    setUser(profile);
    setRole(profile.role);
  };

  const login = async (email: string, password?: string): Promise<{ success: boolean; error?: string }> => {
    if (!email.trim() || !password) {
      return { success: false, error: 'Please enter both email and password.' };
    }

    setIsLoading(true);
    const configured = isSupabaseConfigured();

    if (configured) {
      const supabase = createClient();
      if (supabase) {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });

        if (error) {
          setIsLoading(false);
          return { success: false, error: error.message };
        }

        if (data.user) {
          const { data: profile } = await supabase
            .from('profiles')
            .select('*')
            .eq('id', data.user.id)
            .single();

          if (profile) {
            setUser(profile);
            setRole(profile.role);
          } else {
            const fallbackRole = (data.user.user_metadata?.role as AppRole) || 'pharmacist';
            setUser({
              id: data.user.id,
              email: data.user.email || email.trim(),
              full_name: data.user.user_metadata?.full_name || email.trim(),
              role: fallbackRole,
              is_active: true,
              created_at: data.user.created_at,
              updated_at: data.user.created_at,
            });
            setRole(fallbackRole);
          }
          setIsLoading(false);
          return { success: true };
        }
      }
    }

    // Offline fallback only when Supabase is not configured
    const matchedProfile = INITIAL_TEST_PROFILES.find(
      (p) => p.email.toLowerCase() === email.trim().toLowerCase()
    );
    if (matchedProfile) {
      switchTestProfile(matchedProfile.id);
      setIsLoading(false);
      return { success: true };
    }

    setIsLoading(false);
    return { success: false, error: 'Invalid credentials.' };
  };

  const logout = async () => {
    const configured = isSupabaseConfigured();
    if (configured) {
      const supabase = createClient();
      if (supabase) {
        await supabase.auth.signOut();
      }
    }
    if (typeof window !== 'undefined') {
      localStorage.removeItem(CURRENT_ROLE_STORAGE_KEY);
      localStorage.removeItem(CURRENT_PROFILE_STORAGE_KEY);
    }
    setUser(null);
    setRole('pharmacist');
  };

  // Role permissions
  const canEditInventory = role === 'admin' || role === 'pharmacist';
  const canDelete = role === 'admin';
  const canManageUsers = role === 'admin';
  const canViewAudit = role === 'admin' || role === 'accountant';
  const canViewAccounts = role === 'admin' || role === 'accountant';

  return (
    <AuthContext.Provider
      value={{
        user,
        role,
        isLoading,
        isConfigured,
        canEditInventory,
        canDelete,
        canManageUsers,
        canViewAudit,
        canViewAccounts,
        login,
        switchTestRole,
        switchTestProfile,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
