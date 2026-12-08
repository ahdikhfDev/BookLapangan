import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  formatDateID,
  formatIDR,
  label,
  venueDateISO,
  type ApiEnvelope,
  type OccupancyReport,
  type RevenueReport,
} from "@arenaku/shared";
import {
  ArrowDownRight,
  ArrowUpRight,
  Banknote,
  CalendarRange,
  Download,
  Printer,
  Receipt,
  Wallet,
} from "lucide-react";
import { api } from "../../lib/api";
import { queryKeys } from "../../lib/query-client";
import { useVenue } from "../../lib/public-data";
import { PageHeader, EmptyState, ErrorState, Skeleton } from "../../components/ui/feedback";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { Money } from "../../components/ui/money";
import { ProgressBar, StatCard } from "../../components/admin/ui";
import { cn } from "../../lib/utils";

export function ReportsPage() {
  const { data: venue } = useVenue();
  const timezone = venue?.timezone ?? "Asia/Jakarta";
  const today = venueDateISO(new Date(), timezone);
  const [from, setFrom] = useState(`${today.slice(0, 7)}-01`);
  const [to, setTo] = useState(today);

  const revenueQuery = useQuery({
    queryKey: queryKeys.revenue(from, to),
    queryFn: async () =>
      (await api<ApiEnvelope<RevenueReport>>("/api/admin/reports/revenue", { params: { from, to } })).data,
  });
  const occupancyQuery = useQuery({
    queryKey: queryKeys.occupancy(from, to),
    queryFn: async () =>
      (await api<ApiEnvelope<OccupancyReport>>("/api/admin/reports/occupancy", { params: { from, to } })).data,
  });

  const report = revenueQuery.data;
  const occupancy = occupancyQuery.data;
  const maxDaily = Math.max(1, ...(report?.daily.map((row) => Math.max(row.revenue, row.refunds)) ?? [1]));

  return (
    <div>
      <PageHeader
        eyebrow="Keuangan"
        title="Laporan"
        description="Pendapatan diakui saat uang diterima. Refund mengurangi pendapatan bersih."
        actions={
          <>
            <Button variant="outline" onClick={() => window.print()}>
              <Printer /> Cetak
            </Button>
          </>
        }
      />

      <div className="flex flex-wrap items-end gap-2 rounded-2xl border border-border bg-surface p-4 shadow-card">
        <div>
          <label className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-muted">Dari</label>
          <Input type="date" value={from} onChange={(event) => setFrom(event.target.value)} className="h-10 w-40" />
        </div>
        <div>
          <label className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-muted">Sampai</label>
          <Input type="date" value={to} onChange={(event) => setTo(event.target.value)} className="h-10 w-40" />
        </div>
        <div className="ml-auto flex items-center gap-2 text-[11px] text-muted">
          <CalendarRange className="size-3.5" />
          {formatDateID(from, timezone)} – {formatDateID(to, timezone)}
        </div>
      </div>

      {revenueQuery.isLoading || occupancyQuery.isLoading ? (
        <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <Skeleton key={index} className="h-32 rounded-2xl" />
          ))}
        </div>
      ) : revenueQuery.isError || !report ? (
        <ErrorState className="mt-4" onRetry={() => void revenueQuery.refetch()} />
      ) : (
        <>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Pendapatan diterima"
              value={<Money amount={report.totals.revenue} />}
              hint={`${report.totals.bookingCount} booking pada rentang`}
              icon={<Wallet />}
            />
            <StatCard
              label="Refund diproses"
              value={<Money amount={report.totals.refunds} />}
              hint="Mengurangi pendapatan bersih"
              icon={<ArrowDownRight />}
              tone={report.totals.refunds > 0 ? "warning" : "default"}
            />
            <StatCard
              label="Pendapatan bersih"
              value={<Money amount={report.totals.netRevenue} />}
              hint="Pembayaran paid − refund processed"
              icon={<Banknote />}
              tone="lime"
            />
            <StatCard
              label="Sisa piutang"
              value={<Money amount={report.totals.receivables} />}
              hint="Total − dibayar untuk booking aktif"
              icon={<ArrowUpRight />}
              tone={report.totals.receivables > 0 ? "warning" : "default"}
            />
          </div>

          <div className="mt-4 grid gap-4 xl:grid-cols-[1.5fr_1fr]">
            <div className="rounded-2xl border border-border bg-surface p-5 shadow-card">
              <div className="flex flex-wrap items-end justify-between gap-2">
                <div>
                  <h2 className="font-display text-lg font-bold">Arus pendapatan harian</h2>
                  <p className="text-xs text-muted">Batang lime = pendapatan, merah = refund.</p>
                </div>
                <Money amount={report.totals.netRevenue} className="font-display text-xl font-bold" />
              </div>
              {report.daily.every((row) => row.revenue === 0 && row.refunds === 0) ? (
                <EmptyState
                  className="mt-4 border-0 bg-bg/40 py-10"
                  icon={<Receipt />}
                  title="Belum ada transaksi"
                  description="Coba rentang tanggal lain."
                />
              ) : (
                <>
                  <div className="mt-6 flex h-52 items-end gap-1 overflow-x-auto pb-1">
                    {report.daily.map((row) => (
                      <div key={row.date} className="group flex min-w-[8px] flex-1 flex-col items-center gap-1">
                        <div className="relative flex h-44 w-full items-end justify-center gap-[2px]">
                          <div
                            className="w-full max-w-3 rounded-t bg-lime-strong/80 transition group-hover:bg-lime-strong"
                            style={{ height: `${Math.max(2, (row.revenue / maxDaily) * 100)}%` }}
                            title={`${row.date}: ${formatIDR(row.revenue)}`}
                          />
                          {row.refunds > 0 ? (
                            <div
                              className="w-full max-w-2 rounded-t bg-danger/70"
                              style={{ height: `${Math.max(2, (row.refunds / maxDaily) * 100)}%` }}
                              title={`Refund ${formatIDR(row.refunds)}`}
                            />
                          ) : null}
                        </div>
                        {report.daily.length <= 31 || report.daily.indexOf(row) % Math.ceil(report.daily.length / 15) === 0 ? (
                          <span className="text-[8px] text-muted">{row.date.slice(8)}</span>
                        ) : (
                          <span className="text-[8px] text-transparent">·</span>
                        )}
                      </div>
                    ))}
                  </div>
                  <div className="mt-2 flex justify-between text-[10px] text-muted">
                    <span>{formatDateID(report.daily[0]?.date ?? from, timezone)}</span>
                    <span>{formatDateID(report.daily[report.daily.length - 1]?.date ?? to, timezone)}</span>
                  </div>
                </>
              )}
            </div>

            <div className="space-y-4">
              <div className="rounded-2xl border border-border bg-surface p-5 shadow-card">
                <h2 className="font-display text-lg font-bold">Metode pembayaran</h2>
                <div className="mt-3 space-y-3">
                  {report.byMethod.length === 0 ? (
                    <p className="text-xs text-muted">Belum ada pembayaran.</p>
                  ) : (
                    report.byMethod.map((method) => {
                      const percent = report.totals.revenue > 0 ? (method.total / report.totals.revenue) * 100 : 0;
                      return (
                        <div key={method.method}>
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold">{label(method.method)}</span>
                            <span className="tabular text-muted">
                              <Money amount={method.total} /> · {method.count}
                            </span>
                          </div>
                          <ProgressBar value={percent} tone="navy" className="mt-1.5" />
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              <div className="rounded-2xl border border-border bg-surface p-5 shadow-card">
                <h2 className="font-display text-lg font-bold">Sumber booking</h2>
                <div className="mt-3 grid grid-cols-2 gap-3">
                  <div className="rounded-lg bg-bg p-3">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-muted">Online</p>
                    <p className="font-display text-2xl font-bold">{report.totals.onlineCount}</p>
                  </div>
                  <div className="rounded-lg bg-bg p-3">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-muted">Manual</p>
                    <p className="font-display text-2xl font-bold">{report.totals.manualCount}</p>
                  </div>
                </div>
                <p className="mt-3 text-[10px] text-muted">
                  Nilai booking: <Money amount={report.totals.bookingValue} /> (snapshot harga saat
                  booking dibuat).
                </p>
              </div>
            </div>
          </div>

          <div className="mt-4 grid gap-4 xl:grid-cols-2">
            <div className="rounded-2xl border border-border bg-surface p-5 shadow-card">
              <h2 className="font-display text-lg font-bold">Rincian harian</h2>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-border text-[9px] font-bold uppercase tracking-wide text-muted">
                      <th className="py-2">Tanggal</th>
                      <th className="py-2 text-right">Pendapatan</th>
                      <th className="py-2 text-right">Refund</th>
                      <th className="py-2 text-right">Bersih</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {report.daily.map((row) => (
                      <tr key={row.date} className={cn(row.revenue === 0 && row.refunds === 0 && "text-muted/60")}>
                        <td className="py-2">{formatDateID(row.date, timezone)}</td>
                        <td className="py-2 text-right tabular">
                          {row.revenue > 0 ? formatIDR(row.revenue) : "—"}
                        </td>
                        <td className="py-2 text-right tabular text-danger">
                          {row.refunds > 0 ? formatIDR(row.refunds) : "—"}
                        </td>
                        <td className="py-2 text-right font-semibold tabular">
                          {row.net !== 0 ? formatIDR(row.net) : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="rounded-2xl border border-border bg-surface p-5 shadow-card">
              <h2 className="font-display text-lg font-bold">Okupansi per lapangan</h2>
              <p className="text-xs text-muted">Slot terisi dibanding total slot tersedia.</p>
              {occupancyQuery.isError ? (
                <ErrorState className="mt-3" onRetry={() => void occupancyQuery.refetch()} />
              ) : (
                <div className="mt-4 space-y-4">
                  {occupancy?.courts.map((court) => (
                    <div key={court.courtId}>
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold">{court.name}</span>
                        <span className="tabular text-muted">
                          {court.bookedSlots}/{court.totalSlots} · {court.percent}%
                        </span>
                      </div>
                      <ProgressBar value={court.percent} className="mt-1.5" tone={court.percent > 75 ? "warning" : "lime"} />
                    </div>
                  ))}
                  <div className="rounded-xl bg-navy px-4 py-3 text-white">
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-white/55">Rata-rata okupansi</span>
                      <span className="font-display text-xl font-bold text-lime">
                        {occupancy?.overallPercent ?? 0}%
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface px-4 py-3 text-[11px] text-muted">
            <span>
              Ekspor CSV/Excel ditunda ke fase lanjut. Gunakan tombol cetak untuk menyimpan PDF
              lewat browser.
            </span>
            <Button variant="ghost" size="sm" disabled>
              <Download /> Ekspor (fase lanjut)
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
