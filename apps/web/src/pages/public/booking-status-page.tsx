import { useEffect, useMemo, useState } from "react";
import { Link, Navigate, useParams, useSearchParams } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  formatDateID,
  formatDateLongID,
  formatDateTimeID,
  formatTimeRangeID,
  label,
  type ApiEnvelope,
  type PublicBooking,
} from "@arenaku/shared";
import {
  ArrowRight,
  CalendarClock,
  Check,
  ChevronRight,
  Clipboard,
  Clock3,
  CreditCard,
  Info,
  MapPin,
  MessageCircle,
  Ticket,
  TriangleAlert,
  XCircle,
} from "lucide-react";
import { useBooking, useVenue } from "../../lib/public-data";
import { ApiError, api } from "../../lib/api";
import { queryClient, queryKeys } from "../../lib/query-client";
import { Button } from "../../components/ui/button";
import { Badge } from "../../components/ui/badge";
import { StatusBadge } from "../../components/ui/status-badge";
import { CountdownHold } from "../../components/ui/countdown";
import { Money } from "../../components/ui/money";
import { ErrorBanner, ErrorState, LoadingPage } from "../../components/ui/feedback";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../../components/ui/dialog";
import { formatIDR } from "@arenaku/shared";

interface PaymentResponse {
  booking: PublicBooking;
  payment: {
    id: string;
    status: string;
    amount: number;
    snapRedirectUrl: string | null;
    expiresAt: string | null;
  } | null;
}

