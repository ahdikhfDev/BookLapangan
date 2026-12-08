import { useState } from "react";
import type { ReactNode } from "react";
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  BarChart3,
  CalendarDays,
  ClipboardList,
  ExternalLink,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquareText,
  Settings,
  Shield,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { useLogout, useMe } from "../lib/auth";
import { cn, initials } from "../lib/utils";
import { Logo } from "../components/brand/logo";
import { Button } from "../components/ui/button";

interface NavItem {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  adminOnly?: boolean;
  end?: boolean;
}

const navSections: Array<{ title: string; items: NavItem[] }> = [
  {
    title: "Operasional",
    items: [
      { to: "/admin", label: "Hari Ini", icon: LayoutDashboard, end: true },
      { to: "/admin/jadwal", label: "Papan Jadwal", icon: CalendarDays },
      { to: "/admin/booking", label: "Booking", icon: ClipboardList },
    ],
  },
  {
    title: "Venue",
    items: [
      { to: "/admin/lapangan", label: "Lapangan & Harga", icon: Shield, adminOnly: true },
      { to: "/admin/blokir", label: "Blokir Slot", icon: CalendarDays, adminOnly: true },
    ],
  },
  {
    title: "Keuangan",
    items: [
      { to: "/admin/pembayaran", label: "Pembayaran", icon: Wallet, adminOnly: true },
      { to: "/admin/laporan", label: "Laporan", icon: BarChart3, adminOnly: true },
    ],
  },
  {
    title: "Lainnya",
    items: [
      { to: "/admin/pelanggan", label: "Pelanggan", icon: Users },
      { to: "/admin/notifikasi", label: "Notifikasi", icon: MessageSquareText, adminOnly: true },
      { to: "/admin/pengaturan", label: "Pengaturan", icon: Settings, adminOnly: true },
      { to: "/admin/audit", label: "Audit Log", icon: History, adminOnly: true },
    ],
  },
];

export function AdminLayout() {
  const { data } = useMe();
  const location = useLocation();
  const navigate = useNavigate();
  const logout = useLogout();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [userOpen, setUserOpen] = useState(false);

  const user = data?.user;
  const isAdmin = user?.role === "admin";
  const sections = navSections
    .map((section) => ({
      ...section,
      items: section.items.filter((item) => !item.adminOnly || isAdmin),
    }))
    .filter((section) => section.items.length > 0);

  const today = new Intl.DateTimeFormat("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date());

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center justify-between px-5">
        <Link to="/admin" aria-label="Arenaku admin">
          <Logo light />
        </Link>
        <button
          type="button"
          className="grid size-9 place-items-center rounded-lg text-white/60 hover:bg-white/10 lg:hidden"
          onClick={() => setMobileOpen(false)}
          aria-label="Tutup menu"
        >
          <X className="size-4" />
        </button>
      </div>
      <div className="mx-5 mb-4 flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2">
        <span className="size-1.5 rounded-full bg-lime" />
        <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-white/55">
          Dashboard venue
        </span>
      </div>
      <nav className="no-scrollbar flex-1 space-y-6 overflow-y-auto px-3 pb-4">
        {sections.map((section) => (
          <div key={section.title}>
            <p className="mb-2 px-3 text-[9px] font-bold uppercase tracking-[0.18em] text-white/30">
              {section.title}
            </p>
            <div className="space-y-1">
              {section.items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  onClick={() => setMobileOpen(false)}
                  className={({ isActive }) =>
                    cn(
                      "flex items-center gap-3 rounded-lg px-3 py-2.5 text-[13px] font-semibold transition",
                      isActive
                        ? "bg-lime text-ink shadow-[0_0_0_1px_rgba(198,242,78,0.4)]"
                        : "text-white/60 hover:bg-white/[0.06] hover:text-white",
                    )
                  }
                >
                  <item.icon className="size-4 shrink-0" />
                  {item.label}
                </NavLink>
              ))}
            </div>
          </div>
        ))}
      </nav>
      <div className="border-t border-white/10 p-3">
        <Link
          to="/"
          target="_blank"
          className="flex items-center justify-between rounded-lg px-3 py-2.5 text-[12px] font-medium text-white/50 transition hover:bg-white/[0.06] hover:text-white"
        >
          Lihat situs publik <ExternalLink className="size-3.5" />
        </Link>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-bg">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 bg-navy lg:block">{sidebar}</aside>

      {mobileOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            type="button"
            className="absolute inset-0 bg-ink/60 backdrop-blur-sm"
            aria-label="Tutup menu"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="absolute inset-y-0 left-0 w-[270px] bg-navy shadow-float">{sidebar}</aside>
        </div>
      ) : null}

      <div className="lg:pl-60">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-border bg-surface/92 px-4 backdrop-blur-xl sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              className="grid size-9 place-items-center rounded-lg border border-border text-ink lg:hidden"
              onClick={() => setMobileOpen(true)}
              aria-label="Buka menu"
            >
              <Menu className="size-4" />
            </button>
            <div className="hidden sm:block">
              <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted">
                {location.pathname === "/admin" ? "Ringkasan" : "Arenaku"}
              </p>
              <p className="text-xs font-semibold text-ink">{today}</p>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-bg px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-muted sm:hidden">
              <span className="size-1.5 rounded-full bg-lime-strong" /> Admin
            </span>
          </div>

          <div className="flex items-center gap-2">
            <Button asChild variant="outline" size="sm" className="hidden h-9 sm:inline-flex">
              <Link to="/jadwal" target="_blank">
                <ExternalLink /> Halaman publik
              </Link>
            </Button>
            <div className="relative">
              <button
                type="button"
                onClick={() => setUserOpen((value) => !value)}
                className="flex items-center gap-2.5 rounded-lg border border-border bg-surface px-2 py-1.5 transition hover:bg-bg"
                aria-expanded={userOpen}
              >
                <span className="grid size-8 place-items-center rounded-full bg-navy text-[11px] font-bold text-lime">
                  {initials(user?.name ?? "A")}
                </span>
                <span className="hidden text-left sm:block">
                  <span className="block text-xs font-semibold leading-tight text-ink">
                    {user?.name}
                  </span>
                  <span className="block text-[10px] capitalize text-muted">{user?.role}</span>
                </span>
              </button>
              {userOpen ? (
                <>
                  <button
                    type="button"
                    className="fixed inset-0 z-10 cursor-default"
                    aria-label="Tutup menu pengguna"
                    onClick={() => setUserOpen(false)}
                  />
                  <div className="absolute right-0 z-20 mt-2 w-56 rounded-xl border border-border bg-surface p-1.5 shadow-float">
                    <div className="border-b border-border px-3 py-2">
                      <p className="text-xs font-semibold">{user?.name}</p>
                      <p className="text-[11px] text-muted">{user?.email}</p>
                    </div>
                    <button
                      type="button"
                      className="mt-1 flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold text-danger hover:bg-danger-soft"
                      onClick={() => {
                        setUserOpen(false);
                        logout.mutate(undefined, {
                          onSettled: () => navigate("/admin/login"),
                        });
                      }}
                    >
                      <LogOut className="size-3.5" /> Keluar
                    </button>
                  </div>
                </>
              ) : null}
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] p-4 sm:p-6 lg:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

export function RequireAdmin({ children }: { children: ReactNode }) {
  const { data } = useMe();
  if (data?.user.role !== "admin") return <Navigate to="/admin" replace />;
  return <>{children}</>;
}
