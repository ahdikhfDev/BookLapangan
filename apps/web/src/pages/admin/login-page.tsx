import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  LayoutDashboard,
  LockKeyhole,
  ShieldCheck,
} from "lucide-react";
import { useLogin } from "../../lib/auth";
import { ApiError } from "../../lib/api";
import { Logo } from "../../components/brand/logo";
import { Button } from "../../components/ui/button";
import { Checkbox, Field, Input } from "../../components/ui/input";
import { ErrorBanner } from "../../components/ui/feedback";

const schema = z.object({
  email: z.string().trim().email("Email tidak valid"),
  password: z.string().min(1, "Password wajib diisi"),
  remember: z.boolean(),
});
type FormValues = z.infer<typeof schema>;

export function LoginPage() {
  const login = useLogin();
  const navigate = useNavigate();
  const location = useLocation();
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { email: "", password: "", remember: false },
  });

  const submit = form.handleSubmit(async (values) => {
    setError(null);
    try {
      await login.mutateAsync(values);
      const from = (location.state as { from?: string } | null)?.from;
      navigate(from && from.startsWith("/admin") ? from : "/admin", { replace: true });
    } catch (err) {
      if (err instanceof ApiError) setError(err.message);
      else setError("Tidak bisa terhubung ke server. Coba lagi.");
    }
  });

  return (
    <div className="grid min-h-screen bg-bg lg:grid-cols-[1.05fr_0.95fr]">
      <div className="relative hidden flex-col justify-between overflow-hidden bg-navy p-10 text-white lg:flex">
        <div className="absolute inset-0 hero-grid opacity-70" />
        <div className="absolute -left-20 bottom-24 size-80 rounded-full bg-lime/10 blur-[100px]" />
        <div className="relative">
          <Logo light />
          <div className="mt-16 max-w-md">
            <span className="inline-flex items-center gap-2 rounded-full border border-white/12 bg-white/[0.06] px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-white/60">
              <span className="size-1.5 rounded-full bg-lime" /> Panel pengelola
            </span>
            <h1 className="mt-5 font-display text-[44px] font-extrabold leading-[1.05] tracking-[-0.035em]">
              Satu dashboard
              <br />
              untuk <span className="text-lime">semua jadwal.</span>
            </h1>
            <p className="mt-5 text-sm leading-relaxed text-white/55">
              Pantau booking hari ini, catat pelunasan, blokir slot maintenance, dan tutup hari
              tanpa buku catatan terpisah.
            </p>
          </div>
        </div>

        <div className="relative grid gap-3">
          {[
            { icon: LayoutDashboard, text: "Papan jadwal semua lapangan dalam satu layar" },
            { icon: ShieldCheck, text: "Setiap perubahan uang dan jadwal masuk audit log" },
            { icon: LockKeyhole, text: "Akses admin dan staff dipisah sesuai peran" },
          ].map((item) => (
            <div
              key={item.text}
              className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3"
            >
              <item.icon className="size-4 text-lime" />
              <span className="text-xs text-white/65">{item.text}</span>
            </div>
          ))}
        </div>

        <p className="relative text-[10px] text-white/30">
          Arenaku · Panel internal venue. Jangan bagikan akses akun.
        </p>
      </div>

      <div className="flex flex-col justify-center px-5 py-10 sm:px-10 lg:px-16">
        <div className="mx-auto w-full max-w-sm">
          <div className="lg:hidden">
            <Logo />
          </div>
          <Link
            to="/"
            className="mt-8 inline-flex items-center gap-1.5 text-xs font-semibold text-muted transition hover:text-ink lg:mt-0"
          >
            <ArrowLeft className="size-3.5" /> Kembali ke situs
          </Link>
          <h2 className="mt-6 font-display text-3xl font-extrabold tracking-tight">Masuk ke panel</h2>
          <p className="mt-2 text-sm text-muted">
            Gunakan akun admin atau staff yang diberikan pengelola venue.
          </p>

          <form className="mt-7 space-y-4" onSubmit={submit} noValidate>
            {error ? <ErrorBanner>{error}</ErrorBanner> : null}
            <Field label="Email" htmlFor="email" error={form.formState.errors.email?.message}>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                placeholder="admin@arenaku.local"
                autoFocus
                {...form.register("email")}
              />
            </Field>
            <Field label="Password" htmlFor="password" error={form.formState.errors.password?.message}>
              <div className="relative">
                <Input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  placeholder="••••••••••••"
                  className="pr-11"
                  {...form.register("password")}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((value) => !value)}
                  className="absolute right-1 top-1 grid size-9 place-items-center rounded-lg text-muted hover:bg-bg"
                  aria-label={showPassword ? "Sembunyikan password" : "Tampilkan password"}
                >
                  {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
            </Field>

            <label className="flex cursor-pointer items-center gap-2.5 text-xs text-muted">
              <Checkbox {...form.register("remember")} />
              Ingat saya di perangkat ini
            </label>

            <Button type="submit" size="lg" className="w-full" loading={login.isPending}>
              Masuk <ArrowRight />
            </Button>
          </form>

          <div className="mt-6 rounded-xl border border-border bg-surface px-4 py-3 text-[11px] leading-relaxed text-muted">
            <p className="font-semibold text-ink">Lupa password?</p>
            <p className="mt-1">
              Tidak ada reset lewat email di MVP. Hubungi admin lain atau jalankan{" "}
              <code className="rounded bg-ink/5 px-1 py-0.5 text-[10px]">
                npm run user:reset-password
              </code>{" "}
              di server.
            </p>
          </div>

          {import.meta.env.DEV ? (
            <p className="mt-5 rounded-lg bg-lime/20 px-3 py-2 text-[10px] leading-relaxed text-ink/70">
              Akun demo lokal: <strong>admin@arenaku.local</strong> /{" "}
              <strong>arenaku-admin-2026</strong> — staff: <strong>staff@arenaku.local</strong> /{" "}
              <strong>arenaku-staff-2026</strong>.
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
