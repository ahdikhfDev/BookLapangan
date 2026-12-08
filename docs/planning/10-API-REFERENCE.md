# 10 — API Reference

## Base and conventions

- Base path: `/api`
- Format: JSON UTF-8; `Content-Type: application/json`
- Waktu: ISO 8601 UTC (`2026-12-10T12:00:00.000Z`); parameter tanggal memakai `YYYY-MM-DD` lokal venue
- Uang: integer rupiah (`150000`), bukan string
- Nama field: `camelCase`
- ID internal: string; booking memakai `code` 8 karakter di URL publik
- Request ID: setiap response punya header `X-Request-Id`
- Versi: tidak ada `/v1` di MVP; perubahan breaking didokumentasikan di changelog

## Auth

| Area | Mekanisme |
|---|---|
| Publik | Tanpa auth; booking diakses lewat cookie `booking_access` yang ditetapkan saat booking dibuat atau setelah lookup kode + 4 digit HP |
| Admin | Cookie `arenaku_session` + header `X-CSRF-Token` untuk mutasi |
| Webhook | Signature provider / secret header |
| Internal job | `X-Cron-Secret` (hanya untuk endpoint manual trigger di development) |

## Response envelope

Sukses (single):

```json
{ "data": { "id": "bk_01J...", "code": "7F3K9Q2M" } }
```

Sukses (list):

```json
{
  "data": [ { "id": "..." } ],
  "meta": { "page": 1, "limit": 20, "total": 137, "totalPages": 7 }
}
```

Error:

```json
{
  "error": {
    "code": "SLOT_UNAVAILABLE",
    "message": "Slot baru saja diambil orang lain. Pilih jam lain.",
    "details": [{ "field": "startAt", "message": "sudah terisi" }],
    "requestId": "req_01J..."
  }
}
```

`message` berbahasa Indonesia dan aman ditampilkan ke pengguna. Detail teknis hanya di log.

## Health

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/health` | Status proses, versi, waktu server, status DB (`SELECT 1`) |

```json
{ "data": { "status": "ok", "db": "ok", "version": "0.1.0", "time": "2026-12-08T03:00:00.000Z" } }
```

## Public

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/public/venue` | Nama, alamat, telepon, jam operasional, DP, syarat |
| GET | `/api/public/courts` | Daftar court aktif + harga mulai + foto |
| GET | `/api/public/availability?date=YYYY-MM-DD&courtId=` | Slot per court untuk tanggal |
| POST | `/api/public/bookings` | Buat booking + payment |
| POST | `/api/public/bookings/lookup` | Verifikasi kode + 4 digit HP, set cookie akses |
| GET | `/api/public/bookings/:code` | Detail booking (butuh cookie akses) |
| POST | `/api/public/bookings/:code/payment` | Buat ulang / ambil Snap transaction |
| POST | `/api/public/bookings/:code/cancel` | Ajukan pembatalan |
| POST | `/api/public/bookings/:code/reschedule-requests` | Ajukan reschedule |

### GET /api/public/availability

Query: `date` wajib, `courtId` opsional.

```json
{
  "data": {
    "date": "2026-12-10",
    "dayType": "weekday",
    "courts": [
      {
        "courtId": "ct_01J...",
        "name": "Lapangan A",
        "photoUrl": "https://...",
        "slots": [
          { "startAt": "2026-12-10T01:00:00.000Z", "endAt": "2026-12-10T02:00:00.000Z", "price": 150000, "status": "available" },
          { "startAt": "2026-12-10T11:00:00.000Z", "endAt": "2026-12-10T12:00:00.000Z", "price": 200000, "status": "available" },
          { "startAt": "2026-12-10T12:00:00.000Z", "endAt": "2026-12-10T13:00:00.000Z", "price": 200000, "status": "booked" },
          { "startAt": "2026-12-10T13:00:00.000Z", "endAt": "2026-12-10T14:00:00.000Z", "price": 200000, "status": "closed" }
        ]
      }
    ]
  }
}
```

