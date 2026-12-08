import type {
  BookingSource,
  BookingStatus,
  DayType,
  NotificationStatus,
  NotificationTemplate,
  PaymentStatus,
  RefundStatus,
  RescheduleStatus,
  Role,
} from "./constants.js";

export interface ApiEnvelope<T> {
  data: T;
}

export interface ApiListEnvelope<T> {
  data: T[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

export interface ApiErrorEnvelope {
  error: {
    code: string;
    message: string;
    details?: Array<{ field: string; message: string }>;
    requestId: string;
  };
}

export interface PublicVenue {
  id: string;
  name: string;
  address: string;
  phone: string;
  timezone: string;
  openTime: string;
  closeTime: string;
  slotMinutes: number;
  depositPercent: number;
  cancelCutoffHours: number;
  termsText: string;
}

export interface PublicCourt {
  id: string;
  name: string;
  description: string | null;
  photoUrl: string | null;
  basePricePerHour: number;
  startingPrice: number;
  isActive: boolean;
  sortOrder: number;
}

export type SlotStatus = "available" | "booked" | "closed" | "past";

export interface AvailabilitySlot {
  startAt: string;
  endAt: string;
  price: number;
  status: SlotStatus;
  closureReason?: string | null;
}

export interface AvailabilityCourt {
  courtId: string;
  name: string;
  photoUrl: string | null;
  slots: AvailabilitySlot[];
}

export interface Availability {
  date: string;
  dayType: DayType;
  openTime: string;
  closeTime: string;
  slotMinutes: number;
  courts: AvailabilityCourt[];
}

export interface BookingDeclineInfo {
  reason: string;
  refundEligible: boolean;
  refundStatus: RefundStatus | null;
}

export interface PaymentSummary {
  id: string;
  status: PaymentStatus;
  amount: number;
  provider: "midtrans" | "manual";
  method: string | null;
  snapRedirectUrl: string | null;
  expiresAt: string | null;
  paidAt: string | null;
  isOrphan: boolean;
  isDuplicate: boolean;
  needsReview: boolean;
}

export interface RefundSummary {
  id: string;
  amount: number;
  status: RefundStatus;
  reason: string;
  requestedBy: string;
  createdAt: string;
  processedAt: string | null;
  notes: string | null;
}

export interface PublicBooking {
  code: string;
  status: BookingStatus;
  source: BookingSource;
  court: { id: string; name: string };
  startAt: string;
  endAt: string;
  holdUntil: string | null;
  totalPrice: number;
  depositAmount: number;
  paidAmount: number;
  remainingAmount: number;
  customer: { name: string; maskedName: string; phone: string; email: string | null };
  waConsent: boolean;
  createdAt: string;
  confirmedAt: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  payments: PaymentSummary[];
  refunds: RefundSummary[];
  rescheduleRequest: {
    id: string;
    status: RescheduleStatus;
    requestedCourtName: string;
    requestedStartAt: string;
    requestedEndAt: string;
    createdAt: string;
  } | null;
  policy: {
    cancellable: boolean;
    reschedulable: boolean;
    cancelCutoffHours: number;
    refundEligible: boolean;
  };
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: Role;
}

export interface LoginResult {
  user: AuthUser;
  csrfToken: string;
}

export interface Dashboard {
  date: string;
  bookingsToday: number;
  bookingsYesterday: number;
  revenueToday: number;
  revenueMonth: number;
  occupancyPercent: number;
  activeHolds: number;
  needsAction: {
    refundsRequested: number;
    notificationsFailed: number;
    paymentsReview: number;
    pendingPayment: number;
  };
  nextBookings: AdminBookingSummary[];
  dailyClose: {
    afterCloseHour: boolean;
    openBookings: number;
    unpaidBookings: number;
    unresolvedPayments: number;
    failedNotifications: number;
    cashTotal: number;
  };
  courtOccupancy: Array<{ courtId: string; name: string; booked: number; total: number }>;
}

export interface AdminBookingSummary {
  id: string;
  code: string;
  courtId: string;
  courtName: string;
  customerName: string;
  customerPhone: string;
  status: BookingStatus;
  source: BookingSource;
  startAt: string;
  endAt: string;
  totalPrice: number;
  paidAmount: number;
  remainingAmount: number;
  holdUntil: string | null;
  createdAt: string;
}

export interface AdminBookingDetail extends AdminBookingSummary {
  customer: { id: string; name: string; phone: string; email: string | null; waConsentAt: string | null; waOptOutAt: string | null; notes: string | null; bookingCount: number };
  depositAmount: number;
  notes: string | null;
  cancelReason: string | null;
  confirmedAt: string | null;
  checkedInAt: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
  payments: PaymentSummary[];
  refunds: RefundSummary[];
  notifications: AdminNotification[];
  rescheduleRequests: Array<{
    id: string;
    status: RescheduleStatus;
    requestedStartAt: string;
    requestedEndAt: string;
    requestedCourtId: string;
    reason: string | null;
    createdAt: string;
  }>;
  audit: AuditEntry[];
}

export interface AdminScheduleSlot {
  startAt: string;
  endAt: string;
  price: number;
  status: SlotStatus;
  booking: {
    id: string;
    code: string;
    customerName: string;
    status: BookingStatus;
    paidAmount: number;
    totalPrice: number;
    remainingAmount: number;
    source: BookingSource;
  } | null;
  closure: { id: string; reason: string; note: string | null } | null;
}

export interface AdminSchedule {
  date: string;
  dayType: DayType;
  openTime: string;
  closeTime: string;
  slotMinutes: number;
  courts: Array<{
    id: string;
    name: string;
    isActive: boolean;
    slots: AdminScheduleSlot[];
  }>;
  closures: Array<{
    id: string;
    courtId: string | null;
    courtName: string | null;
    startTime: string;
    endTime: string;
    reason: string;
    note: string | null;
  }>;
}

export interface AdminPayment {
  id: string;
  bookingId: string;
  bookingCode: string;
  customerName: string;
  provider: string;
  providerOrderId: string | null;
  providerTransactionId: string | null;
  attempt: number;
  amount: number;
  status: PaymentStatus;
  method: string | null;
  isOrphan: boolean;
  isDuplicate: boolean;
  needsReview: boolean;
  paidAt: string | null;
  createdAt: string;
  refunds: RefundSummary[];
}

export interface AdminRefund {
  id: string;
  amount: number;
  reason: string;
  status: RefundStatus;
  requestedBy: string;
  createdAt: string;
  processedAt: string | null;
  notes: string | null;
  bookingId: string;
  bookingCode: string;
  customerName: string;
  paymentId: string;
  paymentAmount: number;
  paymentMethod: string | null;
  approvedBy: string | null;
}

export interface AdminNotification {
  id: string;
  bookingId: string;
  bookingCode: string;
  customerName: string;
  template: NotificationTemplate;
  toPhone: string;
  status: NotificationStatus;
  attempts: number;
  nextAttemptAt: string | null;
  lastError: string | null;
  sentAt: string | null;
  createdAt: string;
}

export interface NotificationStatusInfo {
  provider: string;
  mode: "mock" | "live";
  session: string;
  status: string;
  lastCheckedAt: string;
  qrAvailable: boolean;
}

export interface AdminCustomer {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  waConsentAt: string | null;
  waOptOutAt: string | null;
  notes: string | null;
  bookingCount: number;
  lastBookingAt: string | null;
  createdAt: string;
}

export interface AuditEntry {
  id: string;
  actorName: string | null;
  action: string;
  entityType: string;
  entityId: string;
  beforeJson: string | null;
  afterJson: string | null;
  ip: string | null;
  createdAt: string;
}

export interface RevenueReport {
  from: string;
  to: string;
  totals: {
    revenue: number;
    refunds: number;
    netRevenue: number;
    bookingValue: number;
    receivables: number;
    bookingCount: number;
    onlineCount: number;
    manualCount: number;
  };
  daily: Array<{
    date: string;
    revenue: number;
    refunds: number;
    net: number;
    bookings: number;
  }>;
  byMethod: Array<{ method: string; total: number; count: number }>;
  byStatus: Array<{ status: BookingStatus; count: number }>;
}

export interface OccupancyReport {
  from: string;
  to: string;
  courts: Array<{
    courtId: string;
    name: string;
    bookedSlots: number;
    totalSlots: number;
    percent: number;
  }>;
  overallPercent: number;
}
