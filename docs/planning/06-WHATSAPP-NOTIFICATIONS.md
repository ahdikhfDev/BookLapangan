# 06 — WhatsApp Notifications

## Goal

Mengirim konfirmasi, pengingat, dan perubahan jadwal lewat WhatsApp tanpa memblokir alur booking. Jika WhatsApp gagal, booking tetap sah dan admin bisa menghubungi pelanggan manual.

## Provider

| Item | Nilai |
|---|---|
| Provider | WAHA self-hosted |
| Sesi | Satu session bernama `arenaku` (satu nomor venue) |
| Transport | REST `POST /api/sendText` |
| Auth | Header `X-Api-Key` (env `WAHA_API_KEY`) |
| Webhook ack | `POST /api/webhooks/waha` (opsional, untuk status terkirim/dibaca) |
| Tier/fitur | **Verify during implementation**: pastikan tier WAHA yang dipakai mendukung kebutuhan; risiko pemblokiran nomor ada di sisi WhatsApp |

WAHA dijalankan sebagai container terpisah di VPS yang sama, hanya dapat diakses dari localhost/VPN, bukan publik. Session disimpan di volume persisten agar tidak perlu scan QR setiap restart.

## Consent and policy

- Nomor HP pelanggan disimpan setelah booking dibuat.
- Checkbox "Saya setuju dihubungi lewat WhatsApp untuk konfirmasi dan pengingat booking" terpisah dari syarat & ketentuan, default **tidak** dicentang.
- Tanpa consent: hanya pesan transaksional yang diminta eksplisit oleh pelanggan? **Tidak.** Tanpa consent, sistem tidak mengirim WA sama sekali; status booking tetap terlihat di halaman web.
- Pelanggan dapat berhenti kapan saja dengan membalas `STOP`; webhook pesan masuk menandai `Customer.waOptOutAt`.
- Tidak ada pesan promosi di MVP.
- Pesan tidak memuat data sensitif di luar nama, jadwal, lapangan, nominal, dan kode booking.

## Message templates

Semua template disimpan di `packages/shared/src/wa-templates.ts` sebagai fungsi murni, bukan di database, agar perubahan teks ikut review kode. Placeholder diisi dari data booking.

**1. `booking_confirmed`**

```text
Halo {nama}, booking kamu di {venue} sudah dikonfirmasi.

Kode: {kode}
Lapangan: {lapangan}
Jadwal: {hari}, {tanggal} pukul {jam}
Total: {total}
DP dibayar: {dp}
Sisa di venue: {sisa}

Tunjukkan pesan ini saat datang. Batal/reschedule maksimal H-1 pukul 18.00.
{link_status}
```

**2. `reminder_h1`**

```text
Pengingat: besok kamu main di {venue}.

{kode} · {lapangan}
{hari}, {tanggal} pukul {jam}
Sisa pembayaran: {sisa}

Datang 10 menit lebih awal. {link_status}
```

**3. `reminder_h2`**

```text
2 jam lagi jadwal kamu di {venue}.

{kode} · {lapangan} pukul {jam}
Sisa: {sisa}

Sampai jumpa! {link_status}
```

**4. `booking_rescheduled`**

```text
Jadwal booking {kode} sudah diubah.

Lapangan: {lapangan}
Jadwal baru: {hari}, {tanggal} pukul {jam}
Sisa pembayaran: {sisa}

{link_status}
```

**5. `booking_cancelled`**

```text
Booking {kode} pada {tanggal} pukul {jam} sudah dibatalkan.

{refund_line}
```

`refund_line` berisi "DP akan dikembalikan dalam 1–3 hari kerja." atau "DP tidak dapat dikembalikan sesuai kebijakan."

**6. `payment_reminder` (opsional, tidak dikirim otomatis di MVP)**

```text
Booking {kode} belum dibayar. Slot ditahan sampai {jam_hold}.
Bayar: {link_pembayaran}
```

**7. `booking_expired` (opsional, default nonaktif)**

```text
Slot untuk booking {kode} sudah dilepas karena pembayaran belum diterima.
Pesan lagi: {link_venue}
```

Aturan penulisan: maksimal 700 karakter, tanpa emoji berlebihan (maksimal 1), tautan pendek memakai kode booking, dan selalu ada nama venue.

## Notification job model

```text
NotificationJob:
  id, bookingId, template, toPhone, payloadJson,
  status: queued | sending | sent | failed | skipped,
  attempts, nextAttemptAt, lastError, sentAt, createdAt, updatedAt
  unique (bookingId, template, dedupeKey)
```

`dedupeKey`:

- `auto` untuk job otomatis (satu per booking per template);
- `retry:<timestamp>` untuk kirim ulang manual;
- `reschedule:<requestId>` untuk pesan perubahan jadwal.

Dengan begitu, job otomatis tidak dobel, tetapi kirim ulang manual tetap mungkin.

## Triggers

| Event | Template | Waktu | Syarat |
|---|---|---|---|
| Booking `confirmed` | `booking_confirmed` | segera (≤ 60 detik) | `waConsent = true`, nomor valid |
| H-1 | `reminder_h1` | 09:00 tanggal H-1 | booking `confirmed`, consent |
| 2 jam sebelum | `reminder_h2` | `startAt - 2h` (jendela 115–125 menit) | booking `confirmed`, consent |
| Reschedule disetujui | `booking_rescheduled` | segera | consent |
| Booking dibatalkan | `booking_cancelled` | segera | consent |
| Hold expired | `booking_expired` | segera | consent + fitur diaktifkan (default mati) |

