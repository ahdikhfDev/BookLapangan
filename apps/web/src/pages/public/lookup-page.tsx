import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowRight, KeyRound, Search, ShieldCheck, Ticket } from "lucide-react";
import { bookingCodeSchema } from "@arenaku/shared";
import type { ApiEnvelope, PublicBooking } from "@arenaku/shared";
import { ApiError, api } from "../../lib/api";
import { queryClient, queryKeys } from "../../lib/query-client";
import { Button } from "../../components/ui/button";
import { Field, Input } from "../../components/ui/input";
import { ErrorBanner } from "../../components/ui/feedback";

export function LookupPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [code, setCode] = useState(searchParams.get("code")?.toUpperCase() ?? "");
  const [last4, setLast4] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<{ code?: string; last4?: string }>({});

  const mutation = useMutation({
    mutationFn: async () => {
      const parsed = bookingCodeSchema.safeParse(code);
      if (!parsed.success) {
        setFieldError({ code: "Kode booking harus 8 karakter." });
        throw new ApiError({ code: "VALIDATION_ERROR", message: "Kode booking tidak valid.", status: 422 });
      }
      if (!/^\d{4}$/.test(last4)) {
        setFieldError({ last4: "Masukkan 4 digit terakhir nomor HP." });
        throw new ApiError({ code: "VALIDATION_ERROR", message: "4 digit HP belum benar.", status: 422 });
      }
      setFieldError({});
      return api<ApiEnvelope<PublicBooking>>("/api/public/bookings/lookup", {
        method: "POST",
        body: { code: parsed.data, phoneLast4: last4 },
      });
    },
    onSuccess: async (result) => {
      queryClient.setQueryData(queryKeys.booking(result.data.code), result.data);
      toast.success("Booking ditemukan.");
      navigate(`/booking/${result.data.code}`);
    },
    onError: (err) => {
      if (err instanceof ApiError) {
        if (err.code === "BOOKING_NOT_FOUND") setError(err.message);
        else if (err.code === "RATE_LIMITED") setError(err.message);
        else setError(err.message);
      } else {
        setError("Tidak bisa terhubung ke server. Coba lagi.");
      }
    },
  });

  return (
    <div className="container-page py-10 sm:py-16">
      <div className="mx-auto grid max-w-4xl overflow-hidden rounded-3xl border border-border bg-surface shadow-card md:grid-cols-[0.9fr_1.1fr]">
        <div className="relative hidden flex-col justify-between bg-navy p-8 text-white md:flex">
          <div className="absolute inset-0 hero-grid opacity-60" />
          <div className="relative">
            <span className="grid size-12 place-items-center rounded-2xl bg-lime text-ink">
              <Ticket className="size-6" />
            </span>
            <h1 className="mt-6 font-display text-3xl font-extrabold leading-tight tracking-tight">
              Tiketmu ada di sini.
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-white/60">
              Masukkan kode booking dan 4 digit terakhir nomor HP. Tidak perlu akun, tidak perlu
              password.
            </p>
          </div>
          <div className="relative space-y-3 border-t border-white/10 pt-5 text-xs text-white/55">
            <p className="flex items-start gap-2">
              <ShieldCheck className="mt-0.5 size-4 shrink-0 text-lime" />
              Verifikasi ini memastikan hanya kamu yang bisa melihat detail booking.
            </p>
            <p className="flex items-start gap-2">
              <KeyRound className="mt-0.5 size-4 shrink-0 text-lime" />
              Akses berlaku 24 jam di browser ini. Kode booking dikirim lewat WhatsApp setelah
              pembayaran.
            </p>
          </div>
        </div>

        <div className="p-6 sm:p-9">
          <div className="md:hidden">
            <span className="grid size-11 place-items-center rounded-xl bg-navy text-lime">
              <Ticket className="size-5" />
            </span>
          </div>
          <p className="mt-4 text-[11px] font-bold uppercase tracking-[0.16em] text-muted md:mt-0">
            Cek status
          </p>
          <h2 className="mt-1 font-display text-2xl font-extrabold tracking-tight sm:text-3xl">
            Buka booking kamu
          </h2>
          <p className="mt-2 text-sm text-muted">
            Gunakan kode 8 karakter yang muncul setelah booking dibuat.
          </p>

          <form
            className="mt-6 space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              setError(null);
              mutation.mutate();
            }}
            noValidate
          >
            {error ? <ErrorBanner>{error}</ErrorBanner> : null}

            <Field label="Kode booking" htmlFor="code" error={fieldError.code}>
              <Input
                id="code"
                value={code}
                onChange={(event) =>
                  setCode(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8))
                }
                placeholder="7F3K9Q2M"
                autoComplete="off"
                autoCapitalize="characters"
                className="font-display text-lg font-bold tracking-[0.18em]"
                maxLength={8}
                aria-invalid={Boolean(fieldError.code)}
              />
            </Field>

            <Field
              label="4 digit terakhir nomor HP"
              htmlFor="last4"
              error={fieldError.last4}
              hint="Contoh: nomor 081234567890 → 7890"
            >
              <Input
                id="last4"
                value={last4}
                onChange={(event) => setLast4(event.target.value.replace(/\D/g, "").slice(0, 4))}
                placeholder="••••"
                inputMode="numeric"
                autoComplete="off"
                className="text-center font-display text-2xl tracking-[0.5em]"
                maxLength={4}
                aria-invalid={Boolean(fieldError.last4)}
              />
            </Field>

            <Button
              type="submit"
              size="lg"
              className="w-full"
              loading={mutation.isPending}
              disabled={code.length !== 8 || last4.length !== 4}
            >
              <Search /> Cari booking
            </Button>
          </form>

          <div className="mt-6 flex items-center justify-between border-t border-border pt-4 text-xs">
            <span className="text-muted">Belum pernah booking?</span>
            <Link to="/jadwal" className="inline-flex items-center gap-1 font-semibold text-info">
              Pesan sekarang <ArrowRight className="size-3.5" />
            </Link>
          </div>
        </div>
      </div>

      <p className="mx-auto mt-5 max-w-md text-center text-[11px] leading-relaxed text-muted">
        Demi keamanan, percobaan lookup dibatasi 10 kali per 10 menit. Jika lupa kode booking,
        hubungi admin venue dengan menyebutkan nama dan nomor HP yang dipakai.
      </p>
    </div>
  );
}
