import { useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  addDaysISO,
  formatDateLongID,
  listDatesISO,
  venueDateISO,
  type AvailabilityCourt,
} from "@arenaku/shared";
import { CalendarDays, Goal, Info, MapPin } from "lucide-react";
import { useAvailability, useCourts, useVenue } from "../../lib/public-data";
import { DateStrip } from "../../components/booking/date-strip";
import { SlotButton } from "../../components/booking/slot-button";
import { Button } from "../../components/ui/button";
import { Badge } from "../../components/ui/badge";
import { EmptyState, ErrorState, Skeleton } from "../../components/ui/feedback";
import { Money } from "../../components/ui/money";
import { cn } from "../../lib/utils";

const legend = [
  { label: "Tersedia", className: "border-border bg-surface" },
  { label: "Terisi", className: "border-border bg-bg opacity-60" },
  { label: "Diblokir", className: "border-warning/25 bg-warning-soft" },
  { label: "Lewat", className: "border-border bg-bg opacity-40" },
];

export function SchedulePage() {
  const { data: venue } = useVenue();
  const { data: courts } = useCourts();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const timezone = venue?.timezone ?? "Asia/Jakarta";
  const today = venueDateISO(new Date(), timezone);

  const dateParam = searchParams.get("date");
  const courtParam = searchParams.get("courtId") ?? "";
  const initialDate =
    dateParam && dateParam >= today && dateParam <= addDaysISO(today, 13) ? dateParam : today;
  const [date, setDate] = useState(initialDate);
  const [courtFilter, setCourtFilter] = useState(courtParam);

  const availabilityQuery = useAvailability(date, courtFilter || undefined);
  const availability = availabilityQuery.data;
  const dates = useMemo(() => listDatesISO(today, 14), [today]);

  const updateDate = (value: string) => {
    setDate(value);
    const next = new URLSearchParams(searchParams);
    next.set("date", value);
    setSearchParams(next, { replace: true });
  };

  const updateCourt = (value: string) => {
    setCourtFilter(value);
    const next = new URLSearchParams(searchParams);
    if (value) next.set("courtId", value);
    else next.delete("courtId");
    setSearchParams(next, { replace: true });
  };

  const visibleCourts =
    availability?.courts.filter((court) => !courtFilter || court.courtId === courtFilter) ?? [];

  const openSlot = (courtId: string, startAt: string) => {
    navigate(
      `/pesan?courtId=${encodeURIComponent(courtId)}&startAt=${encodeURIComponent(startAt)}&date=${date}`,
    );
  };

  return (
    <>
      <section className="border-b border-border bg-surface">
        <div className="container-page py-10 sm:py-12">
          <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
            <div>
              <p className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.16em] text-muted">
                <CalendarDays className="size-3.5" /> Pilih jadwal
              </p>
              <h1 className="mt-2 text-balance font-display text-3xl font-extrabold tracking-tight sm:text-[40px]">
                Main kapan, di lapangan mana?
              </h1>
              <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted sm:text-base">
                Pilih tanggal lalu klik jam yang masih kosong. Slot langsung ditahan 15 menit
                saat kamu lanjut mengisi data.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-bg px-3 py-2">
                <MapPin className="size-3.5 text-lime-strong" /> {venue?.name ?? "Arenaku"}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-bg px-3 py-2">
                <Info className="size-3.5 text-lime-strong" /> Booking untuk 14 hari ke depan
              </span>
            </div>
          </div>
        </div>
      </section>

      <div className="container-page py-8 sm:py-10">
        <div className="rounded-2xl border border-border bg-surface p-4 shadow-card sm:p-5">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <p className="font-display text-base font-bold">{formatDateLongID(date, timezone)}</p>
              <p className="text-xs text-muted">
                {availability?.dayType === "weekend"
                  ? "Harga weekend berlaku"
                  : availability?.dayType === "holiday"
                    ? "Harga hari libur berlaku"
                    : "Harga weekday berlaku"}
              </p>
            </div>
            <Link
              to="/cek-booking"
              className="text-xs font-semibold text-info underline-offset-4 hover:underline"
            >
              Sudah pernah booking? Cek status
            </Link>
          </div>
          <DateStrip
            dates={dates}
            selected={date}
            onSelect={updateDate}
            today={today}
            className="mt-4"
          />

          {courts?.length ? (
            <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border pt-4">
              <span className="mr-1 text-[11px] font-bold uppercase tracking-wide text-muted">
                Lapangan
              </span>
              <button
                type="button"
                onClick={() => updateCourt("")}
                className={cn(
                  "rounded-lg border px-3 py-1.5 text-xs font-semibold transition",
                  !courtFilter
                    ? "border-navy bg-navy text-white"
                    : "border-border bg-surface text-muted hover:border-navy/25 hover:text-ink",
                )}
              >
                Semua
              </button>
              {courts.map((court) => (
                <button
                  key={court.id}
                  type="button"
                  onClick={() => updateCourt(court.id)}
                  className={cn(
                    "rounded-lg border px-3 py-1.5 text-xs font-semibold transition",
                    courtFilter === court.id
                      ? "border-navy bg-navy text-white"
                      : "border-border bg-surface text-muted hover:border-navy/25 hover:text-ink",
                  )}
                >
                  {court.name}
                </button>
              ))}
            </div>
          ) : null}
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-[11px] text-muted">
          {legend.map((item) => (
            <span key={item.label} className="inline-flex items-center gap-1.5">
              <span className={cn("size-3 rounded border", item.className)} />
              {item.label}
            </span>
          ))}
          <span className="ml-auto hidden text-muted sm:block">Semua jam dalam WIB</span>
        </div>

        {availabilityQuery.isLoading ? (
          <div className="mt-5 grid gap-5 lg:grid-cols-2">
            {[0, 1].map((index) => (
              <div key={index} className="rounded-2xl border border-border bg-surface p-5">
                <Skeleton className="h-6 w-32" />
                <div className="mt-4 grid grid-cols-2 gap-2">
                  {Array.from({ length: 8 }).map((_, slotIndex) => (
                    <Skeleton key={slotIndex} className="h-16" />
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : availabilityQuery.isError ? (
          <ErrorState
            className="mt-5"
            title="Gagal memuat jadwal"
            message="Tanggal tetap tersimpan. Periksa koneksi lalu coba lagi."
            onRetry={() => void availabilityQuery.refetch()}
          />
        ) : visibleCourts.length === 0 ? (
          <EmptyState
            className="mt-5"
            title="Belum ada slot untuk tanggal ini"
            description="Coba tanggal lain atau pilih semua lapangan."
            icon={<CalendarDays />}
            action={
              <Button variant="outline" size="sm" onClick={() => updateDate(addDaysISO(date, 1))}>
                Coba besok
              </Button>
            }
          />
        ) : (
          <div className="mt-5 grid items-start gap-5 lg:grid-cols-2">
            {visibleCourts.map((court) => (
              <CourtAvailabilityCard
                key={court.courtId}
                court={court}
                timezone={timezone}
                onSelect={(startAt) => openSlot(court.courtId, startAt)}
              />
            ))}
          </div>
        )}

        <div className="mt-8 rounded-2xl border border-border bg-surface p-5 text-sm leading-relaxed text-muted">
          <p className="font-semibold text-ink">Belum yakin?</p>
          <p className="mt-1">
            Slot yang kamu pilih akan ditahan 15 menit setelah data booking dikirim. Kalau DP
            belum dibayar sampai waktu habis, slot dilepas otomatis untuk orang lain.
          </p>
        </div>
      </div>
    </>
  );
}

function CourtAvailabilityCard({
  court,
  timezone,
  onSelect,
}: {
  court: AvailabilityCourt;
  timezone: string;
  onSelect: (startAt: string) => void;
}) {
  const available = court.slots.filter((slot) => slot.status === "available");
  const startPrice = available[0]?.price ?? court.slots[0]?.price ?? 0;

  return (
    <section className="overflow-hidden rounded-2xl border border-border bg-surface shadow-card">
      <div className="flex items-center gap-3 border-b border-border p-4">
        <div className="w-16 shrink-0">
          <div className="grid aspect-square place-items-center rounded-lg bg-navy text-lime">
            <Goal className="size-6" />
          </div>
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-lg font-bold">{court.name}</h2>
          <p className="text-xs text-muted">
            {available.length > 0 ? (
              <>
                {available.length} slot kosong · mulai <Money amount={startPrice} className="font-semibold text-ink" />
              </>
            ) : (
              "Tidak ada slot kosong"
            )}
          </p>
        </div>
        {available.length > 0 ? (
          <Badge tone="success" dot>
            Tersedia
          </Badge>
        ) : (
          <Badge tone="neutral">Penuh</Badge>
        )}
      </div>
      <div className="grid grid-cols-2 gap-2 p-4 sm:grid-cols-3">
        {court.slots.map((slot) => (
          <SlotButton
            key={slot.startAt}
            slot={slot}
            courtName={court.name}
            timezone={timezone}
            selected={false}
            onSelect={() => onSelect(slot.startAt)}
          />
        ))}
      </div>
    </section>
  );
}