`01:00Z` = 08:00 WIB. Frontend memformat ke jam lokal. `status`: `available|booked|closed|past`. Contoh di atas mengasumsikan tanggal masih jauh; slot yang sudah lewat akan berstatus `past`. Tidak ada data pelanggan.

### POST /api/public/bookings

Header: `Idempotency-Key: <uuid>` wajib.

```json
{
  "courtId": "ct_01J...",
  "startAt": "2026-12-10T12:00:00.000Z",
  "customer": {
    "name": "Budi Santoso",
    "phone": "081234567890",
    "email": "budi@example.com"
  },
  "waConsent": true,
  "termsAccepted": true
}
```

Response `201`:

```json
{
  "data": {
    "code": "7F3K9Q2M",
    "status": "pending_payment",
    "holdUntil": "2026-12-08T03:15:00.000Z",
    "court": { "id": "ct_01J...", "name": "Lapangan A" },
    "startAt": "2026-12-10T12:00:00.000Z",
    "endAt": "2026-12-10T13:00:00.000Z",
    "totalPrice": 200000,
    "depositAmount": 100000,
    "remainingAmount": 100000,
    "payment": {
      "status": "pending",
      "snapRedirectUrl": "https://app.sandbox.midtrans.com/snap/v4/redirection/...",
      "expiresAt": "2026-12-08T03:15:00.000Z"
    }
  }
}
```

Kode: `201` baru, `200` idempotent replay, `409 SLOT_UNAVAILABLE`, `422 VALIDATION_ERROR`, `429 RATE_LIMITED`, `503 PAYMENT_PROVIDER_UNAVAILABLE` (booking tetap dibuat; response menyertakan booking tanpa `snapRedirectUrl`). Response juga menetapkan cookie `booking_access` untuk kode booking ini agar halaman status langsung bisa dibuka.

**Aturan:** server mengabaikan `totalPrice`/`depositAmount` dari klien. `termsAccepted` harus `true`.

### POST /api/public/bookings/lookup

```json
{ "code": "7F3K9Q2M", "phoneLast4": "7890" }
```

Sukses `200`: set cookie `booking_access` (HttpOnly, 24 jam, ditandatangani) + kembalikan detail booking. Gagal `404 BOOKING_NOT_FOUND` (jangan bedakan kode salah vs HP salah) setelah rate limit.

### POST /api/public/bookings/:code/cancel

```json
{ "reason": "Acara keluarga" }
```

Response berisi `status: "cancelled"`, `refundEligible`, `refundStatus`. Kode: `409 BOOKING_NOT_CANCELLABLE` bila sudah final.

### POST /api/public/bookings/:code/reschedule-requests

```json
{
  "requestedCourtId": "ct_01J...",
  "requestedStartAt": "2026-12-11T12:00:00.000Z",
  "reason": "Ada perubahan jadwal"
}
```

`201` dengan `status: "requested"`. `409 SLOT_UNAVAILABLE` bila slot baru sudah terisi (dicek saat pengajuan; dicek ulang saat approve).

## Webhooks

| Method | Endpoint | Auth |
|---|---|---|
| POST | `/api/webhooks/midtrans` | Signature SHA512 |
| POST | `/api/webhooks/waha` | Header `X-Webhook-Secret` (atau HMAC bila tersedia) |

Detail payload dan idempotensi ada di `05-PAYMENTS.md` dan `06-WHATSAPP-NOTIFICATIONS.md`. Webhook selalu membalas `200 {"status":"ok"}` setelah commit; `401` untuk signature salah; `500` untuk error yang boleh di-retry.

