import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  formatDateLongID,
  formatTimeRangeID,
  listDatesISO,
  venueDateISO,
  type ApiEnvelope,
  type AvailabilityCourt,
} from "@arenaku/shared";
import { ArrowLeft, CalendarClock, Info, Send } from "lucide-react";
import { useAvailability, useBooking, useVenue } from "../../lib/public-data";
import { ApiError, api } from "../../lib/api";
import { queryClient, queryKeys } from "../../lib/query-client";
import { DateStrip } from "../../components/booking/date-strip";
import { SlotButton } from "../../components/booking/slot-button";
import { Button } from "../../components/ui/button";
import { EmptyState, ErrorBanner, ErrorState, LoadingPage, Skeleton } from "../../components/ui/feedback";
import { Money } from "../../components/ui/money";
import { Badge } from "../../components/ui/badge";

interface SelectedSlot {
  courtId: string;
  courtName: string;
  startAt: string;
  endAt: string;
  price: number;
}

export function ReschedulePage() {
  const { code = "" } = useParams();
  const navigate = useNavigate();
  const { data: venue } = useVenue();
  const bookingQuery = useBooking(code);
  const booking = bookingQuery.data;
  const timezone = venue?.timezone ?? "Asia/Jakarta";
  const today = venueDateISO(new Date(), timezone);
  const [date, setDate] = useState(today);
  const [selected, setSelected] = useState<SelectedSlot | null>(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (booking && !booking.policy.reschedulable) {
      // Keep the page readable; the CTA below explains why.
    }
  }, [booking]);

  const availabilityQuery = useAvailability(date);
  const dates = useMemo(() => listDatesISO(today, 14), [today]);

  const mutation = useMutation({
    mutationFn: async () => {
      if (!selected) throw new Error("Pilih slot baru terlebih dahulu.");
      return api<ApiEnvelope<{ id: string; status: string; notice: string }>>(
        `/api/public/bookings/${code}/reschedule-requests`,
        {
          method: "POST",
          body: {
            requestedCourtId: selected.courtId,
            requestedStartAt: selected.startAt,
            reason: reason || undefined,
          },
        },
      );
    },
    onSuccess: async (result) => {
      toast.success(result.data.notice);
      await queryClient.invalidateQueries({ queryKey: queryKeys.booking(code) });
      navigate(`/booking/${code}`);
    },
    onError: (err) => {
      setError(err instanceof ApiError ? err.message : "Gagal mengirim permintaan reschedule.");
    },
  });

  if (bookingQuery.isLoading) return <LoadingPage label="Memuat booking…" />;

  if (bookingQuery.isError || !booking) {
    return (
      <div className="container-page py-16">
        <ErrorState
          title="Booking tidak bisa dibuka"
          message="Verifikasi booking terlebih dahulu lewat halaman cek booking."
          onRetry={() => void bookingQuery.refetch()}
        />
      </div>
    );
  }

  if (!booking.policy.reschedulable) {
    return (
      <div className="container-page py-16">
        <EmptyState
          icon={<CalendarClock />}
          title={
            booking.rescheduleRequest
              ? "Reschedule sudah diajukan"
              : "Reschedule tidak tersedia"
          }
          description={
            booking.rescheduleRequest
              ? "Permintaanmu masih ditinjau admin. Kamu hanya bisa reschedule satu kali per booking."
              : `Reschedule hanya untuk booking terkonfirmasi, maksimal ${booking.policy.cancelCutoffHours} jam sebelum jadwal, dan satu kali per booking.`
          }
          action={
            <Button asChild>
              <Link to={`/booking/${code}`}>Kembali ke booking</Link>
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <div className="container-page py-8 sm:py-10">
      <Link
        to={`/booking/${code}`}
        className="mb-5 inline-flex items-center gap-1.5 text-xs font-semibold text-muted transition hover:text-ink"
      >
        <ArrowLeft className="size-3.5" /> Kembali ke booking
      </Link>

      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-muted">
            Reschedule · {booking.code}
          </p>
          <h1 className="mt-1 font-display text-3xl font-extrabold tracking-tight">
            Pindah jadwal main
          </h1>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted">
            Pilih slot baru yang tersedia. Permintaan akan ditinjau admin; jadwal lama tetap
            berlaku sampai disetujui.
          </p>
        </div>
        <Badge tone="warning" dot>
          Menunggu persetujuan admin
        </Badge>
      </div>

      <div className="mt-5 rounded-2xl border border-border bg-surface p-4 shadow-card">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wide text-muted">Jadwal saat ini</p>
            <p className="mt-1 text-sm font-semibold">
              {booking.court.name} · {formatDateLongID(booking.startAt, timezone)} ·{" "}
              {formatTimeRangeID(new Date(booking.startAt), new Date(booking.endAt), timezone)}
            </p>
          </div>
          <div className="text-sm">
            <span className="text-muted">Total saat ini </span>
            <Money amount={booking.totalPrice} className="font-bold" />
          </div>
        </div>
        <DateStrip
          dates={dates}
          selected={date}
          onSelect={(value) => {
            setDate(value);
            setSelected(null);
          }}
          today={today}
          className="mt-4"
        />
      </div>

      {error ? (
        <div className="mt-4">
          <ErrorBanner>{error}</ErrorBanner>
        </div>
      ) : null}

      {availabilityQuery.isLoading ? (
        <div className="mt-5 grid gap-4 lg:grid-cols-2">
          <Skeleton className="h-72 rounded-2xl" />
          <Skeleton className="h-72 rounded-2xl" />
        </div>
      ) : availabilityQuery.isError ? (
        <ErrorState
          className="mt-5"
          title="Gagal memuat slot"
          onRetry={() => void availabilityQuery.refetch()}
        />
      ) : (
        <div className="mt-5 grid items-start gap-5 lg:grid-cols-2">
          {availabilityQuery.data?.courts.map((court) => (
            <RescheduleCourt
              key={court.courtId}
              court={court}
              timezone={timezone}
              selected={selected}
              onSelect={(slot) => {
                setSelected({
                  courtId: court.courtId,
                  courtName: court.name,
                  startAt: slot.startAt,
                  endAt: slot.endAt,
                  price: slot.price,
                });
                setError(null);
              }}
            />
          ))}
        </div>
      )}

      <div className="mt-6 grid gap-4 rounded-2xl border border-border bg-surface p-5 shadow-card lg:grid-cols-[1fr_360px]">
        <div>
          <label htmlFor="reschedule-reason" className="text-sm font-semibold">
            Alasan (opsional)
          </label>
          <textarea
            id="reschedule-reason"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            maxLength={280}
            placeholder="Contoh: ada acara keluarga"
            className="mt-1.5 min-h-20 w-full rounded-lg border border-border px-3.5 py-3 text-sm outline-none focus:border-info focus:ring-2 focus:ring-info/15"
          />
          <p className="mt-2 flex items-start gap-1.5 text-[11px] leading-relaxed text-muted">
            <Info className="mt-0.5 size-3.5 shrink-0" />
            Jika harga slot baru berbeda, selisihnya dicatat manual oleh admin dan dibayar di
            venue. DP yang sudah dibayar tetap tercatat.
          </p>
        </div>
        <div className="rounded-xl border border-border bg-bg/70 p-4">
          {selected ? (
            <>
              <p className="text-[10px] font-bold uppercase tracking-wide text-muted">Slot baru</p>
              <p className="mt-1 font-display text-lg font-bold">{selected.courtName}</p>
              <p className="text-xs text-muted">
                {formatDateLongID(selected.startAt, timezone)}
              </p>
              <p className="text-sm font-semibold">
                {formatTimeRangeID(new Date(selected.startAt), new Date(selected.endAt), timezone)}{" "}
                WIB
              </p>
              <div className="mt-2 flex items-center justify-between text-sm">
                <span className="text-muted">Harga</span>
                <Money amount={selected.price} className="font-bold" />
              </div>
              <Button
                className="mt-4 w-full"
                onClick={() => mutation.mutate()}
                loading={mutation.isPending}
              >
                <Send /> Kirim permintaan
              </Button>
            </>
          ) : (
            <div className="py-4 text-center">
              <p className="text-sm font-semibold">Belum ada slot dipilih</p>
              <p className="mt-1 text-xs text-muted">
                Klik jam yang kosong di atas untuk melihat ringkasannya.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function RescheduleCourt({
  court,
  timezone,
  selected,
  onSelect,
}: {
  court: AvailabilityCourt;
  timezone: string;
  selected: SelectedSlot | null;
  onSelect: (slot: AvailabilityCourt["slots"][number]) => void;
}) {
  const available = court.slots.filter((slot) => slot.status === "available");
  return (
    <div className="rounded-2xl border border-border bg-surface p-4 shadow-card">
      <div className="flex items-center justify-between gap-3 border-b border-border pb-3">
        <div>
          <p className="font-display font-bold">{court.name}</p>
          <p className="text-xs text-muted">{available.length} slot kosong pada tanggal ini</p>
        </div>
        <Badge tone={available.length ? "success" : "neutral"} dot>
          {available.length ? "Tersedia" : "Penuh"}
        </Badge>
      </div>
      {available.length === 0 ? (
        <p className="py-6 text-center text-xs text-muted">
          Tidak ada slot kosong. Coba tanggal lain.
        </p>
      ) : (
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {available.map((slot) => (
            <SlotButton
              key={slot.startAt}
              slot={slot}
              courtName={court.name}
              timezone={timezone}
              selected={selected?.startAt === slot.startAt}
              onSelect={() => onSelect(slot)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
