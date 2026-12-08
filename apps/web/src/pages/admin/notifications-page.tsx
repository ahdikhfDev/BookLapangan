import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  formatDateTimeID,
  label,
  NOTIFICATION_STATUSES,
  NOTIFICATION_TEMPLATES,
  type AdminNotification,
  type ApiEnvelope,
  type ApiListEnvelope,
  type NotificationStatusInfo,
} from "@arenaku/shared";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  MessageSquareText,
  RefreshCw,
  Send,
  Smartphone,
} from "lucide-react";
import { api, ApiError } from "../../lib/api";
import { queryClient, queryKeys } from "../../lib/query-client";
import { useVenue } from "../../lib/public-data";
import { PageHeader, EmptyState, ErrorBanner, ErrorState, Skeleton } from "../../components/ui/feedback";
import { Button } from "../../components/ui/button";
import { Badge } from "../../components/ui/badge";
import { StatusBadge } from "../../components/ui/status-badge";
import { Select } from "../../components/ui/input";
import { cn } from "../../lib/utils";

export function NotificationsPage() {
  const { data: venue } = useVenue();
  const timezone = venue?.timezone ?? "Asia/Jakarta";
  const [searchParams] = useSearchParams();
  const [status, setStatus] = useState(searchParams.get("status") ?? "");
  const [template, setTemplate] = useState("");
  const [page, setPage] = useState(1);
  const [error, setError] = useState<string | null>(null);

  const statusQuery = useQuery({
    queryKey: queryKeys.waStatus,
    queryFn: async () => (await api<ApiEnvelope<NotificationStatusInfo>>("/api/admin/notifications/status")).data,
    refetchInterval: 60_000,
  });

  const jobsQuery = useQuery({
    queryKey: queryKeys.notifications({ status, template, page }),
    queryFn: async () => {
      const result = await api<ApiListEnvelope<AdminNotification>>("/api/admin/notifications", {
        params: { page, limit: 20, status: status || undefined, template: template || undefined },
      });
      return result;
    },
  });

  const retryMutation = useMutation({
    mutationFn: (id: string) => api(`/api/admin/notifications/${id}/retry`, { method: "POST" }),
    onSuccess: async () => {
      toast.success("Job baru masuk antrean.");
      await queryClient.invalidateQueries({ queryKey: ["notifications"] });
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : "Gagal mengirim ulang."),
  });

  const rows = jobsQuery.data?.data ?? [];
  const wa = statusQuery.data;

  return (
    <div>
      <PageHeader
        eyebrow="Operasional"
        title="Notifikasi WhatsApp"
        description="Log job, status pengiriman, dan kirim ulang. Kegagalan WA tidak membatalkan booking."
        actions={
          <Button variant="outline" onClick={() => void jobsQuery.refetch()}>
            <RefreshCw /> Muat ulang
          </Button>
        }
      />

      <div
        className={cn(
          "mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4",
          wa?.status === "WORKING"
            ? "border-success/20 bg-success-soft"
            : "border-warning/25 bg-warning-soft",
        )}
      >
        <div className="flex items-center gap-3">
          <span
            className={cn(
              "grid size-10 place-items-center rounded-xl",
              wa?.status === "WORKING" ? "bg-success text-white" : "bg-warning text-white",
            )}
          >
            {wa?.status === "WORKING" ? <CheckCircle2 /> : <AlertTriangle />}
          </span>
          <div>
            <p className="text-sm font-semibold">
              {wa ? `Sesi WAHA: ${wa.status}` : "Memeriksa sesi WhatsApp…"}
            </p>
            <p className="text-[11px] text-ink/60">
              {wa?.mode === "mock"
                ? "Mode demo: pesan hanya dicatat di log server, tidak dikirim ke nomor asli."
                : `Provider ${wa?.provider ?? "WAHA"} · sesi ${wa?.session ?? "-"}`}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {wa?.mode === "mock" ? <Badge tone="info">Demo</Badge> : null}
          {wa?.qrAvailable ? <Badge tone="warning">Scan QR diperlukan</Badge> : null}
          <Badge tone={wa?.status === "WORKING" ? "success" : "warning"} dot>
            {wa?.status ?? "UNKNOWN"}
          </Badge>
        </div>
      </div>

      {error ? (
        <div className="mb-4">
          <ErrorBanner>{error}</ErrorBanner>
        </div>
      ) : null}

      <div className="flex flex-wrap gap-2 rounded-2xl border border-border bg-surface p-4 shadow-card">
        <Select value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }} className="h-10 w-40">
          <option value="">Semua status</option>
          {NOTIFICATION_STATUSES.map((item) => (
            <option key={item} value={item}>{label(item)}</option>
          ))}
        </Select>
        <Select value={template} onChange={(event) => { setTemplate(event.target.value); setPage(1); }} className="h-10 w-52">
          <option value="">Semua template</option>
          {NOTIFICATION_TEMPLATES.map((item) => (
            <option key={item} value={item}>{label(item)}</option>
          ))}
        </Select>
        <div className="ml-auto flex items-center gap-2 text-[11px] text-muted">
          <Smartphone className="size-3.5" />
          {wa?.mode === "live" ? "WAHA live" : "Log demo"}
        </div>
      </div>

      {jobsQuery.isLoading ? (
        <Skeleton className="mt-4 h-72 rounded-2xl" />
      ) : jobsQuery.isError ? (
        <ErrorState className="mt-4" onRetry={() => void jobsQuery.refetch()} />
      ) : rows.length === 0 ? (
        <EmptyState
          className="mt-4"
          icon={<MessageSquareText />}
          title="Belum ada job notifikasi"
          description="Konfirmasi dan pengingat muncul setelah booking dikonfirmasi."
        />
      ) : (
        <div className="mt-4 overflow-hidden rounded-2xl border border-border bg-surface shadow-card">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead>
                <tr className="border-b border-border bg-bg text-[10px] font-bold uppercase tracking-wide text-muted">
                  <th className="px-4 py-3">Waktu</th>
                  <th className="px-4 py-3">Booking</th>
                  <th className="px-4 py-3">Template</th>
                  <th className="px-4 py-3">Nomor</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Percobaan</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map((job) => (
                  <tr key={job.id} className="transition hover:bg-bg/40">
                    <td className="px-4 py-3 text-xs">
                      {formatDateTimeID(new Date(job.createdAt), timezone)}
                    </td>
                    <td className="px-4 py-3">
                      <Link to={`/admin/booking/${job.bookingId}`} className="font-display text-xs font-bold text-info hover:underline">
                        {job.bookingCode}
                      </Link>
                      <p className="text-[10px] text-muted">{job.customerName}</p>
                    </td>
                    <td className="px-4 py-3 text-xs">{label(job.template)}</td>
                    <td className="px-4 py-3 text-xs tabular">{job.toPhone}</td>
                    <td className="px-4 py-3">
                      <StatusBadge status={job.status} kind="notification" />
                      {job.lastError ? (
                        <p className="mt-1 max-w-40 truncate text-[9px] text-danger" title={job.lastError}>
                          {job.lastError}
                        </p>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 text-xs">{job.attempts}/3</td>
                    <td className="px-4 py-3 text-right">
                      {["failed", "skipped", "sent"].includes(job.status) ? (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8"
                          loading={retryMutation.isPending && retryMutation.variables === job.id}
                          onClick={() => retryMutation.mutate(job.id)}
                        >
                          <Send /> Kirim ulang
                        </Button>
                      ) : (
                        <span className="text-[10px] text-muted">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {jobsQuery.data && jobsQuery.data.meta.totalPages > 1 ? (
        <div className="mt-4 flex items-center justify-between text-xs text-muted">
          <p>Halaman {page} dari {jobsQuery.data.meta.totalPages} · {jobsQuery.data.meta.total} job</p>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
              <ChevronLeft /> Sebelumnya
            </Button>
            <Button variant="outline" size="sm" disabled={page >= jobsQuery.data.meta.totalPages} onClick={() => setPage(page + 1)}>
              Berikutnya <ChevronRight />
            </Button>
          </div>
        </div>
      ) : null}

      <p className="mt-4 text-[11px] leading-relaxed text-muted">
        Retry membuat job baru dengan riwayat lama tetap tersimpan. Opt-out pelanggan selalu
        dihormati. Job yang gagal 3× berhenti otomatis.
      </p>
    </div>
  );
}