## Admin auth

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/api/admin/auth/login` | Login, set cookie + kembalikan `csrfToken` |
| POST | `/api/admin/auth/logout` | Hapus session |
| GET | `/api/admin/auth/me` | User saat ini + `csrfToken` baru |

```json
// POST login
{ "email": "admin@example.com", "password": "••••••••", "remember": false }
```

```json
// 200
{ "data": { "user": { "id": "usr_...", "name": "Andi", "role": "admin" }, "csrfToken": "..." } }
```

## Admin — dashboard & jadwal

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/admin/dashboard?date=` | Ringkasan harian |
| GET | `/api/admin/schedule?date=` | Timeline semua court + booking + closure |

`schedule` mengembalikan court, slot grid, booking ringkas (id, code, nama 2 kata, status, sisa), dan closure. Tidak memuat nomor HP lengkap; detail booking diambil terpisah.

## Admin — bookings

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/admin/bookings?date=&status=&courtId=&q=&page=&limit=` | Daftar booking |
| POST | `/api/admin/bookings` | Booking manual |
| GET | `/api/admin/bookings/:id` | Detail lengkap + payment + refund + notifikasi + audit |
| PATCH | `/api/admin/bookings/:id/status` | Ubah status (`confirm`, `complete`, `no_show`, `cancel`) |
| POST | `/api/admin/bookings/:id/payments` | Catat pembayaran manual |
| POST | `/api/admin/bookings/:id/notifications` | Kirim ulang WA template tertentu |
| GET | `/api/admin/bookings/:id/audit` | Audit khusus booking |

**POST /api/admin/bookings**

```json
{
  "courtId": "ct_01J...",
  "startAt": "2026-12-10T12:00:00.000Z",
  "customer": { "name": "Budi", "phone": "081234567890" },
  "source": "walk_in",
  "payment": { "mode": "deposit_paid", "amount": 100000, "method": "cash" },
  "overridePrice": null,
  "overrideReason": null,
  "sendWa": true,
  "waConsent": true
}
```

`payment.mode`: `unpaid|deposit_paid|paid_full`. `overridePrice` wajib disertai `overrideReason`.

**PATCH /api/admin/bookings/:id/status**

```json
{ "action": "cancel", "reason": "Lapangan banjir", "refund": true }
```

`action`: `confirm|complete|no_show|cancel`. `refund` hanya untuk `cancel`; membuat `Refund` `requested` bila `true`. `confirm` hanya diizinkan jika `paidAmount >= depositAmount`, atau admin menyertakan `overrideReason` (minimal 10 karakter) yang dicatat di audit log.

**POST /api/admin/bookings/:id/payments**

```json
{ "type": "settlement", "method": "cash", "amount": 100000, "reference": null, "note": "Dibayar di kasir" }
```

## Admin — refunds

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/admin/refunds?status=&page=` | Daftar refund |
| POST | `/api/admin/payments/:id/refunds` | Buat permintaan refund |
| PATCH | `/api/admin/refunds/:id` | `approve` / `reject` / `process` |

```json
// PATCH approve
{ "action": "approve", "note": "Sesuai kebijakan H-1" }

// PATCH process
{ "action": "process", "providerRefundId": "TRF-20261208-001", "note": "Transfer BCA" }
```

## Admin — reschedule

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/admin/reschedule-requests?status=` | Daftar permintaan |
| POST | `/api/admin/reschedule-requests/:id/approve` | Setujui (slot dicek ulang) |
| POST | `/api/admin/reschedule-requests/:id/reject` | Tolak + alasan |

## Admin — courts, harga, kalender

| Method | Endpoint | Purpose |
|---|---|---|
| GET/POST | `/api/admin/courts` | Daftar / buat |
| PATCH/DELETE | `/api/admin/courts/:id` | Ubah / nonaktifkan |
| GET/POST | `/api/admin/price-rules` | Daftar / buat |
| PATCH/DELETE | `/api/admin/price-rules/:id` | Ubah / soft delete |
| GET/POST | `/api/admin/holidays` | Daftar / tambah |
| DELETE | `/api/admin/holidays/:id` | Hapus |
| GET/POST | `/api/admin/closures` | Daftar / blokir slot |
| DELETE | `/api/admin/closures/:id` | Buka blokir |
| PATCH | `/api/admin/venue` | Pengaturan venue |

## Admin — payments, customers, notifications

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/admin/payments?status=&from=&to=&q=&page=` | Daftar payment |
| GET | `/api/admin/payments/:id` | Detail + payload + refund |
| POST | `/api/admin/payments/:id/reconcile` | Paksa cek status ke Midtrans |
| GET | `/api/admin/customers?q=&page=` | Daftar pelanggan |
| GET | `/api/admin/customers/:id` | Detail + riwayat booking |
| PATCH | `/api/admin/customers/:id` | Catatan / opt-out manual |
| GET | `/api/admin/notifications?status=&template=&page=` | Log WA |
| POST | `/api/admin/notifications/:id/retry` | Kirim ulang |
| GET | `/api/admin/notifications/status` | Status sesi WAHA |

