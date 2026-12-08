# 12 — Error Handling

## Principles

1. **Satu error code, satu arti.** Kode dipakai konsisten di API, log, dan UI.
2. **Pesan untuk pengguna, detail untuk log.** Pengguna melihat kalimat yang bisa ditindaklanjuti; debug tidak pernah bocor.
3. **Jangan kehilangan input.** Form yang gagal validasi/server tetap menyimpan isian pengguna.
4. **Kegagalan eksternal tidak menghapus booking.** Midtrans/WAHA mati ≠ booking batal.
5. **Retry hanya untuk operasi aman.** GET dan webhook boleh di-retry; pembuatan booking dan payment mengandalkan idempotency key.

## Error categories

| Category | Contoh | HTTP | Retryable | Pengguna melihat |
|---|---|---|---|---|
| Validation | nama kosong, tanggal lampau, HP tidak valid | 422 | Tidak (perbaiki input) | Pesan di bawah field |
| Auth | belum login, session habis | 401 | Tidak | Redirect login / minta 4 digit HP |
| Authorization | staff buka laporan, booking orang lain | 403 | Tidak | "Kamu tidak punya akses" |
| Not found | booking/payment tidak ada | 404 | Tidak | "Data tidak ditemukan" |
| Conflict | slot sudah diambil, refund melebihi nominal, status final | 409 | Tidak (pilih alternatif) | "Slot baru saja diambil. Pilih jam lain." |
| Rate limit | terlalu banyak percobaan | 429 | Ya, setelah menunggu | "Terlalu banyak percobaan. Coba lagi dalam X menit." |
| Provider | Midtrans/WAHA timeout atau 5xx | 503 | Ya | "Layanan pembayaran sedang gangguan. Slot ditahan…" |
| Database busy | SQLITE_BUSY setelah retry | 503 | Ya | "Server sedang sibuk. Coba lagi." |
| Internal | bug, null tak terduga | 500 | Ya | "Terjadi kesalahan. Tim sudah diberi tahu." |

## Error code catalog

| Code | HTTP | Arti | Aksi UI |
|---|---|---|---|
| `VALIDATION_ERROR` | 422 | Field tidak valid | Tampilkan `details` per field |
| `INVALID_CREDENTIALS` | 401 | Email/password salah | Pesan generik, fokus ke password |
| `UNAUTHORIZED` | 401 | Session tidak ada/expired | Redirect `/admin/login?next=…` |
| `FORBIDDEN` | 403 | Role tidak cukup | Halaman 403, tombol kembali |
| `BOOKING_NOT_FOUND` | 404 | Kode/HP tidak cocok atau tidak ada | "Kode atau 4 digit HP salah" |
| `PAYMENT_NOT_FOUND` | 404 | Payment tidak ada | Kembali ke detail booking |
| `SLOT_UNAVAILABLE` | 409 | Slot sudah terisi/blokir | Muat ulang grid, sorot slot terdekat |
| `BOOKING_EXPIRED` | 409 | Hold habis | Tampilkan "Slot dilepas" + CTA pesan lagi |
| `BOOKING_NOT_CANCELLABLE` | 409 | Status final / sudah lewat | Jelaskan kebijakan, tawarkan hubungi WA |
| `RESCHEDULE_NOT_ALLOWED` | 409 | < 18 jam / sudah ada request | Jelaskan batas waktu |
| `REFUND_EXCEEDS_PAYMENT` | 409 | Total refund > payment | Tampilkan sisa yang boleh |
| `PAYMENT_AMOUNT_MISMATCH` | 409 | Nominal webhook ≠ deposit | Tidak ada perubahan; alert admin |
| `PAYMENT_ALREADY_PROCESSED` | 200 | Event duplikat | Tidak ada aksi (idempoten) |
| `HOLD_LIMIT_REACHED` | 429 | > 2 hold aktif / 3 per hari | "Selesaikan pembayaran sebelumnya" |
| `RATE_LIMITED` | 429 | Melebihi batas | Tampilkan waktu tunggu |
| `CLOSURE_CONFLICT` | 409 | Blokir bentrok booking | Daftar booking bentrok |
| `COURT_HAS_ACTIVE_BOOKINGS` | 409 | Nonaktifkan court ditolak | Tampilkan booking terkait |
| `PRICE_RULE_OVERLAP` | 422 | Rule tumpang tindih | Tandai rentang yang bentrok |
| `PAYMENT_PROVIDER_UNAVAILABLE` | 503 | Midtrans gagal | Booking tetap ada; tombol coba lagi + WA |
| `WHATSAPP_UNAVAILABLE` | 503 | WAHA gagal | Job queued; banner admin |
| `DATABASE_BUSY` | 503 | Lock | Tombol coba lagi |
| `INTERNAL_ERROR` | 500 | Bug | Halaman error + requestId |

Kode di atas adalah daftar tertutup untuk MVP. Menambah kode berarti memperbarui dokumen ini, `10`, dan UI mapping.

## UI behavior per category

