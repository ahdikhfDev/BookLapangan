# 09 — Database Schema

## Choice

**SQLite + Prisma.** Satu venue, satu proses, volume < 5.000 booking/bulan. SQLite dengan WAL menangani baca bersamaan dengan baik; penulisan diserialisasi, yang justru membantu mencegah double booking. Backup = satu file. PostgreSQL ditunda sampai ada multi-venue atau > 50 penulisan/detik.

Konvensi:

- Nama tabel `snake_case` lewat `@@map`, model Prisma `PascalCase`.
- ID internal `cuid2` (string 24), kecuali disebut lain.
- Waktu disimpan UTC (`DateTime`), ditampilkan di `Asia/Jakarta`.
- Uang integer rupiah (`Int`), tidak ada float.
- Soft delete hanya untuk `PriceRule` (`deletedAt`); entitas transaksi tidak dihapus.
- Semua tabel punya `createdAt`; yang bisa berubah punya `updatedAt`.

## Entity relationship

```mermaid
erDiagram
    VENUE ||--o{ COURT : has
    VENUE ||--o{ USER : employs
    COURT ||--o{ PRICE_RULE : priced_by
    COURT ||--o{ CLOSURE : blocked_by
    COURT ||--o{ BOOKING : hosts
    CUSTOMER ||--o{ BOOKING : makes
    BOOKING ||--|| BOOKING_SLOT : locks
    BOOKING ||--o{ PAYMENT : paid_by
    PAYMENT ||--o{ PAYMENT_EVENT : receives
    PAYMENT ||--o{ REFUND : refunded_by
    BOOKING ||--o{ NOTIFICATION_JOB : notifies
    BOOKING ||--o{ RESCHEDULE_REQUEST : reschedules
    USER ||--o{ SESSION : owns
    USER ||--o{ AUDIT_LOG : acts
```

## Models

### Venue

| Field | Type | Notes |
|---|---|---|
| id | String @id | |
| name | String | tampil publik |
| address | String | |
| phone | String | |
| timezone | String @default("Asia/Jakarta") | IANA |
| openTime | String | `"08:00"` |
| closeTime | String | `"23:00"` |
| slotMinutes | Int @default(60) | 30 atau 60 |
| depositPercent | Int @default(50) | 0–100 |
| cancelCutoffHours | Int @default(18) | batas refund |
| reminderH1Time | String @default("09:00") | |
| reminderH2Enabled | Boolean @default(true) | |
| reminderExpiredEnabled | Boolean @default(false) | |
| waSession | String @default("arenaku") | nama sesi WAHA |
| termsText | String | markdown sederhana |
| createdAt / updatedAt | DateTime | |

MVP hanya boleh ada **satu** baris Venue; seed membuatnya dan API menolak pembuatan kedua.

### User

| Field | Type | Notes |
|---|---|---|
| id | String @id | |
| email | String @unique | lowercase |
| passwordHash | String | Argon2id |
| name | String | |
| role | Role | `admin`, `staff` |
| isActive | Boolean @default(true) | |
| lastLoginAt | DateTime? | |
| createdAt / updatedAt | DateTime | |

### Session

| Field | Type | Notes |
|---|---|---|
| id | String @id | |
| userId | String | FK User, onDelete Cascade |
| tokenHash | String @unique | SHA-256 dari token |
| csrfToken | String | dikirim ke klien saat login |
| expiresAt | DateTime | |
| ip | String? | |
| userAgent | String? | max 255 |
| lastUsedAt | DateTime | |
| createdAt | DateTime | |

Index: `userId`, `expiresAt`.

### Court

| Field | Type | Notes |
|---|---|---|
| id | String @id | |
| venueId | String | FK Venue |
| name | String | "Lapangan A" |
| description | String? | max 280 |
| photoUrl | String? | URL eksternal, https |
| basePricePerHour | Int | fallback harga |
| isActive | Boolean @default(true) | |
| sortOrder | Int @default(0) | |
| createdAt / updatedAt | DateTime | |