## Admin — laporan, audit, users

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/admin/reports/revenue?from=&to=&groupBy=day|month` | Pendapatan, refund, piutang |
| GET | `/api/admin/reports/occupancy?from=&to=` | Okupansi per court |
| GET | `/api/admin/audit-logs?actor=&entityType=&from=&to=&page=` | Audit |
| GET/POST | `/api/admin/users` | Daftar / undang user |
| PATCH | `/api/admin/users/:id` | Ubah role / nonaktifkan |

## Internal (development only)

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/api/internal/jobs/run` | Trigger worker manual, header `X-Cron-Secret`; 404 di production |

## Status codes

| Code | Kapan |
|---|---|
| 200 | Sukses baca/ubah |
| 201 | Resource dibuat |
| 204 | Logout / hapus tanpa body |
| 400 | Body tidak valid secara sintaks |
| 401 | Belum login / signature salah |
| 403 | Role tidak cukup / akses booking ditolak |
| 404 | Resource tidak ada (juga untuk lookup booking yang gagal) |
| 409 | Konflik: slot, status, refund melebihi nominal |
| 422 | Validasi field gagal |
| 429 | Rate limit |
| 500 | Bug / error tak terduga |
| 503 | DB lock, Midtrans/WAHA tidak tersedia |

## Rate limits

| Endpoint | Limit |
|---|---|
| `POST /api/public/bookings` | 5 / 10 menit per IP, 3 / hari per nomor HP |
| `POST /api/public/bookings/lookup` | 10 / 10 menit per IP |
| `POST /api/public/bookings/:code/payment` | 5 / menit per booking |
| `POST /api/admin/auth/login` | 5 / 15 menit per email + IP |
| `POST /api/webhooks/midtrans` | 120 / menit per IP (longgar; signature yang melindungi) |
| Endpoint admin lain | 300 / menit per user |

Rate limit disimpan in-memory (Map dengan TTL) karena satu proses. Restart menghapus hitungan; dapat diterima untuk MVP. Jangan memakai Redis.

## Pagination, sorting, filter

- `page` default 1, `limit` default 20, maksimal 100.
- `sort` hanya untuk endpoint yang mendokumentasikannya (`bookings`: `startAt|createdAt`, default `startAt`).
- Filter tanggal selalu `YYYY-MM-DD` lokal venue dan inklusif.
- Pencarian `q` minimal 2 karakter; mencari kode booking, nama, atau 4 digit terakhir HP.

## Idempotency

- Booking publik: `Idempotency-Key` wajib, disimpan di `Booking.idempotencyKey`.
- Payment manual dan refund: klien mengirim `Idempotency-Key`; server menyimpan di `AuditLog` dengan action + key, atau tabel `IdempotencyKey` bila dibutuhkan. Untuk MVP, validasi cukup dengan menolak duplikasi nominal + referensi dalam 60 detik.
- Webhook: `PaymentEvent.providerEventId`.

## Compatibility

Jika field response dihapus atau diubah tipe, itu breaking: perbarui frontend dalam commit yang sama dan catat di changelog. Menambah field opsional bukan breaking.