export function BookingStatusPage() {
  const { code = "" } = useParams();
  const [searchParams] = useSearchParams();
  const { data: venue } = useVenue();
  const bookingQuery = useBooking(code);
  const booking = bookingQuery.data;
  const [cancelOpen, setCancelOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);
  const justCreated = searchParams.get("created") === "1";  const timezone = venue?.timezone ?? "Asia/Jakarta";

  const payMutation = useMutation({
    mutationFn: async () => {
      const result = await api<ApiEnvelope<PaymentResponse>>(
        `/api/public/bookings/${code}/payment`,
        { method: "POST" },
      );
      return result.data;
    },
    onSuccess: (data) => {
      if (data.payment?.snapRedirectUrl && !data.payment.snapRedirectUrl.includes("demo_payment=1")) {
        window.location.assign(data.payment.snapRedirectUrl);
        return;
      }
      toast.info("Mode demo: gunakan tombol simulasi pembayaran di bawah.");
      void bookingQuery.refetch();
    },
    onError: (error) => {
      setActionError(error instanceof ApiError ? error.message : "Gagal membuat pembayaran.");
    },
  });

  const simulateMutation = useMutation({
    mutationFn: () =>
      api<ApiEnvelope<PublicBooking>>(`/api/public/bookings/${code}/payments/mock-settle`, {
        method: "POST",
      }),
    onSuccess: async () => {
      toast.success("Pembayaran simulasi berhasil. Booking dikonfirmasi.");
      await queryClient.invalidateQueries({ queryKey: queryKeys.booking(code) });
      await queryClient.invalidateQueries({ queryKey: ["availability"] });
      setActionError(null);
    },
    onError: (error) => {
      setActionError(error instanceof ApiError ? error.message : "Simulasi pembayaran gagal.");
    },
  });

  const cancelMutation = useMutation({
    mutationFn: () =>
      api<ApiEnvelope<PublicBooking>>(`/api/public/bookings/${code}/cancel`, {
        method: "POST",
        body: { reason },
      }),
    onSuccess: async () => {
      setCancelOpen(false);
      setActionError(null);
      toast.success("Booking dibatalkan.");
      await queryClient.invalidateQueries({ queryKey: queryKeys.booking(code) });
      await queryClient.invalidateQueries({ queryKey: ["availability"] });
    },
    onError: (error) => {
      setActionError(error instanceof ApiError ? error.message : "Gagal membatalkan booking.");
    },
  });

  useEffect(() => {
    if (justCreated) {
      toast.success("Booking dibuat. Slot ditahan 15 menit.");
    }
  }, [justCreated]);

  const barcode = useMemo(() => {
    if (!booking) return [];
    return booking.code.split("").map((char, index) => ({
      width: 2 + (char.charCodeAt(0) + index) % 4,
      tall: index % 3 !== 0,
    }));
  }, [booking]);

  if (bookingQuery.isLoading) return <LoadingPage label="Membuka booking…" />;

  if (bookingQuery.error instanceof ApiError && bookingQuery.error.code === "FORBIDDEN") {
    return <Navigate to={`/cek-booking?code=${code}`} replace />;
  }

  if (bookingQuery.isError || !booking) {
    return (
      <div className="container-page py-16">
        <ErrorState
          title="Booking tidak ditemukan"
          message="Kode booking atau 4 digit nomor HP tidak cocok. Coba cek ulang."
          onRetry={() => void bookingQuery.refetch()}
        />
        <div className="mt-4 text-center">
          <Button asChild variant="outline">
            <Link to="/cek-booking">Cek booking lagi</Link>
          </Button>
        </div>
      </div>
    );
  }

  const pendingPayment = booking.payments.find((payment) => payment.status === "pending");
  const paidPayment = booking.payments.find((payment) => payment.status === "paid");
  const isDemo =
    pendingPayment?.snapRedirectUrl?.includes("demo_payment=1") ??
    false;
  const showPayment =
    booking.status === "pending_payment" && booking.depositAmount > 0 && booking.holdUntil;
  const terminal = ["cancelled", "expired", "completed", "no_show"].includes(booking.status);

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(booking.code);
      toast.success("Kode booking disalin.");
    } catch {
      toast.error("Tidak bisa menyalin. Salin manual dari kartu booking.");
    }
  };

  return (
    <div className="container-page py-8 sm:py-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-muted">
            Status booking
          </p>
          <div className="mt-1 flex items-center gap-3">
            <h1 className="font-display text-3xl font-extrabold tracking-tight">{booking.code}</h1>
            <button
              type="button"
              onClick={copyCode}
              className="grid size-8 place-items-center rounded-lg border border-border bg-surface text-muted transition hover:text-ink"
              aria-label="Salin kode booking"
            >
              <Clipboard className="size-3.5" />
            </button>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <StatusBadge status={booking.status} />
          {booking.status === "confirmed" ? (
            <Badge tone="lime" dot>
              Siap main
            </Badge>
          ) : null}
        </div>
      </div>

      {justCreated && booking.status === "pending_payment" ? (
        <div className="mt-5 flex items-start gap-3 rounded-xl border border-success/20 bg-success-soft px-4 py-3 text-sm text-success">
          <Check className="mt-0.5 size-4 shrink-0" />
          <div>
            <p className="font-semibold">Booking berhasil dibuat.</p>
            <p className="mt-0.5 text-success/80">
              Slot ditahan sementara. Selesaikan pembayaran DP sebelum hitungan habis.
            </p>
          </div>
        </div>
      ) : null}

      {justCreated && booking.status === "confirmed" ? (
        <div className="mt-5 flex items-start gap-3 rounded-xl border border-success/20 bg-success-soft px-4 py-3 text-sm text-success">
          <Check className="mt-0.5 size-4 shrink-0" />
          <div>
            <p className="font-semibold">Booking terkonfirmasi.</p>
            <p className="mt-0.5 text-success/80">
              Tunjukkan e-tiket ini saat datang. Sisa pembayaran dibayar di venue.
            </p>
          </div>
        </div>
      ) : null}

      {actionError ? (
        <div className="mt-4">
          <ErrorBanner>{actionError}</ErrorBanner>
        </div>
      ) : null}

      <div className="mt-6 grid items-start gap-6 lg:grid-cols-[1fr_380px]">
        <div className="space-y-5">
          <div className="overflow-hidden rounded-2xl bg-navy text-white shadow-float">
            <div className="relative px-5 py-6 sm:px-7">
              <div className="absolute inset-0 hero-grid opacity-50" />
              <div className="relative flex items-start justify-between gap-4">
                <div>
                  <p className="inline-flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.16em] text-lime">
                    <Ticket className="size-3.5" /> E-tiket Arenaku
                  </p>
                  <h2 className="mt-2 font-display text-2xl font-bold">{booking.court.name}</h2>
                  <p className="mt-1 text-sm text-white/55">{venue?.name ?? "Arenaku"}</p>
                </div>
                <StatusBadge
                  status={booking.status}
                  className="border-white/15 bg-white/10 text-white"
                  dot
                />
              </div>

              <div className="relative mt-6 grid gap-4 sm:grid-cols-3">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-white/40">
                    Tanggal
                  </p>
                  <p className="mt-1 text-sm font-semibold">
                    {formatDateLongID(booking.startAt, timezone)}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-white/40">
                    Jam
                  </p>
                  <p className="mt-1 text-sm font-semibold tabular">
                    {formatTimeRangeID(
                      new Date(booking.startAt),
                      new Date(booking.endAt),
                      timezone,
                    )}{" "}
                    WIB
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-white/40">
                    Lapangan
                  </p>
                  <p className="mt-1 text-sm font-semibold">{booking.court.name}</p>
                </div>
              </div>

              <div className="relative mt-6 flex items-end justify-between gap-4 border-t border-white/10 pt-5">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-white/40">
                    Total booking
                  </p>
                  <Money amount={booking.totalPrice} className="font-display text-2xl font-bold text-lime" />
                </div>
                <div className="flex h-10 items-end gap-[2px]" aria-hidden="true">
                  {barcode.map((bar, index) => (
                    <span
                      key={index}
                      className="bg-white/70"
                      style={{ width: `${bar.width}px`, height: bar.tall ? "100%" : "62%" }}
                    />
                  ))}
                </div>
              </div>
            </div>
            <div className="flex items-center justify-between border-t border-white/10 bg-white/[0.04] px-5 py-3 text-[11px] text-white/45 sm:px-7">
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="size-3 text-lime" /> {venue?.address}
              </span>
              <span className="tabular">{formatDateID(booking.createdAt, timezone)}</span>
            </div>
          </div>

          {showPayment ? (
            <div className="rounded-2xl border border-warning/25 bg-surface p-5 shadow-card sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.14em] text-warning">
                    <Clock3 className="size-3.5" /> Menunggu pembayaran DP
                  </p>
                  <h2 className="mt-1 font-display text-xl font-bold">
                    Selesaikan DP untuk mengunci slot
                  </h2>
                  <p className="mt-1 max-w-lg text-sm text-muted">
                    Kami belum menerima pembayaran. Slot ditahan sampai hitungan berakhir, lalu
                    otomatis dilepas.
                  </p>
                </div>
                <Money
                  amount={booking.depositAmount}
                  className="font-display text-2xl font-bold text-ink"
                />
              </div>

              {booking.holdUntil ? (
                <CountdownHold
                  holdUntil={booking.holdUntil}
                  className="mt-4"
                  onExpire={() => void bookingQuery.refetch()}
                />
              ) : null}

              <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                <Button
                  size="lg"
                  onClick={() => payMutation.mutate()}
                  loading={payMutation.isPending}
                  className="sm:flex-1"
                >
                  <CreditCard /> Bayar DP {formatIDR(booking.depositAmount)}
                </Button>
                {isDemo || isDemoMode(booking) ? (
                  <Button
                    size="lg"
                    variant="navy"
                    onClick={() => simulateMutation.mutate()}
                    loading={simulateMutation.isPending}
                  >
                    Simulasikan pembayaran
                  </Button>
                ) : null}
              </div>
              <p className="mt-3 text-[11px] leading-relaxed text-muted">
                Mode demo aktif selama Midtrans belum dikonfigurasi. Pembayaran asli akan
                menggunakan Snap (QRIS, VA, atau e-wallet).
              </p>
            </div>
          ) : null}

          <div className="rounded-2xl border border-border bg-surface p-5 shadow-card sm:p-6">
            <h2 className="font-display text-lg font-bold">Detail booking</h2>
            <div className="mt-4 grid gap-x-6 gap-y-4 text-sm sm:grid-cols-2">
              <DetailRow label="Nama" value={booking.customer.maskedName} />
              <DetailRow label="Nomor HP" value={maskMiddle(booking.customer.phone)} />
              <DetailRow label="Sumber" value={label(booking.source)} />
              <DetailRow
                label="Dibuat"
                value={formatDateTimeID(new Date(booking.createdAt), timezone)}
              />
              <DetailRow
                label="DP"
                value={
                  booking.depositAmount > 0
                    ? formatIDR(booking.depositAmount)
                    : "Tanpa DP online"
                }
              />
              <DetailRow label="Sisa di venue" value={formatIDR(booking.remainingAmount)} />
              <DetailRow
                label="WhatsApp"
                value={booking.waConsent ? "Diaktifkan" : "Tidak diaktifkan"}
              />
              <DetailRow
                label="Pembayaran"
                value={
                  paidPayment
                    ? `DP diterima ${formatIDR(paidPayment.amount)}`
                    : booking.depositAmount === 0
                      ? "Dibayar di venue"
                      : "Belum dibayar"
                }
              />
            </div>
          </div>

          {booking.refunds.length > 0 ? (
            <div className="rounded-2xl border border-border bg-surface p-5 shadow-card sm:p-6">
              <h2 className="font-display text-lg font-bold">Refund</h2>
              <div className="mt-3 divide-y divide-border">
                {booking.refunds.map((refund) => (
                  <div key={refund.id} className="flex items-center justify-between gap-4 py-3">
                    <div>
                      <p className="text-sm font-semibold">{formatIDR(refund.amount)}</p>
                      <p className="text-xs text-muted">{refund.reason}</p>
                    </div>
                    <StatusBadge status={refund.status} kind="refund" />
                  </div>
                ))}
              </div>
              <p className="mt-3 text-[11px] leading-relaxed text-muted">
                Refund diproses manual oleh admin venue dalam 1–3 hari kerja setelah disetujui.
              </p>
            </div>
          ) : null}

          {booking.rescheduleRequest ? (
            <div className="rounded-2xl border border-info/20 bg-info-soft p-5 text-sm text-info">
              <p className="font-semibold">Permintaan reschedule sedang ditinjau</p>
              <p className="mt-1 text-info/80">
                {booking.rescheduleRequest.requestedCourtName},{" "}
                {formatDateLongID(booking.rescheduleRequest.requestedStartAt, timezone)} pukul{" "}
                {formatTimeRangeID(
                  new Date(booking.rescheduleRequest.requestedStartAt),
                  new Date(booking.rescheduleRequest.requestedEndAt),
                  timezone,
                )}
                . Admin akan menghubungi kamu.
              </p>
            </div>
          ) : null}

          <div className="rounded-2xl border border-border bg-surface p-5 shadow-card sm:p-6">
            <h2 className="font-display text-lg font-bold">Riwayat pembayaran</h2>
            {booking.payments.length === 0 ? (
              <p className="mt-2 text-sm text-muted">Belum ada pembayaran online.</p>
            ) : (
              <div className="mt-3 divide-y divide-border">
                {booking.payments.map((payment) => (
                  <div key={payment.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div>
                      <p className="text-sm font-semibold">
                        {payment.provider === "midtrans" ? "Midtrans" : "Manual"}
                        {payment.method ? ` · ${label(payment.method)}` : ""}
                      </p>
                      <p className="text-xs text-muted">
                        {payment.paidAt
                          ? formatDateTimeID(new Date(payment.paidAt), timezone)
                          : formatDateTimeID(new Date(payment.expiresAt ?? booking.createdAt), timezone)}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <Money amount={payment.amount} className="text-sm font-semibold" />
                      <StatusBadge status={payment.status} kind="payment" />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="space-y-4 lg:sticky lg:top-24">
          <div className="rounded-2xl border border-border bg-surface p-5 shadow-card">
            <h2 className="font-display text-lg font-bold">Ringkasan pembayaran</h2>
            <dl className="mt-4 space-y-2.5 text-sm">
              <div className="flex justify-between text-muted">
                <dt>Total</dt>
                <dd>
                  <Money amount={booking.totalPrice} className="font-semibold text-ink" />
                </dd>
              </div>
              <div className="flex justify-between text-muted">
                <dt>DP online</dt>
                <dd>
                  <Money amount={booking.depositAmount} className="font-semibold text-ink" />
                </dd>
              </div>
              <div className="flex justify-between border-t border-border pt-2.5">
                <dt className="font-semibold">Sisa di venue</dt>
                <dd>
                  <Money amount={booking.remainingAmount} className="font-display text-xl font-bold" />
                </dd>
              </div>
            </dl>
            <p className="mt-3 text-[11px] leading-relaxed text-muted">
              Sisa dibayar di venue (tunai/QRIS statis) saat datang. Biaya layanan gateway
              ditanggung venue.
            </p>
          </div>

          {!terminal ? (
            <div className="rounded-2xl border border-border bg-surface p-5 shadow-card">
              <h2 className="font-display text-base font-bold">Kelola booking</h2>
              <div className="mt-3 space-y-2">
                {booking.policy.reschedulable ? (
                  <Button asChild variant="outline" className="w-full justify-between">
                    <Link to={`/booking/${booking.code}/reschedule`}>
                      <span className="inline-flex items-center gap-2">
                        <CalendarClock className="size-4" /> Ajukan reschedule
                      </span>
                      <ChevronRight className="size-4" />
                    </Link>
                  </Button>
                ) : booking.status === "confirmed" ? (
                  <p className="rounded-lg bg-bg px-3 py-2 text-[11px] leading-relaxed text-muted">
                    Reschedule sudah ditutup (lewat batas {booking.policy.cancelCutoffHours} jam
                    atau sudah pernah diajukan).
                  </p>
                ) : null}

                {booking.policy.cancellable ? (
                  <Button
                    variant="ghost"
                    className="w-full justify-start text-danger hover:bg-danger-soft"
                    onClick={() => setCancelOpen(true)}
                  >
                    <XCircle className="size-4" /> Ajukan pembatalan
                  </Button>
                ) : null}
              </div>
              <p className="mt-3 text-[11px] leading-relaxed text-muted">
                Refund DP:{" "}
                {booking.policy.refundEligible
                  ? "masih memenuhi syarat pengembalian."
                  : `batal kurang dari ${booking.policy.cancelCutoffHours} jam membuat DP hangus.`}
              </p>
            </div>
          ) : null}

          <div className="rounded-2xl border border-border bg-surface p-5 shadow-card">
            <h2 className="font-display text-base font-bold">Butuh bantuan?</h2>
            <p className="mt-1 text-xs leading-relaxed text-muted">
              Hubungi pengelola venue dengan menyebutkan kode booking{" "}
              <span className="font-semibold text-ink">{booking.code}</span>.
            </p>
            <Button asChild variant="outline" size="sm" className="mt-3 w-full">
              <a href={`https://wa.me/${(venue?.phone ?? "").replace(/\D/g, "")}`} target="_blank" rel="noreferrer">
                <MessageCircle /> WhatsApp venue
              </a>
            </Button>
          </div>

          {terminal ? (
            <div className="rounded-2xl border border-border bg-surface p-5 text-center shadow-card">
              {booking.status === "expired" ? (
                <>
                  <TriangleAlert className="mx-auto size-7 text-warning" />
                  <p className="mt-2 font-display font-bold">Slot sudah dilepas</p>
                  <p className="mt-1 text-xs text-muted">
                    Pembayaran belum diterima sampai batas waktu.
                  </p>
                  <Button asChild className="mt-3 w-full">
                    <Link to="/jadwal">Pesan jadwal lagi</Link>
                  </Button>
                </>
              ) : booking.status === "cancelled" ? (
                <>
                  <XCircle className="mx-auto size-7 text-danger" />
                  <p className="mt-2 font-display font-bold">Booking dibatalkan</p>
                  <p className="mt-1 text-xs text-muted">
                    {booking.cancelReason ?? "Dibatalkan sesuai kebijakan venue."}
                  </p>
                  {booking.paidAmount > 0 && booking.refunds.length === 0 ? (
                    <p className="mt-2 rounded-lg bg-danger-soft px-3 py-2 text-[11px] text-danger">
                      DP yang sudah dibayar tidak dapat dikembalikan sesuai kebijakan
                      pembatalan.
                    </p>
                  ) : null}
                  <Button asChild className="mt-3 w-full">
                    <Link to="/jadwal">Cari jadwal lain</Link>
                  </Button>
                </>
              ) : booking.status === "completed" ? (
                <>
                  <Check className="mx-auto size-7 text-success" />
                  <p className="mt-2 font-display font-bold">Terima kasih sudah main</p>
                  <p className="mt-1 text-xs text-muted">Sampai jumpa di lapangan lagi.</p>
                  <Button asChild className="mt-3 w-full">
                    <Link to="/jadwal">Pesan lagi</Link>
                  </Button>
                </>
              ) : (
                <>
                  <Info className="mx-auto size-7 text-muted" />
                  <p className="mt-2 font-display font-bold">Booking tidak aktif</p>
                  <p className="mt-1 text-xs text-muted">
                    Hubungi admin venue jika ada pertanyaan.
                  </p>
                </>
              )}
            </div>
          ) : null}

          <Button asChild variant="ghost" className="w-full justify-between">
            <Link to="/jadwal">
              Lihat jadwal lain <ArrowRight />
            </Link>
          </Button>

          <p className="px-1 text-[10px] leading-relaxed text-muted">
            Simpan halaman ini. Akses booking berlaku 24 jam di browser ini; untuk perangkat
            lain gunakan kode booking + 4 digit terakhir nomor HP.
          </p>
        </div>
      </div>

      <Dialog open={cancelOpen} onOpenChange={setCancelOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Ajukan pembatalan?</DialogTitle>
            <DialogDescription>
              Slot akan langsung dilepas dan tidak bisa dikembalikan.{" "}
              {booking.policy.refundEligible
                ? "DP kamu memenuhi syarat refund dan akan diproses admin secara manual."
                : `Karena kurang dari ${booking.policy.cancelCutoffHours} jam sebelum jadwal, DP akan hangus.`}
            </DialogDescription>
          </DialogHeader>
          <label className="text-sm font-semibold" htmlFor="cancel-reason">
            Alasan pembatalan
          </label>
          <textarea
            id="cancel-reason"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Contoh: acara keluarga"
            className="mt-1.5 min-h-24 w-full rounded-lg border border-border px-3.5 py-3 text-sm outline-none focus:border-info focus:ring-2 focus:ring-info/15"
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setCancelOpen(false)}>
              Simpan booking
            </Button>
            <Button
              variant="danger"
              onClick={() => cancelMutation.mutate()}
              loading={cancelMutation.isPending}
              disabled={reason.trim().length < 3}
            >
              Ya, batalkan
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function DetailRow({ label: labelText, value }: { label: string; value: string | number }) {
  return (
    <div>
      <dt className="text-[10px] font-bold uppercase tracking-wide text-muted">{labelText}</dt>
      <dd className="mt-0.5 font-medium text-ink">{value}</dd>
    </div>
  );
}

function maskMiddle(phone: string): string {
  if (phone.length < 8) return phone;
  return `${phone.slice(0, 4)}****${phone.slice(-4)}`;
}

function isDemoMode(booking: PublicBooking): boolean {
  return booking.payments.some((payment) =>
    payment.snapRedirectUrl?.includes("demo_payment=1"),
  );
}
