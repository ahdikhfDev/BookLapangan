import { formatIDR } from "@arenaku/shared";
import { cn } from "../../lib/utils";

export function Money({
  amount,
  className,
  suffix,
}: {
  amount: number | null | undefined;
  className?: string;
  suffix?: string;
}) {
  return (
    <span className={cn("tabular tracking-tight", className)}>
      {formatIDR(amount)}
      {suffix ? <span className="ml-1 text-[0.7em] font-medium text-muted">{suffix}</span> : null}
    </span>
  );
}
