import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  formatDateLongID,
  formatTimeID,
  formatTimeRangeID,
  venueDateISO,
  type AdminSchedule,
  type ApiEnvelope,
} from "@arenaku/shared";
import { CalendarDays, Lock, Plus, RefreshCw } from "lucide-react";
import { api } from "../../lib/api";
import { queryKeys } from "../../lib/query-client";
import { useVenue } from "../../lib/public-data";
import { PageHeader, ErrorState, Skeleton } from "../../components/ui/feedback";
import { Button } from "../../components/ui/button";
import { Badge } from "../../components/ui/badge";
import { DateNav } from "../../components/admin/ui";
import { cn } from "../../lib/utils";

const statusStyle: Record<string, string> = {
  pending_payment: "border-warning/40 bg-warning-soft text-ink hover:border-warning",
  confirmed: "border-success/30 bg-success-soft text-ink hover:border-success",
  completed: "border-border bg-ink/5 text-muted hover:border-muted",
  no_show: "border-danger/30 bg-danger-soft text-ink hover:border-danger",
  cancelled: "border-border bg-bg text-muted",
};

export function AdminSchedulePage() {
  const { data: venue } = useVenue();
  const timezone = venue?.timezone ?? "Asia/Jakarta";
  const today = venueDateISO(new Date(), timezone);
  const [searchParams, setSearchParams] = useSearchParams();
  const paramDate = searchParams.get("date");
  const [date, setDate] = useState(paramDate && /^\d{4}-\d{2}-\d{2}$/.test(paramDate) ? paramDate : today);
  const boardRef = useRef<HTMLDivElement>(null);

  const scheduleQuery = useQuery({
    queryKey: queryKeys.schedule(date),
    queryFn: async () => {
      const result = await api<ApiEnvelope<AdminSchedule>>("/api/admin/schedule", {
        params: { date },
      });
      return result.data;
    },
  });

  const schedule = scheduleQuery.data;

  useEffect(() => {
    if (!schedule || date !== today || !boardRef.current) return;
    const cells = Array.from(
      boardRef.current.querySelectorAll<HTMLElement>("[data-slot-start]"),
    );
    const target = cells.find(
      (cell) => new Date(cell.dataset.slotStart ?? 0).getTime() >= Date.now() - 15 * 60 * 1000,
    );
    if (target) {
      boardRef.current.scrollLeft = Math.max(0, target.offsetLeft - 240);
    }
  }, [schedule, date, today]);

  const changeDate = (value: string) => {
    setDate(value);
    const next = new URLSearchParams(searchParams);
    next.set("date", value);
    setSearchParams(next, { replace: true });
  };

  return (
    <div>
      <PageHeader
        eyebrow="Operasional"
        title="Papan jadwal"
        description="Semua lapangan dalam satu timeline. Klik slot kosong untuk booking manual, klik booking untuk detail."
        actions={
          <Button asChild>
            <Link to="/admin/booking/baru">
              <Plus /> Booking manual
            </Link>
          </Button>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <DateNav date={date} onChange={changeDate} timezone={timezone} today={today} />
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[10px] text-muted">
          <Legend color="bg-warning" label="Menunggu DP" />
          <Legend color="bg-success" label="Terkonfirmasi" />
          <Legend color="bg-disabled" label="Selesai" />
          <Legend color="bg-danger" label="No-show" />
          <Legend color="bg-warning/40" label="Diblokir" />
        </div>
      </div>

      {schedule ? (
        <div className="mt-4 flex flex-wrap items-center gap-2 text-[11px] text-muted">
          <Badge tone="navy" dot>
            {formatDateLongID(date, timezone)}
          </Badge>
          <span>
            {schedule.courts.length} lapangan · {schedule.openTime}–{schedule.closeTime} ·{" "}
            {schedule.slotMinutes} menit/slot
          </span>
          {schedule.closures.length > 0 ? (
            <span className="inline-flex items-center gap-1 text-warning">
              <Lock className="size-3" /> {schedule.closures.length} blokir aktif
            </span>
          ) : null}
          <button
            type="button"
            onClick={() => void scheduleQuery.refetch()}
            className="ml-auto inline-flex items-center gap-1 text-xs font-semibold text-info"
          >
            <RefreshCw className="size-3" /> Muat ulang
          </button>
        </div>
      ) : null}

      {scheduleQuery.isLoading ? (
        <div className="mt-4">
          <Skeleton className="h-[540px] rounded-2xl" />
        </div>
      ) : scheduleQuery.isError || !schedule ? (
        <ErrorState
          className="mt-4"
          title="Gagal memuat jadwal"
          message="Papan jadwal tidak bisa diambil. Periksa koneksi lalu coba lagi."
          onRetry={() => void scheduleQuery.refetch()}
        />
      ) : (
        <div className="mt-4 overflow-hidden rounded-2xl border border-border bg-surface shadow-card">
          <div className="overflow-x-auto" ref={boardRef}>
            <div
              className="min-w-[900px]"
              style={{
                display: "grid",
                gridTemplateColumns: `150px repeat(${schedule.courts[0]?.slots.length ?? 15}, minmax(96px, 1fr))`,
              }}
            >
              <div className="sticky left-0 z-20 flex items-center gap-2 border-b border-r border-border bg-bg px-4 py-3 text-[10px] font-bold uppercase tracking-wide text-muted">
                <CalendarDays className="size-3.5" /> Lapangan
              </div>
              {schedule.courts[0]?.slots.map((slot) => (
                <div
                  key={slot.startAt}
                  className="border-b border-r border-border bg-bg px-2 py-3 text-center text-[10px] font-bold tabular text-muted last:border-r-0"
                >
                  {formatTimeID(new Date(slot.startAt), timezone)}
                </div>
              ))}

              {schedule.courts.map((court) => (
                <ScheduleRow key={court.id} court={court} timezone={timezone} date={date} />
              ))}
            </div>
          </div>
        </div>
      )}

      {schedule && schedule.closures.length > 0 ? (
        <div className="mt-4 rounded-2xl border border-warning/20 bg-warning-soft p-4">
          <p className="text-xs font-bold text-ink">Blokir pada tanggal ini</p>
          <ul className="mt-2 space-y-1 text-[11px] text-ink/70">
            {schedule.closures.map((closure) => (
              <li key={closure.id}>
                {closure.courtName ?? "Semua lapangan"} · {closure.startTime}–{closure.endTime} ·{" "}
                {closure.reason}
                {closure.note ? ` — ${closure.note}` : ""}
              </li>
            ))}
          </ul>
          <Link to="/admin/blokir" className="mt-2 inline-block text-[11px] font-semibold text-info">
            Kelola blokir slot →
          </Link>
        </div>
      ) : null}

      <p className="mt-4 text-[11px] leading-relaxed text-muted">
        Slot yang sudah lewat tetap tampil untuk keperluan audit, tetapi tidak bisa dibooking.
        Drag-and-drop reschedule belum tersedia; gunakan form reschedule di detail booking.
      </p>
    </div>
  );
}

function ScheduleRow({
  court,
  timezone,
  date,
}: {
  court: AdminSchedule["courts"][number];
  timezone: string;
  date: string;
}) {
  return (
    <>
      <div className="sticky left-0 z-10 flex flex-col justify-center border-b border-r border-border bg-surface px-4 py-3">
        <p className="font-display text-sm font-bold">{court.name}</p>
        <p className="text-[10px] text-muted">
          {court.slots.filter((slot) => slot.booking).length} booking
        </p>
      </div>
      {court.slots.map((slot) => {
        const booking = slot.booking;
        if (booking) {
          return (
            <Link
              key={slot.startAt}
              to={`/admin/booking/${booking.id}`}
              data-slot-start={slot.startAt}
              className={cn(
                "m-1 flex min-h-[78px] flex-col justify-between rounded-lg border px-2 py-1.5 text-left transition",
                statusStyle[booking.status] ?? "border-border bg-bg",
              )}
              title={`${booking.code} · ${booking.customerName} · ${formatTimeRangeID(
                new Date(slot.startAt),
                new Date(slot.endAt),
                timezone,
              )}`}
            >
              <div>
                <p className="text-[10px] font-bold tabular">
                  {formatTimeID(new Date(slot.startAt), timezone)}
                </p>
                <p className="mt-0.5 line-clamp-2 text-[10px] font-semibold leading-tight">
                  {booking.customerName}
                </p>
              </div>
              <div>
                <p className="text-[9px] font-medium leading-tight opacity-80">
                  {booking.status === "pending_payment"
                    ? "Menunggu DP"
                    : booking.status === "no_show"
                      ? "No-show"
                      : booking.status === "completed"
                        ? "Selesai"
                        : "Terkonfirmasi"}
                </p>
                {booking.remainingAmount > 0 && booking.status !== "completed" ? (
                  <p className="text-[9px] tabular opacity-70">
                    Sisa {new Intl.NumberFormat("id-ID").format(booking.remainingAmount)}
                  </p>
                ) : null}
              </div>
            </Link>
          );
        }
        if (slot.status === "closed") {
          return (
            <div
              key={slot.startAt}
              data-slot-start={slot.startAt}
              className="m-1 flex min-h-[78px] flex-col items-center justify-center rounded-lg border border-warning/20 bg-warning-soft/70 px-1 text-center"
              title={slot.closure?.reason}
            >
              <Lock className="size-3 text-warning" />
              <p className="mt-1 text-[9px] font-semibold uppercase text-warning">
                {slot.closure?.reason ?? "Diblokir"}
              </p>
            </div>
          );
        }
        if (slot.status === "past") {
          return (
            <div
              key={slot.startAt}
              data-slot-start={slot.startAt}
              className="m-1 flex min-h-[78px] items-center justify-center rounded-lg border border-border/60 bg-bg/60"
            >
              <span className="text-[9px] uppercase tracking-wide text-muted/50">lewat</span>
            </div>
          );
        }
        return (
          <Link
            key={slot.startAt}
            data-slot-start={slot.startAt}
            to={`/admin/booking/baru?courtId=${court.id}&startAt=${encodeURIComponent(
              slot.startAt,
            )}&date=${date}`}
            className="group m-1 flex min-h-[78px] flex-col items-center justify-center rounded-lg border border-dashed border-border bg-surface text-muted transition hover:border-lime-strong hover:bg-lime/20 hover:text-ink"
          >
            <Plus className="size-3.5 opacity-40 group-hover:opacity-100" />
            <span className="mt-1 text-[9px] font-semibold uppercase tracking-wide">
              Kosong
            </span>
            <span className="text-[9px] tabular opacity-60">
              {new Intl.NumberFormat("id-ID").format(slot.price)}
            </span>
          </Link>
        );
      })}
    </>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={cn("size-2.5 rounded-sm", color)} />
      {label}
    </span>
  );
}
