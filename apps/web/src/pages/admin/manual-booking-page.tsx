import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  addDaysISO,
  computeDeposit,
  formatDateLongID,
  formatTimeRangeID,
  isValidPhone,
  listDatesISO,
  venueDateISO,
  type ApiEnvelope,
  type Availability,
} from "@arenaku/shared";
import { ArrowLeft, CalendarPlus, Check, Info, UserRound } from "lucide-react";
import { api, ApiError } from "../../lib/api";
import { queryClient, queryKeys } from "../../lib/query-client";
import { useCourts, useVenue } from "../../lib/public-data";
import { PageHeader, ErrorBanner, Skeleton, EmptyState } from "../../components/ui/feedback";
import { Button } from "../../components/ui/button";
import { Checkbox, Field, Input, Select } from "../../components/ui/input";
import { DateStrip } from "../../components/booking/date-strip";
import { SlotButton } from "../../components/booking/slot-button";
import { Money } from "../../components/ui/money";
import { cn } from "../../lib/utils";

const formSchema = z.object({
  name: z.string().trim().min(2, "Nama minimal 2 karakter").max(80),
  phone: z
    .string()
    .trim()
    .min(7, "Nomor HP terlalu pendek")
    .refine((value) => isValidPhone(value), "Nomor HP tidak valid"),
  email: z.string().trim().email("Email tidak valid").or(z.literal("")).optional(),
  source: z.enum(["walk_in", "phone", "whatsapp"]),
  paymentMode: z.enum(["unpaid", "deposit_paid", "paid_full"]),
  amount: z.string().optional(),
  method: z.enum(["cash", "transfer", "qris_static", "other"]),
  reference: z.string().max(64).optional(),
  note: z.string().max(280).optional(),
  overridePrice: z.string().optional(),
  overrideReason: z.string().max(280).optional(),
  waConsent: z.boolean(),
  sendWa: z.boolean(),
});
type FormValues = z.infer<typeof formSchema>;

