import { Link } from "react-router-dom";
import { CalendarX2, Clock3, CreditCard, MessageCircle, ShieldCheck } from "lucide-react";
import { useVenue } from "../../lib/public-data";
import { MarkdownLite } from "../../components/public/markdown-lite";
import { Button } from "../../components/ui/button";
import { Skeleton } from "../../components/ui/feedback";
import { Badge } from "../../components/ui/badge";

export function PolicyPage() {
  const { data: venue, isLoading } = useVenue();

  return (
    <>
      <section className="border-b border-border bg-surface">
        <div className="container-page py-12 sm:py-16">
          <Badge tone="navy" dot>
            Kebijakan venue
          </Badge>
          <h1 className="mt-4 max-w-2xl text-balance font-display text-3xl font-extrabold tracking-tight sm:text-[42px]">
            Aturan main yang jelas, sebelum kamu bayar.
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted sm:text-base">
            Kami menulis kebijakan ini supaya tidak ada kejutan: soal DP, pembatalan, refund,
            keterlambatan, dan WhatsApp.
          </p>
        </div>
      </section>

      <div className="container-page grid gap-8 py-10 lg:grid-cols-[1fr_320px]">
        <article className="rounded-2xl border border-border bg-surface p-6 shadow-card sm:p-8">
          {isLoading ? (
            <div className="space-y-3">
              <Skeleton className="h-8 w-2/3" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-5/6" />
              <Skeleton className="h-4 w-4/6" />
            </div>
          ) : (
            <MarkdownLite text={venue?.termsText || "Kebijakan venue belum diisi."} />
          )}
        </article>

        <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
          <div className="rounded-2xl border border-border bg-surface p-5 shadow-card">
            <h2 className="font-display text-base font-bold">Ringkasan cepat</h2>
            <ul className="mt-3 space-y-3 text-xs leading-relaxed text-muted">
              <li className="flex gap-2.5">
                <CreditCard className="mt-0.5 size-4 shrink-0 text-lime-strong" />
                DP {venue?.depositPercent ?? 50}% dibayar online, sisa di venue. DP dibulatkan ke
                bawah ke kelipatan Rp1.000.
              </li>
              <li className="flex gap-2.5">
                <CalendarX2 className="mt-0.5 size-4 shrink-0 text-lime-strong" />
                Batal minimal {venue?.cancelCutoffHours ?? 18} jam sebelum jadwal untuk refund DP
                penuh (diproses manual).
              </li>
              <li className="flex gap-2.5">
                <Clock3 className="mt-0.5 size-4 shrink-0 text-lime-strong" />
                Datang 10 menit lebih awal. No-show setelah 15 menit membuat DP hangus.
              </li>
              <li className="flex gap-2.5">
                <MessageCircle className="mt-0.5 size-4 shrink-0 text-lime-strong" />
                WhatsApp hanya untuk konfirmasi & pengingat, setelah kamu setuju. Balas STOP untuk
                berhenti.
              </li>
              <li className="flex gap-2.5">
                <ShieldCheck className="mt-0.5 size-4 shrink-0 text-lime-strong" />
                Kami tidak pernah meminta pembayaran di luar halaman Midtrans resmi.
              </li>
            </ul>
          </div>

          <div className="rounded-2xl bg-navy p-5 text-white">
            <p className="font-display text-base font-bold">Masih ada pertanyaan?</p>
            <p className="mt-1 text-xs leading-relaxed text-white/55">
              Hubungi pengelola {venue?.name ?? "venue"} lewat WhatsApp. Sertakan kode booking jika
              sudah memesan.
            </p>
            <Button asChild size="sm" className="mt-3 w-full">
              <a
                href={`https://wa.me/${(venue?.phone ?? "").replace(/\D/g, "")}`}
                target="_blank"
                rel="noreferrer"
              >
                <MessageCircle /> Hubungi venue
              </a>
            </Button>
          </div>

          <Button asChild variant="outline" className="w-full">
            <Link to="/jadwal">Lihat jadwal kosong</Link>
          </Button>
        </aside>
      </div>
    </>
  );
}
