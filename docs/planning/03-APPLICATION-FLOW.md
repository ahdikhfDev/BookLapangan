# 03 — Application Flow

Semua waktu adalah `Asia/Jakarta`. "Hari ini" berarti tanggal lokal venue, bukan UTC.

## First launch (setup venue)

1. Developer menjalankan `db:migrate` lalu `db:seed`.
2. Seed membuat: satu `Venue`, satu user `admin` (email + password dari env), dua lapangan contoh, jam buka 08:00–23:00, price rule weekday/weekend.
3. Seed **tidak** membuat booking contoh di production; hanya di environment `development`.
4. Admin login, membuka **Pengaturan**, mengganti nama venue, alamat, nomor WA, dan DP default.
5. Admin membuka **Lapangan & Harga**, menyesuaikan nama lapangan dan harga.
6. Admin memverifikasi grid publik: slot hari ini muncul sesuai jam operasional dan tidak ada slot yang bisa dipesan di masa lalu.

**Selesai bila:** halaman publik menampilkan venue dan slot yang benar tanpa data contoh yang menyesatkan.

## Main flow — booking online

```mermaid
sequenceDiagram
    actor C as Pelanggan
    participant W as Web
    participant A as API
    participant DB as SQLite
    participant M as Midtrans
    participant WA as WAHA

    C->>W: pilih tanggal, lapangan, slot
    W->>A: GET /api/public/availability
    A-->>W: slot + harga
    C->>W: isi nama, HP, setuju syarat & WA
    W->>A: POST /api/public/bookings (idempotencyKey)
    A->>DB: BEGIN IMMEDIATE
    A->>DB: cek slot & harga ulang
    A->>DB: INSERT booking + booking_slot + payment(pending)
    A->>DB: COMMIT
    A->>M: create Snap transaction (DP)
    M-->>A: token + redirect_url
    A-->>W: booking code, holdUntil, redirect_url
    C->>M: bayar DP
    M->>A: POST /api/webhooks/midtrans
    A->>DB: verifikasi signature + amount, update payment paid
    A->>DB: booking -> confirmed
    A->>DB: enqueue WA konfirmasi
    A-->>M: 200 OK
    A->>WA: worker kirim pesan
```

Langkah rinci:

1. Pelanggan membuka landing; API mengembalikan venue + lapangan aktif + "harga mulai".
2. Pelanggan memilih tanggal (default hari ini, maksimal 14 hari ke depan) dan lapangan (default "semua").
3. `GET /api/public/availability?date=2026-12-10` mengembalikan slot per lapangan: `startAt`, `endAt`, `price`, `status` (`available|booked|closed|past`), `bookingCode?` tidak pernah dikirim.
4. Pelanggan memilih satu slot (MVP: satu jam per booking; durasi 2 jam dibuat sebagai dua booking terpisah atau ditunda ke fase lanjut).
5. Form meminta nama (2–80 karakter), nomor HP Indonesia (08xx / +62), email opsional, checkbox syarat, checkbox WA.
6. `POST /api/public/bookings` dengan `Idempotency-Key` dari klien (UUID dibuat saat form dibuka).
7. Server, dalam satu transaksi `BEGIN IMMEDIATE`:
   - memuat ulang slot dan memastikan masih `available`;
   - menghitung harga dari `PriceRule` (tidak menerima harga dari klien);
   - membuat `Booking` status `pending_payment`, `holdUntil = now + 15 menit`;
   - membuat `BookingSlot` unik `(courtId, startAt)`;
   - membuat `Payment` status `pending` dan `providerOrderId = ARK-<bookingCode>-1`;
   - menetapkan cookie `booking_access` untuk kode ini agar halaman status langsung bisa dibuka.
8. Server memanggil Midtrans Snap untuk membuat transaksi dengan `gross_amount = depositAmount`. Jika Midtrans gagal, booking tetap dibuat dengan `payment.status = pending` dan `snapRedirectUrl = null`; admin bisa menandai tunai atau pelanggan mencoba lagi (maks 3 percobaan). Response juga menetapkan cookie `booking_access` agar halaman status langsung bisa dibuka.
9. Pelanggan diarahkan ke `redirect_url`. Halaman pembayaran menampilkan countdown hold.
10. Webhook Midtrans masuk; server memverifikasi signature, mencocokkan `order_id`, memastikan `gross_amount` sama dengan `depositAmount`, lalu:
    - `settlement`/`capture` + `fraud_status=accept` → `Payment.paid`, `Booking.confirmed`, enqueue WA konfirmasi;
    - `pending` → tidak ada perubahan status;
    - `deny`/`cancel`/`expire`/`failure` → `Payment.failed|expired`; booking tetap `pending_payment` sampai hold habis, pelanggan boleh mencoba bayar lagi.
