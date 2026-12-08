import { useEffect, useState } from "react";
import { formatCountdown } from "@arenaku/shared";
import { Clock } from "lucide-react";
import { cn } from "../../lib/utils";

export function CountdownHold({
  holdUntil,
  className,
  onExpire,
  label = "Slot ditahan",
}: {
  holdUntil: string;
  className?: string;
  onExpire?: () => void;
  label?: string;
}) {
  const [remaining, setRemaining] = useState(() => new Date(holdUntil).getTime() - Date.now());

  useEffect(() => {
    const tick = () => {
      const value = new Date(holdUntil).getTime() - Date.now();
      setRemaining(value);
      if (value <= 0) onExpire?.();
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [holdUntil]);

  const expired = remaining <= 0;
  return (
    <div
      className={cn(
        "flex items-center justify-between gap-3 rounded-xl px-4 py-3",
        expired ? "bg-danger-soft text-danger" : "bg-warning-soft text-ink",
        className,
      )}
    >
      <span className="inline-flex items-center gap-2 text-xs font-semibold">
        <Clock className="size-4" />
        {expired ? "Waktu penahanan habis" : label}
      </span>
      <span
        className={cn("tabular text-lg font-bold", expired ? "text-danger" : "text-warning")}
        role="timer"
        aria-label={expired ? "Waktu penahanan habis" : `Sisa waktu ${formatCountdown(remaining)}`}
      >
        {expired ? "00:00" : formatCountdown(remaining)}
      </span>
    </div>
  );
}
