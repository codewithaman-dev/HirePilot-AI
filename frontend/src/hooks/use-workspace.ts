"use client";

import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { Session, User } from "@supabase/supabase-js";

import { ApiError, apiClient } from "@/lib/api";
import { isSupabaseConfigured } from "@/lib/env";
import type {
  AuthMeResponse,
  DashboardDateRange,
  DashboardOverviewResponse,
  DatabaseHealthResponse,
  HealthResponse,
  TeamListResponse,
} from "@/lib/schemas";
import { createClient } from "@/lib/supabase/client";

export interface WorkspaceState {
  configured: boolean;
  authLoading: boolean;
  session: Session | null;
  user: User | null;
  profile: AuthMeResponse | null;
  profileLoading: boolean;
  needsOnboarding: boolean;
  isSuspended: boolean;
  profileError: ApiError | null;
  signOut: () => Promise<void>;
}

const WorkspaceContext = createContext<WorkspaceState | null>(null);

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const configured = isSupabaseConfigured();
  const queryClient = useQueryClient();
  const [session, setSession] = useState<Session | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(() =>
    Boolean(configured && createClient())
  );

  useEffect(() => {
    if (!configured) {
      return;
    }

    const supabase = createClient();
    if (!supabase) {
      return;
    }

    let active = true;

    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setSession(data.session ?? null);
      setAuthLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setAuthLoading(false);
      void queryClient.invalidateQueries({ queryKey: ["auth", "me"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard", "overview"] });
      void queryClient.invalidateQueries({ queryKey: ["settings"] });
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [configured, queryClient]);

  const accessToken = session?.access_token;

  const meQuery = useQuery<AuthMeResponse, ApiError>({
    queryKey: ["auth", "me", session?.user?.id ?? "anonymous"],
    queryFn: ({ signal }) => apiClient.getMe(accessToken, signal),
    enabled: configured && Boolean(accessToken),
    retry: (failureCount, error) => {
      if (error.status === 401 || error.status === 403 || error.status === 404) {
        return false;
      }
      return failureCount < 1;
    },
  });

  const isSuspended = Boolean(
    configured &&
      session?.user &&
      meQuery.error &&
      meQuery.error.status === 403 &&
      meQuery.error.message.toLowerCase().includes("suspended")
  );

  const needsOnboarding = Boolean(
    configured &&
      session?.user &&
      meQuery.error &&
      !isSuspended &&
      (meQuery.error.status === 403 || meQuery.error.status === 404)
  );

  const signOut = useCallback(async () => {
    const supabase = createClient();
    if (supabase) {
      await supabase.auth.signOut();
    }
    setSession(null);
    queryClient.removeQueries({ queryKey: ["auth"] });
    queryClient.removeQueries({ queryKey: ["dashboard"] });
    queryClient.removeQueries({ queryKey: ["settings"] });
  }, [queryClient]);

  const value = useMemo<WorkspaceState>(
    () => ({
      configured,
      authLoading,
      session,
      user: session?.user ?? null,
      profile: meQuery.data ?? null,
      profileLoading: Boolean(accessToken) && meQuery.isLoading,
      needsOnboarding,
      isSuspended,
      profileError:
        meQuery.error && !needsOnboarding && !isSuspended ? meQuery.error : null,
      signOut,
    }),
    [
      configured,
      authLoading,
      session,
      meQuery.data,
      meQuery.isLoading,
      meQuery.error,
      accessToken,
      needsOnboarding,
      isSuspended,
      signOut,
    ]
  );

  return createElement(WorkspaceContext.Provider, { value }, children);
}

export function useWorkspace(): WorkspaceState {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) {
    throw new Error("useWorkspace must be used within a WorkspaceProvider");
  }
  return ctx;
}

export function hasWorkspacePermission(
  profile: AuthMeResponse | null | undefined,
  resource: string,
  action: string
): boolean {
  if (!profile) return false;
  const actions = profile.permissions?.[resource];
  if (Array.isArray(actions)) {
    return actions.includes(action);
  }
  if (profile.role === "owner") return true;
  if (profile.role === "admin" && action !== "manage_owners" && action !== "transfer_ownership" && action !== "billing") {
    return true;
  }
  return false;
}

export function useDashboardOverview(
  enabled: boolean,
  options?: {
    dateRange?: DashboardDateRange;
    accessToken?: string;
    userId?: string;
    organizationId?: string;
  }
) {
  const dateRange = options?.dateRange ?? "30d";
  const accessToken = options?.accessToken;
  const userId = options?.userId ?? "anonymous";
  const organizationId = options?.organizationId ?? "no-org";

  return useQuery<DashboardOverviewResponse, ApiError>({
    queryKey: ["dashboard", "overview", userId, organizationId, dateRange],
    queryFn: ({ signal }) =>
      apiClient.getDashboardOverview({ dateRange, accessToken, signal }),
    enabled,
    staleTime: 30_000,
  });
}

export function useTeamMembers(
  enabled: boolean,
  options?: {
    accessToken?: string;
    userId?: string;
    organizationId?: string;
  }
) {
  const accessToken = options?.accessToken;
  const userId = options?.userId ?? "anonymous";
  const organizationId = options?.organizationId ?? "no-org";

  return useQuery<TeamListResponse, ApiError>({
    queryKey: ["settings", "team", userId, organizationId],
    queryFn: ({ signal }) => apiClient.getTeamMembers(accessToken, signal),
    enabled,
    staleTime: 30_000,
  });
}

export function useBackendHealth() {
  return useQuery<HealthResponse, ApiError>({
    queryKey: ["backend", "health"],
    queryFn: ({ signal }) => apiClient.getHealth(signal),
    retry: 1,
    staleTime: 15_000,
  });
}

export function useDatabaseHealth() {
  return useQuery<DatabaseHealthResponse, ApiError>({
    queryKey: ["backend", "health", "db"],
    queryFn: ({ signal }) => apiClient.getDatabaseHealth(signal),
    retry: 1,
    staleTime: 15_000,
  });
}
