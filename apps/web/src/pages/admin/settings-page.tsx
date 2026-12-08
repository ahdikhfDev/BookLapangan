import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  formatDateTimeID,
  type ApiEnvelope,
  type NotificationStatusInfo,
  type Role,
} from "@arenaku/shared";
import {
  CheckCircle2,
  KeyRound,
  MessageSquareText,
  Plus,
  QrCode,
  RefreshCw,
  Save,
  Settings,
  UserPlus,
  Users,
} from "lucide-react";
import { api, ApiError } from "../../lib/api";
import { useMe } from "../../lib/auth";
import { queryClient, queryKeys } from "../../lib/query-client";
import { PageHeader, ErrorBanner, ErrorState, Skeleton } from "../../components/ui/feedback";
import { Button } from "../../components/ui/button";
import { Badge } from "../../components/ui/badge";
import { Field, Input, Select, Textarea } from "../../components/ui/input";
import { Switch, Tabs, TabsContent, TabsList, TabsTrigger } from "../../components/ui/tabs-switch";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../../components/ui/dialog";
import { cn } from "../../lib/utils";

interface VenueSettings {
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
  reminderH1Time: string;
  reminderH2Enabled: boolean;
  reminderExpiredEnabled: boolean;
  waSession: string;
  termsText: string;
}

interface UserRow {
  id: string;
  email: string;
  name: string;
  role: Role;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

export function SettingsPage() {
  const { data: auth } = useMe();
  const [error, setError] = useState<string | null>(null);
  const [userDialog, setUserDialog] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);

  const venueQuery = useQuery({
    queryKey: ["venue-settings"],
    queryFn: async () => (await api<ApiEnvelope<VenueSettings>>("/api/admin/venue")).data,
  });
  const usersQuery = useQuery({
    queryKey: queryKeys.users,
    queryFn: async () => (await api<ApiEnvelope<UserRow[]>>("/api/admin/users")).data,
  });
  const waQuery = useQuery({
    queryKey: queryKeys.waStatus,
    queryFn: async () => (await api<ApiEnvelope<NotificationStatusInfo>>("/api/admin/notifications/status")).data,
    refetchInterval: 60_000,
  });

