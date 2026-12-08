# 13 — Testing

## Strategy

Uji lapisan termurah lebih dulu. Aturan uang, slot, dan status harus punya unit test; alur pelanggan harus punya E2E. Jangan menguji Midtrans/WAHA asli: keduanya diganti fake yang perilakunya dikendalikan test.

| Layer | Tool | Cakupan | Jumlah target |
|---|---|---|---|
| Unit | Vitest | pricing, DP rounding, slot generation, state transitions, phone normalization, template rendering | 60–80 test |
| Integration | Vitest + Supertest + SQLite sementara | route + service + DB, webhook, transaksi, race | 40–60 test |
| E2E | Playwright | alur pelanggan & admin di browser | 8–12 skenario |
| Manual/UAT | checklist | hal yang sulit diotomasi (QR WAHA, Snap asli sandbox) | sebelum go-live |

## Unit tests

**Pricing**

- Weekday 08–17 vs 17–23 memilih rule yang benar pada batas 17:00.
- Holiday tanpa rule holiday memakai weekend.
- Tidak ada rule → fallback `basePricePerHour`.
- Rule tumpang tindih ditolak validator.
- DP: 50% dari 175.000 → 87.000; 50% dari 199.000 → 99.000; `depositPercent=0` → 0 dan mode tanpa Midtrans.
- Sisa = total − DP selalu non-negatif.

**Availability**

- Slot 08:00–23:00 dengan `slotMinutes=60` menghasilkan 15 slot.
- Slot yang mulai < now + 15 menit berstatus `past`.
- Closure satu court tidak memblokir court lain; closure venue-wide memblokir semua.
- Booking `cancelled`/`expired` tidak menutup slot; `completed`/`no_show` menutup.
- Tanggal 31 Desember 23:00 tidak menghasilkan slot yang melewati tahun (tetap tanggal lokal).

**State transitions**

- Tabel transisi valid vs invalid diuji lengkap (lihat `04`).
- `cancel` pada `completed` ditolak.
- `confirm` pada `expired` ditolak.
- Refund total tidak boleh melebihi payment.

**Other**

- Normalisasi `0812…`, `+62812…`, `62812…` → `62812…`.
- Template WA menghasilkan teks dengan placeholder terisi dan tanpa `undefined`.
- Kode booking tidak mengandung `0O1I` dan panjang 8.

## Integration tests

Setup: setiap test membuat file SQLite sementara (`file:memdb?mode=memory&cache=shared` atau file temp), menjalankan migrasi, seed minimal, lalu menghapus. Test berjalan serial untuk test yang menulis (`--pool=forks --poolOptions.forks.singleFork=true`) agar tidak bentrok.

**Wajib ada:**

1. `POST /api/public/bookings` sukses membuat booking + slot + payment `pending`.
2. Request kedua dengan idempotency key sama mengembalikan booking yang sama (200, bukan 201).
3. Dua request paralel untuk slot sama: satu 201, satu 409; hanya satu `BookingSlot`.
4. Harga dari body klien diabaikan.
5. Booking pada slot yang diblokir → `SLOT_UNAVAILABLE`.
6. Hold lewat 15 menit → worker mengubah `expired` dan menghapus slot.
7. Webhook valid → `confirmed`, `paidAmount` bertambah tepat sekali.
8. Webhook duplikat 3× → `paidAmount` tetap.
9. Signature salah → 401, tidak ada perubahan.
10. `gross_amount` beda → `PAYMENT_AMOUNT_MISMATCH`.
11. Pembayaran setelah expired → `isOrphan`, refund `requested`, booking tetap `expired`.
12. Refund penuh dua kali → percobaan kedua 409.
13. Lookup booking dengan 4 digit salah → 404; benar → 200 + cookie.
14. Staff memanggil endpoint admin → 403; admin → 200.
15. Login 6× gagal → 429.
16. Manual payment `settlement` menambah `paidAmount` dan (jika lunas) tidak mengubah status final.
17. Reschedule approve memindahkan slot dalam satu transaksi; slot lama bebas lagi.
18. Cancel ≥ 18 jam → refund `requested`; < 18 jam → refund ditolak.
19. Blokir slot yang bentrok booking → 409.
20. `GET /api/public/availability` tidak membocorkan nama/nomor pelanggan.

## E2E scenarios (Playwright)

