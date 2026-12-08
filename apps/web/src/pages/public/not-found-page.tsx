import { Link } from "react-router-dom";
import { ArrowLeft, Compass, Home, Search } from "lucide-react";
import { Button } from "../../components/ui/button";

export function NotFoundPage() {
  return (
    <div className="container-page py-20 sm:py-28">
      <div className="mx-auto max-w-lg text-center">
        <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-navy text-lime">
          <Compass className="size-7" />
        </span>
        <p className="mt-6 font-display text-[64px] font-extrabold leading-none tracking-tighter text-ink/10">
          404
        </p>
        <h1 className="-mt-3 font-display text-2xl font-extrabold tracking-tight sm:text-3xl">
          Halaman tidak ditemukan
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          Link mungkin sudah berubah atau salah ketik. Kamu bisa kembali ke beranda atau langsung
          cek jadwal.
        </p>
        <div className="mt-6 flex flex-col justify-center gap-2 sm:flex-row">
          <Button asChild>
            <Link to="/">
              <Home /> Ke beranda
            </Link>
          </Button>
          <Button asChild variant="outline">
            <Link to="/jadwal">
              <Search /> Lihat jadwal
            </Link>
          </Button>
        </div>
      </div>
    </div>
  );
}

export function RouteErrorPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-bg px-4">
      <div className="w-full max-w-md rounded-3xl border border-border bg-surface p-8 text-center shadow-card">
        <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-danger-soft text-danger">
          <Compass className="size-7" />
        </span>
        <h1 className="mt-5 font-display text-2xl font-extrabold tracking-tight">
          Ada yang tidak beres
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          Halaman gagal dimuat. Coba kembali, atau buka beranda. Jika masalah berlanjut, hubungi
          pengelola venue.
        </p>
        <div className="mt-6 flex flex-col justify-center gap-2 sm:flex-row">
          <Button onClick={() => window.location.reload()}>Coba lagi</Button>
          <Button asChild variant="outline">
            <Link to="/">
              <ArrowLeft /> Beranda
            </Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
