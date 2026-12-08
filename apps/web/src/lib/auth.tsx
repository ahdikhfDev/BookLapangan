import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Navigate, Outlet, useLocation } from "react-router-dom";
import type { ApiEnvelope, LoginResult } from "@arenaku/shared";
import { api, setCsrfToken } from "./api";
import { queryKeys } from "./query-client";

export function useMe() {
  return useQuery({
    queryKey: queryKeys.me,
    queryFn: async () => {
      const result = await api<ApiEnvelope<LoginResult>>("/api/admin/auth/me");
      setCsrfToken(result.data.csrfToken);
      return result.data;
    },
    retry: false,
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
  });
}

export function useLogin() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (input: { email: string; password: string; remember: boolean }) => {
      const result = await api<ApiEnvelope<LoginResult>>("/api/admin/auth/login", {
        method: "POST",
        body: input,
      });
      setCsrfToken(result.data.csrfToken);
      return result.data;
    },
    onSuccess: (data) => {
      client.setQueryData(queryKeys.me, data);
    },
  });
}

export function useLogout() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => api<void>("/api/admin/auth/logout", { method: "POST" }),
    onSettled: () => {
      setCsrfToken(null);
      client.clear();
    },
  });
}

export function AdminGuard() {
  const location = useLocation();
  const { data, isLoading, isError } = useMe();

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-navy">
        <div className="flex flex-col items-center gap-4 text-white/70">
          <span className="grid size-12 animate-pulse-soft place-items-center rounded-2xl bg-lime text-lg font-bold text-ink">
            A
          </span>
          <p className="text-sm">Memeriksa sesi…</p>
        </div>
      </div>
    );
  }

  if (isError || !data) {
    return <Navigate to="/admin/login" replace state={{ from: location.pathname }} />;
  }

  return <Outlet />;
}
