import { useQuery } from "@tanstack/react-query";
import type {
  ApiEnvelope,
  Availability,
  PublicBooking,
  PublicCourt,
  PublicVenue,
} from "@arenaku/shared";
import { api } from "./api";
import { queryKeys } from "./query-client";

export function useVenue() {
  return useQuery({
    queryKey: queryKeys.venue,
    queryFn: async () => {
      const result = await api<ApiEnvelope<PublicVenue>>("/api/public/venue");
      return result.data;
    },
    staleTime: 5 * 60 * 1000,
  });
}

export function useCourts() {
  return useQuery({
    queryKey: queryKeys.courts,
    queryFn: async () => {
      const result = await api<ApiEnvelope<PublicCourt[]>>("/api/public/courts");
      return result.data;
    },
    staleTime: 5 * 60 * 1000,
  });
}

export function useAvailability(date: string, courtId?: string) {
  return useQuery({
    queryKey: queryKeys.availability(date, courtId),
    queryFn: async () => {
      const result = await api<ApiEnvelope<Availability>>("/api/public/availability", {
        params: { date, courtId },
      });
      return result.data;
    },
    enabled: Boolean(date),
  });
}

export function useBooking(code: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.booking(code),
    queryFn: async () => {
      const result = await api<ApiEnvelope<PublicBooking>>(`/api/public/bookings/${code}`);
      return result.data;
    },
    enabled: enabled && Boolean(code),
    retry: false,
  });
}

export function usePublicBooking(code: string) {
  return useBooking(code);
}