  const saveVenue = useMutation({
    mutationFn: (values: Record<string, unknown>) =>
      api("/api/admin/venue", { method: "PATCH", body: values }),
    onSuccess: async () => {
      toast.success("Pengaturan venue disimpan.");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["venue-settings"] }),
        queryClient.invalidateQueries({ queryKey: queryKeys.venue }),
        queryClient.invalidateQueries({ queryKey: ["availability"] }),
      ]);
      setError(null);
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : "Gagal menyimpan pengaturan."),
  });

  const createUser = useMutation({
    mutationFn: (values: Record<string, unknown>) => api("/api/admin/users", { method: "POST", body: values }),
    onSuccess: async () => {
      toast.success("Akun dibuat.");
      setUserDialog(false);
      setError(null);
      await queryClient.invalidateQueries({ queryKey: queryKeys.users });
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : "Gagal membuat akun."),
  });

  const updateUser = useMutation({
    mutationFn: (input: { id: string; patch: Record<string, unknown> }) =>
      api(`/api/admin/users/${input.id}`, { method: "PATCH", body: input.patch }),
    onSuccess: async () => {
      toast.success("Akun diperbarui.");
      await queryClient.invalidateQueries({ queryKey: queryKeys.users });
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : "Gagal memperbarui akun."),
  });

  return (
    <div>
      <PageHeader
        eyebrow="Konfigurasi"
        title="Pengaturan"
        description="Identitas venue, aturan operasional, akun pengelola, dan koneksi WhatsApp."
      />

      {error ? (
        <div className="mb-4">
          <ErrorBanner>{error}</ErrorBanner>
        </div>
      ) : null}

      <Tabs defaultValue="venue">
        <TabsList>
          <TabsTrigger value="venue">
            <Settings className="mr-1.5 size-3.5" /> Venue
          </TabsTrigger>
          <TabsTrigger value="users">
            <Users className="mr-1.5 size-3.5" /> Pengguna
          </TabsTrigger>
          <TabsTrigger value="whatsapp">
            <MessageSquareText className="mr-1.5 size-3.5" /> WhatsApp
          </TabsTrigger>
        </TabsList>

        <TabsContent value="venue">
          {venueQuery.isLoading ? (
            <Skeleton className="h-96 rounded-2xl" />
          ) : venueQuery.isError || !venueQuery.data ? (
            <ErrorState onRetry={() => void venueQuery.refetch()} />
          ) : (
            <VenueForm
              venue={venueQuery.data}
              onSave={(values) => saveVenue.mutate(values)}
              loading={saveVenue.isPending}
            />
          )}
        </TabsContent>

        <TabsContent value="users">
          <div className="mb-4 flex items-center justify-between">
            <p className="text-xs text-muted">
              Setiap staff memiliki akun sendiri. Nonaktifkan akun alih-alih menghapus.
            </p>
            <Button onClick={() => setUserDialog(true)}>
              <UserPlus /> Tambah akun
            </Button>
          </div>
          {usersQuery.isLoading ? (
            <Skeleton className="h-64 rounded-2xl" />
          ) : usersQuery.isError ? (
            <ErrorState onRetry={() => void usersQuery.refetch()} />
          ) : (
            <div className="overflow-hidden rounded-2xl border border-border bg-surface shadow-card">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[700px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-border bg-bg text-[10px] font-bold uppercase tracking-wide text-muted">
                      <th className="px-4 py-3">Nama</th>
                      <th className="px-4 py-3">Email</th>
                      <th className="px-4 py-3">Role</th>
                      <th className="px-4 py-3">Login terakhir</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {usersQuery.data?.map((user) => (
                      <tr key={user.id}>
                        <td className="px-4 py-3 text-xs font-semibold">{user.name}</td>
                        <td className="px-4 py-3 text-xs text-muted">{user.email}</td>
                        <td className="px-4 py-3">
                          <Badge tone={user.role === "admin" ? "navy" : "neutral"}>
                            {user.role === "admin" ? "Admin" : "Staff"}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-[11px] text-muted">
                          {user.lastLoginAt
                            ? formatDateTimeID(new Date(user.lastLoginAt), "Asia/Jakarta")
                            : "Belum pernah"}
                        </td>
                        <td className="px-4 py-3">
                          {user.isActive ? (
                            <Badge tone="success" dot>Aktif</Badge>
                          ) : (
                            <Badge tone="danger">Nonaktif</Badge>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-8"
                            disabled={user.id === auth?.user.id}
                            onClick={() =>
                              updateUser.mutate({ id: user.id, patch: { isActive: !user.isActive } })
                            }
                          >
                            {user.isActive ? "Nonaktifkan" : "Aktifkan"}
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-info/15 bg-info-soft px-4 py-3 text-[11px] leading-relaxed text-info">
            <KeyRound className="mt-0.5 size-3.5 shrink-0" />
            Lupa password? Tidak ada email reset di MVP. Jalankan{" "}
            <code className="rounded bg-white/60 px-1">npm run user:reset-password -- --email ...</code>{" "}
            di server.
          </div>
        </TabsContent>

        <TabsContent value="whatsapp">
          <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
            <div className="rounded-2xl border border-border bg-surface p-5 shadow-card">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-bold">Sesi WhatsApp</h2>
                <Button variant="outline" size="sm" onClick={() => void waQuery.refetch()}>
                  <RefreshCw /> Periksa
                </Button>
              </div>
              {waQuery.isLoading ? (
                <Skeleton className="mt-4 h-32" />
              ) : waQuery.isError || !waQuery.data ? (
                <ErrorBanner>Gagal memeriksa status WhatsApp.</ErrorBanner>
              ) : (
                <div className="mt-4 space-y-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={waQuery.data.status === "WORKING" ? "success" : "warning"} dot>
                      {waQuery.data.status}
                    </Badge>
                    <Badge tone="neutral">{waQuery.data.provider}</Badge>
                    <Badge tone={waQuery.data.mode === "mock" ? "info" : "success"}>
                      {waQuery.data.mode === "mock" ? "Mode demo" : "Live"}
                    </Badge>
                    {waQuery.data.qrAvailable ? (
                      <Button size="sm" variant="outline" onClick={() => setQrOpen(true)}>
                        <QrCode /> Tampilkan QR
                      </Button>
                    ) : null}
                  </div>
                  <dl className="grid gap-2 rounded-xl bg-bg p-3 text-xs sm:grid-cols-2">
                    <div>
                      <dt className="text-[9px] font-bold uppercase tracking-wide text-muted">Sesi</dt>
                      <dd className="font-medium">{waQuery.data.session}</dd>
                    </div>
                    <div>
                      <dt className="text-[9px] font-bold uppercase tracking-wide text-muted">
                        Terakhir diperiksa
                      </dt>
                      <dd className="font-medium">
                        {formatDateTimeID(new Date(waQuery.data.lastCheckedAt), "Asia/Jakarta")}
                      </dd>
                    </div>
                  </dl>
                  <div
                    className={cn(
                      "rounded-xl px-4 py-3 text-xs leading-relaxed",
                      waQuery.data.mode === "mock" ? "bg-info-soft text-info" : "bg-success-soft text-success",
                    )}
                  >
                    {waQuery.data.mode === "mock" ? (
                      <>
                        <p className="font-semibold">WAHA belum dikonfigurasi.</p>
                        <p className="mt-1 text-info/80">
                          Semua pesan dicatat ke log server. Booking tetap memakai alur normal.
                          Isi <code>WAHA_BASE_URL</code>, <code>WAHA_API_KEY</code>, dan set{" "}
                          <code>WAHA_MOCK=false</code> untuk mengaktifkan pengiriman nyata.
                        </p>
                      </>
                    ) : (
                      <>
                        <p className="font-semibold">Sesi terhubung.</p>
                        <p className="mt-1 text-success/80">
                          Pastikan volume sesi WAHA persisten agar tidak perlu scan QR setiap
                          restart.
                        </p>
                      </>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="rounded-2xl bg-navy p-5 text-white shadow-float">
              <CheckCircle2 className="size-5 text-lime" />
              <h2 className="mt-3 font-display text-lg font-bold">Aturan pengiriman</h2>
              <ul className="mt-3 space-y-2.5 text-xs leading-relaxed text-white/55">
                <li>• Konfirmasi dikirim setelah DP diterima, maksimal 60 detik.</li>
                <li>• Pengingat H-1 pukul 09.00 dan 2 jam sebelum main.</li>
                <li>• Tanpa persetujuan pelanggan, tidak ada pesan dikirim.</li>
                <li>• Balasan STOP langsung mematikan opt-in.</li>
                <li>• Gagal kirim diulang 3× dengan backoff 1/5/15 menit.</li>
              </ul>
              <p className="mt-4 border-t border-white/10 pt-3 text-[10px] leading-relaxed text-white/35">
                Satu nomor venue untuk semua pesan. Jangan gunakan nomor pribadi pemilik agar
                riwayat chat tidak bercampur.
              </p>
            </div>
          </div>
        </TabsContent>
      </Tabs>

      {userDialog ? (
        <CreateUserDialog
          open
          onOpenChange={(open) => !open && setUserDialog(false)}
          onSave={(values) => createUser.mutate(values)}
          loading={createUser.isPending}
        />
      ) : null}

      <Dialog open={qrOpen} onOpenChange={setQrOpen}>
        <DialogContent className="max-w-md text-center">
          <DialogHeader>
            <DialogTitle>Scan QR WhatsApp</DialogTitle>
            <DialogDescription>
              Buka WhatsApp di HP nomor venue, lalu pilih Perangkat Tertaut → Tautkan
              perangkat. QR tidak boleh dibagikan ke publik.
            </DialogDescription>
          </DialogHeader>
          <div className="mx-auto grid min-h-64 w-full max-w-xs place-items-center rounded-2xl border border-border bg-white p-4">
            <img
              src={`/api/admin/whatsapp/qr?ts=${Date.now()}`}
              alt="QR sesi WhatsApp WAHA"
              className="max-h-64 w-auto"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setQrOpen(false)}>Tutup</Button>
            <Button onClick={() => void waQuery.refetch()}>
              <RefreshCw /> Periksa status
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function VenueForm({
  venue,
  onSave,
  loading,
}: {
  venue: VenueSettings;
  onSave: (values: Record<string, unknown>) => void;
  loading: boolean;
}) {
  const [form, setForm] = useState({
    name: venue.name,
    address: venue.address,
    phone: venue.phone,
    openTime: venue.openTime,
    closeTime: venue.closeTime,
    slotMinutes: String(venue.slotMinutes),
    depositPercent: String(venue.depositPercent),
    cancelCutoffHours: String(venue.cancelCutoffHours),
    reminderH1Time: venue.reminderH1Time,
    reminderH2Enabled: venue.reminderH2Enabled,
    reminderExpiredEnabled: venue.reminderExpiredEnabled,
    termsText: venue.termsText,
  });

  useEffect(() => {
    // Keeps the form in sync if settings are refetched after save.
    setForm({
      name: venue.name,
      address: venue.address,
      phone: venue.phone,
      openTime: venue.openTime,
      closeTime: venue.closeTime,
      slotMinutes: String(venue.slotMinutes),
      depositPercent: String(venue.depositPercent),
      cancelCutoffHours: String(venue.cancelCutoffHours),
      reminderH1Time: venue.reminderH1Time,
      reminderH2Enabled: venue.reminderH2Enabled,
      reminderExpiredEnabled: venue.reminderExpiredEnabled,
      termsText: venue.termsText,
    });
  }, [venue]);

  const update = (key: keyof typeof form, value: string | boolean) =>
    setForm((current) => ({ ...current, [key]: value }));

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
      <div className="space-y-4">
        <div className="rounded-2xl border border-border bg-surface p-5 shadow-card">
          <h2 className="font-display text-lg font-bold">Identitas venue</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <Field label="Nama venue" className="sm:col-span-2">
              <Input value={form.name} onChange={(event) => update("name", event.target.value)} />
            </Field>
            <Field label="Alamat" className="sm:col-span-2">
              <Input value={form.address} onChange={(event) => update("address", event.target.value)} />
            </Field>
            <Field label="Telepon">
              <Input value={form.phone} onChange={(event) => update("phone", event.target.value)} />
            </Field>
            <Field label="Zona waktu" hint="Perubahan butuh restart server.">
              <Input value={venue.timezone} disabled />
            </Field>
          </div>
        </div>

        <div className="rounded-2xl border border-border bg-surface p-5 shadow-card">
          <h2 className="font-display text-lg font-bold">Operasional</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <Field label="Jam buka">
              <Input type="time" value={form.openTime} onChange={(event) => update("openTime", event.target.value)} />
            </Field>
            <Field label="Jam tutup">
              <Input type="time" value={form.closeTime} onChange={(event) => update("closeTime", event.target.value)} />
            </Field>
            <Field label="Durasi slot">
              <Select
                value={form.slotMinutes}
                onChange={(event) => update("slotMinutes", event.target.value)}
              >
                <option value="60">60 menit</option>
                <option value="30">30 menit</option>
              </Select>
            </Field>
            <Field label="DP default (%)">
              <Input
                type="number"
                min={0}
                max={100}
                value={form.depositPercent}
                onChange={(event) => update("depositPercent", event.target.value)}
              />
            </Field>
            <Field label="Batas batal refund (jam)">
              <Input
                type="number"
                min={0}
                max={168}
                value={form.cancelCutoffHours}
                onChange={(event) => update("cancelCutoffHours", event.target.value)}
              />
            </Field>
            <Field label="Jam reminder H-1">
              <Input type="time" value={form.reminderH1Time} onChange={(event) => update("reminderH1Time", event.target.value)} />
            </Field>
          </div>
          <div className="mt-4 space-y-2.5">
            <label className="flex items-center justify-between rounded-lg border border-border px-3 py-2.5 text-sm">
              <span>
                <span className="font-semibold">Reminder 2 jam sebelum main</span>
                <span className="mt-0.5 block text-[10px] text-muted">Hanya untuk booking yang sudah dikonfirmasi.</span>
              </span>
              <Switch checked={form.reminderH2Enabled} onCheckedChange={(value) => update("reminderH2Enabled", value)} />
            </label>
            <label className="flex items-center justify-between rounded-lg border border-border px-3 py-2.5 text-sm">
              <span>
                <span className="font-semibold">Kirim WA saat hold kedaluwarsa</span>
                <span className="mt-0.5 block text-[10px] text-muted">Default mati untuk mengurangi spam.</span>
              </span>
              <Switch checked={form.reminderExpiredEnabled} onCheckedChange={(value) => update("reminderExpiredEnabled", value)} />
            </label>
          </div>
        </div>

        <div className="rounded-2xl border border-border bg-surface p-5 shadow-card">
          <h2 className="font-display text-lg font-bold">Teks syarat & kebijakan</h2>
          <p className="text-xs text-muted">Markdown sederhana. Tampil di halaman /kebijakan.</p>
          <Textarea
            value={form.termsText}
            onChange={(event) => update("termsText", event.target.value)}
            className="mt-3 min-h-64 font-mono text-xs"
          />
        </div>
      </div>

      <div className="space-y-3 lg:sticky lg:top-24">
        <div className="rounded-2xl bg-navy p-5 text-white shadow-float">
          <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-lime">Simpan perubahan</p>
          <p className="mt-2 text-xs leading-relaxed text-white/55">
            Perubahan jam operasional dan slot berlaku untuk slot baru. Booking lama tidak berubah.
          </p>
          <Button
            className="mt-4 w-full"
            loading={loading}
            onClick={() =>
              onSave({
                name: form.name,
                address: form.address,
                phone: form.phone,
                openTime: form.openTime,
                closeTime: form.closeTime,
                slotMinutes: Number(form.slotMinutes),
                depositPercent: Number(form.depositPercent),
                cancelCutoffHours: Number(form.cancelCutoffHours),
                reminderH1Time: form.reminderH1Time,
                reminderH2Enabled: form.reminderH2Enabled,
                reminderExpiredEnabled: form.reminderExpiredEnabled,
                termsText: form.termsText,
              })
            }
          >
            <Save /> Simpan pengaturan
          </Button>
        </div>
        <div className="rounded-xl border border-border bg-surface p-4 text-[11px] leading-relaxed text-muted">
          Perubahan dicatat di audit log dengan nilai sebelum dan sesudah. Pastikan alamat dan
          nomor telepon sudah benar sebelum go-live.
        </div>
      </div>
    </div>
  );
}

function CreateUserDialog({
  open,
  onOpenChange,
  onSave,
  loading,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (values: Record<string, unknown>) => void;
  loading: boolean;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("staff");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Tambah akun pengelola</DialogTitle>
          <DialogDescription>
            Password minimal 12 karakter. Bagikan lewat kanal aman, jangan lewat chat grup.
          </DialogDescription>
        </DialogHeader>
        {error ? <ErrorBanner>{error}</ErrorBanner> : null}
        <div className="mt-3 grid gap-3">
          <Field label="Nama">
            <Input value={name} onChange={(event) => setName(event.target.value)} />
          </Field>
          <Field label="Email">
            <Input type="email" value={email} onChange={(event) => setEmail(event.target.value)} />
          </Field>
          <Field label="Role">
            <Select value={role} onChange={(event) => setRole(event.target.value as Role)}>
              <option value="staff">Staff</option>
              <option value="admin">Admin</option>
            </Select>
          </Field>
          <Field label="Password awal">
            <Input type="password" value={password} onChange={(event) => setPassword(event.target.value)} />
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Batal</Button>
          <Button
            loading={loading}
            onClick={() => {
              if (name.trim().length < 2 || !email.includes("@") || password.length < 12) {
                setError("Lengkapi nama, email valid, dan password minimal 12 karakter.");
                return;
              }
              setError(null);
              onSave({ name, email, role, password });
            }}
          >
            <Plus /> Buat akun
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
