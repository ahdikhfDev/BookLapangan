import type { ReactNode } from "react";
import { addDaysISO, formatDateLongID } from "@arenaku/shared";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "../../lib/utils";
import { Button } from "../ui/button";
import { Money } from "../ui/money";

export function StatCard({
  label,
  value,
  hint,
  icon,
  tone = "default",
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon?: ReactNode;
  tone?: "default" | "lime" | "warning" | "danger" | "navy";
}) {
  return (
    <div
      className={cn(
        "rounded-2xl border p-5 shadow-card",
        tone === "lime"
          ? "border-lime-strong/40 bg-lime"
          : tone === "navy"
            ? "border-navy bg-navy text-white"
            : tone === "warning"
              ? "border-warning/20 bg-warning-soft"
              : tone === "danger"
                ? "border-danger/15 bg-danger-soft"
                : "border-border bg-surface",
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <p
          className={cn(
            "text-[10px] font-bold uppercase tracking-[0.13em]",
            tone === "navy" ? "text-white/50" : "text-muted",
          )}
        >
          {label}
        </p>
        {icon ? (
          <span
            className={cn(
              "grid size-8 place-items-center rounded-lg",
              tone === "lime"
                ? "bg-ink/10 text-ink"
                : tone === "navy"
                  ? "bg-white/10 text-lime"
                  : "bg-ink/5 text-ink",
            )}
          >
            {icon}
          </span>
        ) : null}
      </div>
      <div
        className={cn(
          "mt-3 font-display text-[28px] font-extrabold leading-none tracking-tight tabular",
          tone === "navy" ? "text-white" : "text-ink",
        )}
      >
        {value}
      </div>
      {hint ? (
        <p
          className={cn(
            "mt-2 text-[11px] leading-relaxed",
            tone === "navy" ? "text-white/45" : "text-muted",
          )}
        >
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function MoneyStat({ amount, className }: { amount: number; className?: string }) {
  return <Money amount={amount} className={className} />;
}

export function DateNav({
  date,
  onChange,
  timezone,
  today,
  className,
}: {
  date: string;
  onChange: (date: string) => void;
  timezone: string;
  today: string;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-wrap items-center gap-2", className)}>
      <div className="flex items-center rounded-lg border border-border bg-surface">
        <button
          type="button"
          className="grid size-9 place-items-center rounded-l-lg text-muted hover:bg-bg hover:text-ink"
          onClick={() => onChange(addDaysISO(date, -1))}
          aria-label="Hari sebelumnya"
        >
          <ChevronLeft className="size-4" />
        </button>
        <div className="flex h-9 items-center gap-2 border-x border-border px-3 text-xs font-semibold">
          <CalendarDays className="size-3.5 text-muted" />
          {formatDateLongID(date, timezone)}
        </div>
        <button
          type="button"
          className="grid size-9 place-items-center rounded-r-lg text-muted hover:bg-bg hover:text-ink"
          onClick={() => onChange(addDaysISO(date, 1))}
          aria-label="Hari berikutnya"
        >
          <ChevronRight className="size-4" />
        </button>
      </div>
      <Button variant="outline" size="sm" className="h-9" onClick={() => onChange(today)}>
        Hari ini
      </Button>
    </div>
  );
}

export function SectionHeader({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 className="font-display text-lg font-bold text-ink">{title}</h2>
        {description ? <p className="mt-0.5 text-xs text-muted">{description}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function ProgressBar({
  value,
  tone = "lime",
  className,
}: {
  value: number;
  tone?: "lime" | "warning" | "danger" | "navy";
  className?: string;
}) {
  const color =
    tone === "warning"
      ? "bg-warning"
      : tone === "danger"
        ? "bg-danger"
        : tone === "navy"
          ? "bg-navy"
          : "bg-lime-strong";
  return (
    <div className={cn("h-2 w-full overflow-hidden rounded-full bg-ink/8", className)}>
      <div
        className={cn("h-full rounded-full transition-all", color)}
        style={{ width: `${Math.min(100, Math.max(0, value))}%` }}
      />
    </div>
  );
}
