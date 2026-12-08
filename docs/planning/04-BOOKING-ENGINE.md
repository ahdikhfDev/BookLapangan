# 04 — Booking Engine

## Goal

Menghasilkan slot yang benar, mencegah dua pelanggan memesan lapangan + jam yang sama, dan menjaga agar slot yang sudah dipegang pelanggan tidak hilang sebelum pembayaran selesai.

## Terminologi

| Term | Arti |
|---|---|
| Slot | Satu unit waktu yang dapat dipesan: `courtId` + `startAt` + `endAt` |
| Hold | Slot yang sudah terikat ke booking `pending_payment` sampai `holdUntil` |
| Availability | Slot yang tidak terisi booking aktif, tidak diblokir, tidak di masa lalu, dan berada di jam operasional |
| Price rule | Aturan harga per lapangan (atau semua lapangan), per tipe hari, per rentang jam |
| Day type | `weekday`, `weekend`, `holiday` |
| Closure | Blokir slot oleh admin untuk maintenance/acara |

## Aturan inti

1. Slot default 60 menit, kelipatan 30 menit diperbolehkan asal `slotMinutes` venue membagi habis jam operasional.
2. Jam operasional default 08:00–23:00; slot terakhir mulai 22:00 dan berakhir 23:00.
3. Booking online MVP: **satu slot per booking**. Booking 2 jam dilakukan sebagai dua booking terpisah (dijelaskan di UI) atau ditunda ke fase lanjut.
4. Tanggal yang bisa dipesan: hari ini (selama slot belum lewat) sampai H+13.
5. Slot dianggap `past` jika `startAt <= now + 15 menit`. Toleransi 15 menit memberi ruang keterlambatan, bukan untuk booking baru.
6. Slot hanya bisa dipesan jika statusnya `available` pada saat transaksi database berjalan — bukan hanya saat halaman dimuat.
7. Harga selalu dihitung server dari `PriceRule`; harga dari klien diabaikan.
8. Satu pelanggan (nomor HP sama) maksimal punya 2 booking `pending_payment` aktif dan maksimal 3 hold per hari. Hold ketiga ditolak dengan `HOLD_LIMIT_REACHED`.
9. Hold 15 menit. Tidak ada perpanjangan otomatis. Pelanggan harus membuat booking baru jika hold habis.
10. Booking `confirmed` mengunci slot sampai dibatalkan, selesai, atau no-show.

## Availability calculation

Input: `date` (YYYY-MM-DD), opsional `courtId`.

```text
1. Tentukan dayType:
   holiday(date) ? "holiday" : (Sabtu/Minggu ? "weekend" : "weekday")
2. Ambil semua Court aktif (atau satu court).
3. Untuk setiap court:
   a. Ambil jam operasional venue (default 08:00–23:00).
   b. Generate kandidat slot: start = open, step = slotMinutes, while start + slotMinutes <= close.
   c. Hapus slot yang startAt <= now + 15 menit.
   d. Hapus slot yang beririsan dengan Closure (courtId sama atau venue-wide).
   e. Hapus slot yang ada di BookingSlot (courtId, startAt) — termasuk hold.
   f. Hitung harga dari PriceRule yang cocok; jika tidak ada rule, pakai harga default court.
   g. Tandai status: available | booked | closed | past.
4. Kembalikan per court, diurutkan startAt.
```

**Catatan:** langkah (e) membaca `BookingSlot`, bukan `Booking`. `BookingSlot` adalah pengunci fisik slot; barisnya dihapus saat booking `cancelled` atau `expired`. Booking `completed` dan `no_show` tetap menyimpan slot karena waktunya sudah terpakai.

Endpoint mengembalikan slot `booked` dan `closed` tanpa data pelanggan, hanya status dan (opsional) alasan umum. Jangan pernah mengirim nama atau nomor HP pelanggan lain.

## Price calculation

Urutan pencarian price rule:

1. Rule dengan `courtId` yang sama dan `dayType` yang sama dan `startTime <= slotStart < endTime`.
2. Jika tidak ada, rule dengan `courtId = null` (venue-wide) pada `dayType` sama.
3. Jika `dayType = holiday` dan tidak ada rule holiday, ulangi pencarian dengan `dayType = weekend`.
4. Jika tetap tidak ada, pakai `Court.basePricePerHour`.

Validasi admin: dalam satu `courtId` + `dayType`, rentang jam tidak boleh tumpang tindih. Rule venue-wide juga tidak boleh tumpang tindih dengan sesamanya.

