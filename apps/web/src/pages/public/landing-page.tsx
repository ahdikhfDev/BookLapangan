import { Link } from "react-router-dom";
import {
  ArrowRight,
  CalendarCheck2,
  CheckCircle2,
  Clock3,
  CreditCard,
  MapPin,
  MessageCircle,
  ShieldCheck,
  Sparkles,
  Zap,
} from "lucide-react";
import {
  addDaysISO,
  computeDeposit,
  formatDateLongID,
  formatTimeID,
  formatIDR,
  venueDateISO,
} from "@arenaku/shared";
import { useAvailability, useCourts, useVenue } from "../../lib/public-data";
import { Button } from "../../components/ui/button";
import { Badge } from "../../components/ui/badge";
import { Money } from "../../components/ui/money";
import { Skeleton, ErrorState } from "../../components/ui/feedback";
import { CourtVisual } from "../../components/public/court-visual";

const steps = [
  {
    icon: CalendarCheck2,
    title: "Pilih slot kosong",
    body: "Lihat grid jam per lapangan untuk 14 hari ke depan. Slot yang terisi langsung tertutup.",
  },
  {
    icon: CreditCard,
    title: "Isi data & bayar DP",
    body: "Tanpa registrasi. Cukup nama dan nomor HP, lalu bayar DP 50% lewat Midtrans.",
  },
  {
    icon: MessageCircle,
    title: "Datang, tinggal main",
    body: "Konfirmasi dan pengingat dikirim ke WhatsApp. Sisa pembayaran dibayar di venue.",
  },
];

const features = [
  {
    icon: Zap,
    title: "Slot real-time",
    body: "Jadwal yang kamu lihat adalah jadwal yang tersedia. Tidak ada booking titipan di luar sistem.",
  },
  {
    icon: ShieldCheck,
    title: "DP aman & tercatat",
    body: "Setiap pembayaran terhubung ke satu booking. Refund dan pembatalan mengikuti kebijakan venue.",
  },
  {
    icon: MessageCircle,
    title: "Pengingat WhatsApp",
    body: "Konfirmasi, pengingat H-1, dan pengingat 2 jam sebelum main — hanya jika kamu setuju.",
  },
  {
    icon: Clock3,
    title: "Main per jam",
    body: "Tanpa paket, tanpa biaya tersembunyi. Harga reguler dan prime time tampil jelas di setiap slot.",
  },
];

