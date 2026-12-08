import { useEffect, useMemo, useRef } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useForm } from "react-hook-form";import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  computeDeposit,
  formatDateLongID,
  formatTimeRangeID,
  isValidPhone,
  venueDateISO,
  type ApiEnvelope,
  type PublicBooking,
} from "@arenaku/shared";
import { ArrowLeft, ArrowRight, Check, Goal, Info, Lock, ShieldCheck } from "lucide-react";
import { useAvailability, useCourts, useVenue } from "../../lib/public-data";
import { ApiError, api, idempotencyKey } from "../../lib/api";
import { queryClient } from "../../lib/query-client";
import { Button } from "../../components/ui/button";
import { Checkbox, Field, Input } from "../../components/ui/input";
import { BookingSummary } from "../../components/booking/booking-summary";

import { EmptyState, ErrorBanner, ErrorState, Skeleton } from "../../components/ui/feedback";
import { Money } from "../../components/ui/money";

const formSchema = z.object({
  name: z.string().trim().min(2, "Nama minimal 2 karakter").max(80, "Nama maksimal 80 karakter"),
  phone: z
    .string()
    .trim()
    .min(7, "Nomor HP terlalu pendek")
    .refine((value) => isValidPhone(value), "Nomor HP tidak valid (contoh: 081234567890)"),
  email: z.string().trim().email("Email tidak valid").or(z.literal("")).optional(),
  waConsent: z.boolean(),
  termsAccepted: z.literal(true, {
    errorMap: () => ({ message: "Centang persetujuan syarat booking" }),
  }),
});

type FormValues = z.infer<typeof formSchema>;

