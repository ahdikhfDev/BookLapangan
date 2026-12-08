import { useEffect, useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { CalendarDays, Menu, Search, X } from "lucide-react";
import { Logo } from "../brand/logo";
import { Button } from "../ui/button";
import { cn } from "../../lib/utils";

const navItems = [
  { to: "/jadwal", label: "Jadwal" },
  { to: "/#lapangan", label: "Lapangan" },
  { to: "/kebijakan", label: "Kebijakan" },
];

export function PublicHeader() {
  const location = useLocation();
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const isLanding = location.pathname === "/";

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    setOpen(false);
  }, [location.pathname, location.hash]);

  const transparent = isLanding && !scrolled;
  return (
    <header
      className={cn(
        "fixed inset-x-0 top-0 z-40 transition-all duration-300",
        transparent
          ? "bg-transparent"
          : "border-b border-border/80 bg-surface/92 shadow-[0_1px_0_rgba(11,18,32,0.02)] backdrop-blur-xl",
      )}
    >
      <div className="container-page flex h-16 items-center justify-between gap-4">
        <Link to="/" aria-label="Arenaku — beranda">
          <Logo light={transparent} />
        </Link>

        <nav className="hidden items-center gap-1 lg:flex">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={cn(
                "rounded-lg px-3.5 py-2 text-sm font-medium transition",
                transparent
                  ? "text-white/75 hover:bg-white/10 hover:text-white"
                  : "text-muted hover:bg-ink/5 hover:text-ink",
              )}
            >
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="hidden items-center gap-2.5 lg:flex">
          <Button
            asChild
            variant={transparent ? "outline" : "outline"}
            size="sm"
            className={cn(
              "h-10",
              transparent && "border-white/25 bg-white/5 text-white hover:bg-white/10",
            )}
          >
            <Link to="/cek-booking">
              <Search /> Cek Booking
            </Link>
          </Button>
          <Button asChild size="sm" className="h-10">
            <Link to="/jadwal">
              <CalendarDays /> Pesan Sekarang
            </Link>
          </Button>
        </div>

        <button
          type="button"
          className={cn(
            "grid size-10 place-items-center rounded-lg transition lg:hidden",
            transparent ? "text-white hover:bg-white/10" : "text-ink hover:bg-ink/5",
          )}
          aria-label={open ? "Tutup menu" : "Buka menu"}
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
        >
          {open ? <X /> : <Menu />}
        </button>
      </div>

      {open ? (
        <div className="border-t border-border bg-surface px-4 pb-5 pt-3 shadow-card lg:hidden">
          <nav className="flex flex-col">
            {[...navItems, { to: "/cek-booking", label: "Cek Booking" }].map((item) => (
              <Link
                key={item.to}
                to={item.to}
                className="rounded-lg px-2 py-3 text-sm font-semibold text-ink hover:bg-bg"
              >
                {item.label}
              </Link>
            ))}
          </nav>
          <Button asChild className="mt-3 w-full">
            <Link to="/jadwal">
              <CalendarDays /> Pesan Sekarang
            </Link>
          </Button>
        </div>
      ) : null}
    </header>
  );
}