| Situasi | Perilaku |
|---|---|
| Validasi | Fokus ke field pertama yang salah, pesan di bawah field, tombol submit kembali aktif |
| Slot bentrok | Grid dimuat ulang otomatis, toast "Slot tadi sudah diambil", slot terpilih dihapus |
| Hold expired saat submit | Modal "Slot sudah dilepas" dengan tombol "Pilih jadwal lagi"; data pelanggan dipertahankan |
| Pembayaran gagal | Halaman status menampilkan alasan umum + tombol "Coba bayar lagi"; jangan menampilkan error mentah Midtrans |
| Midtrans down | Booking dibuat, `snapRedirectUrl` null; tampilkan nomor WA venue dan tombol coba lagi setelah 30 detik |
| WAHA down | Tidak memblokir UI pelanggan; admin melihat banner |
| Session habis di tengah form admin | Simpan draft di memory, redirect login, kembalikan setelah login bila route sama |
| 500 | Halaman error dengan `requestId`, tombol "Coba lagi" dan "Kembali" |
| Offline | Banner "Koneksi terputus"; jangan mengirim request berulang otomatis |

Aturan tambahan:

- Jangan memakai `alert()` browser.
- Toast maksimal 1 sekaligus; error penting tetap terlihat sampai ditutup.
- Countdown hold tidak boleh memicu error console saat tab background.

## API error shape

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

- `message` selalu Bahasa Indonesia, ≤ 160 karakter.
- `details` hanya untuk validasi field; jangan mengirim stack trace.
- `requestId` bisa dicari di log.

## Logging

Format JSON (Pino):

```json
{
  "level": "error",
  "time": "2026-12-08T03:00:00.000Z",
  "requestId": "req_01J...",
  "route": "POST /api/public/bookings",
  "status": 409,
  "errorCode": "SLOT_UNAVAILABLE",
  "durationMs": 42,
  "msg": "booking create rejected"
}
```

Level:

| Level | Dipakai untuk |
|---|---|
| `debug` | Query detail, hanya development |
| `info` | Request selesai, job sukses, status berubah |
| `warn` | Retry, validasi berulang, WAHA lambat, signature salah (tanpa payload) |
| `error` | 5xx, webhook gagal total, DB error, refund gagal |

Larangan log: password, token, cookie, server key, nomor HP lengkap, payload kartu, isi pesan WA penuh.

## Retry and backoff

| Operasi | Retry | Backoff |
|---|---|---|
| Request GET dari frontend | 2× | 500ms, 1.5s (TanStack Query) |
| Request mutasi | Tidak otomatis | Pengguna menekan tombol |
| Pembuatan Snap | Tidak | Percobaan baru membuat attempt +1 |
| Webhook processing | Ya, dari provider | Tidak dikendalikan kita |
| WAHA send | 3× | 1m, 5m, 15m |
| Rekonsiliasi Midtrans | 3× | 10s, 30s, 60s |
| SQLITE_BUSY | 3× | 50ms, 150ms, 400ms |

Retry mutasi tanpa idempotency key dilarang karena bisa menggandakan booking/payment.

## Observability and alerts

- **Health check** `/api/health` dipanggil monitoring tiap 60 detik.
- **Alert ke admin** (WA/email manual di MVP):
  - health gagal 3× berturut-turut;
  - payment `isOrphan`/`isDuplicate`/`needsReview` baru;
  - webhook signature invalid > 5 dalam 10 menit;
  - job WA `failed` > 10 dalam 1 jam;
  - disk > 80%.
- **Dashboard admin** menampilkan "Perlu tindakan" dari data, bukan dari alert.
- Simpan log minimal 14 hari; rotasi `logrotate` 14 file harian.

## User-facing copy examples

| Situasi | Copy |
|---|---|
| Slot bentrok | "Slot tadi sudah diambil orang lain. Pilih jam lain, ya." |
| Hold habis | "Waktu penahanan slot sudah habis. Slot dilepas agar orang lain bisa memesan." |
| Pembayaran pending | "Kami belum menerima pembayaran. Slot ditahan sampai 14:32." |
| Midtrans error | "Pembayaran online sedang gangguan. Slot tetap ditahan. Coba lagi atau hubungi venue di WhatsApp." |
| WA gagal (admin) | "Pesan gagal dikirim. Periksa koneksi WhatsApp atau kirim ulang." |
| 500 | "Terjadi kesalahan di server. Coba lagi sebentar. Kode: req_…" |

## Acceptance

- [ ] Setiap kode error di katalog punya minimal satu test.
- [ ] Tidak ada stack trace atau nama tabel di response produksi.
- [ ] Semua 5xx menyertakan `requestId` dan tercatat di log.
- [ ] Form mempertahankan input setelah error validasi/server.
- [ ] Slot bentrok memicu reload grid, bukan pesan generik.
- [ ] Retry WAHA berhenti setelah 3 percobaan dan terlihat di admin.
- [ ] Log produksi tidak memuat PII lengkap atau secret.
