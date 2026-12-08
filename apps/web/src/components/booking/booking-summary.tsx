import {
  formatDateLongID,
  formatTimeRangeID,
} from "@arenaku/shared";
import { CalendarDays, Clock3, MapPin } from "lucide-react";
import { Money } from "../ui/money";
import { cn } from "../../lib/utils";

export function BookingSummary({
  courtName,
  startAt,
  endAt,
  totalPrice,
  depositAmount,
  paidAmount = 0,
  remainingAmount,
  timezone,
  title = "Ringkasan booking",
  className,
}: {
  courtName: string;
  startAt: string | Date;
  endAt: string | Date;
  totalPrice: number;
  depositAmount: number;
  paidAmount?: number;
  remainingAmount: number;
  timezone: string;
  title?: string;
  className?: string;
}) {
  const start = typeof startAt === "string" ? new Date(startAt) : startAt;
  const end = typeof endAt === "string" ? new Date(endAt) : endAt;

  return (
    <div className={cn("overflow-hidden rounded-2xl bg-navy text-white shadow-float", className)}>
      <div className="border-b border-white/10 px-5 py-4">
        <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-lime">{title}</p>
        <p className="mt-1 font-display text-xl font-bold">{courtName}</p>
        <div className="mt-3 space-y-1.5 text-xs text-white/65">
          <p className="flex items-center gap-2">
            <CalendarDays className="size-3.5 text-lime" />
            {formatDateLongID(start, timezone)}
          </p>
          <p className="flex items-center gap-2">
            <Clock3 className="size-3.5 text-lime" />
            {formatTimeRangeID(start, end, timezone)} WIB
          </p>
        </div>
      </div>

      <div className="space-y-2.5 px-5 py-4 text-sm">
        <div className="flex items-center justify-between text-white/55">
          <span>Harga lapangan</span>
          <Money amount={totalPrice} className="text-white" />
        </div>
        <div className="flex items-center justify-between text-white/55">
          <span>DP online</span>
          <Money amount={depositAmount} className="text-lime" />
        </div>
        {paidAmount > 0 ? (
          <div className="flex items-center justify-between text-white/55">
            <span>Sudah dibayar</span>
            <Money amount={paidAmount} className="text-white" />
          </div>
        ) : null}
        <div className="flex items-end justify-between border-t border-white/10 pt-3">
          <span className="text-xs font-medium text-white/55">Sisa di venue</span>
          <Money amount={remainingAmount} className="font-display text-xl font-bold text-lime" />
        </div>
      </div>
      <div className="flex items-start gap-2 border-t border-white/10 bg-white/[0.04] px-5 py-3 text-[11px] leading-relaxed text-white/45">
        <MapPin className="mt-0.5 size-3 shrink-0 text-lime" />
        Harga sudah termasuk fasilitas lapangan. Pembayaran sisa dilakukan di venue (tunai/QRIS
        statis).
      </div>
    </div>
  );
}
