"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { apiFetch, setInMemoryToken } from "@/lib/api-client";
import type {
  AuthMeResponse,
  AuthSessionResponse,
  MembershipSummary,
  UserSummary,
} from "@/lib/types";

interface AuthContextValue {
  loading: boolean;
  user: UserSummary | null;
  memberships: MembershipSummary[];
  activeOrgId: string | null;
  activeMembership: MembershipSummary | null;
  hasPermission: (permissionCode: string) => boolean;
  isModuleEnabled: (moduleCode: string) => boolean;
  refreshMe: () => Promise<void>;
  applyAuthSession: (session: AuthSessionResponse) => void;
  switchOrganization: (orgId: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<UserSummary | null>(null);
  const [memberships, setMemberships] = useState<MembershipSummary[]>([]);
  const [activeOrgId, setActiveOrgId] = useState<string | null>(null);

  const refreshMe = useCallback(async () => {
    try {
      const data = await apiFetch<AuthMeResponse>("/api/v1/auth/me");
      setUser(data.user);
      setMemberships(data.memberships);
      const fallbackOrg = data.memberships[0]?.organization_id ?? null;
      const validActive = data.memberships.some(
        (m) => m.organization_id === data.active_organization_id
      )
        ? data.active_organization_id
        : fallbackOrg;
      setActiveOrgId(validActive);
    } catch {
      setUser(null);
      setMemberships([]);
      setActiveOrgId(null);
      setInMemoryToken(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    apiFetch<AuthMeResponse>("/api/v1/auth/me")
      .then((data) => {
        if (cancelled) return;
        setUser(data.user);
        setMemberships(data.memberships);
        const fallbackOrg = data.memberships[0]?.organization_id ?? null;
        const validActive = data.memberships.some(
          (m) => m.organization_id === data.active_organization_id
        )
          ? data.active_organization_id
          : fallbackOrg;
        setActiveOrgId(validActive);
        setLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setUser(null);
        setMemberships([]);
        setActiveOrgId(null);
        setInMemoryToken(null);
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const applyAuthSession = useCallback((session: AuthSessionResponse) => {
    setInMemoryToken(session.access_token);
    setUser(session.user);
    setMemberships(session.memberships);
    setActiveOrgId(
      session.active_organization_id ??
        session.memberships[0]?.organization_id ??
        null
    );
    setLoading(false);
  }, []);

  const switchOrganization = useCallback(
    async (orgId: string) => {
      await apiFetch<void>(`/api/v1/organizations/${orgId}/switch`, {
        method: "POST",
      });
      setActiveOrgId(orgId);
      await refreshMe();
    },
    [refreshMe]
  );

  const logout = useCallback(async () => {
    try {
      await apiFetch<void>("/api/v1/auth/logout", { method: "POST" });
    } finally {
      setInMemoryToken(null);
      setUser(null);
      setMemberships([]);
      setActiveOrgId(null);
    }
  }, []);

  const activeMembership = useMemo(() => {
    if (!activeOrgId) return memberships[0] ?? null;
    return (
      memberships.find((m) => m.organization_id === activeOrgId) ??
      memberships[0] ??
      null
    );
  }, [activeOrgId, memberships]);

  const hasPermission = useCallback(
    (code: string) =>
      Boolean(activeMembership?.permissions.includes(code)),
    [activeMembership]
  );

  const isModuleEnabled = useCallback(
    (code: string) =>
      Boolean(activeMembership?.enabled_modules.includes(code)),
    [activeMembership]
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      loading,
      user,
      memberships,
      activeOrgId,
      activeMembership,
      hasPermission,
      isModuleEnabled,
      refreshMe,
      applyAuthSession,
      switchOrganization,
      logout,
    }),
    [
      loading,
      user,
      memberships,
      activeOrgId,
      activeMembership,
      hasPermission,
      isModuleEnabled,
      refreshMe,
      applyAuthSession,
      switchOrganization,
      logout,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider.");
  }
  return ctx;
}
