import type { BookingStatus, NotificationStatus, PaymentStatus, RefundStatus } from "@arenaku/shared";
import { label } from "@arenaku/shared";
import { Badge } from "./badge";

type Tone = "neutral" | "success" | "warning" | "danger" | "info" | "lime" | "navy";

const bookingTones: Record<BookingStatus, Tone> = {
  pending_payment: "warning",
  confirmed: "success",
  completed: "neutral",
  cancelled: "danger",
  expired: "neutral",
  no_show: "danger",
};

const paymentTones: Record<PaymentStatus, Tone> = {
  pending: "warning",
  paid: "success",
  failed: "danger",
  expired: "neutral",
  refunded: "info",
  partially_refunded: "info",
};

const refundTones: Record<RefundStatus, Tone> = {
  requested: "warning",
  approved: "info",
  rejected: "danger",
  processed: "success",
};

const notificationTones: Record<NotificationStatus, Tone> = {
  queued: "warning",
  sending: "info",
  sent: "success",
  failed: "danger",
  skipped: "neutral",
};

export function StatusBadge({
  status,
  kind = "booking",
  dot = true,
  className,
}: {
  status: string;
  kind?: "booking" | "payment" | "refund" | "notification" | "generic";
  dot?: boolean;
  className?: string;
}) {
  const tones =
    kind === "payment"
      ? paymentTones
      : kind === "refund"
        ? refundTones
        : kind === "notification"
          ? notificationTones
          : kind === "booking"
            ? bookingTones
            : ({} as Record<string, Tone>);
  const tone = (tones as Record<string, Tone>)[status] ?? "neutral";
  return (
    <Badge tone={tone} dot={dot} className={className}>
      {label(status)}
    </Badge>
  );
}
