import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  formatDateID,
  formatDateTimeID,
  type AdminCustomer,
  type ApiEnvelope,
  type ApiListEnvelope,
} from "@arenaku/shared";
import { ChevronLeft, ChevronRight, Search, UserRound, Users } from "lucide-react";
import { api, ApiError } from "../../lib/api";
import { useMe } from "../../lib/auth";
import { queryClient, queryKeys } from "../../lib/query-client";
import { useVenue } from "../../lib/public-data";
import { PageHeader, EmptyState, ErrorBanner, ErrorState, Skeleton } from "../../components/ui/feedback";
import { Button } from "../../components/ui/button";
import { Badge } from "../../components/ui/badge";
import { Input, Checkbox, Textarea } from "../../components/ui/input";
import { Money } from "../../components/ui/money";
import { StatusBadge } from "../../components/ui/status-badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../../components/ui/dialog";

interface CustomerDetail {
  id: string;
  name: string;
  phone: string;
  phoneMasked: string;
  email: string | null;
  waConsentAt: string | null;
  waOptOutAt: string | null;
  notes: string | null;
  createdAt: string;
  bookings: Array<{
    id: string;
    code: string;
    courtName: string;
    startAt: string;
    status: string;
    totalPrice: number;
    paidAmount: number;
  }>;
}