**Contoh seed:**

| Court | Day type | Start | End | Harga/jam |
|---|---|---|---|---|
| A, B | weekday | 08:00 | 17:00 | Rp150.000 |
| A, B | weekday | 17:00 | 23:00 | Rp200.000 |
| A, B | weekend | 08:00 | 23:00 | Rp250.000 |
| A, B | holiday | 08:00 | 23:00 | Rp275.000 |

DP dihitung dari `totalPrice`:

```text
depositPercent = venue.depositPercent (default 50)
raw = floor(totalPrice * depositPercent / 100)
deposit = raw < 1000 ? totalPrice : floor(raw / 1000) * 1000
remaining = totalPrice - deposit
```

Contoh: total Rp200.000 → DP Rp100.000. Total Rp175.000 → DP Rp87.000 (floor ke 87.000). Jika `depositPercent = 0`, booking tidak memakai Midtrans dan langsung `confirmed` dengan `paidAmount = 0` (dibayar di venue); ini fitur admin, bukan default publik.

## Hold and expiry

- Saat booking dibuat: `status = pending_payment`, `holdUntil = now + 15 menit`, `expiresAt` di payment = `holdUntil`.
- Worker berjalan tiap menit:
  1. Cari booking `pending_payment` dengan `holdUntil <= now`.
  2. Dalam transaksi: ubah status ke `expired`, hapus `BookingSlot` milik booking.
  3. Jika ada `Payment` `pending` dengan `snapToken`, panggil Midtrans untuk membatalkan/expire transaksi (bila API mendukung; verify during implementation). Kegagalan pembatalan tidak menggagalkan expiry.
  4. Enqueue WA `booking_expired` hanya jika pelanggan memberi consent dan sebelumnya sudah menerima instruksi pembayaran (opsional, default tidak dikirim untuk mengurangi spam).
- Hold tidak diperpanjang. Frontend menampilkan countdown dari `holdUntil` yang dikirim server.
- Booking manual admin tidak memakai hold; status langsung `confirmed`.

## Concurrency and double-booking prevention

Mekanisme berlapis:

1. **Transaksi serialisasi.** Semua penulisan booking memakai `BEGIN IMMEDIATE` (Prisma: `$transaction` dengan `isolationLevel: Serializable` dan retry `SQLITE_BUSY`). SQLite hanya mengizinkan satu writer, sehingga dua transaksi tidak bisa menyisipkan slot yang sama secara bersamaan.
2. **Unique constraint.** `BookingSlot` memiliki `@@unique([courtId, startAt])`. Ini pengaman terakhir jika logika aplikasi salah.
3. **Cek ulang di dalam transaksi.** Sebelum insert, baca `BookingSlot` untuk `(courtId, startAt)`; jika ada, lempar `SLOT_UNAVAILABLE`.
4. **Idempotency.** `Booking.idempotencyKey` unik. Jika request yang sama dikirim ulang (double click, retry jaringan), server mengembalikan booking yang sudah ada, bukan membuat booking kedua.
5. **Mapping error.** Prisma `P2002` pada `BookingSlot` → HTTP 409 `SLOT_UNAVAILABLE` dengan pesan "Slot baru saja diambil orang lain. Pilih jam lain." Frontend otomatis memuat ulang grid.

Yang **tidak** dipakai: Redis lock, optimistic UI sebagai sumber kebenaran, atau pengecekan hanya di frontend.

## Booking state machine

```mermaid
stateDiagram-v2
    [*] --> pending_payment: booking online dibuat
    pending_payment --> confirmed: webhook paid / admin catat DP
    pending_payment --> expired: holdUntil lewat
    pending_payment --> cancelled: pelanggan/admin batal
    confirmed --> completed: admin tandai selesai
    confirmed --> cancelled: pelanggan/admin batal
    confirmed --> no_show: admin tandai no-show
    completed --> [*]
    cancelled --> [*]
    expired --> [*]
    no_show --> [*]
```

Aturan transisi:

