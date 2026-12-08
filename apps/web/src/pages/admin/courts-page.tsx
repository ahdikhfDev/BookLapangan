import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { CalendarDays, Pencil, Plus, ShieldCheck, Trash2 } from "lucide-react";
import type { ApiEnvelope } from "@arenaku/shared";
import { formatDateLongID, label } from "@arenaku/shared";
import { api, ApiError } from "../../lib/api";
import { queryClient, queryKeys } from "../../lib/query-client";
import { PageHeader, ErrorBanner, ErrorState, Skeleton, EmptyState } from "../../components/ui/feedback";
import { Button } from "../../components/ui/button";
import { Badge } from "../../components/ui/badge";
import { Switch, Tabs, TabsContent, TabsList, TabsTrigger } from "../../components/ui/tabs-switch";
import { Field, Input, Select, Textarea } from "../../components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../../components/ui/dialog";
import { Money } from "../../components/ui/money";

interface CourtRow {
  id: string;
  name: string;
  description: string | null;
  photoUrl: string | null;
  basePricePerHour: number;
  isActive: boolean;
  sortOrder: number;
}

interface PriceRuleRow {
  id: string;
  courtId: string | null;
  dayType: string;
  startTime: string;
  endTime: string;
  pricePerHour: number;
  court: { id: string; name: string } | null;
}

interface HolidayRow {
  id: string;
  date: string;
  name: string;
}

