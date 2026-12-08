import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  formatDateLongID,
  formatDateTimeID,
  formatTimeRangeID,
  label,
  NOTIFICATION_TEMPLATES,
  venueDateISO,
  type AdminBookingDetail,
  type ApiEnvelope,
} from "@arenaku/shared";
import {
  Ban,
  BellRing,
  CalendarClock,
  CheckCircle2,
  Clock3,
  CreditCard,
  ExternalLink,
  FileClock,
  MessageCircle,
  ReceiptText,
  RefreshCw,
  Send,
  UserRound,
  Wallet,
  XCircle,
} from "lucide-react";
import { api, ApiError } from "../../lib/api";
import { useMe } from "../../lib/auth";
import { queryClient, queryKeys } from "../../lib/query-client";
import { useVenue } from "../../lib/public-data";
import { PageHeader, ErrorState, LoadingPage, ErrorBanner } from "../../components/ui/feedback";
import { Button } from "../../components/ui/button";
import { Badge } from "../../components/ui/badge";
import { StatusBadge } from "../../components/ui/status-badge";
import { Money } from "../../components/ui/money";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../../components/ui/dialog";
import { Checkbox, Field, Input, Select, Textarea } from "../../components/ui/input";

type StatusAction = "confirm" | "complete" | "no_show" | "cancel";