export function ManualBookingPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { data: venue } = useVenue();
  const { data: courts } = useCourts();
  const timezone = venue?.timezone ?? "Asia/Jakarta";
  const today = venueDateISO(new Date(), timezone);

  const presetStart = searchParams.get("startAt");
  const presetCourt = searchParams.get("courtId");
  const presetDate = searchParams.get("date");

  const [date, setDate] = useState(
    presetStart
      ? venueDateISO(new Date(presetStart), timezone)
      : presetDate && /^\d{4}-\d{2}-\d{2}$/.test(presetDate)
        ? presetDate
        : today,
  );
  const [courtId, setCourtId] = useState(presetCourt ?? "");
  const [selectedStart, setSelectedStart] = useState<string | null>(presetStart);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!courtId && courts?.length) setCourtId(courts[0].id);
  }, [courtId, courts]);

  const availabilityQuery = useQuery({
    queryKey: queryKeys.availability(date, courtId || undefined),
    queryFn: async () => {
      const result = await api<ApiEnvelope<Availability>>("/api/public/availability", {
        params: { date, courtId: courtId || undefined },
      });
      return result.data;
    },
    enabled: Boolean(date && courtId),
  });

  const courtAvailability = availabilityQuery.data?.courts.find(
    (court) => court.courtId === courtId,
  );
  const selectedSlot = courtAvailability?.slots.find((slot) => slot.startAt === selectedStart);
  const selectedCourt = courts?.find((court) => court.id === courtId);
  const dates = useMemo(() => listDatesISO(today, 14), [today]);

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      name: "",
      phone: "",
      email: "",
      source: "walk_in",
      paymentMode: "unpaid",
      amount: "",
      method: "cash",
      reference: "",
      note: "",
      overridePrice: "",
      overrideReason: "",
      waConsent: false,
      sendWa: true,
    },
  });

  const mode = form.watch("paymentMode");
  const amountInput = form.watch("amount");
  const overrideInput = form.watch("overridePrice");
  const waConsent = form.watch("waConsent");

  const overridePrice = Number(overrideInput || 0);
  const totalPrice =
    Number.isFinite(overridePrice) && overridePrice > 0
      ? overridePrice
      : (selectedSlot?.price ?? 0);
  const defaultDeposit = computeDeposit(totalPrice, venue?.depositPercent ?? 50).deposit;
  const amountValue = Number(amountInput || defaultDeposit);
  const paidAmount =
    mode === "paid_full" ? totalPrice : mode === "deposit_paid" ? Math.min(amountValue, totalPrice) : 0;
  const remaining = Math.max(0, totalPrice - paidAmount);

  const mutation = useMutation({
    mutationFn: async (values: FormValues) => {
      if (!selectedSlot || !courtId) throw new Error("Pilih slot terlebih dahulu.");
      const body = {
        courtId,
        startAt: selectedSlot.startAt,
        customer: {
          name: values.name,
          phone: values.phone,
          email: values.email || undefined,
        },
        source: values.source,
        payment: {
          mode: values.paymentMode,
          ...(values.paymentMode === "deposit_paid"
            ? { amount: Number(values.amount || defaultDeposit) }
            : {}),
          method: values.method,
          reference: values.reference || undefined,
          note: values.note || undefined,
        },
        overridePrice:
          overridePrice > 0 && overridePrice !== selectedSlot.price ? overridePrice : null,
        overrideReason:
          overridePrice > 0 && overridePrice !== selectedSlot.price
            ? values.overrideReason || undefined
            : undefined,
        sendWa: values.sendWa,
        waConsent: values.waConsent,
      };
      const result = await api<ApiEnvelope<{ id: string; code: string }>>("/api/admin/bookings", {
        method: "POST",
        body,
      });
      return result.data;
    },
    onSuccess: async (data) => {
      toast.success(`Booking ${data.code} dibuat.`);
      await queryClient.invalidateQueries({ queryKey: ["availability"] });
      await queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      await queryClient.invalidateQueries({ queryKey: ["bookings"] });
      navigate(`/admin/booking/${data.id}`);
    },
    onError: (err) => {
      if (err instanceof ApiError) {
        setError(err.message);
        if (err.code === "SLOT_UNAVAILABLE") void availabilityQuery.refetch();
      } else {
        setError(err instanceof Error ? err.message : "Gagal membuat booking manual.");
      }
    },
  });

  const submit = form.handleSubmit((values) => {
    setError(null);
    if (!selectedSlot) {
      setError("Pilih slot lapangan terlebih dahulu.");
      return;
    }
    if (values.paymentMode === "deposit_paid") {
      const amount = Number(values.amount || defaultDeposit);
      if (!Number.isFinite(amount) || amount <= 0 || amount > totalPrice) {
        form.setError("amount", { message: "Nominal DP harus antara Rp1 dan total booking." });
        return;
      }
    }
    if (overridePrice > 0 && overridePrice !== selectedSlot.price && !values.overrideReason?.trim()) {
      setError("Alasan override harga wajib diisi jika harga diubah.");
      return;
    }
    mutation.mutate(values);
  });

  return (
    <div>
      <PageHeader
        eyebrow="Booking manual"
        title="Buat booking untuk pelanggan"
        description="Walk-in, telepon, atau WhatsApp. Slot langsung dikunci dan masuk papan jadwal."
        backTo={{ label: "Kembali ke daftar booking", onClick: () => navigate("/admin/booking") }}
      />

      <form onSubmit={submit} className="grid items-start gap-5 xl:grid-cols-[1fr_360px]">
        <div className="space-y-4">
          <div className="rounded-2xl border border-border bg-surface p-5 shadow-card">
            <div className="flex items-center gap-2">
              <span className="grid size-7 place-items-center rounded-full bg-navy text-[11px] font-bold text-lime">
                1
              </span>
              <h2 className="font-display text-lg font-bold">Pilih lapangan & jam</h2>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-muted">
                  Lapangan
                </label>
                <Select value={courtId} onChange={(event) => {
                  setCourtId(event.target.value);
                  setSelectedStart(null);
                }}>
                  {courts?.map((court) => (
                    <option key={court.id} value={court.id}>
                      {court.name}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <label className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-muted">
                  Tanggal
                </label>
                <Input
                  type="date"
                  value={date}
                  min={today}
                  max={addDaysISO(today, 13)}
                  onChange={(event) => {
                    setDate(event.target.value);
                    setSelectedStart(null);
                  }}
                />
              </div>
            </div>

            <DateStrip
              dates={dates}
              selected={date}
              onSelect={(value) => {
                setDate(value);
                setSelectedStart(null);
              }}
              today={today}
              className="mt-3"
            />

            <div className="mt-4">
              {availabilityQuery.isLoading ? (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {Array.from({ length: 8 }).map((_, index) => (
                    <Skeleton key={index} className="h-16" />
                  ))}
                </div>
              ) : availabilityQuery.isError ? (
                <ErrorBanner>Gagal memuat slot. Periksa koneksi lalu muat ulang.</ErrorBanner>
              ) : courtAvailability?.slots.length ? (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
                  {courtAvailability.slots.map((slot) => (
                    <SlotButton
                      key={slot.startAt}
                      slot={slot}
                      courtName={courtAvailability.name}
                      timezone={timezone}
                      selected={selectedStart === slot.startAt}
                      onSelect={() => {
                        setSelectedStart(slot.startAt);
                        setError(null);
                      }}
                    />
                  ))}
                </div>
              ) : (
                <EmptyState
                  icon={<CalendarPlus />}
                  title="Tidak ada slot pada tanggal ini"
                  description="Pilih tanggal lain atau cek jam operasional venue."
                  className="border-0 bg-bg/40 py-8"
                />
              )}
            </div>

            {selectedSlot ? (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-lime-strong/40 bg-lime/20 px-4 py-3">
                <div className="flex items-center gap-2 text-sm">
                  <Check className="size-4 text-success" />
                  <span className="font-semibold">{selectedCourt?.name}</span>
                  <span className="text-muted">
                    {formatDateLongID(selectedSlot.startAt, timezone)} ·{" "}
                    {formatTimeRangeID(
                      new Date(selectedSlot.startAt),
                      new Date(selectedSlot.endAt),
                      timezone,
                    )}
                  </span>
                </div>
                <Money amount={selectedSlot.price} className="font-display font-bold" />
              </div>
            ) : null}
          </div>

          <div className="rounded-2xl border border-border bg-surface p-5 shadow-card">
            <div className="flex items-center gap-2">
              <span className="grid size-7 place-items-center rounded-full bg-navy text-[11px] font-bold text-lime">
                2
              </span>
              <h2 className="font-display text-lg font-bold">Data pelanggan</h2>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <Field label="Nama" htmlFor="name" error={form.formState.errors.name?.message}>
                <Input id="name" placeholder="Budi Santoso" {...form.register("name")} />
              </Field>
              <Field label="Nomor HP" htmlFor="phone" error={form.formState.errors.phone?.message}>
                <Input
                  id="phone"
                  placeholder="081234567890"
                  inputMode="tel"
                  {...form.register("phone")}
                />
              </Field>
              <Field label="Email (opsional)" htmlFor="email" error={form.formState.errors.email?.message}>
                <Input id="email" type="email" placeholder="budi@example.com" {...form.register("email")} />
              </Field>
              <Field label="Sumber booking" htmlFor="source">
                <Select id="source" {...form.register("source")}>
                  <option value="walk_in">Walk-in</option>
                  <option value="phone">Telepon</option>
                  <option value="whatsapp">WhatsApp</option>
                </Select>
              </Field>
            </div>

            <div className="mt-4 space-y-3 rounded-xl border border-border bg-bg/50 p-4">
              <label className="flex cursor-pointer items-start gap-3 text-sm">
                <Checkbox {...form.register("waConsent")} />
                <span className="leading-relaxed text-muted">
                  Pelanggan setuju dihubungi lewat WhatsApp (konfirmasi & pengingat).
                </span>
              </label>
              <label
                className={cn(
                  "flex cursor-pointer items-start gap-3 border-t border-border pt-3 text-sm",
                  !waConsent && "cursor-not-allowed opacity-50",
                )}
              >
                <Checkbox disabled={!waConsent} {...form.register("sendWa")} />
                <span className="leading-relaxed text-muted">
                  Kirim konfirmasi WhatsApp sekarang. Hanya dikirim jika pelanggan setuju.
                </span>
              </label>
            </div>
          </div>

          <div className="rounded-2xl border border-border bg-surface p-5 shadow-card">
            <div className="flex items-center gap-2">
              <span className="grid size-7 place-items-center rounded-full bg-navy text-[11px] font-bold text-lime">
                3
              </span>
              <h2 className="font-display text-lg font-bold">Pembayaran awal</h2>
            </div>

            <div className="mt-4 grid gap-2 sm:grid-cols-3">
              {[
                { value: "unpaid", label: "Belum bayar", detail: "Sisa dibayar di venue" },
                { value: "deposit_paid", label: "DP diterima", detail: "Catat DP sekarang" },
                { value: "paid_full", label: "Lunas", detail: "Bayar penuh di kasir" },
              ].map((option) => (
                <label
                  key={option.value}
                  className={cn(
                    "cursor-pointer rounded-xl border p-3.5 transition",
                    mode === option.value
                      ? "border-navy bg-navy text-white"
                      : "border-border bg-surface hover:border-navy/25",
                  )}
                >
                  <input type="radio" value={option.value} className="sr-only" {...form.register("paymentMode")} />
                  <p className="text-xs font-bold">{option.label}</p>
                  <p className={cn("mt-0.5 text-[10px]", mode === option.value ? "text-white/50" : "text-muted")}>
                    {option.detail}
                  </p>
                </label>
              ))}
            </div>

            {mode !== "unpaid" ? (
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {mode === "deposit_paid" ? (
                  <Field
                    label="Nominal DP diterima"
                    htmlFor="amount"
                    error={form.formState.errors.amount?.message}
                    hint={`Saran DP: ${new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(defaultDeposit)}`}
                  >
                    <Input
                      id="amount"
                      type="number"
                      min={1}
                      max={totalPrice}
                      placeholder={String(defaultDeposit)}
                      {...form.register("amount")}
                    />
                  </Field>
                ) : null}
                <Field label="Metode" htmlFor="method">
                  <Select id="method" {...form.register("method")}>
                    <option value="cash">Tunai</option>
                    <option value="transfer">Transfer</option>
                    <option value="qris_static">QRIS statis</option>
                    <option value="other">Lainnya</option>
                  </Select>
                </Field>
                <Field label="Referensi (opsional)" htmlFor="reference">
                  <Input id="reference" placeholder="No. transfer / ID QRIS" {...form.register("reference")} />
                </Field>
                <Field label="Catatan pembayaran (opsional)" htmlFor="note" className="sm:col-span-2">
                  <Input id="note" placeholder="Dibayar di kasir" {...form.register("note")} />
                </Field>
              </div>
            ) : null}

            <div className="mt-4 border-t border-border pt-4">
              <p className="text-[10px] font-bold uppercase tracking-wide text-muted">Override harga</p>
              <div className="mt-2 grid gap-3 sm:grid-cols-2">
                <Input
                  type="number"
                  min={1}
                  placeholder={`Harga normal ${selectedSlot ? new Intl.NumberFormat("id-ID").format(selectedSlot.price) : ""}`}
                  {...form.register("overridePrice")}
                />
                <Input
                  placeholder="Alasan override (wajib jika harga diubah)"
                  {...form.register("overrideReason")}
                />
              </div>
              <p className="mt-2 text-[10px] text-muted">
                Override dicatat di audit log. Kosongkan untuk memakai harga normal.
              </p>
            </div>
          </div>

          {error ? <ErrorBanner>{error}</ErrorBanner> : null}
        </div>

        <div className="space-y-3 xl:sticky xl:top-24">
          <div className="overflow-hidden rounded-2xl bg-navy text-white shadow-float">
            <div className="border-b border-white/10 px-5 py-4">
              <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-lime">
                Ringkasan
              </p>
              <p className="mt-1 font-display text-lg font-bold">
                {selectedCourt?.name ?? "Pilih lapangan"}
              </p>
              <p className="mt-1 text-xs text-white/55">
                {selectedSlot
                  ? `${formatDateLongID(selectedSlot.startAt, timezone)} · ${formatTimeRangeID(
                      new Date(selectedSlot.startAt),
                      new Date(selectedSlot.endAt),
                      timezone,
                    )}`
                  : "Belum ada slot dipilih"}
              </p>
            </div>
            <dl className="space-y-2.5 px-5 py-4 text-sm">
              <div className="flex justify-between text-white/55">
                <dt>Harga lapangan</dt>
                <dd><Money amount={totalPrice} className="text-white" /></dd>
              </div>
              <div className="flex justify-between text-white/55">
                <dt>DP {venue?.depositPercent ?? 50}%</dt>
                <dd><Money amount={defaultDeposit} className="text-lime" /></dd>
              </div>
              <div className="flex justify-between border-t border-white/10 pt-2.5">
                <dt className="text-white/55">Dibayar sekarang</dt>
                <dd><Money amount={paidAmount} className="font-semibold text-white" /></dd>
              </div>
              <div className="flex items-end justify-between">
                <dt className="text-xs text-white/55">Sisa tagihan</dt>
                <dd><Money amount={remaining} className="font-display text-xl font-bold text-lime" /></dd>
              </div>
            </dl>
            <div className="px-5 pb-5">
              <Button
                type="submit"
                variant="primary"
                size="lg"
                className="w-full"
                loading={mutation.isPending}
                disabled={!selectedSlot}
              >
                <UserRound /> Simpan booking
              </Button>
              <p className="mt-2 text-center text-[10px] text-white/40">
                Slot langsung dikunci setelah disimpan.
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-border bg-surface p-4 text-[11px] leading-relaxed text-muted">
            <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
              <Info className="size-3.5" /> Konfirmasi WA
            </span>
            <p className="mt-1">
              Jangan mencentang persetujuan WA tanpa konfirmasi lisan dari pelanggan. Tanpa
              persetujuan, sistem tidak mengirim pesan apa pun.
            </p>
          </div>

          <Button asChild variant="ghost" className="w-full">
            <Link to="/admin/booking">
              <ArrowLeft /> Batal dan kembali
            </Link>
          </Button>
        </div>
      </form>
    </div>
  );
}