export function LandingPage() {
  const venueQuery = useVenue();
  const courtsQuery = useCourts();
  const venue = venueQuery.data;
  const today = venueDateISO(new Date(), venue?.timezone ?? "Asia/Jakarta");
  const tomorrow = addDaysISO(today, 1);
  const todayAvailabilityQuery = useAvailability(today);
  const tomorrowAvailabilityQuery = useAvailability(tomorrow);

  const todayHasSlots = Boolean(
    todayAvailabilityQuery.data?.courts.some((court) =>
      court.slots.some((slot) => slot.status === "available"),
    ),
  );
  const previewDate =
    todayAvailabilityQuery.data && !todayHasSlots ? tomorrow : today;
  const availabilityQuery =
    previewDate === tomorrow ? tomorrowAvailabilityQuery : todayAvailabilityQuery;
  const availability = availabilityQuery.data;

  const availableTomorrowCourts = new Set(
    tomorrowAvailabilityQuery.data?.courts
      .filter((court) => court.slots.some((slot) => slot.status === "available"))
      .map((court) => court.courtId) ?? [],
  );
  const availableTodayCourts = new Set(
    todayAvailabilityQuery.data?.courts
      .filter((court) => court.slots.some((slot) => slot.status === "available"))
      .map((court) => court.courtId) ?? [],
  );
  const nextSlots =
    availability?.courts
      .flatMap((court) =>
        court.slots
          .filter((slot) => slot.status === "available")
          .map((slot) => ({ ...slot, courtName: court.name })),
      )
      .sort((a, b) => a.startAt.localeCompare(b.startAt))
      .slice(0, 3) ?? [];

  const minPrice = courtsQuery.data?.length
    ? Math.min(...courtsQuery.data.map((court) => court.startingPrice))
    : 150_000;
  const minDeposit = computeDeposit(minPrice, venue?.depositPercent ?? 50).deposit;

  const retryAll = () => {
    void venueQuery.refetch();
    void courtsQuery.refetch();
    void todayAvailabilityQuery.refetch();
    void tomorrowAvailabilityQuery.refetch();
  };

  return (
    <>
      <section className="relative overflow-hidden bg-navy pb-16 pt-28 text-white sm:pb-24 sm:pt-32">
        <div className="absolute inset-0 hero-grid opacity-80" />
        <div className="absolute -left-24 top-10 size-72 rounded-full bg-lime/10 blur-[100px]" />
        <div className="absolute -right-16 bottom-0 size-80 rounded-full bg-info/10 blur-[110px]" />

        <div className="container-page relative grid items-center gap-12 lg:grid-cols-[1.12fr_0.88fr] lg:gap-16">
          <div className="reveal">
            <span className="inline-flex items-center gap-2 rounded-full border border-white/12 bg-white/[0.06] px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-white/75">
              <span className="size-1.5 rounded-full bg-lime" />
              {venue?.address ? venue.address.split(",").slice(-2).join(",").trim() : "Futsal · Jakarta"}
            </span>
            <h1 className="mt-6 max-w-2xl text-balance font-display text-[40px] font-extrabold leading-[1.05] tracking-[-0.035em] sm:text-[56px] lg:text-[64px]">
              Main tanpa
              <br />
              <span className="relative inline-block text-lime">
                rebutan jadwal.
                <svg
                  className="absolute -bottom-2 left-0 h-3 w-full text-lime/45"
                  viewBox="0 0 300 12"
                  fill="none"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                >
                  <path d="M2 9C60 3 180 2 298 7" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
                </svg>
              </span>
            </h1>
            <p className="mt-6 max-w-xl text-base leading-relaxed text-white/65 sm:text-lg">
              Cek slot kosong, pesan per jam, dan kunci lapangan dalam kurang dari dua menit.
              DP 50% lewat Midtrans, sisanya bayar di venue.
            </p>

            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Button asChild size="lg" className="sm:min-w-48">
                <Link to="/jadwal">
                  Pesan Sekarang <ArrowRight />
                </Link>
              </Button>
              <Button
                asChild
                size="lg"
                variant="outline"
                className="border-white/20 bg-white/5 text-white hover:bg-white/10"
              >
                <Link to="/jadwal">Lihat jadwal hari ini</Link>
              </Button>
            </div>

            <div className="mt-9 flex flex-wrap gap-x-7 gap-y-3 text-xs font-medium text-white/55">
              <span className="inline-flex items-center gap-2">
                <CheckCircle2 className="size-4 text-lime" /> 2 lapangan aktif
              </span>
              <span className="inline-flex items-center gap-2">
                <CheckCircle2 className="size-4 text-lime" /> DP mulai {formatIDR(minDeposit)}
              </span>
              <span className="inline-flex items-center gap-2">
                <CheckCircle2 className="size-4 text-lime" /> Konfirmasi WhatsApp
              </span>
            </div>
          </div>

          <div className="reveal reveal-2 relative mx-auto w-full max-w-md lg:mx-0">
            <div className="absolute -inset-4 rounded-[32px] bg-lime/10 blur-2xl" />
            <div className="relative overflow-hidden rounded-3xl border border-white/10 bg-surface p-5 text-ink shadow-float sm:p-6">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-muted">
                    {previewDate === today ? "Jadwal hari ini" : "Jadwal terdekat"}
                  </p>
                  <p className="mt-1 font-display text-lg font-bold">
                    {venue ? formatDateLongID(previewDate, venue.timezone) : "Memuat jadwal…"}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-success-soft px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-success">
                  <span className="size-1.5 rounded-full bg-success" /> Live
                </span>
              </div>

              <div className="mt-5 space-y-2.5">
                {availabilityQuery.isLoading ? (
                  <>
                    <Skeleton className="h-16" />
                    <Skeleton className="h-16" />
                    <Skeleton className="h-16" />
                  </>
                ) : availabilityQuery.isError ? (
                  <div className="rounded-xl border border-dashed border-border p-4 text-center text-sm text-muted">
                    Gagal memuat slot.{" "}
                    <button
                      type="button"
                      onClick={() => void availabilityQuery.refetch()}
                      className="font-semibold text-info underline"
                    >
                      Coba lagi
                    </button>
                  </div>
                ) : nextSlots.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-border p-5 text-center">
                    <p className="text-sm font-semibold text-ink">Slot hari ini sudah penuh</p>
                    <p className="mt-1 text-xs text-muted">Cek tanggal lain, mulai besok.</p>
                  </div>
                ) : (
                  nextSlots.map((slot) => (
                    <Link
                      key={`${slot.courtName}-${slot.startAt}`}
                      to={`/pesan?courtId=${encodeURIComponent(
                        availability?.courts.find((court) => court.name === slot.courtName)?.courtId ?? "",
                      )}&startAt=${encodeURIComponent(slot.startAt)}&date=${previewDate}`}
                      className="group flex items-center justify-between rounded-xl border border-border bg-bg/60 px-4 py-3.5 transition hover:border-navy/20 hover:bg-white hover:shadow-sm"
                    >
                      <div>
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                          {slot.courtName}
                        </p>
                        <p className="mt-0.5 font-display text-lg font-bold tabular">
                          {formatTimeID(new Date(slot.startAt), venue?.timezone)}
                          <span className="text-muted"> – </span>
                          {formatTimeID(new Date(slot.endAt), venue?.timezone)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Money amount={slot.price} className="text-sm font-bold" />
                        <span className="grid size-8 place-items-center rounded-full bg-navy text-lime transition group-hover:bg-lime group-hover:text-ink">
                          <ArrowRight className="size-3.5" />
                        </span>
                      </div>
                    </Link>
                  ))
                )}
              </div>

              <Button asChild variant="navy" className="mt-5 w-full">
                <Link to={`/jadwal?date=${previewDate}`}>
                  Lihat semua slot <ArrowRight />
                </Link>
              </Button>
              <p className="mt-3 text-center text-[11px] text-muted">
                DP mulai {formatIDR(minDeposit)} · slot ditahan 15 menit setelah data diisi.
              </p>
            </div>
          </div>
        </div>

        <div className="container-page relative mt-16">
          <div className="grid gap-px overflow-hidden rounded-2xl border border-white/10 bg-white/10 sm:grid-cols-3">
            {[
              { value: venue?.openTime?.replace(":", ".") ?? "08.00", label: "Buka setiap hari" },
              { value: `${venue?.slotMinutes ?? 60} menit`, label: "Satu sesi bermain" },
              { value: `${venue?.depositPercent ?? 50}%`, label: "DP mengunci slot" },
            ].map((item) => (
              <div key={item.label} className="bg-navy px-6 py-5">
                <p className="font-display text-xl font-bold text-white">{item.value}</p>
                <p className="mt-1 text-xs text-white/45">{item.label}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="lapangan" className="container-page py-20 sm:py-24">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-muted">Lapangan</p>
          <h2 className="mt-2 text-balance font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
            Dua lapangan. Satu standar.
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-muted sm:text-base">
            Rumput sintetis, pencahayaan LED, dan tribun kecil. Pilih lapangan favoritmu, atau
            ambil slot kosong mana pun yang cocok.
          </p>
        </div>

        {courtsQuery.isLoading ? (
          <div className="mt-10 grid gap-6 md:grid-cols-2">
            <Skeleton className="h-96 rounded-2xl" />
            <Skeleton className="h-96 rounded-2xl" />
          </div>
        ) : courtsQuery.isError ? (
          <ErrorState className="mt-10" onRetry={retryAll} />
        ) : (
          <div className="mt-10 grid gap-6 md:grid-cols-2">
            {courtsQuery.data?.map((court, index) => {
              const availableToday = availableTodayCourts.has(court.id);
              const availableTomorrow = availableTomorrowCourts.has(court.id);
              return (
                <article
                  key={court.id}
                  className="reveal group overflow-hidden rounded-2xl border border-border bg-surface shadow-card transition duration-300 hover:-translate-y-1 hover:shadow-float"
                  style={{ animationDelay: `${index * 60}ms` }}
                >
                  <div className="relative p-3">
                    {court.photoUrl ? (
                      <img
                        src={court.photoUrl}
                        alt={`Foto ${court.name}`}
                        className="aspect-[4/3] w-full rounded-xl object-cover"
                        loading="lazy"
                      />
                    ) : (
                      <CourtVisual name={court.name} showName={false} />
                    )}
                    <div className="absolute left-6 top-6">
                      {availableToday ? (
                        <Badge tone="lime" dot>
                          Tersedia hari ini
                        </Badge>
                      ) : availableTomorrow ? (
                        <Badge tone="lime" dot>
                          Tersedia besok
                        </Badge>
                      ) : (
                        <Badge tone="navy" dot>
                          Cek tanggal lain
                        </Badge>
                      )}
                    </div>
                  </div>
                  <div className="px-6 pb-6 pt-2">
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <h3 className="font-display text-xl font-bold">{court.name}</h3>
                        <p className="mt-1 max-w-sm text-sm leading-relaxed text-muted">
                          {court.description ?? "Lapangan futsal dengan rumput sintetis."}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-muted">
                          Mulai dari
                        </p>
                        <Money amount={court.startingPrice} className="font-display text-lg font-bold" />
                        <p className="text-[11px] text-muted">/ jam</p>
                      </div>
                    </div>
                    <div className="mt-5 flex items-center justify-between border-t border-border pt-4">
                      <div className="flex items-center gap-4 text-[11px] font-medium text-muted">
                        <span className="inline-flex items-center gap-1.5">
                          <Clock3 className="size-3.5" /> 60 menit
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <Sparkles className="size-3.5" /> Lampu LED
                        </span>
                      </div>
                      <Button asChild variant="outline" size="sm" className="group-hover:border-navy">
                        <Link to={`/jadwal?courtId=${court.id}`}>
                          Pilih jadwal <ArrowRight />
                        </Link>
                      </Button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section className="border-y border-border bg-surface py-20 sm:py-24">
        <div className="container-page">
          <div className="flex flex-col justify-between gap-6 sm:flex-row sm:items-end">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-muted">
                Cara main
              </p>
              <h2 className="mt-2 max-w-xl font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
                Dari buka HP sampai kick-off, tiga langkah.
              </h2>
            </div>
            <p className="max-w-xs text-sm leading-relaxed text-muted">
              Tanpa telepon dan tanpa antre chat. Semua slot dan harga terlihat sebelum kamu bayar.
            </p>
          </div>

          <div className="mt-12 grid gap-5 md:grid-cols-3">
            {steps.map((step, index) => (
              <div
                key={step.title}
                className="relative rounded-2xl border border-border bg-bg/60 p-6 transition hover:border-navy/15 hover:bg-white hover:shadow-card"
              >
                <span className="absolute right-5 top-5 font-display text-4xl font-extrabold text-ink/[0.06]">
                  0{index + 1}
                </span>
                <span className="grid size-11 place-items-center rounded-xl bg-navy text-lime">
                  <step.icon className="size-5" />
                </span>
                <h3 className="mt-5 font-display text-lg font-bold">{step.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted">{step.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="container-page py-20 sm:py-24">
        <div className="grid gap-12 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-muted">
              Kenapa Arenaku
            </p>
            <h2 className="mt-2 text-balance font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
              Dibangun untuk pemain, bukan untuk antrean chat.
            </h2>
            <p className="mt-4 text-sm leading-relaxed text-muted">
              Setiap slot punya status yang jelas. Setiap rupiah tercatat. Setiap pengingat
              terkirim tepat waktu — kalau kamu mau.
            </p>
            <Button asChild variant="navy" className="mt-6">
              <Link to="/jadwal">
                Cek slot sekarang <ArrowRight />
              </Link>
            </Button>
          </div>

          <div className="grid gap-px overflow-hidden rounded-2xl border border-border bg-border sm:grid-cols-2">
            {features.map((feature) => (
              <div key={feature.title} className="bg-surface p-6">
                <feature.icon className="size-5 text-ink" />
                <h3 className="mt-4 font-display text-base font-bold">{feature.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted">{feature.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="container-page pb-20 sm:pb-24">
        <div className="relative overflow-hidden rounded-3xl bg-navy px-6 py-12 text-white sm:px-12 sm:py-16">
          <div className="absolute inset-0 hero-grid opacity-70" />
          <div className="absolute -right-10 -top-10 size-56 rounded-full bg-lime/15 blur-3xl" />
          <div className="relative flex flex-col justify-between gap-8 lg:flex-row lg:items-center">
            <div className="max-w-xl">
              <p className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.16em] text-lime">
                <MapPin className="size-3.5" /> {venue?.name ?? "Arenaku"}
              </p>
              <h2 className="mt-3 text-balance font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
                Lapangan kosong malam ini?
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-white/60">
                {venue?.address || "Alamat venue"}. Buka setiap hari{" "}
                {venue?.openTime?.replace(":", ".") ?? "08.00"}–
                {venue?.closeTime?.replace(":", ".") ?? "23.00"} WIB. Pesan dari mana saja,
                konfirmasi langsung.
              </p>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row">
              <Button asChild size="lg">
                <Link to="/jadwal">Pesan Sekarang</Link>
              </Button>
              <Button
                asChild
                size="lg"
                variant="outline"
                className="border-white/20 bg-white/5 text-white hover:bg-white/10"
              >
                <Link to="/cek-booking">Cek Booking</Link>
              </Button>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