export function CustomersPage() {
  const { data: auth } = useMe();
  const isAdmin = auth?.user.role === "admin";
  const { data: venue } = useVenue();
  const timezone = venue?.timezone ?? "Asia/Jakarta";
  const [search, setSearch] = useState("");
  const [applied, setApplied] = useState("");
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const customersQuery = useQuery({
    queryKey: queryKeys.customers({ page, applied }),
    queryFn: async () => {
      const result = await api<ApiListEnvelope<AdminCustomer>>("/api/admin/customers", {
        params: { page, limit: 20, q: applied || undefined },
      });
      return result;
    },
  });

  const detailQuery = useQuery({
    queryKey: queryKeys.customer(selectedId ?? ""),
    queryFn: async () => (await api<ApiEnvelope<CustomerDetail>>(`/api/admin/customers/${selectedId}`)).data,
    enabled: Boolean(selectedId),
  });

  const updateMutation = useMutation({
    mutationFn: (input: { id: string; notes: string | null; waOptOut: boolean }) =>
      api(`/api/admin/customers/${input.id}`, {
        method: "PATCH",
        body: { notes: input.notes, waOptOut: input.waOptOut },
      }),
    onSuccess: async () => {
      toast.success("Data pelanggan diperbarui.");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["customers"] }),
        queryClient.invalidateQueries({ queryKey: ["customer", selectedId] }),
      ]);
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : "Gagal memperbarui pelanggan."),
  });

  const rows = customersQuery.data?.data ?? [];

  return (
    <div>
      <PageHeader
        eyebrow="Hubungan pelanggan"
        title="Pelanggan"
        description="Riwayat booking dan catatan pelanggan. Nomor HP ditampilkan tersamar untuk staff di luar booking hari ini."
      />

      {error ? (
        <div className="mb-4">
          <ErrorBanner>{error}</ErrorBanner>
        </div>
      ) : null}

      <form
        className="flex flex-wrap gap-2 rounded-2xl border border-border bg-surface p-4 shadow-card"
        onSubmit={(event) => {
          event.preventDefault();
          setPage(1);
          setApplied(search.trim());
        }}
      >
        <div className="relative min-w-64 flex-1">
          <Search className="absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted" />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Cari nama atau nomor HP"
            className="pl-9"
          />
        </div>
        <Button type="submit">Cari</Button>
      </form>

      {customersQuery.isLoading ? (
        <Skeleton className="mt-4 h-72 rounded-2xl" />
      ) : customersQuery.isError ? (
        <ErrorState className="mt-4" onRetry={() => void customersQuery.refetch()} />
      ) : rows.length === 0 ? (
        <EmptyState
          className="mt-4"
          icon={<Users />}
          title="Belum ada pelanggan"
          description="Pelanggan dibuat otomatis dari booking online atau booking manual."
        />
      ) : (
        <div className="mt-4 overflow-hidden rounded-2xl border border-border bg-surface shadow-card">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead>
                <tr className="border-b border-border bg-bg text-[10px] font-bold uppercase tracking-wide text-muted">
                  <th className="px-4 py-3">Nama</th>
                  <th className="px-4 py-3">Nomor HP</th>
                  <th className="px-4 py-3">Booking</th>
                  <th className="px-4 py-3">Terakhir main</th>
                  <th className="px-4 py-3">WhatsApp</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map((customer) => (
                  <tr
                    key={customer.id}
                    className="cursor-pointer transition hover:bg-bg/40"
                    onClick={() => setSelectedId(customer.id)}
                  >
                    <td className="px-4 py-3">
                      <p className="text-xs font-semibold">{customer.name}</p>
                      {customer.email ? <p className="text-[10px] text-muted">{customer.email}</p> : null}
                    </td>
                    <td className="px-4 py-3 text-xs tabular">{customer.phone}</td>
                    <td className="px-4 py-3 text-xs">{customer.bookingCount}</td>
                    <td className="px-4 py-3 text-xs">
                      {customer.lastBookingAt
                        ? formatDateID(customer.lastBookingAt, timezone)
                        : "—"}
                    </td>
                    <td className="px-4 py-3">
                      {customer.waOptOutAt ? (
                        <Badge tone="danger">Opt-out</Badge>
                      ) : customer.waConsentAt ? (
                        <Badge tone="success" dot>Setuju</Badge>
                      ) : (
                        <Badge tone="neutral">—</Badge>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button size="sm" variant="outline" className="h-8">Detail</Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {customersQuery.data && customersQuery.data.meta.totalPages > 1 ? (
        <div className="mt-4 flex items-center justify-between text-xs text-muted">
          <p>
            Halaman {page} dari {customersQuery.data.meta.totalPages} ·{" "}
            {customersQuery.data.meta.total} pelanggan
          </p>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
              <ChevronLeft /> Sebelumnya
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={page >= customersQuery.data.meta.totalPages}
              onClick={() => setPage(page + 1)}
            >
              Berikutnya <ChevronRight />
            </Button>
          </div>
        </div>
      ) : null}

      {selectedId ? (
        <CustomerDialog
          detail={detailQuery.data}
          loading={detailQuery.isLoading}
          error={detailQuery.isError}
          isAdmin={isAdmin}
          timezone={timezone}
          onClose={() => setSelectedId(null)}
          onSave={(values) => updateMutation.mutate({ id: selectedId, ...values })}
          saving={updateMutation.isPending}
        />
      ) : null}
    </div>
  );
}

function CustomerDialog({
  detail,
  loading,
  error,
  isAdmin,
  timezone,
  onClose,
  onSave,
  saving,
}: {
  detail?: CustomerDetail;
  loading: boolean;
  error: boolean;
  isAdmin: boolean;
  timezone: string;
  onClose: () => void;
  onSave: (values: { notes: string | null; waOptOut: boolean }) => void;
  saving: boolean;
}) {
  const [notes, setNotes] = useState(detail?.notes ?? "");
  const [optOut, setOptOut] = useState(Boolean(detail?.waOptOutAt));
  const [initializedId, setInitializedId] = useState<string | null>(null);

  useEffect(() => {
    if (!detail || initializedId === detail.id) return;
    setNotes(detail.notes ?? "");
    setOptOut(Boolean(detail.waOptOutAt));
    setInitializedId(detail.id);
  }, [detail, initializedId]);

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{detail?.name ?? "Detail pelanggan"}</DialogTitle>
          <DialogDescription>
            {detail ? `${detail.phone} · ${detail.email ?? "tanpa email"}` : "Memuat data…"}
          </DialogDescription>
        </DialogHeader>
        {loading ? (
          <Skeleton className="h-48" />
        ) : error || !detail ? (
          <ErrorBanner>Gagal memuat pelanggan.</ErrorBanner>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <Badge tone="neutral">Bergabung {formatDateID(detail.createdAt, timezone)}</Badge>
              {detail.waOptOutAt ? <Badge tone="danger">Opt-out WA</Badge> : null}
              {detail.waConsentAt && !detail.waOptOutAt ? <Badge tone="success" dot>Setuju WA</Badge> : null}
              <Badge tone="neutral">{detail.bookings.length} booking terakhir</Badge>
            </div>

            <div className="rounded-xl border border-border">
              <p className="border-b border-border px-3 py-2 text-[10px] font-bold uppercase tracking-wide text-muted">
                Riwayat booking
              </p>
              {detail.bookings.length === 0 ? (
                <p className="px-3 py-4 text-xs text-muted">Belum ada booking.</p>
              ) : (
                <div className="max-h-56 divide-y divide-border overflow-y-auto">
                  {detail.bookings.map((booking) => (
                    <div key={booking.id} className="flex items-center justify-between gap-2 px-3 py-2">
                      <div>
                        <Link
                          to={`/admin/booking/${booking.id}`}
                          className="font-display text-[11px] font-bold text-info hover:underline"
                        >
                          {booking.code}
                        </Link>
                        <p className="text-[10px] text-muted">
                          {booking.courtName} · {formatDateTimeID(new Date(booking.startAt), timezone)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Money amount={booking.totalPrice} className="text-[10px] font-semibold" />
                        <StatusBadge status={booking.status} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {isAdmin ? (
              <div className="space-y-3">
                <label className="block text-xs font-semibold" htmlFor="customer-notes">
                  Catatan internal
                </label>
                <Textarea
                  id="customer-notes"
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  placeholder="Contoh: langganan tim kantor, minta invoice"
                  maxLength={500}
                />
                <label className="flex cursor-pointer items-start gap-2.5 text-xs text-muted">
                  <Checkbox checked={optOut} onChange={(event) => setOptOut(event.target.checked)} />
                  Nonaktifkan WhatsApp untuk pelanggan ini (opt-out manual).
                </label>
              </div>
            ) : null}
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Tutup</Button>
          {detail ? (
            <Button asChild variant="ghost">
              <Link to={`/admin/booking?q=${encodeURIComponent(detail.phone)}`}>
                <UserRound /> Booking pelanggan
              </Link>
            </Button>
          ) : null}
          {isAdmin && detail ? (
            <Button loading={saving} onClick={() => onSave({ notes: notes || null, waOptOut: optOut })}>
              Simpan catatan
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
