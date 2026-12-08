import { formatTimeID, type AvailabilitySlot } from "@arenaku/shared";
import { Lock, MoonStar } from "lucide-react";
import { cn } from "../../lib/utils";
import { Money } from "../ui/money";

const labels: Record<AvailabilitySlot["status"], string> = {
  available: "Tersedia",
  booked: "Terisi",
  closed: "Diblokir",
  past: "Lewat",
};

export function SlotButton({
  slot,
  courtName,
  timezone,
  selected,
  onSelect,
  disabled,
}: {
  slot: AvailabilitySlot;
  courtName: string;
  timezone: string;
  selected: boolean;
  onSelect: () => void;
  disabled?: boolean;
}) {
  const start = new Date(slot.startAt);
  const end = new Date(slot.endAt);
  const isAvailable = slot.status === "available" && !disabled;
  const timeLabel = formatTimeID(start, timezone);

  return (
    <button
      type="button"
      disabled={!isAvailable}
      aria-pressed={selected}
      aria-label={`${courtName}, ${formatTimeID(start, timezone)}–${formatTimeID(
        end,
        timezone,
      )}, ${labels[slot.status]}, Rp${slot.price.toLocaleString("id-ID")}`}
      onClick={onSelect}
      className={cn(
        "group flex min-h-16 w-full items-center justify-between gap-3 rounded-lg border px-3.5 py-3 text-left transition",
        selected
          ? "border-lime-strong bg-lime text-ink shadow-[0_0_0_2px_rgba(168,217,46,0.25)]"
          : isAvailable
            ? "border-border bg-surface text-ink hover:border-navy/30 hover:bg-white hover:shadow-sm"
            : "cursor-not-allowed border-border/70 bg-bg text-muted/60",
      )}
    >
      <span className="min-w-0">
        <span className="flex items-center gap-1.5">
          <span className="font-display text-base font-bold tabular">{timeLabel}</span>
          {slot.status === "booked" ? <Lock className="size-3" /> : null}
        </span>
        <span className="mt-0.5 block truncate text-[10px] font-semibold uppercase tracking-wide">
          {isAvailable ? (selected ? "Dipilih" : labels.available) : labels[slot.status]}
        </span>
      </span>
      <span className="flex shrink-0 items-center gap-1.5">
        {slot.status === "available" ? (
          <MoonStar className="size-3.5 opacity-0 transition group-hover:opacity-40" />
        ) : null}
        <Money amount={slot.price} className={cn("text-xs font-bold", !isAvailable && "opacity-50")} />
      </span>
    </button>
  );
}
