import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  BOOKING_STATUSES,
  formatDateID,
  formatTimeRangeID,
  label,
  venueDateISO,
  type AdminBookingSummary,
  type ApiListEnvelope,
} from "@arenaku/shared";
import { ChevronLeft, ChevronRight, Filter, Plus, RotateCcw, Search } from "lucide-react";
import { api } from "../../lib/api";
import { queryKeys } from "../../lib/query-client";
import { useCourts, useVenue } from "../../lib/public-data";
import { PageHeader, EmptyState, ErrorState, Skeleton } from "../../components/ui/feedback";
import { Button } from "../../components/ui/button";
import { Input, Select } from "../../components/ui/input";
import { StatusBadge } from "../../components/ui/status-badge";
import { Money } from "../../components/ui/money";

export function BookingsPage() {
  const { data: venue } = useVenue();
  const { data: courts } = useCourts();
  const timezone = venue?.timezone ?? "Asia/Jakarta";
  const today = venueDateISO(new Date(), timezone);
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const date = searchParams.get("date") ?? "";
  const status = searchParams.get("status") ?? "";
  const courtId = searchParams.get("courtId") ?? "";
  const q = searchParams.get("q") ?? "";
  const page = Number(searchParams.get("page") ?? "1") || 1;
  const [search, setSearch] = useState(q);

  const params = { date, status, courtId, q, page, limit: 20 };
  const bookingsQuery = useQuery({
    queryKey: queryKeys.bookings(params),
    queryFn: async () => {
      const result = await api<ApiListEnvelope<AdminBookingSummary>>("/api/admin/bookings", {
        params,
      });
      return result;
    },
  });

  const update = (patch: Record<string, string | undefined>, resetPage = true) => {
    const next = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined || value === "") next.delete(key);
      else next.set(key, value);
    }
    if (resetPage) next.delete("page");
    setSearchParams(next, { replace: true });
  };

  const reset = () => {
    setSearch("");
    setSearchParams(new URLSearchParams(), { replace: true });
  };

  const total = bookingsQuery.data?.meta.total ?? 0;
  const totalPages = bookingsQuery.data?.meta.totalPages ?? 1;
  const rows = bookingsQuery.data?.data ?? [];

  return (
    <div>
      <PageHeader
        eyebrow="Operasional"
        title="Daftar booking"
        description="Cari booking, pantau pembayaran, dan buka detail untuk aksi operasional."
        actions={
          <Button asChild>
            <Link to="/admin/booking/baru">
              <Plus /> Booking manual
            </Link>
          </Button>
        }
      />

      <form
        className="rounded-2xl border border-border bg-surface p-4 shadow-card"
        onSubmit={(event) => {
          event.preventDefault();
          update({ q: search || undefined });
        }}
      >
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[160px_170px_180px_1fr_auto]">
          <div>
            <label className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-muted">
              Tanggal main
            </label>
            <Input
              type="date"
              value={date}
              onChange={(event) => update({ date: event.target.value || undefined })}
              className="h-10"
            />
          </div>
          <div>
            <label className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-muted">
              Status
            </label>
            <Select
              value={status}
              onChange={(event) => update({ status: event.target.value || undefined })}
              className="h-10"
            >
              <option value="">Semua status</option>
              {BOOKING_STATUSES.map((item) => (
                <option key={item} value={item}>
                  {label(item)}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-muted">
              Lapangan
            </label>
            <Select
              value={courtId}
              onChange={(event) => update({ courtId: event.target.value || undefined })}
              className="h-10"
            >
              <option value="">Semua lapangan</option>
              {courts?.map((court) => (
                <option key={court.id} value={court.id}>
                  {court.name}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-muted">
              Cari
            </label>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted" />
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Kode, nama, atau 4 digit HP"
                className="h-10 pl-9"
              />
            </div>
          </div>
          <div className="flex items-end gap-2">
            <Button type="submit" size="sm" className="h-10">
              <Filter /> Terapkan
            </Button>
            <Button type="button" size="sm" variant="outline" className="h-10" onClick={reset}>
              <RotateCcw />
            </Button>
          </div>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-[10px] text-muted">
          <span>{total} booking ditemukan</span>
          {date ? <span>· tanggal {formatDateID(date, timezone)}</span> : null}
          {status ? <span>· status {label(status)}</span> : null}
          <Link
            to={`/admin/jadwal?date=${date || today}`}
            className="ml-auto font-semibold text-info"
          >
            Buka papan jadwal →
          </Link>
        </div>
      </form>

      {bookingsQuery.isLoading ? (
        <div className="mt-4 space-y-2">
          {Array.from({ length: 6 }).map((_, index) => (
            <Skeleton key={index} className="h-16 rounded-xl" />
          ))}
        </div>
      ) : bookingsQuery.isError ? (
        <ErrorState
          className="mt-4"
          title="Gagal memuat booking"
          onRetry={() => void bookingsQuery.refetch()}
        />
      ) : rows.length === 0 ? (
        <EmptyState
          className="mt-4"
          title="Belum ada booking"
          description="Coba ubah filter, atau buat booking manual untuk pelanggan walk-in."
          action={
            <Button asChild size="sm" variant="outline">
              <Link to="/admin/booking/baru">Booking manual</Link>
            </Button>
          }
        />
      ) : (
        <>
          <div className="mt-4 overflow-hidden rounded-2xl border border-border bg-surface shadow-card">
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[860px] text-left text-sm">
                <thead>
                  <tr className="border-b border-border bg-bg text-[10px] font-bold uppercase tracking-wide text-muted">
                    <th className="px-4 py-3">Kode</th>
                    <th className="px-4 py-3">Pelanggan</th>
                    <th className="px-4 py-3">Lapangan</th>
                    <th className="px-4 py-3">Jadwal</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Pembayaran</th>
                    <th className="px-4 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {rows.map((booking) => (
                    <tr
                      key={booking.id}
                      className="cursor-pointer transition hover:bg-bg/50"
                      onClick={() => navigate(`/admin/booking/${booking.id}`)}
                    >
                      <td className="px-4 py-3">
                        <span className="font-display text-xs font-bold tracking-wide">
                          {booking.code}
                        </span>
                        <p className="mt-0.5 text-[10px] text-muted">{label(booking.source)}</p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-xs font-semibold">{booking.customerName}</p>
                        <p className="text-[10px] tabular text-muted">{booking.customerPhone}</p>
                      </td>
                      <td className="px-4 py-3 text-xs">{booking.courtName}</td>
                      <td className="px-4 py-3">
                        <p className="text-xs font-medium">{formatDateID(booking.startAt, timezone)}</p>
                        <p className="text-[10px] tabular text-muted">
                          {formatTimeRangeID(
                            new Date(booking.startAt),
                            new Date(booking.endAt),
                            timezone,
                          )}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={booking.status} />
                      </td>
                      <td className="px-4 py-3">
                        <Money amount={booking.paidAmount} className="text-xs font-semibold" />
                        <span className="text-[10px] text-muted"> / </span>
                        <Money amount={booking.totalPrice} className="text-[10px] text-muted" />
                        <p className="text-[10px] text-muted">
                          {booking.remainingAmount === 0 ? "Lunas" : `Sisa ${new Intl.NumberFormat("id-ID").format(booking.remainingAmount)}`}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Button asChild size="sm" variant="outline" className="h-8">
                          <Link to={`/admin/booking/${booking.id}`}>Detail</Link>
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="divide-y divide-border md:hidden">
              {rows.map((booking) => (
                <Link
                  key={booking.id}
                  to={`/admin/booking/${booking.id}`}
                  className="block p-4 transition hover:bg-bg/50"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-xs font-bold">{booking.code}</span>
                    <StatusBadge status={booking.status} />
                  </div>
                  <p className="mt-2 text-sm font-semibold">{booking.customerName}</p>
                  <p className="text-[11px] text-muted">
                    {booking.courtName} · {formatDateID(booking.startAt, timezone)} ·{" "}
                    {formatTimeRangeID(
                      new Date(booking.startAt),
                      new Date(booking.endAt),
                      timezone,
                    )}
                  </p>
                  <div className="mt-2 flex items-center justify-between text-[11px]">
                    <span className="tabular text-muted">{booking.customerPhone}</span>
                    <Money amount={booking.totalPrice} className="font-semibold" />
                  </div>
                </Link>
              ))}
            </div>
          </div>

          {totalPages > 1 ? (
            <div className="mt-4 flex items-center justify-between text-xs text-muted">
              <p>
                Halaman {page} dari {totalPages} · {total} booking
              </p>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => update({ page: String(page - 1) }, false)}
                >
                  <ChevronLeft /> Sebelumnya
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page >= totalPages}
                  onClick={() => update({ page: String(page + 1) }, false)}
                >
                  Berikutnya <ChevronRight />
                </Button>
              </div>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
