import { calendarDateToUTCMidnight, formatWeekdayID } from "@arenaku/shared";
import { cn } from "../../lib/utils";

function dayNumber(dateISO: string): string {
  return new Intl.DateTimeFormat("id-ID", { day: "numeric", timeZone: "UTC" }).format(
    calendarDateToUTCMidnight(dateISO),
  );
}

function monthShort(dateISO: string): string {
  return new Intl.DateTimeFormat("id-ID", { month: "short", timeZone: "UTC" }).format(
    calendarDateToUTCMidnight(dateISO),
  );
}

export function DateStrip({
  dates,
  selected,
  onSelect,
  today,
  className,
}: {
  dates: string[];
  selected: string;
  onSelect: (date: string) => void;
  today: string;
  className?: string;
}) {
  return (
    <div className={cn("no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0", className)}>
      {dates.map((date) => {
        const active = date === selected;
        const isToday = date === today;
        return (
          <button
            key={date}
            type="button"
            onClick={() => onSelect(date)}
            aria-pressed={active}
            className={cn(
              "relative flex min-w-[68px] flex-col items-center gap-0.5 rounded-xl border px-3 py-2.5 transition",
              active
                ? "border-navy bg-navy text-white shadow-sm"
                : "border-border bg-surface text-ink hover:border-navy/30 hover:bg-white",
            )}
          >
            <span
              className={cn(
                "text-[10px] font-bold uppercase tracking-[0.08em]",
                active ? "text-lime" : "text-muted",
              )}
            >
              {formatWeekdayID(date)}
            </span>
            <span className="font-display text-lg font-bold leading-tight tabular">{dayNumber(date)}</span>
            <span className={cn("text-[10px]", active ? "text-white/60" : "text-muted")}>
              {monthShort(date)}
            </span>
            {isToday ? (
              <span
                className={cn(
                  "absolute right-2 top-2 size-1.5 rounded-full",
                  active ? "bg-lime" : "bg-lime-strong",
                )}
                aria-label="Hari ini"
              />
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
