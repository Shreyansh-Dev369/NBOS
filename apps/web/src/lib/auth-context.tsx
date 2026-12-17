"use client";

import { usePathname } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { apiFetch, setInMemoryToken } from "@/lib/api-client";
import { applyServerPreferences } from "@/lib/preferences-context";
import type {
  AuthMeResponse,
  AuthSessionResponse,
  MembershipSummary,
  UserSummary,
} from "@/lib/types";

interface AuthContextValue {
  loading: boolean;
  switchingOrg: boolean;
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
  const pathname = usePathname();
  const [loading, setLoading] = useState(true);
  const [switchingOrg, setSwitchingOrg] = useState(false);
  const [user, setUser] = useState<UserSummary | null>(null);
  const [memberships, setMemberships] = useState<MembershipSummary[]>([]);
  const [activeOrgId, setActiveOrgId] = useState<string | null>(null);
  const sessionResolvedRef = useRef(false);

  const refreshMe = useCallback(async () => {
    try {
      const data = await apiFetch<AuthMeResponse>("/api/v1/auth/me");
      sessionResolvedRef.current = true;
      setUser(data.user);
      applyServerPreferences(data.user.preferences);
      setMemberships(data.memberships);
      const fallbackOrg = data.memberships[0]?.organization_id ?? null;
      const validActive = data.memberships.some(
        (m) => m.organization_id === data.active_organization_id
      )
        ? data.active_organization_id
        : fallbackOrg;
      setActiveOrgId(validActive);
    } catch {
      sessionResolvedRef.current = true;
      setUser(null);
      setMemberships([]);
      setActiveOrgId(null);
      setInMemoryToken(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (sessionResolvedRef.current) return;
    let cancelled = false;
    const isPublicUnauthSurface =
      !pathname.startsWith("/app") && !pathname.startsWith("/onboarding");
    const hasSessionCookie =
      typeof document !== "undefined" &&
      document.cookie.includes("nbos_csrf_token=");

    if (isPublicUnauthSurface && !hasSessionCookie) {
      queueMicrotask(() => {
        if (!cancelled) setLoading(false);
      });
      return () => {
        cancelled = true;
      };
    }

    sessionResolvedRef.current = true;
    apiFetch<AuthMeResponse>("/api/v1/auth/me")
      .then((data) => {
        if (cancelled) return;
        setUser(data.user);
        applyServerPreferences(data.user.preferences);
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
  }, [pathname]);

  const applyAuthSession = useCallback((session: AuthSessionResponse) => {
    sessionResolvedRef.current = true;
    setInMemoryToken(session.access_token);
    setUser(session.user);
    applyServerPreferences(session.user.preferences);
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
      if (orgId === activeOrgId) return;
      setSwitchingOrg(true);
      try {
        await apiFetch<void>(`/api/v1/organizations/${orgId}/switch`, {
          method: "POST",
        });
        setActiveOrgId(orgId);
        await refreshMe();
        if (typeof window !== "undefined") {
          window.dispatchEvent(new Event("nbos-notifications-changed"));
        }
      } finally {
        setSwitchingOrg(false);
      }
    },
    [activeOrgId, refreshMe]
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
      switchingOrg,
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
      switchingOrg,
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