Index: `@@unique([venueId, name])`.

### PriceRule

| Field | Type | Notes |
|---|---|---|
| id | String @id | |
| courtId | String? | null = semua lapangan |
| dayType | DayType | `weekday`, `weekend`, `holiday` |
| startTime | String | `"17:00"` inklusif |
| endTime | String | `"23:00"` eksklusif |
| pricePerHour | Int | > 0 |
| deletedAt | DateTime? | soft delete |
| createdAt / updatedAt | DateTime | |

Validasi aplikasi: tidak ada rentang tumpang tindih untuk kombinasi `(courtId, dayType)` yang sama dan `deletedAt = null`.

### Holiday

| Field | Type | Notes |
|---|---|---|
| id | String @id | |
| date | DateTime @unique | disimpan 00:00 UTC dari tanggal lokal (lihat catatan tanggal) |
| name | String | "Idul Fitri" |
| createdAt | DateTime | |

### Closure

| Field | Type | Notes |
|---|---|---|
| id | String @id | |
| courtId | String? | null = semua lapangan |
| date | DateTime | tanggal lokal |
| startTime | String | `"10:00"` |
| endTime | String | `"12:00"` |
| reason | ClosureReason | `maintenance`, `event`, `private`, `other` |
| note | String? | max 280 |
| createdByUserId | String | FK User |
| createdAt | DateTime | |

Index: `(date)`, `(courtId, date)`.

### Customer

| Field | Type | Notes |
|---|---|---|
| id | String @id | |
| name | String | max 80 |
| phone | String @unique | dinormalisasi `628xxxxxxxxxx` |
| email | String? | lowercase, max 120 |
| waConsentAt | DateTime? | null = tidak setuju |
| waOptOutAt | DateTime? | diisi saat balas STOP |
| notes | String? | catatan admin, max 500 |
| createdAt / updatedAt | DateTime | |

Index: `phone`. Tidak ada hard delete.

### Booking

| Field | Type | Notes |
|---|---|---|
| id | String @id | |
| code | String @unique | 8 karakter, tanpa `0O1I` |
| venueId | String | FK Venue |
| courtId | String | FK Court |
| customerId | String | FK Customer |
| startAt | DateTime | UTC |
| endAt | DateTime | UTC |
| status | BookingStatus | lihat enum |
| source | BookingSource | `online`, `walk_in`, `phone`, `whatsapp` |
| totalPrice | Int | snapshot |
| depositAmount | Int | snapshot |
| paidAmount | Int @default(0) | total pembayaran `paid`, dikurangi? tidak; lihat catatan |
| priceRuleId | String? | rule yang dipakai |
| holdUntil | DateTime? | hanya `pending_payment` |
| confirmedAt | DateTime? | |
| checkedInAt | DateTime? | |
| completedAt | DateTime? | |
| cancelledAt | DateTime? | |
| cancelReason | String? | |
| notes | String? | max 500 |
| createdByUserId | String? | null untuk booking online |
| idempotencyKey | String @unique | UUID dari klien |
| createdAt / updatedAt | DateTime | |

Index: `(startAt)`, `(courtId, startAt)`, `(status, holdUntil)`, `(customerId)`.

**Catatan `paidAmount`:** jumlah `Payment.amount` dengan status `paid` untuk booking ini (**gross**, tidak dikurangi refund). Refund dicatat terpisah di `Refund` dan laporan menghitung net = `paidAmount` − total refund `processed`. Kolom ini disimpan agar query cepat dan wajib dihitung ulang di dalam transaksi yang sama setiap kali payment berubah. Jika berbeda dengan hasil agregasi, worker rekonsiliasi harian menandai `needsReview`.

### BookingSlot

| Field | Type | Notes |
|---|---|---|
| id | String @id | |
| bookingId | String | FK Booking, onDelete Cascade |
| courtId | String | FK Court |
| startAt | DateTime | UTC |
| createdAt | DateTime | |

