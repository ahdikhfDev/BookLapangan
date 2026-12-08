import { Link } from "react-router-dom";
import { Clock, MapPin, MessageCircle, Phone } from "lucide-react";
import { useVenue } from "../../lib/public-data";
import { waLink } from "../../lib/utils";
import { Logo } from "../brand/logo";

export function PublicFooter() {
  const { data: venue } = useVenue();

  return (
    <footer className="bg-navy text-white">
      <div className="container-page grid gap-10 py-14 md:grid-cols-[1.4fr_1fr_1fr]">
        <div>
          <Logo light />
          <p className="mt-4 max-w-sm text-sm leading-relaxed text-white/60">
            Main tanpa rebutan jadwal. Cek slot kosong, pesan per jam, bayar DP online, dan
            datang tinggal main.
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            <a
              href={venue?.phone ? waLink(venue.phone) : "#"}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 rounded-lg bg-white/8 px-3 py-2 text-xs font-semibold text-white/80 transition hover:bg-white/12 hover:text-white"
            >
              <MessageCircle className="size-4 text-lime" /> WhatsApp venue
            </a>
            <a
              href={`tel:${venue?.phone ?? ""}`}
              className="inline-flex items-center gap-2 rounded-lg bg-white/8 px-3 py-2 text-xs font-semibold text-white/80 transition hover:bg-white/12 hover:text-white"
            >
              <Phone className="size-4 text-lime" /> {venue?.phone || "Telepon"}
            </a>
          </div>
        </div>

        <div>
          <p className="mb-4 text-[11px] font-bold uppercase tracking-[0.16em] text-lime">Jelajahi</p>
          <ul className="space-y-3 text-sm text-white/65">
            <li>
              <Link className="transition hover:text-white" to="/jadwal">
                Pilih jadwal
              </Link>
            </li>
            <li>
              <Link className="transition hover:text-white" to="/cek-booking">
                Cek booking
              </Link>
            </li>
            <li>
              <Link className="transition hover:text-white" to="/kebijakan">
                Syarat & kebijakan
              </Link>
            </li>
            <li>
              <Link className="transition hover:text-white" to="/admin/login">
                Login pengelola
              </Link>
            </li>
          </ul>
        </div>

        <div>
          <p className="mb-4 text-[11px] font-bold uppercase tracking-[0.16em] text-lime">Kunjungi</p>
          <ul className="space-y-3 text-sm text-white/65">
            <li className="flex gap-2.5">
              <MapPin className="mt-0.5 size-4 shrink-0 text-lime" />
              <span>{venue?.address || "Alamat venue"}</span>
            </li>
            <li className="flex gap-2.5">
              <Clock className="mt-0.5 size-4 shrink-0 text-lime" />
              <span>
                Setiap hari {venue?.openTime?.replace(":", ".") ?? "08.00"}–
                {venue?.closeTime?.replace(":", ".") ?? "23.00"} WIB
              </span>
            </li>
          </ul>
        </div>
      </div>
      <div className="border-t border-white/10">
        <div className="container-page flex flex-col gap-2 py-5 text-xs text-white/40 sm:flex-row sm:items-center sm:justify-between">
          <p>© {new Date().getFullYear()} Arenaku. Semua hak dilindungi.</p>
          <p>Dibuat untuk satu venue. Satu jadwal. Satu sumber kebenaran.</p>
        </div>
      </div>
    </footer>
  );
}
