import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import {
  apiFetch,
  fetchMe,
  logout as apiLogout,
  setAccessToken,
  setCurrentUser,
  setUnauthorizedHandler,
  tryRefresh,
} from './client';
import { clearQueue } from './offlineQueue';
import type { AuthPayload, HouseholdInfo, Id, JoinResponse, User } from './types';

const HOUSEHOLD_KEY = 'home_routine.household_id';

// Session death (refresh cookie expired mid-session) is rare; a full page
// navigation to /login resets all in-memory state cleanly.
setUnauthorizedHandler(() => {
  window.location.assign('/login');
});

type AuthStatus = 'restoring' | 'anon' | 'authed';

interface AuthContextValue {
  status: AuthStatus;
  user: User | null;
  households: HouseholdInfo[];
  householdsLoaded: boolean;
  currentHousehold: HouseholdInfo | null;
  signIn: (payload: AuthPayload) => Promise<void>;
  signOut: () => Promise<void>;
  refreshHouseholds: (preferredId?: Id | null) => Promise<void>;
  selectHousehold: (id: Id) => void;
  createHousehold: (name: string) => Promise<HouseholdInfo>;
  joinHousehold: (inviteToken: string) => Promise<JoinResponse>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (ctx === null) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}

function readStoredHouseholdId(): string | null {
  try {
    return localStorage.getItem(HOUSEHOLD_KEY);
  } catch {
    return null;
  }
}

function pickHouseholdId(list: HouseholdInfo[], preferredId: Id | null): string | null {
  const stored = readStoredHouseholdId();
  if (stored !== null && list.some(h => String(h.id) === stored)) return stored;
  if (preferredId !== null && list.some(h => String(h.id) === String(preferredId))) return String(preferredId);
  return list.length > 0 ? String(list[0].id) : null;
}

export default function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('restoring');
  const [user, setUser] = useState<User | null>(null);
  const [households, setHouseholds] = useState<HouseholdInfo[]>([]);
  const [householdsLoaded, setHouseholdsLoaded] = useState(false);
  const [selectedHouseholdId, setSelectedHouseholdId] = useState<string | null>(readStoredHouseholdId());

  const applyHouseholds = useCallback((list: HouseholdInfo[], preferredId: Id | null): void => {
    setHouseholds(list);
    setHouseholdsLoaded(true);
    setSelectedHouseholdId(prev => {
      if (prev !== null && list.some(h => String(h.id) === prev)) return prev;
      return pickHouseholdId(list, preferredId);
    });
  }, []);

  const refreshHouseholds = useCallback(async (preferredId: Id | null = null): Promise<void> => {
    const list = await apiFetch<HouseholdInfo[]>('/households');
    applyHouseholds(list, preferredId);
  }, [applyHouseholds]);

  // Restore the session from the httpOnly refresh cookie on app start.
  useEffect(() => {
    let cancelled = false;
    const restore = async (): Promise<void> => {
      const refreshed = await tryRefresh();
      if (cancelled || !refreshed) {
        if (!cancelled) setStatus('anon');
        return;
      }
      try {
        const me = await fetchMe();
        if (cancelled) return;
        setUser(me);
        setStatus('authed');
        const list = await apiFetch<HouseholdInfo[]>('/households');
        if (cancelled) return;
        applyHouseholds(list, null);
      } catch {
        if (!cancelled) setStatus('anon');
      }
    };
    void restore();
    return () => {
      cancelled = true;
    };
  }, [applyHouseholds]);

  const signIn = useCallback(async (payload: AuthPayload): Promise<void> => {
    setAccessToken(payload.access_token);
    setCurrentUser(payload.user);
    setUser(payload.user);
    setStatus('authed');
    try {
      await refreshHouseholds(payload.household !== null ? payload.household.id : null);
    } catch {
      setHouseholds([]);
      setHouseholdsLoaded(true);
    }
  }, [refreshHouseholds]);

  const signOut = useCallback(async (): Promise<void> => {
    await apiLogout();
    // Per-user data must not leak to the next account on a shared device.
    clearQueue();
    try {
      localStorage.removeItem(HOUSEHOLD_KEY);
    } catch {
      // storage unavailable
    }
    setSelectedHouseholdId(null);
    setUser(null);
    setHouseholds([]);
    setHouseholdsLoaded(false);
    setStatus('anon');
  }, []);

  const selectHousehold = useCallback((id: Id): void => {
    setSelectedHouseholdId(String(id));
  }, []);

  // Persist the active household across reloads.
  useEffect(() => {
    if (selectedHouseholdId === null) return;
    try {
      localStorage.setItem(HOUSEHOLD_KEY, selectedHouseholdId);
    } catch {
      // storage unavailable
    }
  }, [selectedHouseholdId]);

  const createHousehold = useCallback(async (name: string): Promise<HouseholdInfo> => {
    const created = await apiFetch<HouseholdInfo>('/households', { method: 'POST', body: { name } });
    const list = await apiFetch<HouseholdInfo[]>('/households');
    applyHouseholds(list, created.id);
    setSelectedHouseholdId(String(created.id));
    return created;
  }, [applyHouseholds]);

  const joinHousehold = useCallback(async (inviteToken: string): Promise<JoinResponse> => {
    const joined = await apiFetch<JoinResponse>('/households/join', {
      method: 'POST',
      body: { invite_token: inviteToken },
    });
    const list = await apiFetch<HouseholdInfo[]>('/households');
    applyHouseholds(list, joined.household_id);
    setSelectedHouseholdId(String(joined.household_id));
    return joined;
  }, [applyHouseholds]);

  const currentHousehold = useMemo<HouseholdInfo | null>(() => {
    if (selectedHouseholdId === null) return null;
    return households.find(h => String(h.id) === selectedHouseholdId) ?? null;
  }, [households, selectedHouseholdId]);

  const value = useMemo<AuthContextValue>(() => ({
    status,
    user,
    households,
    householdsLoaded,
    currentHousehold,
    signIn,
    signOut,
    refreshHouseholds,
    selectHousehold,
    createHousehold,
    joinHousehold,
  }), [status, user, households, householdsLoaded, currentHousehold, signIn, signOut,
    refreshHouseholds, selectHousehold, createHousehold, joinHousehold]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
