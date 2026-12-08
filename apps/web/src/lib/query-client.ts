import { QueryClient } from "@tanstack/react-query";
import { ApiError } from "./api";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: false,
      retry: (failureCount, error) => {
        if (error instanceof ApiError && error.status < 500) return false;
        return failureCount < 1;
      },
    },
    mutations: {
      retry: false,
    },
  },
});

export const queryKeys = {
  me: ["me"] as const,
  venue: ["venue"] as const,
  courts: ["courts"] as const,
  availability: (date: string, courtId?: string) => ["availability", date, courtId ?? "all"] as const,
  booking: (code: string) => ["booking", code] as const,
  dashboard: (date?: string) => ["dashboard", date ?? "today"] as const,
  schedule: (date: string, courtId?: string) => ["schedule", date, courtId ?? "all"] as const,
  bookings: (params: Record<string, unknown>) => ["bookings", params] as const,
  bookingDetail: (id: string) => ["booking-detail", id] as const,
  payments: (params: Record<string, unknown>) => ["payments", params] as const,
  refunds: (params: Record<string, unknown>) => ["refunds", params] as const,
  customers: (params: Record<string, unknown>) => ["customers", params] as const,
  customer: (id: string) => ["customer", id] as const,
  notifications: (params: Record<string, unknown>) => ["notifications", params] as const,
  waStatus: ["wa-status"] as const,
  revenue: (from: string, to: string) => ["revenue", from, to] as const,
  occupancy: (from: string, to: string) => ["occupancy", from, to] as const,
  audit: (params: Record<string, unknown>) => ["audit", params] as const,
  users: ["users"] as const,
  courtsAdmin: ["courts-admin"] as const,
  priceRules: ["price-rules"] as const,
  holidays: ["holidays"] as const,
  closures: (date?: string) => ["closures", date ?? "all"] as const,
  reschedules: (status: string) => ["reschedules", status] as const,
};
