import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { CalendarX2, Lock, Plus, Trash2 } from "lucide-react";
import { formatDateLongID, label, venueDateISO, type ApiEnvelope } from "@arenaku/shared";
import { api, ApiError } from "../../lib/api";
import { queryClient, queryKeys } from "../../lib/query-client";
import { useCourts, useVenue } from "../../lib/public-data";
import { PageHeader, EmptyState, ErrorBanner, ErrorState, Skeleton } from "../../components/ui/feedback";
import { Button } from "../../components/ui/button";
import { Field, Input, Select, Textarea } from "../../components/ui/input";
import { Badge } from "../../components/ui/badge";

interface ClosureRow {
  id: string;
  courtId: string | null;
  date: string;
  startTime: string;
  endTime: string;
  reason: string;
  note: string | null;
  court: { id: string; name: string } | null;
}

export function ClosuresPage() {
  const { data: venue } = useVenue();
  const { data: courts } = useCourts();
  const timezone = venue?.timezone ?? "Asia/Jakarta";
  const today = venueDateISO(new Date(), timezone);
  const [date, setDate] = useState(today);
  const [courtId, setCourtId] = useState("");
  const [startTime, setStartTime] = useState("10:00");
  const [endTime, setEndTime] = useState("12:00");
  const [reason, setReason] = useState("maintenance");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [conflicts, setConflicts] = useState<string[]>([]);

  const closuresQuery = useQuery({
    queryKey: queryKeys.closures(date),
    queryFn: async () =>
      (await api<ApiEnvelope<ClosureRow[]>>("/api/admin/closures", { params: { date } })).data,
  });

  const createMutation = useMutation({
    mutationFn: () =>
      api("/api/admin/closures", {
        method: "POST",
        body: {
          courtId: courtId || null,
          date,
          startTime,
          endTime,
          reason,
          note: note || null,
        },
      }),
    onSuccess: async () => {
      toast.success("Slot diblokir.");
      setError(null);
      setConflicts([]);
      setNote("");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.closures(date) }),
        queryClient.invalidateQueries({ queryKey: ["schedule"] }),
        queryClient.invalidateQueries({ queryKey: ["availability"] }),
        queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
      ]);
    },
    onError: (err) => {
      if (err instanceof ApiError) {
        setError(err.message);
        setConflicts(err.details?.map((detail) => detail.message) ?? []);
      } else {
        setError("Gagal memblokir slot.");
      }
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api(`/api/admin/closures/${id}`, { method: "DELETE" }),
    onSuccess: async () => {
      toast.success("Blokir dibuka.");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.closures(date) }),
        queryClient.invalidateQueries({ queryKey: ["schedule"] }),
        queryClient.invalidateQueries({ queryKey: ["availability"] }),
      ]);
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : "Gagal membuka blokir."),
  });

  const closures = closuresQuery.data ?? [];

  return (
    <div>
      <PageHeader
        eyebrow="Venue"
        title="Blokir slot"
        description="Tutup slot untuk maintenance, acara privat, atau kebutuhan lain. Slot yang diblokir tidak bisa dipesan."
      />

      {error ? (
        <div className="mb-4">
          <ErrorBanner>
            <p>{error}</p>
            {conflicts.length > 0 ? (
              <ul className="mt-1 list-inside list-disc text-[11px]">
                {conflicts.map((conflict) => (
                  <li key={conflict}>{conflict}</li>
                ))}
              </ul>
            ) : null}
          </ErrorBanner>
        </div>
      ) : null}

      <div className="grid items-start gap-5 lg:grid-cols-[380px_1fr]">
        <div className="rounded-2xl border border-border bg-surface p-5 shadow-card lg:sticky lg:top-24">
          <div className="flex items-center gap-2">
            <span className="grid size-8 place-items-center rounded-lg bg-navy text-lime">
              <Lock className="size-4" />
            </span>
            <h2 className="font-display text-base font-bold">Blokir baru</h2>
          </div>
          <div className="mt-4 space-y-3">
            <Field label="Lapangan">
              <Select value={courtId} onChange={(event) => setCourtId(event.target.value)}>
                <option value="">Semua lapangan</option>
                {courts?.map((court) => (
                  <option key={court.id} value={court.id}>{court.name}</option>
                ))}
              </Select>
            </Field>
            <Field label="Tanggal">
              <Input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Mulai">
                <Input type="time" value={startTime} onChange={(event) => setStartTime(event.target.value)} />
              </Field>
              <Field label="Selesai">
                <Input type="time" value={endTime} onChange={(event) => setEndTime(event.target.value)} />
              </Field>
            </div>
            <Field label="Alasan">
              <Select value={reason} onChange={(event) => setReason(event.target.value)}>
                <option value="maintenance">Perawatan</option>
                <option value="event">Acara</option>
                <option value="private">Privat</option>
                <option value="other">Lainnya</option>
              </Select>
            </Field>
            <Field label="Catatan (opsional)">
              <Textarea value={note} onChange={(event) => setNote(event.target.value)} maxLength={280} />
            </Field>
            <Button
              className="w-full"
              loading={createMutation.isPending}
              disabled={startTime >= endTime}
              onClick={() => {
                setError(null);
                setConflicts([]);
                createMutation.mutate();
              }}
            >
              <Plus /> Blokir slot
            </Button>
            <p className="text-[10px] leading-relaxed text-muted">
              Blokir ditolak jika beririsan dengan booking aktif. Batalkan booking terlebih dahulu
              jika perlu menutup slot tersebut.
            </p>
          </div>
        </div>

        <div>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold">{formatDateLongID(date, timezone)}</p>
            <Badge tone="neutral">{closures.length} blokir</Badge>
          </div>
          {closuresQuery.isLoading ? (
            <Skeleton className="h-52 rounded-2xl" />
          ) : closuresQuery.isError ? (
            <ErrorState onRetry={() => void closuresQuery.refetch()} />
          ) : closures.length === 0 ? (
            <EmptyState
              icon={<CalendarX2 />}
              title="Tidak ada blokir pada tanggal ini"
              description="Slot berjalan normal. Tambahkan blokir dari form di samping."
            />
          ) : (
            <div className="overflow-hidden rounded-2xl border border-border bg-surface shadow-card">
              <div className="divide-y divide-border">
                {closures.map((closure) => (
                  <div key={closure.id} className="flex items-start justify-between gap-3 p-4">
                    <div className="flex items-start gap-3">
                      <span className="grid size-9 place-items-center rounded-lg bg-warning-soft text-warning">
                        <Lock className="size-4" />
                      </span>
                      <div>
                        <p className="text-sm font-semibold">
                          {closure.court?.name ?? "Semua lapangan"}
                        </p>
                        <p className="text-xs text-muted">
                          {closure.startTime}–{closure.endTime} · {label(closure.reason)}
                        </p>
                        {closure.note ? (
                          <p className="mt-0.5 text-[11px] text-muted">{closure.note}</p>
                        ) : null}
                      </div>
                    </div>
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      className="text-danger hover:bg-danger-soft"
                      onClick={() => deleteMutation.mutate(closure.id)}
                      aria-label="Buka blokir"
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                ))}
              </div>
            </div>
          )}
          <p className="mt-3 text-[11px] text-muted">
            Blokir berulang (mis. setiap Senin pagi) belum tersedia di MVP. Buat satu per satu.
          </p>
        </div>
      </div>
    </div>
  );
}