| From | To | Siapa | Syarat |
|---|---|---|---|
| `pending_payment` | `confirmed` | sistem (webhook) / admin | DP diterima atau admin mencatat pembayaran |
| `pending_payment` | `expired` | worker | `holdUntil <= now` |
| `pending_payment` | `cancelled` | pelanggan / admin | selalu boleh |
| `confirmed` | `completed` | admin/staff | setelah `endAt` atau saat check-out |
| `confirmed` | `cancelled` | pelanggan / admin | pelanggan: minimal 18 jam sebelum `startAt` untuk refund; admin: kapan saja dengan alasan |
| `confirmed` | `no_show` | admin/staff | setelah `startAt + 15 menit`, pelanggan tidak datang |
| `completed`/`cancelled`/`expired`/`no_show` | — | — | final; koreksi hanya lewat audit log + akses admin (fase lanjut) |

`cancelled` melepas `BookingSlot`. `completed` dan `no_show` tidak melepas slot.

## Reschedule

- Entitas `RescheduleRequest`: `bookingId`, `requestedStartAt`, `requestedCourtId`, `status` (`requested|approved|rejected`), `reason`, `requestedBy` (`customer|admin`), `decidedByUserId`, `createdAt`, `decidedAt`.
- Pelanggan hanya bisa mengajukan jika booking `confirmed`, minimal 18 jam sebelum `startAt`, dan belum ada request `requested` lain.
- Admin menyetujui di **Detail Booking**. Saat approve, transaksi:
  1. kunci booking (`UPDATE ... WHERE id = ?` dalam transaksi);
  2. cek slot baru masih `available` dan tidak diblokir;
  3. hapus `BookingSlot` lama;
  4. buat `BookingSlot` baru (unique constraint menjadi pengaman);
  5. update `startAt/endAt/courtId`, hitung ulang harga + DP + sisa;
  6. set request `approved`, catat audit log;
  7. enqueue WA `booking_rescheduled`.
- Jika harga baru lebih tinggi, selisih ditagih manual di venue atau lewat tautan pembayaran tambahan (fase lanjut). MVP: admin mencatat `additionalCharge` di catatan dan `paidAmount` diperbarui saat dibayar.
- Jika slot baru bentrok, approve gagal `SLOT_UNAVAILABLE`; request tetap `requested` sampai admin memilih slot lain atau menolak.

## Edge cases

| Kasus | Perilaku |
|---|---|
| Booking melewati tengah malam | Tidak mungkin: jam tutup maksimal 23:59 dan slot harus selesai sebelum tutup |
| Zona waktu server UTC, pelanggan WIB | Semua konversi memakai `VENUE_TIMEZONE`; tanggal yang dikirim adalah tanggal lokal venue |
| Booking pada hari libur yang diumumkan mendadak | Admin menambah `Holiday`; booking yang sudah ada tidak berubah harga. Jika venue tutup, admin membatalkan booking + refund |
| Dua request identik bersamaan | `idempotencyKey` unik; satu berhasil, satu mengembalikan booking yang sama |
| Pembayaran masuk setelah hold expired | Booking tetap `expired`; `Payment` menjadi `paid` dengan flag `orphan = true`; `Refund` otomatis `requested`; admin diberi alert. Slot **tidak** diberikan kembali otomatis |
| Pelanggan membayar dua kali | `providerOrderId` berbeda per attempt; kedua payment tercatat. Yang settle terakhir ditandai `duplicate`; refund manual untuk kelebihan |
| Slot diblokir setelah booking confirmed | Blokir ditolak; admin harus membatalkan booking lebih dulu |
| Harga berubah setelah booking | Booking menyimpan `totalPrice`, `depositAmount`, `priceRuleId` snapshot; perubahan rule tidak mengubah booking lama |
| Court dinonaktifkan | Ditolak jika ada booking aktif; booking lama tetap menampilkan nama court |
| Server restart saat transaksi | SQLite rollback otomatis; tidak ada booking setengah jadi |
| Jam operasional diubah | Slot baru mengikuti; booking lama tidak berubah |

## Invariants (harus diuji)

1. Tidak ada dua `BookingSlot` dengan `(courtId, startAt)` sama.
2. Setiap booking non-final (`pending_payment`, `confirmed`) memiliki minimal satu `BookingSlot`.
3. Booking `cancelled`/`expired` tidak memiliki `BookingSlot`.
4. `depositAmount + remainingAmount = totalPrice` untuk setiap booking, kecuali ada penyesuaian manual yang tercatat.
5. `paidAmount` tidak pernah negatif dan tidak pernah melebihi `totalPrice` tanpa flag `overpaid`.
6. `startAt < endAt` dan selisihnya = `slotMinutes`.
7. Semua timestamp disimpan UTC; tanggal operasional dihitung di `Asia/Jakarta`.
