import { cn } from "../../lib/utils";

export function Logo({ light = false, className }: { light?: boolean; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <span className="grid size-9 place-items-center rounded-[11px] bg-navy ring-1 ring-white/10">
        <svg viewBox="0 0 32 32" className="size-6" aria-hidden="true">
          <rect x="4" y="4" width="24" height="24" rx="4" fill="none" stroke="#C6F24E" strokeWidth="2" />
          <line x1="16" y1="4" x2="16" y2="28" stroke="#C6F24E" strokeWidth="1.4" opacity=".65" />
          <circle cx="16" cy="16" r="4.6" fill="none" stroke="#C6F24E" strokeWidth="1.8" />
        </svg>
      </span>
      <span className="flex items-baseline gap-0.5">
        <span
          className={cn(
            "font-display text-[19px] font-extrabold tracking-[-0.04em]",
            light ? "text-white" : "text-ink",
          )}
        >
          arenaku
        </span>
        <span className="size-1.5 rounded-full bg-lime" aria-hidden="true" />
      </span>
    </span>
  );
}