11. Pelanggan kembali ke `/booking/<code>` dan melihat status `confirmed` atau `pending_payment`.
12. Jika hold habis sebelum pembayaran: worker mengubah booking ke `expired`, menghapus `BookingSlot`, dan membatalkan transaksi Midtrans bila masih pending. Halaman menampilkan "Slot dilepas" dan CTA pilih jadwal lagi.

**Aturan penting:** status `confirmed` hanya diberikan oleh webhook yang terverifikasi atau oleh admin lewat aksi eksplisit. Frontend tidak pernah boleh mengubah status booking.

## Flow — pembayaran pending atau gagal

1. Halaman pembayaran menampilkan status `pending` + tombol "Buka Pembayaran" (Snap ulang memakai transaksi yang sama bila belum expired).
2. Jika pelanggan menutup Snap tanpa membayar, status tetap `pending_payment`; countdown terus berjalan.
3. Jika webhook `expire` datang, `Payment` menjadi `expired`, tetapi booking tidak langsung dibatalkan; worker yang membatalkan saat `holdUntil` lewat.
4. Jika pelanggan mencoba bayar setelah hold habis, API menolak (`BOOKING_EXPIRED`) dan menawarkan slot lain.
5. Admin dapat menandai pembayaran tunai/transfer manual lewat **Detail Booking → Catat Pembayaran**, dengan catatan dan bukti berupa nomor referensi (tanpa upload file).

## Flow — reminder WhatsApp

1. Worker berjalan tiap menit.
2. **H-1 pukul 09:00:** ambil booking `confirmed` untuk tanggal besok yang `waConsent = true` dan belum punya job `reminder_h1` sukses.
3. **2 jam sebelum:** ambil booking `confirmed` yang `startAt` berada 115–125 menit ke depan dan belum punya job `reminder_h2`.
4. Untuk setiap booking, buat `NotificationJob` unik `(bookingId, template)` dengan status `queued`, lalu worker mengirim lewat WAHA.
5. Sukses → `sent` + `sentAt`. Gagal → `attempts + 1`, `nextAttemptAt = now + backoff` (1, 5, 15 menit), maksimal 3 percobaan. Setelah itu `failed` dan muncul di halaman **Notifikasi**.
6. Admin bisa **Kirim Ulang** dari detail booking; ini membuat job baru dengan `attempt 0` dan alasan `manual_retry`.

## Flow — booking manual oleh admin

1. Admin membuka **Papan Jadwal**, klik slot kosong.
2. Modal menampilkan lapangan, tanggal, jam, harga.
3. Admin mengisi nama + HP pelanggan (boleh tanpa email), memilih sumber `walk_in|phone|whatsapp`, dan status pembayaran awal:
   - `unpaid` → booking `confirmed` dengan `paidAmount = 0`, sisa dibayar di venue;
   - `deposit_paid` → admin memasukkan jumlah DP dan metode `cash|transfer|qris_static`;
   - `paid_full` → `paidAmount = totalPrice`.
4. Sistem membuat booking + slot dengan transaksi yang sama seperti booking publik.
5. WA konfirmasi dikirim hanya jika admin mencentang "Kirim konfirmasi WA" dan pelanggan menyetujui.
6. Booking manual yang dibatalkan tetap meninggalkan audit log.

## Flow — pembatalan oleh pelanggan

1. Pelanggan membuka status booking, klik **Ajukan Pembatalan**.
2. Sistem menghitung kelayakan:
   - `startAt - now >= 18 jam` → boleh, refund DP penuh (diproses manual);
   - `< 18 jam` → boleh batal, tetapi DP hangus;
   - sudah `completed`/`no_show` → tidak boleh.
