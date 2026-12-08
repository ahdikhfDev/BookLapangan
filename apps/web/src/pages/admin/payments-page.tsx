import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  formatDateTimeID,
  label,
  PAYMENT_STATUSES,
  type AdminPayment,
  type AdminRefund,
  type ApiEnvelope,
  type ApiListEnvelope,
  type RefundStatus,
} from "@arenaku/shared";
import {
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Eye,
  RotateCcw,
  Search,
  ShieldAlert,
  Wallet,
} from "lucide-react";
import { api, ApiError } from "../../lib/api";
import { queryClient, queryKeys } from "../../lib/query-client";
import { useVenue } from "../../lib/public-data";
import { PageHeader, EmptyState, ErrorBanner, ErrorState, Skeleton } from "../../components/ui/feedback";
import { Button } from "../../components/ui/button";
import { Badge } from "../../components/ui/badge";
import { StatusBadge } from "../../components/ui/status-badge";
import { Money } from "../../components/ui/money";
import { Field, Input, Select, Textarea } from "../../components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../../components/ui/tabs-switch";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../../components/ui/dialog";

interface PaymentDetail extends AdminPayment {
  amountFormatted: string;
  rawPayload: string | null;
  booking: { id: string; code: string; courtName: string; customerName: string; startAt: string };
  events: Array<{
    id: string;
    eventType: string;
    providerEventId: string;
    processedAt: string | null;
    createdAt: string;
  }>;
}