Pesan konfirmasi tidak dikirim untuk booking yang langsung `cancelled` sebelum pembayaran.

## Worker

Worker berjalan di proses API (`node-cron`, tiap menit), dengan lock berbasis tabel agar tidak dobel jika proses restart tepat di tengah:

```text
1. Ambil maksimal 20 job:
   status = queued AND nextAttemptAt <= now
   ORDER BY createdAt ASC
2. Untuk setiap job, dalam transaksi:
   UPDATE ... SET status='sending' WHERE id=? AND status='queued'
   Jika 0 baris, lewati (job sudah diambil proses lain).
3. Kirim lewat adapter WAHA.
4. Sukses: status='sent', sentAt=now.
   Gagal: attempts+1; jika attempts < 3 → queued, nextAttemptAt = now + backoff.
          jika >= 3 → failed, lastError disimpan.
```

Backoff: 1 menit, 5 menit, 15 menit. Tidak ada retry tanpa batas.

Batas laju: maksimal 1 pesan per detik per nomor venue; maksimal 60 pesan per menit secara global. Jika antrean > 100 job, worker memproses 20 per menit agar tidak memicu pemblokiran.

## WAHA adapter

```ts
interface WhatsAppProvider {
  getSessionStatus(): Promise<"WORKING" | "SCAN_QR_CODE" | "STARTING" | "FAILED" | "STOPPED">;
  sendText(input: { to: string; text: string; idempotencyKey: string }): Promise<{ providerMessageId: string }>;
}
```

Aturan implementasi:

- Normalisasi nomor ke format `628xxxxxxxxxx@c.us`.
- Timeout 15 detik; satu percobaan per pemanggilan (retry diurus worker).
- Jika response bukan 2xx, lempar error dengan status + body yang sudah di-redaksi.
- Jangan kirim `idempotencyKey` sebagai teks pesan; simpan di log job.
- `getSessionStatus` dipakai halaman **Pengaturan → WhatsApp** untuk menampilkan status sesi dan tombol "Tampilkan QR" (QR diambil dari endpoint WAHA, ditampilkan sebagai gambar; tidak pernah dikirim ke log).

## Inbound messages (minimal)

Webhook `POST /api/webhooks/waha` menerima event `message` dan `message.ack`.

- `message` dari nomor pelanggan:
  - teks `STOP`/`BERHENTI` → set `waOptOutAt` pada customer, balas sekali "Baik, pengingat WhatsApp dimatikan."
  - teks lain → tidak diproses otomatis di MVP; simpan sebagai log, tampilkan di **Pelanggan → Percakapan** (fase lanjut). Jangan menjalankan perintah apa pun dari isi pesan.
- `message.ack` → update `sentAt`/`deliveredAt` bila `ack >= 1`; `readAt` bila `ack >= 3`. Tidak wajib untuk MVP, tetapi berguna untuk diagnosa.

Webhook WAHA diverifikasi dengan header secret (`WAHA_WEBHOOK_SECRET`) atau HMAC bila tersedia. Jika tidak cocok → 401. Isi pesan diperlakukan sebagai data tidak tepercaya.

## Failure handling and UI

| Kejadian | Sistem | UI |
|---|---|---|
| Session `SCAN_QR_CODE` | Job tetap `queued`, tidak dikirim | Banner admin "WhatsApp belum terhubung. Scan QR." |
| Session `FAILED` | Job gagal setelah 3 percobaan | Banner merah + tombol Lihat QR |
| Nomor tidak valid | Job `skipped`, alasan `invalid_phone` | Tampil di log, tidak retry |
| Pelanggan opt-out | Job `skipped`, alasan `opt_out` | Detail booking menampilkan "WA dimatikan pelanggan" |
| WAHA timeout | Retry | Admin bisa kirim ulang manual |
| Pesan terkirim tapi ack tidak datang | Tetap `sent` | Tidak ada aksi; ack hanya informatif |

Admin melihat daftar job di **Notifikasi**, bisa memfilter `failed`, membaca error, dan mengirim ulang. Kirim ulang manual membuat job baru dengan `dedupeKey` unik dan tetap menghormati opt-out.

## Privacy and retention

- Nomor HP disimpan sebagai teks; tampilkan tersamar di tabel admin (`0812****890`).
- Log job menyimpan `toPhone` tersamar; nomor lengkap hanya di tabel `Customer`.
- Payload pesan disimpan maksimal 90 hari, lalu dihapus oleh job pembersihan; statistik agregat tetap disimpan.
- Jangan pernah mengirim detail pembayaran lengkap (nomor kartu, VA lengkap) lewat WA; cukup nominal dan status.

## Testing checklist

- [ ] Konfirmasi terkirim < 60 detik setelah webhook payment (mode test).
- [ ] Reminder H-1 hanya untuk booking besok, sekali per booking.
- [ ] Reminder 2 jam tidak dikirim untuk booking yang dibuat < 2 jam sebelum main.
- [ ] Opt-out menghentikan semua job berikutnya.
- [ ] WAHA mati → job `failed` setelah 3 percobaan, booking tetap `confirmed`.
- [ ] Kirim ulang manual membuat job baru tanpa menghapus riwayat.
- [ ] Nomor `0812...`, `+62812...`, dan `62812...` dinormalisasi ke format yang sama.
- [ ] Semua test memakai fake WAHA (nock/MSW), bukan nomor asli.
