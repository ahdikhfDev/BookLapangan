import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import {
  formatDateLongID,
  formatTimeRangeID,
  venueDateISO,
  type ApiEnvelope,
  type Dashboard,
} from "@arenaku/shared";
import {
  AlertTriangle,
  ArrowRight,
  BellRing,
  CalendarPlus,
  CalendarX2,
  CheckCircle2,
  ClipboardList,
  CreditCard,
  LayoutGrid,
  Plus,
  Wallet,
} from "lucide-react";
import { api } from "../../lib/api";
import { useMe } from "../../lib/auth";
import { queryKeys } from "../../lib/query-client";
import { useVenue } from "../../lib/public-data";
import { PageHeader, ErrorState, Skeleton, EmptyState } from "../../components/ui/feedback";
import { Button } from "../../components/ui/button";
import { Badge } from "../../components/ui/badge";
import { StatusBadge } from "../../components/ui/status-badge";
import { Money } from "../../components/ui/money";
import {
  DateNav,
  ProgressBar,
  SectionHeader,
  StatCard,
} from "../../components/admin/ui";

export function DashboardPage() {
  const { data: auth } = useMe();
  const isAdmin = auth?.user.role === "admin";
  const { data: venue } = useVenue();
  const timezone = venue?.timezone ?? "Asia/Jakarta";
  const today = venueDateISO(new Date(), timezone);
  const [date, setDate] = useState(today);

  const dashboardQuery = useQuery({
    queryKey: queryKeys.dashboard(date),
    queryFn: async () => {
      const result = await api<ApiEnvelope<Dashboard>>("/api/admin/dashboard", {
        params: { date },
      });
      return result.data;
    },
  });

  const data = dashboardQuery.data;

  return (
    <div>
      <PageHeader
        eyebrow="Operasional"
        title="Hari ini di arena"
        description="Ringkasan booking, uang masuk, dan hal yang perlu ditindaklanjuti."
        actions={
          <>
            {isAdmin ? (
              <Button asChild variant="outline">
                <Link to="/admin/blokir">
                  <CalendarX2 /> Blokir slot
                </Link>
              </Button>
            ) : null}
            <Button asChild>
              <Link to="/admin/booking/baru">
                <Plus /> Booking manual
              </Link>
            </Button>
          </>
        }
      />

      <DateNav date={date} onChange={setDate} timezone={timezone} today={today} />

      {dashboardQuery.isLoading ? (
        <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <Skeleton key={index} className="h-32 rounded-2xl" />
          ))}
        </div>
      ) : dashboardQuery.isError || !data ? (
        <ErrorState
          className="mt-6"
          title="Gagal memuat ringkasan"
          onRetry={() => void dashboardQuery.refetch()}
        />
      ) : (
        <>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Booking hari ini"
              value={data.bookingsToday}
              hint={
                <span>
                  Kemarin: {data.bookingsYesterday} booking{" "}
                  {data.bookingsToday >= data.bookingsYesterday ? "· stabil/naik" : "· lebih sepi"}
                </span>
              }
              icon={<ClipboardList />}
            />
            <StatCard
              label="Pendapatan diterima"
              value={<Money amount={data.revenueToday} />}
              hint={`Bulan ini: ${new Intl.NumberFormat("id-ID", {
                style: "currency",
                currency: "IDR",
                maximumFractionDigits: 0,
              }).format(data.revenueMonth)}`}
              icon={<Wallet />}
            />
            <StatCard
              label="Slot terisi"
              value={`${data.occupancyPercent}%`}
              hint={`${data.courtOccupancy.reduce((sum, court) => sum + court.booked, 0)} dari ${data.courtOccupancy.reduce((sum, court) => sum + court.total, 0)} slot`}
              icon={<LayoutGrid />}
              tone="lime"
            />
            <StatCard
              label="Menunggu DP"
              value={data.activeHolds}
              hint={
                data.activeHolds > 0
                  ? "Slot masih ditahan. Pantau countdown di detail booking."
                  : "Tidak ada hold aktif."
              }
              icon={<CreditCard />}
              tone={data.activeHolds > 0 ? "warning" : "default"}
            />
          </div>

          <div className="mt-4 grid gap-4 xl:grid-cols-[1.45fr_1fr]">
            <div className="rounded-2xl border border-border bg-surface p-5 shadow-card">
              <SectionHeader
                title="Jadwal berikutnya"
                description={formatDateLongID(date, timezone)}
                action={
                  <Button asChild variant="ghost" size="sm">
                    <Link to={`/admin/jadwal?date=${date}`}>
                      Buka papan jadwal <ArrowRight />
                    </Link>
                  </Button>
                }
              />
              {data.nextBookings.length === 0 ? (
                <EmptyState
                  className="mt-4 border-0 bg-bg/50 py-8"
                  icon={<CalendarPlus />}
                  title="Tidak ada booking berikutnya"
                  description="Buat booking manual kalau ada pelanggan walk-in."
                  action={
                    <Button asChild size="sm" variant="outline">
                      <Link to="/admin/booking/baru">Booking manual</Link>
                    </Button>
                  }
                />
              ) : (
                <div className="mt-4 divide-y divide-border">
                  {data.nextBookings.map((booking) => (
                    <Link
                      key={booking.id}
                      to={`/admin/booking/${booking.id}`}
                      className="flex items-center gap-4 py-3 transition hover:bg-bg/40"
                    >
                      <div className="w-16 shrink-0 rounded-lg bg-bg px-2 py-1.5 text-center">
                        <p className="font-display text-sm font-bold tabular">
                          {formatTimeRangeID(
                            new Date(booking.startAt),
                            new Date(booking.endAt),
                            timezone,
                          )
                            .split("–")[0]
                            ?.replace(".", ":")}
                        </p>
                        <p className="text-[9px] uppercase text-muted">{booking.courtName}</p>
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold">{booking.customerName}</p>
                        <p className="text-[11px] text-muted">
                          {booking.code} · {booking.source === "online" ? "Online" : "Manual"}
                        </p>
                      </div>
                      <div className="hidden text-right sm:block">
                        <Money amount={booking.totalPrice} className="text-sm font-semibold" />
                        <p className="text-[10px] text-muted">Sisa {booking.remainingAmount > 0 ? "ada" : "lunas"}</p>
                      </div>
                      <StatusBadge status={booking.status} />
                    </Link>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-border bg-surface p-5 shadow-card">
              <SectionHeader title="Perlu tindakan" description="Antrean yang menunggu admin." />
              <div className="mt-4 space-y-2.5">
                {isAdmin ? (
                  <>
                    <ActionRow
                      icon={<Wallet />}
                      label="Refund diminta"
                      count={data.needsAction.refundsRequested}
                      to="/admin/pembayaran?tab=refunds"
                      tone="warning"
                    />
                    <ActionRow
                      icon={<BellRing />}
                      label="Notifikasi gagal"
                      count={data.needsAction.notificationsFailed}
                      to="/admin/notifikasi?status=failed"
                      tone="danger"
                    />
                    <ActionRow
                      icon={<AlertTriangle />}
                      label="Pembayaran perlu ditinjau"
                      count={data.needsAction.paymentsReview}
                      to="/admin/pembayaran?filter=review"
                      tone="danger"
                    />
                  </>
                ) : null}
                <ActionRow
                  icon={<CreditCard />}
                  label="Booking menunggu DP"
                  count={data.needsAction.pendingPayment}
                  to="/admin/booking?status=pending_payment"
                  tone="info"
                />
              </div>

              <div className="mt-5 border-t border-border pt-4">
                <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted">
                  Okupansi per lapangan
                </p>
                <div className="mt-3 space-y-3">
                  {data.courtOccupancy.map((court) => (
                    <div key={court.courtId}>
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold">{court.name}</span>
                        <span className="tabular text-muted">
                          {court.booked}/{court.total}
                        </span>
                      </div>
                      <ProgressBar
                        value={court.total > 0 ? (court.booked / court.total) * 100 : 0}
                        className="mt-1.5"
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="mt-4 grid gap-4 xl:grid-cols-[1fr_1.45fr]">
            <div className="rounded-2xl border border-border bg-surface p-5 shadow-card">
              <SectionHeader
                title="Tutup hari"
                description="Checklist sebelum shift berakhir."
                action={
                  data.dailyClose.afterCloseHour ? (
                    <Badge tone="warning" dot>
                      Sudah lewat 22.00
                    </Badge>
                  ) : (
                    <Badge tone="neutral">Opsional sebelum 22.00</Badge>
                  )
                }
              />
              <ul className="mt-4 space-y-2.5">
                <ChecklistItem
                  done={data.dailyClose.openBookings === 0}
                  label="Semua booking hari ini sudah final"
                  detail={`${data.dailyClose.openBookings} masih terkonfirmasi`}
                />
                <ChecklistItem
                  done={data.dailyClose.unpaidBookings === 0}
                  label="Tidak ada sisa pembayaran"
                  detail={`${data.dailyClose.unpaidBookings} booking masih punya sisa`}
                />
                <ChecklistItem
                  done={data.dailyClose.unresolvedPayments === 0}
                  label="Tidak ada pembayaran perlu ditinjau"
                  detail={`${data.dailyClose.unresolvedPayments} transaksi`}
                />
                <ChecklistItem
                  done={data.dailyClose.failedNotifications === 0}
                  label="Tidak ada notifikasi gagal"
                  detail={`${data.dailyClose.failedNotifications} job gagal`}
                />
                <ChecklistItem
                  done
                  label="Kas tunai hari ini"
                  detail={new Intl.NumberFormat("id-ID", {
                    style: "currency",
                    currency: "IDR",
                    maximumFractionDigits: 0,
                  }).format(data.dailyClose.cashTotal)}
                />
              </ul>
            </div>

            <div className="rounded-2xl border border-border bg-navy p-5 text-white shadow-float">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-lime">
                    Aksi cepat
                  </p>
                  <h2 className="mt-1 font-display text-xl font-bold">Siap untuk pelanggan?</h2>
                  <p className="mt-1 text-xs text-white/50">
                    Tiga hal yang paling sering dibutuhkan saat shift.
                  </p>
                </div>
                <CheckCircle2 className="size-5 text-lime" />
              </div>
              <div className="mt-5 grid gap-2 sm:grid-cols-3">
                <QuickAction
                  to="/admin/booking/baru"
                  icon={<Plus />}
                  label="Booking manual"
                  detail="Walk-in / telepon"
                />
                <QuickAction
                  to={`/admin/jadwal?date=${date}`}
                  icon={<LayoutGrid />}
                  label="Papan jadwal"
                  detail={formatDateLongID(date, timezone)}
                />
                <QuickAction
                  to={isAdmin ? "/admin/pembayaran" : "/admin/booking?status=confirmed"}
                  icon={<Wallet />}
                  label="Catat pembayaran"
                  detail={isAdmin ? "DP & pelunasan" : "Lewat detail booking"}
                />
              </div>
              <div className="mt-5 rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3 text-[11px] leading-relaxed text-white/50">
                Jangan menutup kasir sebelum semua pembayaran tunai dicatat. Setiap aksi uang
                tercatat di audit log.
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function ActionRow({
  icon,
  label,
  count,
  to,
  tone,
}: {
  icon: React.ReactNode;
  label: string;
  count: number;
  to: string;
  tone: "warning" | "danger" | "info";
}) {
  return (
    <Link
      to={to}
      className="flex items-center gap-3 rounded-xl border border-border bg-bg/40 px-3.5 py-2.5 transition hover:border-navy/20 hover:bg-white"
    >
      <span
        className={
          tone === "danger"
            ? "grid size-8 place-items-center rounded-lg bg-danger-soft text-danger"
            : tone === "warning"
              ? "grid size-8 place-items-center rounded-lg bg-warning-soft text-warning"
              : "grid size-8 place-items-center rounded-lg bg-info-soft text-info"
        }
      >
        {icon}
      </span>
      <span className="flex-1 text-xs font-semibold">{label}</span>
      <span
        className={
          count > 0
            ? "rounded-full bg-ink px-2 py-0.5 text-[10px] font-bold text-white"
            : "rounded-full bg-ink/5 px-2 py-0.5 text-[10px] font-bold text-muted"
        }
      >
        {count}
      </span>
    </Link>
  );
}

function ChecklistItem({
  done,
  label,
  detail,
}: {
  done: boolean;
  label: string;
  detail: string;
}) {
  return (
    <li className="flex items-start gap-2.5">
      <span
        className={
          done
            ? "mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-success-soft text-success"
            : "mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-warning-soft text-warning"
        }
      >
        {done ? <CheckCircle2 className="size-3.5" /> : <AlertTriangle className="size-3.5" />}
      </span>
      <div>
        <p className="text-xs font-semibold">{label}</p>
        <p className="text-[11px] text-muted">{detail}</p>
      </div>
    </li>
  );
}

function QuickAction({
  to,
  icon,
  label,
  detail,
}: {
  to: string;
  icon: React.ReactNode;
  label: string;
  detail: string;
}) {
  return (
    <Link
      to={to}
      className="rounded-xl border border-white/10 bg-white/[0.05] p-3.5 transition hover:border-lime/40 hover:bg-white/[0.08]"
    >
      <span className="grid size-8 place-items-center rounded-lg bg-lime text-ink">{icon}</span>
      <p className="mt-3 text-xs font-semibold text-white">{label}</p>
      <p className="mt-0.5 text-[10px] leading-relaxed text-white/40">{detail}</p>
    </Link>
  );
}
