import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { formatDateTimeID, type ApiListEnvelope, type AuditEntry } from "@arenaku/shared";
import { ChevronLeft, ChevronRight, History, Search } from "lucide-react";
import { api } from "../../lib/api";
import { useVenue } from "../../lib/public-data";
import { PageHeader, EmptyState, ErrorState, Skeleton } from "../../components/ui/feedback";
import { Button } from "../../components/ui/button";
import { Input, Select } from "../../components/ui/input";
import { Badge } from "../../components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../../components/ui/dialog";

export function AuditPage() {
  const { data: venue } = useVenue();
  const timezone = venue?.timezone ?? "Asia/Jakarta";
  const [entityType, setEntityType] = useState("");
  const [action, setAction] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<AuditEntry | null>(null);

  const params = { entityType, action, from, to, page, limit: 30 };
  const auditQuery = useQuery({
    queryKey: ["audit", params],
    queryFn: async () => {
      const result = await api<ApiListEnvelope<AuditEntry>>("/api/admin/audit-logs", { params });
      return result;
    },
  });

  const rows = auditQuery.data?.data ?? [];

  return (
    <div>
      <PageHeader
        eyebrow="Keamanan"
        title="Audit log"
        description="Riwayat aksi admin pada booking, pembayaran, refund, harga, dan pengaturan. Read-only."
      />

      <div className="flex flex-wrap items-end gap-2 rounded-2xl border border-border bg-surface p-4 shadow-card">
        <div className="w-44">
          <label className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-muted">Entitas</label>
          <Select value={entityType} onChange={(event) => { setEntityType(event.target.value); setPage(1); }} className="h-10">
            <option value="">Semua</option>
            <option value="booking">Booking</option>
            <option value="payment">Payment</option>
            <option value="refund">Refund</option>
            <option value="court">Lapangan</option>
            <option value="price_rule">Aturan harga</option>
            <option value="closure">Blokir</option>
            <option value="venue">Venue</option>
            <option value="user">User</option>
          </Select>
        </div>
        <div className="min-w-48 flex-1">
          <label className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-muted">Aksi</label>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted" />
            <Input value={action} onChange={(event) => { setAction(event.target.value); setPage(1); }} placeholder="booking.cancel" className="h-10 pl-9" />
          </div>
        </div>
        <div>
          <label className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-muted">Dari</label>
          <Input type="date" value={from} onChange={(event) => { setFrom(event.target.value); setPage(1); }} className="h-10 w-40" />
        </div>
        <div>
          <label className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-muted">Sampai</label>
          <Input type="date" value={to} onChange={(event) => { setTo(event.target.value); setPage(1); }} className="h-10 w-40" />
        </div>
      </div>

      {auditQuery.isLoading ? (
        <Skeleton className="mt-4 h-80 rounded-2xl" />
      ) : auditQuery.isError ? (
        <ErrorState className="mt-4" onRetry={() => void auditQuery.refetch()} />
      ) : rows.length === 0 ? (
        <EmptyState
          className="mt-4"
          icon={<History />}
          title="Belum ada audit log"
          description="Aksi admin akan muncul di sini setelah ada perubahan."
        />
      ) : (
        <div className="mt-4 overflow-hidden rounded-2xl border border-border bg-surface shadow-card">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead>
                <tr className="border-b border-border bg-bg text-[10px] font-bold uppercase tracking-wide text-muted">
                  <th className="px-4 py-3">Waktu</th>
                  <th className="px-4 py-3">Pelaku</th>
                  <th className="px-4 py-3">Aksi</th>
                  <th className="px-4 py-3">Entitas</th>
                  <th className="px-4 py-3">IP</th>
                  <th className="px-4 py-3 text-right">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map((entry) => (
                  <tr key={entry.id} className="transition hover:bg-bg/40">
                    <td className="px-4 py-3 text-[11px]">
                      {formatDateTimeID(new Date(entry.createdAt), timezone)}
                    </td>
                    <td className="px-4 py-3 text-xs">{entry.actorName ?? "Sistem"}</td>
                    <td className="px-4 py-3">
                      <code className="rounded bg-bg px-1.5 py-0.5 text-[10px]">{entry.action}</code>
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone="neutral">{entry.entityType}</Badge>
                    </td>
                    <td className="px-4 py-3 text-[10px] tabular text-muted">{entry.ip ?? "—"}</td>
                    <td className="px-4 py-3 text-right">
                      <Button size="sm" variant="outline" className="h-8" onClick={() => setSelected(entry)}>
                        Lihat
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {auditQuery.data && auditQuery.data.meta.totalPages > 1 ? (
        <div className="mt-4 flex items-center justify-between text-xs text-muted">
          <p>Halaman {page} dari {auditQuery.data.meta.totalPages} · {auditQuery.data.meta.total} entri</p>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
              <ChevronLeft /> Sebelumnya
            </Button>
            <Button variant="outline" size="sm" disabled={page >= auditQuery.data.meta.totalPages} onClick={() => setPage(page + 1)}>
              Berikutnya <ChevronRight />
            </Button>
          </div>
        </div>
      ) : null}

      {selected ? (
        <Dialog open onOpenChange={(open) => !open && setSelected(null)}>
          <DialogContent className="max-w-2xl">
            <DialogHeader>
              <DialogTitle>{selected.action}</DialogTitle>
              <DialogDescription>
                {selected.actorName} · {formatDateTimeID(new Date(selected.createdAt), timezone)} ·{" "}
                {selected.entityType} / {selected.entityId}
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3 text-xs">
              <div>
                <p className="mb-1 text-[10px] font-bold uppercase tracking-wide text-muted">Sebelum</p>
                <pre className="max-h-48 overflow-auto rounded-lg bg-bg p-3 text-[10px]">
                  {pretty(selected.beforeJson)}
                </pre>
              </div>
              <div>
                <p className="mb-1 text-[10px] font-bold uppercase tracking-wide text-muted">Sesudah</p>
                <pre className="max-h-48 overflow-auto rounded-lg bg-bg p-3 text-[10px]">
                  {pretty(selected.afterJson)}
                </pre>
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setSelected(null)}>Tutup</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}
    </div>
  );
}

function pretty(json: string | null): string {
  if (!json) return "—";
  try {
    return JSON.stringify(JSON.parse(json), null, 2);
  } catch {
    return json;
  }
}