1. **Booking online happy path (fake Midtrans):** landing → pilih tanggal → pilih slot → isi form → bayar (fake webhook) → status `confirmed` → WA job `sent`.
2. **Slot bentrok:** dua browser memilih slot sama; yang kedua melihat pesan + grid ter-refresh.
3. **Hold expired:** booking dibuat, waktu dimajukan, halaman menampilkan "slot dilepas".
4. **Lookup booking:** kode + 4 digit benar/salah.
5. **Pembatalan:** refund eligible vs tidak.
6. **Reschedule:** ajukan → admin approve → jadwal berubah.
7. **Admin login + booking manual:** buat booking walk-in, catat pelunasan, tandai selesai.
8. **Admin blokir slot:** slot hilang dari grid publik.
9. **Admin refund:** approve → process → status refund tampil.
10. **WA failure:** fake WAHA error → job `failed`, banner muncul, retry manual sukses.
11. **Mobile viewport:** alur booking selesai pada 390×844 tanpa horizontal scroll.
12. **Akses terlarang:** staff membuka `/admin/laporan` → diarahkan/403.

E2E memakai DB terpisah dan server yang dijalankan dengan `NODE_ENV=test`, fake provider di port lokal. Setiap skenario membuat data sendiri dan membersihkannya.

## Mocks and fakes

**Midtrans fake** (HTTP server lokal):

- `POST /snap/v1/transactions` → `{ token, redirect_url }`.
- `GET /v2/:orderId/status` → status yang bisa diatur test.
- Test mengirim webhook sendiri ke API dengan signature yang dihitung.
- Jangan pernah memakai server key production di test.

**WAHA fake:**

- `POST /api/sendText` → 200 dengan `id` palsu; mode error untuk menguji retry.
- `GET /api/sessions/:name` → `WORKING`.
- Webhook ack dikirim manual oleh test.

**Time control:** gunakan `vi.setSystemTime` atau clock Playwright; jangan `sleep` panjang. Worker dipanggil eksplisit (`runWorkerOnce()`) di integration test.

## Test data

- Factory: `makeCourt`, `makeCustomer`, `makeBooking`, `makePayment`.
- Seed test: 1 venue, 2 court, 3 price rule, 1 admin, 1 staff.
- Tanggal relatif terhadap `now` (mis. besok 19:00) agar test tidak kedaluwarsa.
- Tidak ada data produksi di test.

## Critical journeys (wajib lulus sebelum rilis)

1. Pelanggan bisa booking + bayar DP + menerima konfirmasi.
2. Slot tidak bisa dobel.
3. Admin bisa membuat booking walk-in dan mencatat pelunasan.
4. Uang yang masuk tercatat tepat sekali.
5. Pembatalan/refund tidak bisa melebihi nominal.
6. Admin bisa memblokir slot dan slot hilang dari publik.
7. WA gagal tidak membatalkan booking.

## Quality gates

Setiap phase di roadmap selesai hanya jika:

- `npm run lint` bersih (0 error; warning maksimal 0 untuk file baru).
- `npm run typecheck` bersih.
- `npm test` hijau.
- `npm run test:e2e` hijau untuk skenario yang terdampak.
- `npm run build` sukses.
- Tidak ada `console.log` tersisa di kode produksi.
- Coverage baris minimal 70% untuk `apps/api/src/services` dan `packages/shared`; bukan target untuk file UI murni.

CI (GitHub Actions atau setara):

```text
on: pull_request
jobs:
  verify:
    - npm ci
    - npm run lint
    - npm run typecheck
    - npm test
    - npm run build
  e2e:
    - npm run test:e2e (dengan fake provider)
```

## Manual UAT sebelum go-live

- [ ] Scan QR WAHA dengan nomor venue asli; kirim pesan ke nomor test.
- [ ] Transaksi Midtrans sandbox dengan QRIS/VA; cek webhook diterima.
- [ ] Satu transaksi production nominal terkecil setelah akun aktif (opsional, dengan persetujuan pemilik).
- [ ] Buka dari 3 HP berbeda (Android Chrome, iOS Safari, layar kecil).
- [ ] Uji jam sibuk: 10 booking paralel dengan k6/Artillery; tidak ada double booking.
- [ ] Restore backup di mesin lain dan jalankan aplikasi.
- [ ] Matikan WAHA → booking tetap jalan, banner muncul.
- [ ] Matikan Midtrans (fake 500) → booking tetap dibuat, pesan gangguan muncul.

## Non-functional checks

- Waktu muat halaman publik < 2,5 detik pada 4G lambat (Lighthouse).
- API availability < 300ms p95 untuk 10 request/detik.
- Tidak ada memory leak setelah 24 jam (RSS stabil).
- Ukuran DB setelah 5.000 booking < 100MB.
- Aksesibilitas: axe tidak menemukan pelanggaran serious/critical pada 5 layar utama.

## What not to test

- API internal Midtrans/WAHA secara langsung (bukan milik kita, berubah-ubah).
- Tampilan pixel-perfect; cukup snapshot komponen kritis jika diinginkan.
- Semua kombinasi 4 court × 365 hari; cukup batas dan sample.