export function BookingFormPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const courtId = searchParams.get("courtId") ?? "";
  const startAt = searchParams.get("startAt") ?? "";
  const idemRef = useRef(idempotencyKey());

  const { data: venue } = useVenue();
  const { data: courts } = useCourts();
  const timezone = venue?.timezone ?? "Asia/Jakarta";
  const date = startAt ? venueDateISO(new Date(startAt), timezone) : "";
  const availabilityQuery = useAvailability(date, courtId || undefined);

  const court = courts?.find((item) => item.id === courtId);
  const slot = availabilityQuery.data?.courts
    .find((item) => item.courtId === courtId)
    ?.slots.find((item) => item.startAt === startAt);
  const usable = slot?.status === "available";

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      name: "",
      phone: "",
      email: "",
      waConsent: false,
      termsAccepted: undefined as unknown as true,
    },
    mode: "onBlur",
  });

  useEffect(() => {
    form.setFocus("name");
  }, [form]);

  const submit = form.handleSubmit(async (values) => {
    if (!slot || !court) return;
    try {
      const result = await api<ApiEnvelope<PublicBooking>>("/api/public/bookings", {
        method: "POST",
        headers: { "Idempotency-Key": idemRef.current },
        body: {
          courtId,
          startAt,
          customer: {
            name: values.name,
            phone: values.phone,
            email: values.email || undefined,
          },
          waConsent: values.waConsent,
          termsAccepted: true,
        },
      });
      await queryClient.invalidateQueries({ queryKey: ["availability"] });
      navigate(`/booking/${result.data.code}?created=1`, { replace: true });
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.code === "SLOT_UNAVAILABLE" || error.code === "BOOKING_EXPIRED") {
          form.setError("root", { message: error.message });
          await availabilityQuery.refetch();
        } else if (error.code === "VALIDATION_ERROR" && error.details?.length) {
          for (const detail of error.details) {
            if (detail.field.includes("phone")) form.setError("phone", { message: detail.message });
            else if (detail.field.includes("name")) form.setError("name", { message: detail.message });
            else if (detail.field.includes("email")) form.setError("email", { message: detail.message });
            else form.setError("root", { message: detail.message });
          }
        } else {
          form.setError("root", { message: error.message });
        }
      } else {
        form.setError("root", { message: "Tidak bisa terhubung ke server. Coba lagi." });
      }
    }
  });

  const summary = useMemo(() => {
    if (!slot || !court) return null;
    return (
      <BookingSummary
        courtName={court.name}
        startAt={slot.startAt}
        endAt={slot.endAt}
        totalPrice={slot.price}
        depositAmount={computeDeposit(slot.price, venue?.depositPercent ?? 50).deposit}
        remainingAmount={computeDeposit(slot.price, venue?.depositPercent ?? 50).remaining}
        timezone={timezone}
      />
    );
  }, [slot, court, venue?.depositPercent, timezone]);

  if (availabilityQuery.isLoading) {
    return (
      <div className="container-page py-12">
        <Skeleton className="h-8 w-56" />
        <div className="mt-8 grid gap-6 lg:grid-cols-[1fr_380px]">
          <Skeleton className="h-[520px] rounded-2xl" />
          <Skeleton className="h-[360px] rounded-2xl" />
        </div>
      </div>
    );
  }

  if (availabilityQuery.isError) {
    return (
      <div className="container-page py-12">
        <ErrorState
          title="Gagal memuat slot"
          message="Data slot belum bisa diambil. Coba lagi atau kembali ke jadwal."
          onRetry={() => void availabilityQuery.refetch()}
        />
      </div>
    );
  }

  if (!slot || !court || !usable) {
    return (
      <div className="container-page py-16">
        <EmptyState
          icon={<Info />}
          title={slot ? "Slot ini sudah tidak tersedia" : "Slot tidak ditemukan"}
          description="Mungkin baru saja diambil orang lain. Pilih jam lain dari jadwal."
          action={
            <Button asChild>
              <Link to="/jadwal">Pilih jadwal lagi</Link>
            </Button>
          }
        />
      </div>
    );
  }

  const deposit = computeDeposit(slot.price, venue?.depositPercent ?? 50).deposit;

  return (
    <div className="container-page py-8 sm:py-10">
      <Link
        to={`/jadwal?date=${date}`}
        className="mb-5 inline-flex items-center gap-1.5 text-xs font-semibold text-muted transition hover:text-ink"
      >
        <ArrowLeft className="size-3.5" /> Kembali ke jadwal
      </Link>

      <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold text-muted">
        <span className="inline-flex items-center gap-1.5 text-success">
          <span className="grid size-5 place-items-center rounded-full bg-success text-white">
            <Check className="size-3" />
          </span>
          Pilih jadwal
        </span>
        <span className="h-px w-6 bg-border" />
        <span className="inline-flex items-center gap-1.5 text-ink">
          <span className="grid size-5 place-items-center rounded-full bg-navy text-lime">2</span>
          Isi data
        </span>
        <span className="h-px w-6 bg-border" />
        <span className="inline-flex items-center gap-1.5">
          <span className="grid size-5 place-items-center rounded-full border border-border">3</span>
          Pembayaran
        </span>
      </div>

      <div className="mt-5 grid items-start gap-6 lg:grid-cols-[1fr_380px]">
        <div>
          <div className="rounded-2xl border border-border bg-surface p-5 shadow-card sm:p-7">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-muted">
                  Langkah 2 dari 3
                </p>
                <h1 className="mt-1 font-display text-2xl font-extrabold tracking-tight sm:text-3xl">
                  Isi data pemesan
                </h1>
                <p className="mt-1.5 text-sm text-muted">
                  Tanpa akun. Kode booking dan tautan status akan muncul setelah kamu lanjut.
                </p>
              </div>
              <span className="hidden size-11 place-items-center rounded-xl bg-lime text-ink sm:grid">
                <Lock className="size-5" />
              </span>
            </div>

            <form className="mt-6 space-y-4" onSubmit={submit} noValidate>
              {form.formState.errors.root ? (
                <ErrorBanner>{form.formState.errors.root.message}</ErrorBanner>
              ) : null}

              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Nama lengkap" htmlFor="name" error={form.formState.errors.name?.message}>
                  <Input
                    id="name"
                    autoComplete="name"
                    placeholder="Budi Santoso"
                    aria-invalid={Boolean(form.formState.errors.name)}
                    {...form.register("name")}
                  />
                </Field>
                <Field
                  label="Nomor HP"
                  htmlFor="phone"
                  error={form.formState.errors.phone?.message}
                  hint="Dipakai untuk cek booking dan WhatsApp."
                >
                  <Input
                    id="phone"
                    inputMode="tel"
                    autoComplete="tel"
                    placeholder="081234567890"
                    aria-invalid={Boolean(form.formState.errors.phone)}
                    {...form.register("phone")}
                  />
                </Field>
              </div>

              <Field
                label="Email (opsional)"
                htmlFor="email"
                error={form.formState.errors.email?.message}
                hint="Untuk arsip pribadi. Tidak ada email transaksional di MVP."
              >
                <Input
                  id="email"
                  type="email"
                  autoComplete="email"
                  placeholder="budi@example.com"
                  {...form.register("email")}
                />
              </Field>

              <div className="space-y-3 rounded-xl border border-border bg-bg/60 p-4">
                <label className="flex cursor-pointer items-start gap-3 text-sm">
                  <Checkbox
                    {...form.register("termsAccepted")}
                    aria-invalid={Boolean(form.formState.errors.termsAccepted)}
                  />
                  <span className="leading-relaxed text-muted">
                    Saya menyetujui{" "}
                    <Link
                      to="/kebijakan"
                      target="_blank"
                      className="font-semibold text-ink underline decoration-lime-strong decoration-2 underline-offset-2"
                    >
                      syarat booking dan kebijakan pembatalan
                    </Link>
                    , termasuk aturan DP hangus jika batal kurang dari{" "}
                    {venue?.cancelCutoffHours ?? 18} jam sebelum jadwal.
                  </span>
                </label>
                {form.formState.errors.termsAccepted ? (
                  <p className="pl-7 text-xs font-medium text-danger" role="alert">
                    {form.formState.errors.termsAccepted.message}
                  </p>
                ) : null}

                <label className="flex cursor-pointer items-start gap-3 border-t border-border pt-3 text-sm">
                  <Checkbox {...form.register("waConsent")} />
                  <span className="leading-relaxed text-muted">
                    Saya setuju dihubungi lewat WhatsApp untuk konfirmasi dan pengingat booking.
                    <span className="mt-0.5 block text-xs text-muted/80">
                      Opsional. Tanpa persetujuan, status tetap bisa dicek di website.
                    </span>
                  </span>
                </label>
              </div>

              <div className="rounded-xl border border-info/15 bg-info-soft px-4 py-3 text-xs leading-relaxed text-info">
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  <ShieldCheck className="size-3.5" /> Slot ditahan 15 menit
                </span>
                <p className="mt-1 text-info/80">
                  Setelah menekan tombol di bawah, slot langsung dikunci untukmu. Selesaikan
                  pembayaran DP sebelum waktu habis.
                </p>
              </div>

              <div className="flex flex-col gap-3 border-t border-border pt-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="text-sm">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                    Bayar sekarang
                  </p>
                  <Money amount={deposit} className="font-display text-2xl font-bold" />
                  <span className="ml-1.5 text-xs text-muted">
                    DP {venue?.depositPercent ?? 50}%
                  </span>
                </div>
                <Button type="submit" size="lg" loading={form.formState.isSubmitting}>
                  Lanjut ke Pembayaran <ArrowRight />
                </Button>
              </div>
            </form>
          </div>

          <div className="mt-4 flex items-start gap-2 px-1 text-[11px] leading-relaxed text-muted">
            <Info className="mt-0.5 size-3.5 shrink-0" />
            Dengan melanjutkan, kamu akan diarahkan ke halaman status booking. Pembayaran DP
            dilakukan lewat Midtrans (QRIS, VA, atau e-wallet).
          </div>
        </div>

        <div className="lg:sticky lg:top-24">
          <div className="mb-3 flex items-center gap-3 rounded-2xl border border-border bg-surface p-3">
            <div className="w-20 shrink-0">
              {court?.photoUrl ? (
                <img src={court.photoUrl} alt="" className="aspect-square rounded-lg object-cover" />
              ) : (
                <div className="grid aspect-square place-items-center rounded-lg bg-navy text-lime">
                  <Goal className="size-7" />
                </div>
              )}
            </div>
            <div className="min-w-0">
              <p className="font-display font-bold">{court?.name}</p>
              <p className="text-xs text-muted">
                {formatDateLongID(slot.startAt, timezone)}
              </p>
              <p className="text-xs font-semibold text-ink">
                {formatTimeRangeID(new Date(slot.startAt), new Date(slot.endAt), timezone)} WIB
              </p>
            </div>
          </div>
          {summary}
          <div className="mt-3 rounded-xl border border-border bg-surface px-4 py-3 text-[11px] leading-relaxed text-muted">
            Butuh bantuan? Hubungi venue lewat WhatsApp di footer. Kami tidak meminta pembayaran
            di luar halaman Midtrans.
          </div>
        </div>
      </div>
    </div>
  );
}
