import { cn } from "../../lib/utils";

/** Stylised top-down court, used when a court has no photo. */
export function CourtVisual({
  name,
  className,
  compact = false,
  showName = true,
}: {
  name: string;
  className?: string;
  compact?: boolean;
  showName?: boolean;
}) {
  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-xl bg-navy",
        className ?? "aspect-[4/3]",
      )}
      aria-hidden="true"
    >
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_10%,rgba(198,242,78,0.18),transparent_55%)]" />
      <div className="absolute inset-0 hero-grid opacity-60" />
      <svg
        viewBox="0 0 400 300"
        className="absolute inset-0 h-full w-full"
        preserveAspectRatio="xMidYMid slice"
      >
        <g stroke="#C6F24E" strokeOpacity="0.55" fill="none">
          <rect x="52" y="34" width="296" height="232" rx="4" strokeWidth="2" />
          <line x1="200" y1="34" x2="200" y2="266" strokeWidth="2" />
          <circle cx="200" cy="150" r="38" strokeWidth="2" />
          <circle cx="200" cy="150" r="3.5" fill="#C6F24E" stroke="none" />
          <rect x="52" y="100" width="34" height="100" strokeWidth="1.6" />
          <rect x="314" y="100" width="34" height="100" strokeWidth="1.6" />
          <path d="M52 100h-18v100h18" strokeWidth="1.2" opacity=".6" />
          <path d="M348 100h18v100h-18" strokeWidth="1.2" opacity=".6" />
        </g>
      </svg>
      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-navy via-navy/80 to-transparent p-4 pt-14">
        {showName ? (
          <p
            className={cn(
              "font-display font-bold text-white",
              compact ? "text-base" : "text-xl",
            )}
          >
            {name}
          </p>
        ) : null}
        {compact ? null : (
          <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-lime">
            Futsal · Outdoor
          </p>
        )}
      </div>
    </div>
  );
}