Constraint: `@@unique([courtId, startAt])`. Index: `(bookingId)`, `(startAt)`.

Baris ini adalah **lock fisik** slot. Dibuat saat booking, dihapus saat `cancelled`/`expired`, dipertahankan saat `completed`/`no_show`.

### Payment

| Field | Type | Notes |
|---|---|---|
| id | String @id | |
| bookingId | String | FK Booking |
| provider | PaymentProvider | `midtrans`, `manual` |
| providerOrderId | String? @unique | `ARK-<code>-<attempt>`, null untuk manual |
| providerTransactionId | String? | |
| attempt | Int @default(1) | |
| amount | Int | > 0 |
| status | PaymentStatus | lihat enum |
| method | String? | `qris`, `bank_transfer`, `cash`, `qris_static`, dll |
| snapToken | String? | jangan pernah dikirim ke publik selain pemilik booking |
| snapRedirectUrl | String? | |
| isOrphan | Boolean @default(false) | dibayar setelah hold expired |
| isDuplicate | Boolean @default(false) | pembayaran kedua |
| needsReview | Boolean @default(false) | fraud challenge / nominal aneh |
| paidAt | DateTime? | |
| expiresAt | DateTime? | = holdUntil |
| rawPayload | String? | JSON dari provider, akses admin |
| createdAt / updatedAt | DateTime | |

Index: `(bookingId)`, `(status)`, `(paidAt)`.

### PaymentEvent

| Field | Type | Notes |
|---|---|---|
| id | String @id | |
| paymentId | String? | FK Payment |
| providerOrderId | String | |
| providerEventId | String @unique | `transaction_id:status:status_code:fraud_status` |
| eventType | String | `midtrans.notification`, `midtrans.reconcile` |
| payload | String | JSON |
| processedAt | DateTime? | |
| createdAt | DateTime | |

### Refund

| Field | Type | Notes |
|---|---|---|
| id | String @id | |
| paymentId | String | FK Payment |
| bookingId | String | FK Booking |
| amount | Int | > 0 |
| reason | String | max 280 |
| status | RefundStatus | `requested`, `approved`, `rejected`, `processed` |
| requestedBy | String | `customer`, `admin`, `system` |
| approvedByUserId | String? | |
| processedByUserId | String? | |
| providerRefundId | String? | nomor referensi transfer |
| notes | String? | |
| decidedAt | DateTime? | |
| processedAt | DateTime? | |
| createdAt / updatedAt | DateTime | |

### RescheduleRequest

| Field | Type | Notes |
|---|---|---|
| id | String @id | |
| bookingId | String | FK Booking |
| requestedCourtId | String | FK Court |
| requestedStartAt | DateTime | UTC |
| requestedEndAt | DateTime | UTC |
| reason | String? | |
| status | RescheduleStatus | `requested`, `approved`, `rejected` |
| requestedBy | String | `customer`, `admin` |
| decidedByUserId | String? | |
| decidedAt | DateTime? | |
| createdAt / updatedAt | DateTime | |

### NotificationJob

| Field | Type | Notes |
|---|---|---|
| id | String @id | |
| bookingId | String | FK Booking |
| template | String | `booking_confirmed`, `reminder_h1`, dst |
| toPhone | String | tersamar di UI |
| payloadJson | String | data template |
| status | NotificationStatus | `queued`, `sending`, `sent`, `failed`, `skipped` |
| attempts | Int @default(0) | |
| nextAttemptAt | DateTime? | |
| lastError | String? | max 500, sudah di-redaksi |
| dedupeKey | String | `auto`, `retry:<ts>`, `reschedule:<id>` |
| providerMessageId | String? | |
| sentAt | DateTime? | |
| deliveredAt | DateTime? | |
| readAt | DateTime? | |
| createdAt / updatedAt | DateTime | |

