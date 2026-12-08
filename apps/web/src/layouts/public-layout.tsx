import { useEffect } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { PublicHeader } from "../components/public/public-header";
import { PublicFooter } from "../components/public/public-footer";
import { cn } from "../lib/utils";

export function PublicLayout() {
  const location = useLocation();
  const isLanding = location.pathname === "/";

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
  }, [location.pathname]);

  useEffect(() => {
    if (!location.hash) return;
    const target = document.querySelector(location.hash);
    if (target) {
      target.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [location.hash, location.pathname]);

  return (
    <div className="flex min-h-screen flex-col">
      <PublicHeader />
      <main className={cn("flex-1", !isLanding && "pt-16")}>
        <Outlet />
      </main>
      <PublicFooter />
    </div>
  );
}