export function CourtsPage() {
  const courtsQuery = useQuery({
    queryKey: queryKeys.courtsAdmin,
    queryFn: async () => (await api<ApiEnvelope<CourtRow[]>>("/api/admin/courts")).data,
  });
  const rulesQuery = useQuery({
    queryKey: queryKeys.priceRules,
    queryFn: async () => (await api<ApiEnvelope<PriceRuleRow[]>>("/api/admin/price-rules")).data,
  });
  const holidaysQuery = useQuery({
    queryKey: queryKeys.holidays,
    queryFn: async () => (await api<ApiEnvelope<HolidayRow[]>>("/api/admin/holidays")).data,
  });

  const [courtDialog, setCourtDialog] = useState<CourtRow | "new" | null>(null);
  const [ruleDialog, setRuleDialog] = useState<PriceRuleRow | "new" | null>(null);
  const [holidayDialog, setHolidayDialog] = useState(false);
  const [confirmAction, setConfirmAction] = useState<{
    title: string;
    description: string;
    label: string;
    run: () => void;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dialogError, setDialogError] = useState<string | null>(null);

  const invalidateAll = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.courtsAdmin }),
      queryClient.invalidateQueries({ queryKey: queryKeys.priceRules }),
      queryClient.invalidateQueries({ queryKey: queryKeys.courts }),
      queryClient.invalidateQueries({ queryKey: ["availability"] }),
    ]);
  };

  const saveCourt = useMutation({
    mutationFn: async (input: Record<string, unknown> & { id?: string }) => {
      if (input.id) {
        return api(`/api/admin/courts/${input.id}`, { method: "PATCH", body: input });
      }
      return api("/api/admin/courts", { method: "POST", body: input });
    },
    onSuccess: async () => {
      toast.success("Lapangan disimpan.");
      setCourtDialog(null);
      setError(null);
      setDialogError(null);
      await invalidateAll();
    },
    onError: (err) => {
      const message = err instanceof ApiError ? err.message : "Gagal menyimpan lapangan.";
      setError(message);
      setDialogError(message);
    },
  });

  const deactivateCourt = useMutation({
    mutationFn: (id: string) => api(`/api/admin/courts/${id}`, { method: "DELETE" }),
    onSuccess: async () => {
      toast.success("Lapangan dinonaktifkan.");
      setError(null);
      setConfirmAction(null);
      await invalidateAll();
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : "Gagal menonaktifkan lapangan."),
  });

  const saveRule = useMutation({
    mutationFn: async (input: Record<string, unknown> & { id?: string }) => {
      if (input.id) {
        return api(`/api/admin/price-rules/${input.id}`, { method: "PATCH", body: input });
      }
      return api("/api/admin/price-rules", { method: "POST", body: input });
    },
    onSuccess: async () => {
      toast.success("Aturan harga disimpan.");
      setRuleDialog(null);
      setError(null);
      setDialogError(null);
      await invalidateAll();
    },
    onError: (err) => {
      const message = err instanceof ApiError ? err.message : "Gagal menyimpan aturan harga.";
      setError(message);
      setDialogError(message);
    },
  });

  const deleteRule = useMutation({
    mutationFn: (id: string) => api(`/api/admin/price-rules/${id}`, { method: "DELETE" }),
    onSuccess: async () => {
      toast.success("Aturan harga dihapus.");
      setConfirmAction(null);
      await invalidateAll();
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : "Gagal menghapus aturan."),
  });

  const saveHoliday = useMutation({
    mutationFn: (input: { date: string; name: string }) =>
      api("/api/admin/holidays", { method: "POST", body: input }),
    onSuccess: async () => {
      toast.success("Hari libur ditambahkan.");
      setHolidayDialog(false);
      setError(null);
      setDialogError(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.holidays }),
        queryClient.invalidateQueries({ queryKey: ["availability"] }),
      ]);
    },
    onError: (err) => {
      const message = err instanceof ApiError ? err.message : "Gagal menambah hari libur.";
      setError(message);
      setDialogError(message);
    },
  });

  const deleteHoliday = useMutation({
    mutationFn: (id: string) => api(`/api/admin/holidays/${id}`, { method: "DELETE" }),
    onSuccess: async () => {
      toast.success("Hari libur dihapus.");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.holidays }),
        queryClient.invalidateQueries({ queryKey: ["availability"] }),
      ]);
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : "Gagal menghapus hari libur."),
  });

  const courts = courtsQuery.data ?? [];
  const rules = rulesQuery.data ?? [];
  const holidays = holidaysQuery.data ?? [];

  return (
    <div>
      <PageHeader
        eyebrow="Venue"
        title="Lapangan & harga"
        description="Atur lapangan, jam operasional slot, aturan harga, dan hari libur. Perubahan harga tidak mengubah booking lama."
      />

      {error ? (
        <div className="mb-4">
          <ErrorBanner>{error}</ErrorBanner>
        </div>
      ) : null}

      <Tabs defaultValue="courts">
        <TabsList>
          <TabsTrigger value="courts">Lapangan</TabsTrigger>
          <TabsTrigger value="pricing">Aturan harga</TabsTrigger>
          <TabsTrigger value="holidays">Hari libur</TabsTrigger>
        </TabsList>

        <TabsContent value="courts">
          <div className="mb-4 flex justify-end">
            <Button onClick={() => setCourtDialog("new")}>
              <Plus /> Tambah lapangan
            </Button>
          </div>
          {courtsQuery.isLoading ? (
            <div className="grid gap-4 md:grid-cols-2">
              <Skeleton className="h-44 rounded-2xl" />
              <Skeleton className="h-44 rounded-2xl" />
            </div>
          ) : courtsQuery.isError ? (
            <ErrorState onRetry={() => void courtsQuery.refetch()} />
          ) : courts.length === 0 ? (
            <EmptyState title="Belum ada lapangan" action={<Button onClick={() => setCourtDialog("new")}>Tambah lapangan</Button>} />
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {courts.map((court) => (
                <div key={court.id} className="rounded-2xl border border-border bg-surface p-5 shadow-card">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <h2 className="font-display text-lg font-bold">{court.name}</h2>
                        {court.isActive ? (
                          <Badge tone="success" dot> Aktif </Badge>
                        ) : (
                          <Badge tone="neutral">Nonaktif</Badge>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-muted">
                        {court.description ?? "Tanpa deskripsi"}
                      </p>
                    </div>
                    <Button size="icon-sm" variant="ghost" onClick={() => setCourtDialog(court)} aria-label="Edit lapangan">
                      <Pencil className="size-3.5" />
                    </Button>
                  </div>
                  <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
                    <div className="rounded-lg bg-bg px-3 py-2">
                      <p className="text-[10px] uppercase tracking-wide text-muted">Harga dasar</p>
                      <Money amount={court.basePricePerHour} className="mt-0.5 block font-semibold" />
                    </div>
                    <div className="rounded-lg bg-bg px-3 py-2">
                      <p className="text-[10px] uppercase tracking-wide text-muted">Urutan tampil</p>
                      <p className="mt-0.5 font-semibold">{court.sortOrder}</p>
                    </div>
                  </div>
                  <div className="mt-4 flex items-center justify-between border-t border-border pt-3">
                    <p className="text-[10px] text-muted">
                      {court.photoUrl ? "Foto eksternal aktif" : "Tanpa foto — memakai visual default"}
                    </p>
                    {court.isActive ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-danger hover:bg-danger-soft"
                        onClick={() =>
                          setConfirmAction({
                            title: `Nonaktifkan ${court.name}?`,
                            description:
                              "Lapangan tidak akan muncul di halaman publik. Booking aktif di masa depan harus diselesaikan atau dipindahkan terlebih dahulu.",
                            label: "Nonaktifkan",
                            run: () => deactivateCourt.mutate(court.id),
                          })
                        }
                      >
                        Nonaktifkan
                      </Button>
                    ) : (
                      <Button size="sm" variant="ghost" onClick={() => setCourtDialog(court)}>
                        Aktifkan
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
          <div className="mt-5 flex items-start gap-2 rounded-xl border border-info/15 bg-info-soft px-4 py-3 text-[11px] leading-relaxed text-info">
            <ShieldCheck className="mt-0.5 size-3.5 shrink-0" />
            Menonaktifkan lapangan ditolak jika masih ada booking aktif di masa depan. Booking lama
            tetap menampilkan nama lapangan.
          </div>
        </TabsContent>

        <TabsContent value="pricing">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted">
              Harga dicari dari aturan paling spesifik: lapangan + tipe hari, lalu venue-wide, lalu
              harga dasar lapangan.
            </p>
            <Button onClick={() => setRuleDialog("new")}>
              <Plus /> Tambah aturan
            </Button>
          </div>
          {rulesQuery.isLoading ? (
            <Skeleton className="h-64 rounded-2xl" />
          ) : rulesQuery.isError ? (
            <ErrorState onRetry={() => void rulesQuery.refetch()} />
          ) : rules.length === 0 ? (
            <EmptyState title="Belum ada aturan harga" description="Tanpa aturan, harga dasar lapangan dipakai." />
          ) : (
            <div className="overflow-hidden rounded-2xl border border-border bg-surface shadow-card">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[680px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-border bg-bg text-[10px] font-bold uppercase tracking-wide text-muted">
                      <th className="px-4 py-3">Lapangan</th>
                      <th className="px-4 py-3">Tipe hari</th>
                      <th className="px-4 py-3">Jam</th>
                      <th className="px-4 py-3">Harga / jam</th>
                      <th className="px-4 py-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {rules.map((rule) => (
                      <tr key={rule.id}>
                        <td className="px-4 py-3 text-xs font-semibold">
                          {rule.court?.name ?? "Semua lapangan"}
                        </td>
                        <td className="px-4 py-3">
                          <Badge tone={rule.dayType === "holiday" ? "info" : rule.dayType === "weekend" ? "warning" : "neutral"}>
                            {label(rule.dayType)}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-xs tabular">
                          {rule.startTime}–{rule.endTime}
                        </td>
                        <td className="px-4 py-3">
                          <Money amount={rule.pricePerHour} className="text-xs font-semibold" />
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Button size="icon-sm" variant="ghost" onClick={() => setRuleDialog(rule)} aria-label="Edit aturan">
                            <Pencil className="size-3.5" />
                          </Button>
                          <Button
                            size="icon-sm"
                            variant="ghost"
                            className="text-danger hover:bg-danger-soft"
                            onClick={() =>
                              setConfirmAction({
                                title: "Hapus aturan harga ini?",
                                description:
                                  "Aturan akan dihapus dari daftar. Booking lama tetap memakai harga yang tersimpan saat dibuat.",
                                label: "Hapus aturan",
                                run: () => deleteRule.mutate(rule.id),
                              })
                            }
                            aria-label="Hapus aturan"
                          >
                            <Trash2 className="size-3.5" />
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </TabsContent>

        <TabsContent value="holidays">
          <div className="mb-4 flex items-center justify-between gap-2">
            <p className="text-xs text-muted">
              Tanggal libur memakai aturan harga holiday. Jika tidak ada aturan holiday, harga
              weekend dipakai.
            </p>
            <Button onClick={() => setHolidayDialog(true)}>
              <Plus /> Tambah hari libur
            </Button>
          </div>
          {holidaysQuery.isLoading ? (
            <Skeleton className="h-48 rounded-2xl" />
          ) : holidays.length === 0 ? (
            <EmptyState
              icon={<CalendarDays />}
              title="Belum ada hari libur"
              description="Tambahkan tanggal libur nasional atau libur venue."
            />
          ) : (
            <div className="overflow-hidden rounded-2xl border border-border bg-surface shadow-card">
              <div className="divide-y divide-border">
                {holidays.map((holiday) => (
                  <div key={holiday.id} className="flex items-center justify-between gap-3 px-4 py-3">
                    <div className="flex items-center gap-3">
                      <span className="grid size-9 place-items-center rounded-lg bg-warning-soft text-warning">
                        <CalendarDays className="size-4" />
                      </span>
                      <div>
                        <p className="text-sm font-semibold">{holiday.name}</p>
                        <p className="text-[11px] text-muted">
                          {formatDateLongID(holiday.date.slice(0, 10), "Asia/Jakarta")}
                        </p>
                      </div>
                    </div>
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      className="text-danger hover:bg-danger-soft"
                      onClick={() => deleteHoliday.mutate(holiday.id)}
                      aria-label="Hapus hari libur"
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </TabsContent>
      </Tabs>

      {courtDialog ? (
        <CourtDialog
          court={courtDialog === "new" ? null : courtDialog}
          error={dialogError}
          open
          onOpenChange={(open) => { if (!open) { setCourtDialog(null); setDialogError(null); } }}
          onSave={(values) =>
            saveCourt.mutate({
              ...values,
              ...(courtDialog !== "new" ? { id: courtDialog.id } : {}),
            })
          }
          loading={saveCourt.isPending}
        />
      ) : null}

      {ruleDialog ? (
        <RuleDialog
          rule={ruleDialog === "new" ? null : ruleDialog}
          serverError={dialogError}
          courts={courts}
          open
          onOpenChange={(open) => { if (!open) { setRuleDialog(null); setDialogError(null); } }}
          onSave={(values) =>
            saveRule.mutate({
              ...values,
              ...(ruleDialog !== "new" ? { id: ruleDialog.id } : {}),
            })
          }
          loading={saveRule.isPending}
        />
      ) : null}

      <HolidayDialog
        open={holidayDialog}
        error={dialogError}
        onOpenChange={(open) => { setHolidayDialog(open); if (!open) setDialogError(null); }}
        onSave={(values) => saveHoliday.mutate(values)}
        loading={saveHoliday.isPending}
      />

      <Dialog open={Boolean(confirmAction)} onOpenChange={(open) => !open && setConfirmAction(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{confirmAction?.title}</DialogTitle>
            <DialogDescription>{confirmAction?.description}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmAction(null)}>
              Batal
            </Button>
            <Button
              variant="danger"
              loading={deactivateCourt.isPending || deleteRule.isPending}
              onClick={() => confirmAction?.run()}
            >
              {confirmAction?.label}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function CourtDialog({
  court,
  error,
  open,
  onOpenChange,
  onSave,
  loading,
}: {
  court: CourtRow | null;
  error?: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (values: Record<string, unknown>) => void;
  loading: boolean;
}) {
  const [name, setName] = useState(court?.name ?? "");
  const [description, setDescription] = useState(court?.description ?? "");
  const [photoUrl, setPhotoUrl] = useState(court?.photoUrl ?? "");
  const [price, setPrice] = useState(String(court?.basePricePerHour ?? 150_000));
  const [sortOrder, setSortOrder] = useState(String(court?.sortOrder ?? 0));
  const [isActive, setIsActive] = useState(court?.isActive ?? true);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{court ? "Edit lapangan" : "Tambah lapangan"}</DialogTitle>
          <DialogDescription>Foto memakai URL eksternal https. Tidak ada upload file di MVP.</DialogDescription>
        </DialogHeader>
        {error ? <ErrorBanner>{error}</ErrorBanner> : null}
        <div className="grid gap-3">
          <Field label="Nama">
            <Input value={name} onChange={(event) => setName(event.target.value)} maxLength={60} />
          </Field>
          <Field label="Deskripsi (opsional)">
            <Textarea value={description} onChange={(event) => setDescription(event.target.value)} maxLength={280} />
          </Field>
          <Field label="URL foto (opsional)">
            <Input
              value={photoUrl}
              onChange={(event) => setPhotoUrl(event.target.value)}
              placeholder="https://images.example.com/lapangan.jpg"
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Harga dasar / jam">
              <Input type="number" value={price} onChange={(event) => setPrice(event.target.value)} min={1} />
            </Field>
            <Field label="Urutan tampil">
              <Input type="number" value={sortOrder} onChange={(event) => setSortOrder(event.target.value)} min={0} />
            </Field>
          </div>
          <label className="flex items-center justify-between rounded-lg border border-border px-3 py-2.5 text-sm">
            <span className="font-semibold">Lapangan aktif</span>
            <Switch checked={isActive} onCheckedChange={setIsActive} />
          </label>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Batal</Button>
          <Button
            loading={loading}
            disabled={name.trim().length < 2 || Number(price) <= 0}
            onClick={() =>
              onSave({
                name,
                description: description || null,
                photoUrl: photoUrl || null,
                basePricePerHour: Number(price),
                sortOrder: Number(sortOrder),
                isActive,
              })
            }
          >
            Simpan
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RuleDialog({
  rule,
  serverError,
  courts,
  open,
  onOpenChange,
  onSave,
  loading,
}: {
  rule: PriceRuleRow | null;
  serverError?: string | null;
  courts: CourtRow[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (values: Record<string, unknown>) => void;
  loading: boolean;
}) {
  const [courtId, setCourtId] = useState(rule?.courtId ?? "");
  const [dayType, setDayType] = useState(rule?.dayType ?? "weekday");
  const [startTime, setStartTime] = useState(rule?.startTime ?? "08:00");
  const [endTime, setEndTime] = useState(rule?.endTime ?? "23:00");
  const [price, setPrice] = useState(String(rule?.pricePerHour ?? 150_000));
  const [error, setError] = useState<string | null>(null);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{rule ? "Edit aturan harga" : "Tambah aturan harga"}</DialogTitle>
          <DialogDescription>
            Rentang jam tidak boleh tumpang tindih untuk kombinasi lapangan dan tipe hari yang sama.
          </DialogDescription>
        </DialogHeader>
        {serverError || error ? <ErrorBanner>{serverError ?? error}</ErrorBanner> : null}
        <div className="mt-3 grid gap-3">
          <Field label="Lapangan">
            <Select value={courtId} onChange={(event) => setCourtId(event.target.value)}>
              <option value="">Semua lapangan</option>
              {courts.map((court) => (
                <option key={court.id} value={court.id}>{court.name}</option>
              ))}
            </Select>
          </Field>
          <Field label="Tipe hari">
            <Select value={dayType} onChange={(event) => setDayType(event.target.value)}>
              <option value="weekday">Weekday</option>
              <option value="weekend">Weekend</option>
              <option value="holiday">Hari libur</option>
            </Select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Mulai">
              <Input type="time" value={startTime} onChange={(event) => setStartTime(event.target.value)} />
            </Field>
            <Field label="Selesai">
              <Input type="time" value={endTime} onChange={(event) => setEndTime(event.target.value)} />
            </Field>
          </div>
          <Field label="Harga per jam">
            <Input type="number" value={price} onChange={(event) => setPrice(event.target.value)} min={1} />
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Batal</Button>
          <Button
            loading={loading}
            onClick={() => {
              if (startTime >= endTime) {
                setError("Jam selesai harus setelah jam mulai.");
                return;
              }
              setError(null);
              onSave({
                courtId: courtId || null,
                dayType,
                startTime,
                endTime,
                pricePerHour: Number(price),
              });
            }}
          >
            Simpan aturan
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function HolidayDialog({
  open,
  error,
  onOpenChange,
  onSave,
  loading,
}: {
  open: boolean;
  error?: string | null;
  onOpenChange: (open: boolean) => void;
  onSave: (values: { date: string; name: string }) => void;
  loading: boolean;
}) {
  const [date, setDate] = useState("");
  const [name, setName] = useState("");
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Tambah hari libur</DialogTitle>
          <DialogDescription>Tanggal ini akan memakai tipe hari libur dan aturan harga holiday.</DialogDescription>
        </DialogHeader>
        {error ? <ErrorBanner>{error}</ErrorBanner> : null}
        <div className="grid gap-3">
          <Field label="Tanggal">
            <Input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
          </Field>
          <Field label="Nama">
            <Input value={name} onChange={(event) => setName(event.target.value)} placeholder="Idul Fitri" />
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Batal</Button>
          <Button
            loading={loading}
            disabled={!date || name.trim().length < 2}
            onClick={() => onSave({ date, name })}
          >
            Simpan
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