3. Pelanggan memilih alasan (wajib) dan mengonfirmasi.
4. Booking menjadi `cancelled` (slot langsung dilepas), `Payment` tetap `paid`, dan `Refund` dibuat dengan status `requested` bila layak refund.
5. WA pembatalan dikirim. Admin melihat permintaan refund di **Pembayaran** dan memprosesnya.
6. Admin dapat menolak dengan alasan; pelanggan melihat status refund di halaman booking.

## Flow — reschedule

1. Pelanggan klik **Ajukan Reschedule** minimal 18 jam sebelum main.
2. Pelanggan memilih slot baru yang tersedia (harga boleh berbeda; selisih ditagih/dikembalikan manual).
3. Sistem membuat `RescheduleRequest` dengan status `requested` (status booking tetap `confirmed` sampai admin menyetujui).
4. Admin menyetujui: dalam satu transaksi, slot lama dihapus, slot baru dibuat, `startAt` berubah, harga dan DP dihitung ulang, audit log dicatat.
5. Jika slot baru bentrok saat disetujui, admin harus memilih slot lain; sistem menolak dengan `SLOT_UNAVAILABLE`.
6. WA perubahan jadwal dikirim setelah disetujui.

**Batas MVP:** satu reschedule per booking; tidak ada perhitungan otomatis selisih harga; tidak ada auto-approve.

## Flow — check-in, selesai, no-show

1. Staff membuka **Papan Jadwal** pada hari-H.
2. Saat pelanggan datang, staff klik booking → **Check-in** (opsional, mencatat `checkedInAt`).
3. Setelah selesai, staff klik **Tandai Selesai**; sisa pembayaran dicatat jika ada.
4. Jika pelanggan tidak datang 15 menit setelah jam mulai, staff klik **No-show**; booking menjadi `no_show`, slot tidak dilepas (waktu sudah terpakai), DP hangus.
5. Aksi `completed` dan `no_show` meminta konfirmasi dan tidak bisa dibatalkan tanpa akses admin + audit log.

## Flow — blokir slot dan hari libur

1. Admin membuka **Blokir Slot**, memilih lapangan (atau semua), tanggal, jam mulai/selesai, alasan.
2. Sistem menyimpan `Closure`; slot yang beririsan dianggap `closed` dan tidak bisa dibooking.
3. Blokir yang beririsan dengan booking `confirmed` ditolak kecuali admin membatalkan booking tersebut lebih dulu (sistem menampilkan daftar bentrok).
4. Hari libur ditambahkan di **Lapangan & Harga → Hari Libur**; tanggal tersebut memakai `dayType = holiday` dan price rule hari libur bila ada.

## Failure flow — integrasi eksternal mati

| Kejadian | Perilaku sistem | Perilaku UI |
|---|---|---|
| Midtrans tidak bisa membuat transaksi | Booking dibuat, `payment.status = pending`, `snapRedirectUrl = null` | "Pembayaran online sedang gangguan. Slot tetap ditahan 15 menit. Hubungi WA venue atau coba lagi." |
| Webhook Midtrans tidak datang | Worker rekonsiliasi tiap 10 menit menanyakan status transaksi `pending` yang lebih tua dari 10 menit | Halaman status menampilkan "Menunggu konfirmasi pembayaran" |
| Signature webhook salah | Tolak 401, log `payment.webhook.invalid_signature` | Tidak ada perubahan |
| WAHA mati | Job gagal, retry, lalu `failed` | Booking tetap sah; admin melihat peringatan dan bisa hubungi manual |
| Database lock (SQLITE_BUSY) | Retry 3× dengan backoff 50/150/400ms | Jika tetap gagal: 503 + "Coba lagi sebentar" |

## Management flows

- **Rename lapangan:** boleh kapan saja; booking lama menyimpan `courtId`, nama ditampilkan dari relasi sehingga ikut berubah. Audit log mencatat nama lama/baru.
- **Nonaktifkan lapangan:** hanya boleh jika tidak ada booking aktif di masa depan; jika ada, sistem menampilkan daftar dan meminta admin membatalkan/memindahkan dulu.
- **Hapus price rule:** soft delete (`deletedAt`); booking lama tetap memakai harga tersimpan di `Booking.totalPrice`.
- **Hapus pelanggan:** tidak ada hard delete karena terikat booking; gunakan anonimisasi manual lewat permintaan user (fase lanjut).
- **Ganti nomor WA venue:** sesi WAHA harus discan ulang; sistem menampilkan peringatan bahwa reminder tertunda sampai sesi `WORKING`.