Constraint: `@@unique([bookingId, template, dedupeKey])`. Index: `(status, nextAttemptAt)`.

### AuditLog

| Field | Type | Notes |
|---|---|---|
| id | String @id | |
| actorUserId | String? | null untuk sistem |
| action | String | `booking.cancel`, `payment.manual`, `refund.process`, dst |
| entityType | String | |
| entityId | String | |
| beforeJson | String? | |
| afterJson | String? | |
| ip | String? | |
| userAgent | String? | |
| createdAt | DateTime | |

Index: `(entityType, entityId)`, `(createdAt)`, `(actorUserId)`.

## Enums

```prisma
enum Role { admin staff }
enum DayType { weekday weekend holiday }
enum ClosureReason { maintenance event private other }
enum BookingStatus { pending_payment confirmed completed cancelled expired no_show }
enum BookingSource { online walk_in phone whatsapp }
enum PaymentProvider { midtrans manual }
enum PaymentStatus { pending paid failed expired refunded partially_refunded }
enum RefundStatus { requested approved rejected processed }
enum RescheduleStatus { requested approved rejected }
enum NotificationStatus { queued sending sent failed skipped }
```

Enum ini **identik** di API, UI, dan acceptance criteria. Jangan menambah nilai baru tanpa memperbarui `04`, `05`, `06`, `10`, dan `16`.

## Data rules

1. **Uang:** semua nominal integer rupiah. Tidak ada `Float`/`Decimal` untuk uang. Format hanya di lapisan UI.
2. **Tanggal:** `Holiday.date` dan `Closure.date` disimpan sebagai tengah malam UTC dari tanggal lokal (`2026-12-10T00:00:00.000Z`). Jangan mengonversi ulang dengan timezone saat membaca; bandingkan sebagai tanggal kalender. Beri komentar di kode.
3. **Slot:** `endAt = startAt + slotMinutes`. Tidak ada slot lintas hari.
4. **Transaksi:** pembuatan booking, perubahan status, pembayaran manual, refund, dan reschedule memakai `prisma.$transaction` dengan `BEGIN IMMEDIATE` (raw) dan retry `SQLITE_BUSY` maksimal 3×.
5. **Hapus:** booking, payment, refund, audit tidak dihapus. Court dan PriceRule memakai nonaktif/soft delete.
6. **PII:** nomor HP dan email tidak dipakai di log aplikasi. `rawPayload` Midtrans hanya dibaca admin.
7. **Retensi:** NotificationJob payload dihapus setelah 90 hari (isi `payloadJson = '{}'`), job tetap untuk statistik. Audit log minimal 1 tahun.
8. **Backup:** file `arenaku.db`, `arenaku.db-wal`, `arenaku.db-shm` harus konsisten; gunakan `sqlite3 .backup`, jangan copy file saat server berjalan.

## Prisma notes

- SQLite tidak mendukung enum native; Prisma menyimpan sebagai `TEXT` dan memvalidasi di aplikasi.
- `@@unique([courtId, startAt])` menjadi unique index nyata.
- `providerOrderId` unik tetapi nullable; SQLite mengizinkan banyak `NULL`.
- Untuk laporan agregat, gunakan `$queryRaw` dengan parameter binding, bukan string interpolation.
- Jalankan `PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON;` saat koneksi dibuka.

## Seed data

- 1 Venue "Arenaku" dengan jam 08:00–23:00, DP 50%.
- 2 Court: "Lapangan A", "Lapangan B", `basePricePerHour = 150000`.
- Price rules contoh: weekday 08–17 Rp150.000, weekday 17–23 Rp200.000, weekend 08–23 Rp250.000, holiday 08–23 Rp275.000.
- 1 User admin dari env.
- 0 Customer, 0 Booking di production.
- Development only: 3 customer + 5 booking contoh pada tanggal relatif hari ini (bukan tanggal hardcode), agar UI tidak kosong.