export function BookingDetailPage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const { data: auth } = useMe();
  const isAdmin = auth?.user.role === "admin";
  const { data: venue } = useVenue();
  const timezone = venue?.timezone ?? "Asia/Jakarta";
  const [error, setError] = useState<string | null>(null);

  const [paymentOpen, setPaymentOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [confirmPaymentOpen, setConfirmPaymentOpen] = useState(false);
  const [waOpen, setWaOpen] = useState(false);
  const [refundPaymentId, setRefundPaymentId] = useState<string | null>(null);
  const [approveRequestId, setApproveRequestId] = useState<string | null>(null);
  const [rejectRequestId, setRejectRequestId] = useState<string | null>(null);
  const [statusAction, setStatusAction] = useState<StatusAction | null>(null);

  const detailQuery = useQuery({
    queryKey: queryKeys.bookingDetail(id),
    queryFn: async () => {
      const result = await api<ApiEnvelope<AdminBookingDetail>>(`/api/admin/bookings/${id}`);
      return result.data;
    },
    enabled: Boolean(id),
  });

  const booking = detailQuery.data;

  const invalidate = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.bookingDetail(id) }),
      queryClient.invalidateQueries({ queryKey: ["bookings"] }),
      queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
      queryClient.invalidateQueries({ queryKey: ["schedule"] }),
      queryClient.invalidateQueries({ queryKey: ["payments"] }),
      queryClient.invalidateQueries({ queryKey: ["refunds"] }),
      queryClient.invalidateQueries({ queryKey: ["notifications"] }),
    ]);
  };

  const handleError = (err: unknown, fallback: string) => {
    const message = err instanceof ApiError ? err.message : fallback;
    setError(message);
    toast.error(message);
  };

  const statusMutation = useMutation({
    mutationFn: (input: { action: StatusAction; reason?: string; refund?: boolean; overrideReason?: string }) =>
      api(`/api/admin/bookings/${id}/status`, { method: "PATCH", body: input }),
    onSuccess: async () => {
      toast.success("Status booking diperbarui.");
      setStatusAction(null);
      setCancelOpen(false);
      setConfirmPaymentOpen(false);
      setError(null);
      await invalidate();
    },
    onError: (err) => handleError(err, "Gagal mengubah status booking."),
  });

  const paymentMutation = useMutation({
    mutationFn: (input: Record<string, unknown>) =>
      api(`/api/admin/bookings/${id}/payments`, { method: "POST", body: input }),
    onSuccess: async () => {
      toast.success("Pembayaran dicatat.");
      setPaymentOpen(false);
      setError(null);
      await invalidate();
    },
    onError: (err) => handleError(err, "Gagal mencatat pembayaran."),
  });

  const refundMutation = useMutation({
    mutationFn: (input: { paymentId: string; amount: number; reason: string }) =>
      api(`/api/admin/payments/${input.paymentId}/refunds`, {
        method: "POST",
        body: { amount: input.amount, reason: input.reason },
      }),
    onSuccess: async () => {
      toast.success("Permintaan refund dibuat.");
      setRefundPaymentId(null);
      setError(null);
      await invalidate();
    },
    onError: (err) => handleError(err, "Gagal membuat refund."),
  });

  const waMutation = useMutation({
    mutationFn: (template: string) =>
      api(`/api/admin/bookings/${id}/notifications`, {
        method: "POST",
        body: { template },
      }),
    onSuccess: async () => {
      toast.success("Pesan WhatsApp masuk antrean.");
      setWaOpen(false);
      await invalidate();
    },
    onError: (err) => handleError(err, "Gagal mengirim ulang WhatsApp."),
  });

  const rescheduleApprove = useMutation({
    mutationFn: (requestId: string) =>
      api(`/api/admin/reschedule-requests/${requestId}/approve`, { method: "POST" }),
    onSuccess: async () => {
      toast.success("Reschedule disetujui.");
      setApproveRequestId(null);
      await invalidate();
    },
    onError: (err) => handleError(err, "Gagal menyetujui reschedule."),
  });

  const rescheduleReject = useMutation({
    mutationFn: (input: { requestId: string; reason: string }) =>
      api(`/api/admin/reschedule-requests/${input.requestId}/reject`, {
        method: "POST",
        body: { reason: input.reason },
      }),
    onSuccess: async () => {
      toast.success("Reschedule ditolak.");
      setRejectRequestId(null);
      await invalidate();
    },
    onError: (err) => handleError(err, "Gagal menolak reschedule."),
  });

  const noShowAllowed = useMemo(() => {
    if (!booking) return false;
    return Date.now() >= new Date(booking.startAt).getTime() + 15 * 60 * 1000;
  }, [booking]);

  if (detailQuery.isLoading) return <LoadingPage label="Memuat detail booking…" />;
  if (detailQuery.isError || !booking) {
    return (
      <ErrorState
        title="Booking tidak ditemukan"
        message="Data mungkin sudah berubah. Kembali ke daftar booking."
        onRetry={() => void detailQuery.refetch()}
      />
    );
  }

  const pendingReschedule = booking.rescheduleRequests.find((request) => request.status === "requested");
  const paidPayments = booking.payments.filter((payment) => payment.status === "paid");
  const refundablePayment = paidPayments.find((payment) => payment.id === refundPaymentId);

  return (
    <div>
      <PageHeader
        eyebrow={`Booking ${booking.code}`}
        title={`${booking.customerName} · ${booking.courtName}`}
        description={`${formatDateLongID(booking.startAt, timezone)} · ${formatTimeRangeID(
          new Date(booking.startAt),
          new Date(booking.endAt),
          timezone,
        )} WIB`}
        backTo={{ label: "Kembali ke daftar booking", onClick: () => navigate("/admin/booking") }}
        actions={
          <>
            <Button asChild variant="outline">
              <Link to={`/admin/jadwal?date=${venueDateISO(new Date(booking.startAt), timezone)}`}>
                <CalendarClock /> Papan jadwal
              </Link>
            </Button>
            {isAdmin ? (
              <Button variant="outline" onClick={() => setWaOpen(true)}>
                <Send /> Kirim WA
              </Button>
            ) : null}
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge status={booking.status} />
        <Badge tone="neutral">{label(booking.source)}</Badge>
        <Badge tone="neutral">Dibuat {formatDateTimeID(new Date(booking.createdAt), timezone)}</Badge>
        {pendingReschedule ? (
          <Badge tone="warning" dot>
            Ada permintaan reschedule
          </Badge>
        ) : null}
        {booking.payments.some((payment) => payment.isOrphan || payment.isDuplicate || payment.needsReview) ? (
          <Badge tone="danger" dot>
            Pembayaran perlu ditinjau
          </Badge>
        ) : null}
      </div>

      {error ? (
        <div className="mt-4">
          <ErrorBanner>{error}</ErrorBanner>
        </div>
      ) : null}

      <div className="mt-5 grid items-start gap-5 xl:grid-cols-[1fr_360px]">
        <div className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-2xl border border-border bg-surface p-5 shadow-card">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-bold">Pelanggan</h2>
                <UserRound className="size-4 text-muted" />
              </div>
              <p className="mt-3 text-lg font-semibold">{booking.customer.name}</p>
              <p className="text-sm tabular text-muted">{booking.customer.phone}</p>
              {booking.customer.email ? (
                <p className="text-xs text-muted">{booking.customer.email}</p>
              ) : null}
              <div className="mt-3 flex flex-wrap gap-1.5">
                {booking.customer.waOptOutAt ? (
                  <Badge tone="danger">WA dimatikan pelanggan</Badge>
                ) : booking.customer.waConsentAt ? (
                  <Badge tone="success" dot>
                    Setuju WA
                  </Badge>
                ) : (
                  <Badge tone="neutral">Tanpa persetujuan WA</Badge>
                )}
                <Badge tone="neutral">{booking.customer.bookingCount} booking</Badge>
              </div>
              {booking.customer.notes ? (
                <p className="mt-3 rounded-lg bg-bg px-3 py-2 text-xs text-muted">
                  {booking.customer.notes}
                </p>
              ) : null}
              {isAdmin ? (
                <Link
                  to={`/admin/pelanggan`}
                  className="mt-3 inline-flex items-center gap-1 text-[11px] font-semibold text-info"
                >
                  Lihat pelanggan <ExternalLink className="size-3" />
                </Link>
              ) : null}
            </div>

            <div className="rounded-2xl border border-border bg-surface p-5 shadow-card">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-bold">Jadwal</h2>
                <Clock3 className="size-4 text-muted" />
              </div>
              <p className="mt-3 font-display text-lg font-bold">{booking.courtName}</p>
              <p className="text-sm text-muted">{formatDateLongID(booking.startAt, timezone)}</p>
              <p className="text-sm font-semibold">
                {formatTimeRangeID(new Date(booking.startAt), new Date(booking.endAt), timezone)} WIB
              </p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                <Badge tone="neutral">DP {new Intl.NumberFormat("id-ID").format(booking.depositAmount)}</Badge>
                <Badge tone={booking.remainingAmount > 0 ? "warning" : "success"} dot>
                  {booking.remainingAmount > 0 ? "Ada sisa" : "Lunas"}
                </Badge>
              </div>
              {booking.notes ? (
                <p className="mt-3 rounded-lg bg-bg px-3 py-2 text-xs text-muted">{booking.notes}</p>
              ) : null}
            </div>
          </div>

          {pendingReschedule && isAdmin ? (
            <div className="rounded-2xl border border-warning/25 bg-warning-soft p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wide text-warning">
                    Permintaan reschedule
                  </p>
                  <p className="mt-1 text-sm font-semibold">
                    {pendingReschedule.requestedCourtId} ·{" "}
                    {formatDateLongID(pendingReschedule.requestedStartAt, timezone)} ·{" "}
                    {formatTimeRangeID(
                      new Date(pendingReschedule.requestedStartAt),
                      new Date(pendingReschedule.requestedEndAt),
                      timezone,
                    )}
                  </p>
                  {pendingReschedule.reason ? (
                    <p className="mt-1 text-xs text-ink/60">Alasan: {pendingReschedule.reason}</p>
                  ) : null}
                </div>
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" onClick={() => setRejectRequestId(pendingReschedule.id)}>
                    Tolak
                  </Button>
                  <Button size="sm" onClick={() => setApproveRequestId(pendingReschedule.id)}>
                    Setujui
                  </Button>
                </div>
              </div>
            </div>
          ) : null}

          <div className="rounded-2xl border border-border bg-surface p-5 shadow-card">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold">Pembayaran</h2>
              <Button size="sm" variant="outline" onClick={() => setPaymentOpen(true)}>
                <Wallet /> Catat pembayaran
              </Button>
            </div>
            {booking.payments.length === 0 ? (
              <p className="mt-3 text-sm text-muted">Belum ada pembayaran tercatat.</p>
            ) : (
              <div className="mt-3 divide-y divide-border">
                {booking.payments.map((payment) => (
                  <div key={payment.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-semibold">
                          {payment.provider === "midtrans" ? "Midtrans" : "Manual"}
                          {payment.method ? ` · ${label(payment.method)}` : ""}
                        </p>
                        <StatusBadge status={payment.status} kind="payment" />
                        {payment.isOrphan ? <Badge tone="danger">Orphan</Badge> : null}
                        {payment.isDuplicate ? <Badge tone="danger">Duplikat</Badge> : null}
                        {payment.needsReview ? <Badge tone="warning">Review</Badge> : null}
                      </div>
                      <p className="mt-0.5 text-[11px] text-muted">
                        {payment.paidAt
                          ? `Dibayar ${formatDateTimeID(new Date(payment.paidAt), timezone)}`
                          : payment.expiresAt
                            ? `Kedaluwarsa ${formatDateTimeID(new Date(payment.expiresAt), timezone)}`
                            : "Menunggu"}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Money amount={payment.amount} className="text-sm font-bold" />
                      {isAdmin && payment.status === "paid" ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-danger"
                          onClick={() => setRefundPaymentId(payment.id)}
                        >
                          Refund
                        </Button>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {booking.refunds.length > 0 ? (
              <div className="mt-4 rounded-xl bg-bg p-3">
                <p className="text-[10px] font-bold uppercase tracking-wide text-muted">Refund</p>
                <div className="mt-2 space-y-2">
                  {booking.refunds.map((refund) => (
                    <div key={refund.id} className="flex items-center justify-between gap-3 text-xs">
                      <div>
                        <span className="font-semibold">{new Intl.NumberFormat("id-ID").format(refund.amount)}</span>
                        <span className="text-muted"> · {refund.reason}</span>
                      </div>
                      <StatusBadge status={refund.status} kind="refund" />
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </div>

          <div className="rounded-2xl border border-border bg-surface p-5 shadow-card">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-bold">Notifikasi WhatsApp</h2>
              <BellRing className="size-4 text-muted" />
            </div>
            {booking.notifications.length === 0 ? (
              <p className="mt-3 text-sm text-muted">
                Belum ada job. Konfirmasi dibuat setelah pembayaran diterima.
              </p>
            ) : (
              <div className="mt-3 divide-y divide-border">
                {booking.notifications.map((job) => (
                  <div key={job.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                    <div>
                      <p className="text-xs font-semibold">{label(job.template)}</p>
                      <p className="text-[10px] text-muted">
                        {job.toPhone} · {job.attempts} percobaan
                        {job.lastError ? ` · ${job.lastError}` : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge status={job.status} kind="notification" />
                      {isAdmin && ["failed", "skipped"].includes(job.status) ? (
                        <Button size="sm" variant="ghost" onClick={() => setWaOpen(true)}>
                          Kirim ulang
                        </Button>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-border bg-surface p-5 shadow-card">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-bold">Audit log booking</h2>
              <FileClock className="size-4 text-muted" />
            </div>
            {booking.audit.length === 0 ? (
              <p className="mt-3 text-sm text-muted">Belum ada aksi tercatat.</p>
            ) : (
              <ol className="mt-4 space-y-3 border-l border-border pl-4">
                {booking.audit.map((entry) => (
                  <li key={entry.id} className="relative">
                    <span className="absolute -left-[21px] top-1 size-2.5 rounded-full border-2 border-surface bg-navy" />
                    <p className="text-xs font-semibold">{entry.action}</p>
                    <p className="text-[10px] text-muted">
                      {entry.actorName} · {formatDateTimeID(new Date(entry.createdAt), timezone)}
                    </p>
                    {entry.afterJson ? (
                      <details className="mt-1">
                        <summary className="cursor-pointer text-[10px] font-medium text-info">
                          Detail
                        </summary>
                        <pre className="mt-1 max-h-40 overflow-auto rounded bg-bg p-2 text-[9px] leading-relaxed text-muted">
                          {pretty(entry.afterJson)}
                        </pre>
                      </details>
                    ) : null}
                  </li>
                ))}
              </ol>
            )}
          </div>
        </div>

        <div className="space-y-4 xl:sticky xl:top-24">
          <div className="overflow-hidden rounded-2xl bg-navy text-white shadow-float">
            <div className="border-b border-white/10 px-5 py-4">
              <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-lime">
                Ringkasan uang
              </p>
              <p className="mt-1 font-display text-2xl font-bold">
                <Money amount={booking.totalPrice} />
              </p>
            </div>
            <dl className="space-y-2.5 px-5 py-4 text-sm">
              <div className="flex justify-between text-white/55">
                <dt>DP</dt>
                <dd><Money amount={booking.depositAmount} className="text-white" /></dd>
              </div>
              <div className="flex justify-between text-white/55">
                <dt>Dibayar</dt>
                <dd><Money amount={booking.paidAmount} className="text-lime" /></dd>
              </div>
              <div className="flex justify-between border-t border-white/10 pt-2.5">
                <dt className="text-white/55">Sisa</dt>
                <dd><Money amount={booking.remainingAmount} className="font-display text-lg font-bold text-white" /></dd>
              </div>
            </dl>
          </div>

          <div className="rounded-2xl border border-border bg-surface p-5 shadow-card">
            <h2 className="font-display text-base font-bold">Aksi</h2>
            <div className="mt-3 space-y-2">
              {booking.status === "pending_payment" ? (
                <>
                  <Button
                    className="w-full justify-start"
                    onClick={() => {
                      if (booking.paidAmount >= booking.depositAmount) {
                        setStatusAction("confirm");
                      } else {
                        setConfirmPaymentOpen(true);
                      }
                    }}
                  >
                    <CheckCircle2 /> Konfirmasi booking
                  </Button>
                  <Button
                    variant="danger"
                    className="w-full justify-start"
                    onClick={() => setCancelOpen(true)}
                  >
                    <Ban /> Batalkan booking
                  </Button>
                </>
              ) : null}
              {booking.status === "confirmed" ? (
                <>
                  <Button
                    className="w-full justify-start"
                    onClick={() => setStatusAction("complete")}
                  >
                    <CheckCircle2 /> Tandai selesai
                  </Button>
                  <Button
                    variant="outline"
                    className="w-full justify-start"
                    disabled={!noShowAllowed}
                    onClick={() => setStatusAction("no_show")}
                    title={
                      noShowAllowed
                        ? undefined
                        : "Bisa ditandai 15 menit setelah jam mulai"
                    }
                  >
                    <XCircle /> Tandai no-show
                  </Button>
                  <Button
                    variant="ghost"
                    className="w-full justify-start text-danger hover:bg-danger-soft"
                    onClick={() => setCancelOpen(true)}
                  >
                    <Ban /> Batalkan booking
                  </Button>
                </>
              ) : null}
              <Button
                variant="outline"
                className="w-full justify-start"
                onClick={() => setPaymentOpen(true)}
              >
                <ReceiptText /> Catat pembayaran
              </Button>
              {isAdmin ? (
                <Button
                  variant="ghost"
                  className="w-full justify-start"
                  onClick={() => setWaOpen(true)}
                >
                  <MessageCircle /> Kirim WhatsApp
                </Button>
              ) : null}
              {booking.status === "confirmed" ? (
                <Button asChild variant="ghost" className="w-full justify-start">
                  <Link to={`/admin/booking/${booking.id}`}>
                    <RefreshCw /> Muat ulang data
                  </Link>
                </Button>
              ) : null}
            </div>
            <p className="mt-3 border-t border-border pt-3 text-[10px] leading-relaxed text-muted">
              Status final tidak bisa diubah tanpa koreksi manual. Semua aksi tercatat dengan
              nama pelaku.
            </p>
          </div>

          <div className="rounded-xl border border-border bg-surface p-4 text-[11px] leading-relaxed text-muted">
            <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
              <CreditCard className="size-3.5" /> Catatan kasir
            </span>
            <p className="mt-1">
              Setelah pelanggan membayar sisa di venue, catat lewat tombol pembayaran agar laporan
              dan kas harian cocok.
            </p>
          </div>
        </div>
      </div>

      <PaymentDialog
        open={paymentOpen}
        onOpenChange={setPaymentOpen}
        defaultAmount={booking.remainingAmount || booking.totalPrice}
        onSave={(values) => paymentMutation.mutate(values)}
        loading={paymentMutation.isPending}
      />

      <CancelDialog
        open={cancelOpen}
        onOpenChange={setCancelOpen}
        paidAmount={booking.paidAmount}
        canRefund={isAdmin}
        onSave={(values) =>
          statusMutation.mutate({
            action: "cancel",
            reason: values.reason,
            refund: values.refund,
          })
        }
        loading={statusMutation.isPending}
      />

      <ConfirmPaymentDialog
        open={confirmPaymentOpen}
        onOpenChange={setConfirmPaymentOpen}
        deposit={booking.depositAmount}
        paid={booking.paidAmount}
        onSave={(overrideReason) =>
          statusMutation.mutate({ action: "confirm", overrideReason })
        }
        loading={statusMutation.isPending}
      />

      <SendWaDialog
        open={waOpen}
        onOpenChange={setWaOpen}
        onSave={(template) => waMutation.mutate(template)}
        loading={waMutation.isPending}
      />

      <RefundDialog
        open={Boolean(refundPaymentId)}
        onOpenChange={(open) => !open && setRefundPaymentId(null)}
        maxAmount={refundablePayment?.amount ?? 0}
        onSave={(amount, reason) =>
          refundMutation.mutate({ paymentId: refundPaymentId as string, amount, reason })
        }
        loading={refundMutation.isPending}
      />

      <SimpleConfirmDialog
        open={Boolean(approveRequestId)}
        onOpenChange={(open) => !open && setApproveRequestId(null)}
        title="Setujui reschedule?"
        description="Slot lama akan dilepas dan slot baru dikunci. Pastikan slot baru masih kosong."
        confirmLabel="Setujui"
        onConfirm={() => rescheduleApprove.mutate(approveRequestId as string)}
        loading={rescheduleApprove.isPending}
      />

      <RejectDialog
        open={Boolean(rejectRequestId)}
        onOpenChange={(open) => !open && setRejectRequestId(null)}
        onSave={(reason) =>
          rescheduleReject.mutate({ requestId: rejectRequestId as string, reason })
        }
        loading={rescheduleReject.isPending}
      />

      <SimpleConfirmDialog
        open={statusAction === "confirm"}
        onOpenChange={(open) => !open && setStatusAction(null)}
        title="Konfirmasi booking?"
        description="Booking akan dianggap sah dan konfirmasi WhatsApp masuk antrean (jika pelanggan setuju)."
        confirmLabel="Konfirmasi"
        onConfirm={() => statusMutation.mutate({ action: "confirm" })}
        loading={statusMutation.isPending}
      />

      <SimpleConfirmDialog
        open={statusAction === "complete"}
        onOpenChange={(open) => !open && setStatusAction(null)}
        title="Tandai booking selesai?"
        description="Status final. Slot tetap terpakai dan tidak bisa diubah kembali tanpa koreksi manual admin."
        confirmLabel="Tandai selesai"
        onConfirm={() => statusMutation.mutate({ action: "complete" })}
        loading={statusMutation.isPending}
      />

      <SimpleConfirmDialog
        open={statusAction === "no_show"}
        onOpenChange={(open) => !open && setStatusAction(null)}
        title="Tandai no-show?"
        description="Pelanggan dianggap tidak datang. DP hangus sesuai kebijakan dan slot tetap terpakai."
        confirmLabel="Tandai no-show"
        onConfirm={() => statusMutation.mutate({ action: "no_show" })}
        loading={statusMutation.isPending}
      />
    </div>
  );
}

function pretty(json: string): string {
  try {
    return JSON.stringify(JSON.parse(json), null, 2);
  } catch {
    return json;
  }
}

function PaymentDialog({
  open,
  onOpenChange,
  defaultAmount,
  onSave,
  loading,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultAmount: number;
  onSave: (values: Record<string, unknown>) => void;
  loading: boolean;
}) {
  const [type, setType] = useState<"settlement" | "deposit">("settlement");
  const [method, setMethod] = useState("cash");
  const [amount, setAmount] = useState(String(defaultAmount));
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [overpaid, setOverpaid] = useState(false);
  const [overpaidReason, setOverpaidReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setAmount(String(defaultAmount));
    setReference("");
    setNote("");
    setOverpaid(false);
    setOverpaidReason("");
    setError(null);
  }, [open, defaultAmount]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Catat pembayaran</DialogTitle>
          <DialogDescription>
            Pembayaran manual langsung menambah total dibayar dan mengonfirmasi booking yang
            masih menunggu DP.
          </DialogDescription>
        </DialogHeader>
        {error ? <ErrorBanner>{error}</ErrorBanner> : null}
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Field label="Jenis">
            <Select value={type} onChange={(event) => setType(event.target.value as "settlement" | "deposit")}>
              <option value="settlement">Pelunasan</option>
              <option value="deposit">DP</option>
            </Select>
          </Field>
          <Field label="Metode">
            <Select value={method} onChange={(event) => setMethod(event.target.value)}>
              <option value="cash">Tunai</option>
              <option value="transfer">Transfer</option>
              <option value="qris_static">QRIS statis</option>
              <option value="other">Lainnya</option>
            </Select>
          </Field>
          <Field label="Nominal" className="sm:col-span-2">
            <Input
              type="number"
              min={1}
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
          </Field>
          <Field label="Referensi (opsional)">
            <Input
              value={reference}
              onChange={(event) => setReference(event.target.value)}
              placeholder="No. transfer / ID QRIS"
            />
          </Field>
          <Field label="Catatan (opsional)">
            <Input value={note} onChange={(event) => setNote(event.target.value)} />
          </Field>
        </div>
        <label className="mt-3 flex items-center gap-2 text-xs text-muted">
          <Checkbox checked={overpaid} onChange={(event) => setOverpaid(event.target.checked)} />
          Nominal melebihi sisa tagihan (kelebihan bayar)
        </label>
        {overpaid ? (
          <Field label="Alasan kelebihan bayar" className="mt-2">
            <Input
              value={overpaidReason}
              onChange={(event) => setOverpaidReason(event.target.value)}
            />
          </Field>
        ) : null}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Batal
          </Button>
          <Button
            loading={loading}
            onClick={() => {
              setError(null);
              const value = Number(amount);
              if (!Number.isFinite(value) || value <= 0) {
                setError("Nominal harus lebih dari 0.");
                return;
              }
              if (overpaid && !overpaidReason.trim()) {
                setError("Isi alasan kelebihan bayar.");
                return;
              }
              onSave({
                type,
                method,
                amount: value,
                reference: reference || undefined,
                note: note || undefined,
                overpaid,
                overpaidReason: overpaid ? overpaidReason : undefined,
              });
            }}
          >
            Simpan pembayaran
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CancelDialog({
  open,
  onOpenChange,
  paidAmount,
  canRefund,
  onSave,
  loading,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  paidAmount: number;
  canRefund: boolean;
  onSave: (values: { reason: string; refund: boolean }) => void;
  loading: boolean;
}) {
  const [reason, setReason] = useState("");
  const [refund, setRefund] = useState(canRefund && paidAmount > 0);

  useEffect(() => {
    if (!open) return;
    setReason("");
    setRefund(canRefund && paidAmount > 0);
  }, [open, canRefund, paidAmount]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Batalkan booking?</DialogTitle>
          <DialogDescription>
            Slot akan langsung dilepas. Tindakan ini tidak bisa dibatalkan. Refund hanya
            mencatat permintaan; transfer tetap dilakukan manual.
          </DialogDescription>
        </DialogHeader>
        <Field label="Alasan pembatalan">
          <Textarea
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Contoh: lapangan banjir"
          />
        </Field>
        {canRefund && paidAmount > 0 ? (
          <label className="mt-3 flex items-start gap-2.5 text-xs text-muted">
            <Checkbox checked={refund} onChange={(event) => setRefund(event.target.checked)} />
            Buat permintaan refund penuh untuk DP yang sudah dibayar (
            {new Intl.NumberFormat("id-ID").format(paidAmount)}).
          </label>
        ) : null}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Kembali
          </Button>
          <Button
            variant="danger"
            disabled={reason.trim().length < 3}
            loading={loading}
            onClick={() => onSave({ reason, refund })}
          >
            Batalkan booking
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ConfirmPaymentDialog({
  open,
  onOpenChange,
  deposit,
  paid,
  onSave,
  loading,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  deposit: number;
  paid: number;
  onSave: (reason: string) => void;
  loading: boolean;
}) {
  const [reason, setReason] = useState("");
  useEffect(() => {
    if (open) setReason("");
  }, [open]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Konfirmasi tanpa DP?</DialogTitle>
          <DialogDescription>
            DP {new Intl.NumberFormat("id-ID").format(deposit)} belum diterima (dibayar{" "}
            {new Intl.NumberFormat("id-ID").format(paid)}). Konfirmasi tanpa DP hanya untuk kasus
            khusus dan akan tercatat di audit log.
          </DialogDescription>
        </DialogHeader>
        <Field label="Alasan override (minimal 10 karakter)">
          <Textarea
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Contoh: pelanggan langganan, pembayaran dijamin pemilik"
          />
        </Field>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Batal
          </Button>
          <Button
            disabled={reason.trim().length < 10}
            loading={loading}
            onClick={() => onSave(reason)}
          >
            Konfirmasi dengan override
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function SendWaDialog({
  open,
  onOpenChange,
  onSave,
  loading,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (template: string) => void;
  loading: boolean;
}) {
  const [template, setTemplate] = useState("booking_confirmed");
  useEffect(() => {
    if (open) setTemplate("booking_confirmed");
  }, [open]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Kirim WhatsApp</DialogTitle>
          <DialogDescription>
            Pesan masuk antrean worker. Pengiriman tetap menghormati persetujuan dan opt-out
            pelanggan.
          </DialogDescription>
        </DialogHeader>
        <Field label="Template">
          <Select value={template} onChange={(event) => setTemplate(event.target.value)}>
            {NOTIFICATION_TEMPLATES.map((item) => (
              <option key={item} value={item}>
                {label(item)}
              </option>
            ))}
          </Select>
        </Field>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Batal
          </Button>
          <Button loading={loading} onClick={() => onSave(template)}>
            <Send /> Masukkan antrean
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RefundDialog({
  open,
  onOpenChange,
  maxAmount,
  onSave,
  loading,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  maxAmount: number;
  onSave: (amount: number, reason: string) => void;
  loading: boolean;
}) {
  const [amount, setAmount] = useState(String(maxAmount));
  const [reason, setReason] = useState("");
  useEffect(() => {
    if (!open) return;
    setAmount(String(maxAmount));
    setReason("");
  }, [open, maxAmount]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Buat permintaan refund</DialogTitle>
          <DialogDescription>
            Maksimal refund untuk pembayaran ini adalah{" "}
            {new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(maxAmount)}.
            Refund dicatat terpisah dan diproses manual.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <Field label="Nominal refund">
            <Input type="number" min={1} max={maxAmount} value={amount} onChange={(event) => setAmount(event.target.value)} />
          </Field>
          <Field label="Alasan">
            <Textarea value={reason} onChange={(event) => setReason(event.target.value)} />
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Batal
          </Button>
          <Button
            loading={loading}
            disabled={reason.trim().length < 3}
            onClick={() => {
              const numeric = Number(amount);
              if (!Number.isFinite(numeric) || numeric <= 0 || numeric > maxAmount) {
                toast.error(`Nominal refund harus antara Rp1 dan ${maxAmount.toLocaleString("id-ID")}.`);
                return;
              }
              onSave(numeric, reason);
            }}
          >
            Buat refund
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function SimpleConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  onConfirm,
  loading,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmLabel: string;
  onConfirm: () => void;
  loading?: boolean;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Batal
          </Button>
          <Button loading={loading} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RejectDialog({
  open,
  onOpenChange,
  onSave,
  loading,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (reason: string) => void;
  loading: boolean;
}) {
  const [reason, setReason] = useState("");
  useEffect(() => {
    if (open) setReason("");
  }, [open]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Tolak reschedule</DialogTitle>
          <DialogDescription>Berikan alasan agar pelanggan memahami keputusan.</DialogDescription>
        </DialogHeader>
        <Field label="Alasan">
          <Textarea value={reason} onChange={(event) => setReason(event.target.value)} />
        </Field>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Batal
          </Button>
          <Button
            variant="danger"
            disabled={reason.trim().length < 3}
            loading={loading}
            onClick={() => onSave(reason)}
          >
            Tolak permintaan
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