export function PaymentsPage() {
  const { data: venue } = useVenue();
  const timezone = venue?.timezone ?? "Asia/Jakarta";
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = searchParams.get("tab") === "refunds" ? "refunds" : "payments";
  const [paymentPage, setPaymentPage] = useState(1);
  const [refundPage, setRefundPage] = useState(1);
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [reviewOnly, setReviewOnly] = useState(searchParams.get("filter") === "review");
  const [selectedPayment, setSelectedPayment] = useState<AdminPayment | null>(null);
  const [refundStatus, setRefundStatus] = useState<RefundStatus | "">("");
  const [refundAction, setRefundAction] = useState<{ refund: AdminRefund; action: "approve" | "reject" | "process" } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const paymentsQuery = useQuery({
    queryKey: queryKeys.payments({ paymentPage, status, search, reviewOnly }),
    queryFn: async () => {
      const result = await api<ApiListEnvelope<AdminPayment>>("/api/admin/payments", {
        params: {
          page: paymentPage,
          limit: 20,
          status: status || undefined,
          q: search || undefined,
          filter: reviewOnly ? "review" : undefined,
        },
      });
      return result;
    },
    enabled: tab === "payments",
  });

  const refundsQuery = useQuery({
    queryKey: queryKeys.refunds({ refundPage, refundStatus }),
    queryFn: async () => {
      const result = await api<ApiListEnvelope<AdminRefund>>("/api/admin/refunds", {
        params: { page: refundPage, limit: 20, status: refundStatus || undefined },
      });
      return result;
    },
    enabled: tab === "refunds",
  });

  const refundMutation = useMutation({
    mutationFn: async (input: { id: string; action: "approve" | "reject" | "process"; note?: string; providerRefundId?: string }) =>
      api(`/api/admin/refunds/${input.id}`, {
        method: "PATCH",
        body: {
          action: input.action,
          note: input.note,
          providerRefundId: input.providerRefundId,
        },
      }),
    onSuccess: async () => {
      toast.success("Refund diperbarui.");
      setRefundAction(null);
      setError(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["refunds"] }),
        queryClient.invalidateQueries({ queryKey: ["payments"] }),
        queryClient.invalidateQueries({ queryKey: ["bookings"] }),
        queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
      ]);
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : "Gagal memproses refund."),
  });

  const paymentRows = paymentsQuery.data?.data ?? [];
  const refundRows = refundsQuery.data?.data ?? [];

  return (
    <div>
      <PageHeader
        eyebrow="Keuangan"
        title="Pembayaran & refund"
        description="Semua uang masuk terhubung ke booking. Perlu ditinjau berarti ada anomali yang harus dicek."
      />

      {error ? (
        <div className="mb-4">
          <ErrorBanner>{error}</ErrorBanner>
        </div>
      ) : null}

      <Tabs
        value={tab}
        onValueChange={(value) => {
          const next = new URLSearchParams(searchParams);
          if (value === "payments") next.delete("tab");
          else next.set("tab", value);
          setSearchParams(next, { replace: true });
        }}
      >
        <TabsList>
          <TabsTrigger value="payments">
            <CreditCard className="mr-1.5 size-3.5" /> Pembayaran
          </TabsTrigger>
          <TabsTrigger value="refunds">
            <RotateCcw className="mr-1.5 size-3.5" /> Refund
          </TabsTrigger>
        </TabsList>

        <TabsContent value="payments">
          <form
            className="flex flex-wrap items-end gap-2 rounded-2xl border border-border bg-surface p-4 shadow-card"
            onSubmit={(event) => {
              event.preventDefault();
              setPaymentPage(1);
              void paymentsQuery.refetch();
            }}
          >
            <div className="w-44">
              <label className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-muted">Status</label>
              <Select value={status} onChange={(event) => { setStatus(event.target.value); setPaymentPage(1); }}>
                <option value="">Semua status</option>
                {PAYMENT_STATUSES.map((item) => (
                  <option key={item} value={item}>{label(item)}</option>
                ))}
              </Select>
            </div>
            <div className="min-w-56 flex-1">
              <label className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-muted">Cari</label>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted" />
                <Input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Kode booking / order ID / nama"
                  className="pl-9"
                />
              </div>
            </div>
            <Button type="submit" size="sm" className="h-11">Terapkan</Button>
            <Button
              type="button"
              variant={reviewOnly ? "navy" : "outline"}
              size="sm"
              className="h-11"
              onClick={() => { setReviewOnly((value) => !value); setPaymentPage(1); }}
            >
              <ShieldAlert /> Perlu ditinjau
            </Button>
          </form>

          {paymentsQuery.isLoading ? (
            <Skeleton className="mt-4 h-72 rounded-2xl" />
          ) : paymentsQuery.isError ? (
            <ErrorState className="mt-4" onRetry={() => void paymentsQuery.refetch()} />
          ) : paymentRows.length === 0 ? (
            <EmptyState
              className="mt-4"
              icon={<Wallet />}
              title="Belum ada pembayaran"
              description="Pembayaran online dan manual akan muncul di sini."
            />
          ) : (
            <div className="mt-4 overflow-hidden rounded-2xl border border-border bg-surface shadow-card">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[900px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-border bg-bg text-[10px] font-bold uppercase tracking-wide text-muted">
                      <th className="px-4 py-3">Waktu</th>
                      <th className="px-4 py-3">Booking</th>
                      <th className="px-4 py-3">Metode</th>
                      <th className="px-4 py-3">Nominal</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Flag</th>
                      <th className="px-4 py-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {paymentRows.map((payment) => (
                      <tr key={payment.id} className="transition hover:bg-bg/40">
                        <td className="px-4 py-3 text-xs">
                          {formatDateTimeID(new Date(payment.paidAt ?? payment.createdAt), timezone)}
                        </td>
                        <td className="px-4 py-3">
                          <Link
                            to={`/admin/booking/${payment.bookingId}`}
                            className="font-display text-xs font-bold text-info hover:underline"
                          >
                            {payment.bookingCode}
                          </Link>
                          <p className="text-[10px] text-muted">{payment.customerName}</p>
                        </td>
                        <td className="px-4 py-3 text-xs">
                          {payment.provider === "midtrans" ? "Midtrans" : "Manual"}
                          {payment.method ? <span className="block text-[10px] text-muted">{label(payment.method)}</span> : null}
                        </td>
                        <td className="px-4 py-3">
                          <Money amount={payment.amount} className="text-xs font-semibold" />
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge status={payment.status} kind="payment" />
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap gap-1">
                            {payment.isOrphan ? <Badge tone="danger">Orphan</Badge> : null}
                            {payment.isDuplicate ? <Badge tone="danger">Duplikat</Badge> : null}
                            {payment.needsReview ? <Badge tone="warning">Review</Badge> : null}
                            {!payment.isOrphan && !payment.isDuplicate && !payment.needsReview ? (
                              <span className="text-[10px] text-muted">Normal</span>
                            ) : null}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Button size="sm" variant="outline" className="h-8" onClick={() => setSelectedPayment(payment)}>
                            <Eye /> Detail
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {paymentsQuery.data && paymentsQuery.data.meta.totalPages > 1 ? (
            <Pagination
              page={paymentPage}
              totalPages={paymentsQuery.data.meta.totalPages}
              total={paymentsQuery.data.meta.total}
              onChange={setPaymentPage}
            />
          ) : null}
        </TabsContent>

        <TabsContent value="refunds">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface p-4 shadow-card">
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wide text-muted">Status</span>
              <Select
                value={refundStatus}
                onChange={(event) => {
                  setRefundStatus(event.target.value as RefundStatus | "");
                  setRefundPage(1);
                }}
                className="h-9 w-44"
              >
                <option value="">Semua</option>
                <option value="requested">Diminta</option>
                <option value="approved">Disetujui</option>
                <option value="processed">Diproses</option>
                <option value="rejected">Ditolak</option>              </Select>
            </div>
            <p className="text-[11px] text-muted">
              Refund penuh diproses manual lewat transfer. Sistem mencatat nominal, status, dan
              referensi transfer.
            </p>
          </div>

          {refundsQuery.isLoading ? (
            <Skeleton className="mt-4 h-64 rounded-2xl" />
          ) : refundsQuery.isError ? (
            <ErrorState className="mt-4" onRetry={() => void refundsQuery.refetch()} />
          ) : refundRows.length === 0 ? (
            <EmptyState
              className="mt-4"
              icon={<RotateCcw />}
              title="Tidak ada permintaan refund"
              description="Refund otomatis diajukan saat pelanggan membatalkan sesuai kebijakan atau ada pembayaran ganda."
            />
          ) : (
            <div className="mt-4 space-y-3">
              {refundRows.map((refund) => (
                <div key={refund.id} className="rounded-2xl border border-border bg-surface p-4 shadow-card">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Money amount={refund.amount} className="font-display text-lg font-bold" />
                        <StatusBadge status={refund.status} kind="refund" />
                      </div>
                      <p className="mt-1 text-xs text-muted">{refund.reason}</p>
                      <p className="mt-1 text-[11px] text-muted">
                        Booking{" "}
                        <Link to={`/admin/booking/${refund.bookingId}`} className="font-semibold text-info hover:underline">
                          {refund.bookingCode}
                        </Link>{" "}
                        · {refund.customerName} · payment {refund.paymentMethod ?? "—"} · diminta{" "}
                        {formatDateTimeID(new Date(refund.createdAt), timezone)}
                      </p>
                      {refund.approvedBy ? (
                        <p className="text-[10px] text-muted">Disetujui oleh {refund.approvedBy}</p>
                      ) : null}
                      {refund.notes ? (
                        <p className="mt-1 rounded bg-bg px-2 py-1 text-[10px] text-muted">{refund.notes}</p>
                      ) : null}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {refund.status === "requested" ? (
                        <>
                          <Button size="sm" variant="outline" onClick={() => setRefundAction({ refund, action: "reject" })}>
                            Tolak
                          </Button>
                          <Button size="sm" onClick={() => setRefundAction({ refund, action: "approve" })}>
                            Setujui
                          </Button>
                        </>
                      ) : null}
                      {refund.status === "approved" ? (
                        <Button size="sm" onClick={() => setRefundAction({ refund, action: "process" })}>
                          Tandai diproses
                        </Button>
                      ) : null}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {refundsQuery.data && refundsQuery.data.meta.totalPages > 1 ? (
            <Pagination
              page={refundPage}
              totalPages={refundsQuery.data.meta.totalPages}
              total={refundsQuery.data.meta.total}
              onChange={setRefundPage}
            />
          ) : null}
        </TabsContent>
      </Tabs>

      {selectedPayment ? (
        <PaymentDetailDialog
          payment={selectedPayment}
          onClose={() => setSelectedPayment(null)}
          timezone={timezone}
        />
      ) : null}

      {refundAction ? (
        <RefundActionDialog
          refund={refundAction.refund}
          action={refundAction.action}
          open
          onOpenChange={(open) => !open && setRefundAction(null)}
          onSave={(values) =>
            refundMutation.mutate({
              id: refundAction.refund.id,
              action: refundAction.action,
              ...values,
            })
          }
          loading={refundMutation.isPending}
        />
      ) : null}
    </div>
  );
}

function PaymentDetailDialog({
  payment,
  onClose,
  timezone,
}: {
  payment: AdminPayment;
  onClose: () => void;
  timezone: string;
}) {
  const detailQuery = useQuery({
    queryKey: ["payment-detail", payment.id],
    queryFn: async () => (await api<ApiEnvelope<PaymentDetail>>(`/api/admin/payments/${payment.id}`)).data,
  });
  const detail = detailQuery.data;
  const reconcile = useMutation({
    mutationFn: () => api(`/api/admin/payments/${payment.id}/reconcile`, { method: "POST" }),
    onSuccess: async () => {
      toast.success("Rekonsiliasi selesai.");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["payment-detail", payment.id] }),
        queryClient.invalidateQueries({ queryKey: ["payments"] }),
        queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
      ]);
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : "Rekonsiliasi gagal."),
  });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Detail pembayaran</DialogTitle>
          <DialogDescription>
            {payment.provider === "midtrans" ? "Midtrans" : "Manual"} · {payment.bookingCode} ·{" "}
            {formatDateTimeID(new Date(payment.createdAt), timezone)}
          </DialogDescription>
        </DialogHeader>
        {detailQuery.isLoading ? (
          <Skeleton className="h-40" />
        ) : detailQuery.isError || !detail ? (
          <ErrorBanner>Gagal memuat detail pembayaran.</ErrorBanner>
        ) : (
          <div className="space-y-4 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={detail.status} kind="payment" />
              <Money amount={detail.amount} className="font-display text-xl font-bold" />
              {detail.isOrphan ? <Badge tone="danger">Orphan</Badge> : null}
              {detail.isDuplicate ? <Badge tone="danger">Duplikat</Badge> : null}
              {detail.needsReview ? <Badge tone="warning">Perlu review</Badge> : null}
            </div>
            <dl className="grid gap-2 rounded-xl bg-bg p-3 text-xs sm:grid-cols-2">
              <Detail label="Order ID" value={detail.providerOrderId ?? "—"} />
              <Detail label="Transaction ID" value={detail.providerTransactionId ?? "—"} />
              <Detail label="Metode" value={detail.method ? label(detail.method) : "—"} />
              <Detail label="Dibayar" value={detail.paidAt ? formatDateTimeID(new Date(detail.paidAt), timezone) : "—"} />
              <Detail label="Booking" value={detail.booking.code} />
              <Detail label="Pelanggan" value={detail.booking.customerName} />
            </dl>

            <div>
              <p className="text-[10px] font-bold uppercase tracking-wide text-muted">Event webhook</p>
              {detail.events.length === 0 ? (
                <p className="mt-1 text-xs text-muted">Belum ada event.</p>
              ) : (
                <div className="mt-1 divide-y divide-border rounded-lg border border-border">
                  {detail.events.map((event) => (
                    <div key={event.id} className="flex items-center justify-between gap-2 px-3 py-2 text-[10px]">
                      <span className="font-mono">{event.eventType}</span>
                      <span className="text-muted">
                        {event.processedAt ? formatDateTimeID(new Date(event.processedAt), timezone) : "belum"}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {detail.rawPayload ? (
              <details>
                <summary className="cursor-pointer text-xs font-semibold text-info">Payload mentah (admin)</summary>
                <pre className="mt-2 max-h-56 overflow-auto rounded-lg bg-ink p-3 text-[10px] leading-relaxed text-lime/90">
                  {prettyJson(detail.rawPayload)}
                </pre>
              </details>
            ) : null}
          </div>
        )}
        <DialogFooter>
          {detail?.provider === "midtrans" && detail.status === "pending" ? (
            <Button variant="outline" loading={reconcile.isPending} onClick={() => reconcile.mutate()}>
              <RotateCcw /> Rekonsiliasi
            </Button>
          ) : null}
          <Button variant="outline" onClick={onClose}>Tutup</Button>
          <Button asChild>
            <Link to={`/admin/booking/${payment.bookingId}`}>Buka booking</Link>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Detail({ label: name, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-[9px] font-bold uppercase tracking-wide text-muted">{name}</dt>
      <dd className="mt-0.5 break-all font-medium">{value}</dd>
    </div>
  );
}

function RefundActionDialog({
  refund,
  action,
  open,
  onOpenChange,
  onSave,
  loading,
}: {
  refund: AdminRefund;
  action: "approve" | "reject" | "process";
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (values: { note?: string; providerRefundId?: string }) => void;
  loading: boolean;
}) {
  const [note, setNote] = useState("");
  const [reference, setReference] = useState("");
  const title =
    action === "approve" ? "Setujui refund?" : action === "reject" ? "Tolak refund?" : "Tandai refund diproses?";
  const description =
    action === "approve"
      ? "Setelah disetujui, admin dapat memproses transfer manual dan menandainya selesai."
      : action === "reject"
        ? "Refund akan ditolak dan tidak dihitung sebagai kewajiban."
        : "Pastikan transfer manual sudah dilakukan sebelum menandai processed.";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {description} Nominal:{" "}
            {new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(refund.amount)}.
          </DialogDescription>
        </DialogHeader>
        {action === "process" ? (
          <Field label="Nomor referensi transfer">
            <Input value={reference} onChange={(event) => setReference(event.target.value)} placeholder="TRF-20261208-001" />
          </Field>
        ) : null}
        <Field label={action === "reject" ? "Alasan penolakan" : "Catatan (opsional)"} className="mt-3">
          <Textarea value={note} onChange={(event) => setNote(event.target.value)} />
        </Field>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Batal</Button>
          <Button
            variant={action === "reject" ? "danger" : "primary"}
            loading={loading}
            disabled={action === "reject" && note.trim().length < 3}
            onClick={() =>
              onSave({
                note: note || undefined,
                ...(action === "process" ? { providerRefundId: reference } : {}),
              })
            }
          >
            {action === "approve" ? "Setujui" : action === "reject" ? "Tolak" : "Tandai diproses"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Pagination({
  page,
  totalPages,
  total,
  onChange,
}: {
  page: number;
  totalPages: number;
  total: number;
  onChange: (page: number) => void;
}) {
  return (
    <div className="mt-4 flex items-center justify-between text-xs text-muted">
      <p>
        Halaman {page} dari {totalPages} · {total} data
      </p>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => onChange(page - 1)}>
          <ChevronLeft /> Sebelumnya
        </Button>
        <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => onChange(page + 1)}>
          Berikutnya <ChevronRight />
        </Button>
      </div>
    </div>
  );
}

function prettyJson(value: string): string {
  try {
    return JSON.stringify(JSON.parse(value), null, 2);
  } catch {
    return value;
  }
}
