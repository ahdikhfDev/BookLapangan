# 05 — Payments

## Goal

Menerima DP online dengan aman, menautkan setiap pembayaran ke satu booking, dan memastikan status booking tidak pernah berubah karena klaim dari browser.

## Scope

- **In:** DP online via Midtrans Snap, pembayaran manual (tunai/transfer/QRIS statis) yang dicatat admin, pembatalan + refund manual, rekonsiliasi status.
- **Out:** auto-refund API, pembayaran penuh online, cicilan, kartu tersimpan, payout, pembagian komisi, pembukuan pajak.

## Provider

| Item | Nilai |
|---|---|
| Provider | Midtrans (Snap) |
| Mode | `sandbox` saat development, `production` setelah akun bisnis aktif |
| Nominal transaksi | `Booking.depositAmount` (integer rupiah) |
| Order ID | `ARK-<bookingCode>-<attempt>` contoh `ARK-7F3K9Q2M-1` |
| Masa berlaku | Mengikuti `holdUntil` booking; konfigurasi expiry Snap **verify during implementation** |
| Biaya gateway | Ditanggung venue, tidak dibebankan ke pelanggan |
| Metode | Semua yang diaktifkan di dashboard Midtrans (QRIS, VA, e-wallet, kartu) |

Kredensial disimpan di env: `MIDTRANS_SERVER_KEY`, `MIDTRANS_CLIENT_KEY`, `MIDTRANS_IS_PRODUCTION`. Server key tidak pernah dikirim ke browser. Snap token/redirect URL boleh dikirim ke browser.

## Payment state machine

```mermaid
stateDiagram-v2
    [*] --> pending: booking dibuat
    pending --> paid: webhook settlement/capture accept
    pending --> failed: deny/cancel/failure
    pending --> expired: expire / hold habis
    paid --> refunded: refund penuh diproses
    paid --> partially_refunded: refund sebagian diproses
    failed --> paid: percobaan ulang berhasil
    expired --> paid: pembayaran terlambat (orphan)
```

Enum `PaymentStatus`: `pending`, `paid`, `failed`, `expired`, `refunded`, `partially_refunded`.

Aturan:

- `paid` hanya diberikan setelah signature webhook valid dan `gross_amount` cocok.
- `failed` dan `expired` tidak mengubah status booking; booking tetap `pending_payment` sampai hold habis.
- `paid` setelah booking `expired` tetap dicatat, ditandai `isOrphan = true`, dan otomatis membuat `Refund` status `requested`.
- `paid` kedua untuk booking yang sama ditandai `isDuplicate = true`; tidak menambah `paidAmount`; refund manual.
- Refund tidak mengubah `Payment.status` menjadi `refunded` sampai `Refund.status = processed` dan total refund = `Payment.amount`.
- Refund **tidak** mengurangi `Booking.paidAmount` (nilai gross). Laporan menghitung net = `paidAmount` − total refund `processed`, dan `Booking.paidAmount` berubah hanya saat ada payment baru berstatus `paid`.

## Create payment (server side)

Dipanggil setelah booking + slot berhasil dibuat.

```http
POST https://app.sandbox.midtrans.com/snap/v1/transactions
Authorization: Basic base64(SERVER_KEY:)
Content-Type: application/json
```

```json
{
  "transaction_details": {
    "order_id": "ARK-7F3K9Q2M-1",
    "gross_amount": 100000
  },
  "item_details": [
    {
      "id": "DP-7F3K9Q2M",
      "price": 100000,
      "quantity": 1,
      "name": "DP Booking Lapangan A - 10 Des 19:00"
    }
  ],
  "customer_details": {
    "first_name": "Budi",
    "phone": "081234567890",
    "email": "budi@example.com"
  },
  "callbacks": {
    "finish": "https://arenaku.example/booking/7F3K9Q2M"
  },
  "expiry": {
    "unit": "minutes",
    "duration": 15
  }
}
```

Catatan:

- `name` dibatasi panjang oleh Midtrans; potong maksimal 50 karakter.
- `callbacks.finish` memakai `APP_BASE_URL`, bukan header `Origin`, untuk mencegah open redirect.
- Jika `expiry` tidak didukung pada Snap, hapus field dan andalkan `holdUntil` + pembatalan oleh worker. **Verify during implementation.**
- Simpan `snapToken`, `snapRedirectUrl`, `providerOrderId` di `Payment`.
- Request ke Midtrans memakai timeout 10 detik dan tidak di-retry otomatis untuk pembuatan transaksi (mencegah transaksi ganda). Jika timeout, tandai payment `pending` tanpa token dan tampilkan tombol coba lagi.

## Webhook

**Endpoint:** `POST /api/webhooks/midtrans` (publik, tanpa auth cookie, tetapi wajib signature valid).

Payload yang dipakai:

```json
{
  "transaction_time": "2026-12-08 10:15:22",
  "transaction_status": "settlement",
  "transaction_id": "b1c2...",
  "status_code": "200",
  "signature_key": "abc...",
  "payment_type": "qris",
  "order_id": "ARK-7F3K9Q2M-1",
  "gross_amount": "100000.00",
  "fraud_status": "accept",
  "settlement_time": "2026-12-08 10:15:30"
}
```

**Verifikasi:**

```text
expected = SHA512(order_id + status_code + gross_amount + MIDTRANS_SERVER_KEY)
timingSafeEqual(expected, signature_key) else 401
```

`gross_amount` dari payload dibandingkan sebagai angka (boleh `"100000.00"`), bukan string mentah.

**Proses (idempoten):**

1. Cari `Payment` berdasarkan `providerOrderId = order_id`. Jika tidak ada → 404, log `payment.webhook.unknown_order`.
2. Insert `PaymentEvent` dengan `providerEventId` unik. Jika sudah ada → 200 tanpa proses ulang.
3. Petakan status:
   - `capture` + `fraud_status = accept` → `paid`
   - `capture` + `fraud_status = challenge` → `pending` + flag `needsReview`
   - `settlement` → `paid`
   - `pending` → `pending`
   - `deny` → `failed`
   - `cancel` → `failed`
   - `expire` → `expired`
   - `failure` → `failed`
   - `refund`/`partial_refund` → `refunded`/`partially_refunded` (hanya jika refund dilakukan lewat Midtrans; MVP manual)
4. Dalam transaksi database:
   - update `Payment` (status, method, transactionId, paidAt, rawPayload);
   - jika `paid`: set `Booking.status = confirmed` bila masih `pending_payment`; tambah `paidAmount`; enqueue WA konfirmasi;
   - jika booking sudah `expired`/`cancelled`: set `isOrphan`, buat `Refund` `requested`, jangan ubah status booking;
   - tulis audit log sistem.
5. Kembalikan `200 {"status":"ok"}` hanya setelah commit. Jika gagal, kembalikan 500 agar Midtrans mengirim ulang.

**Idempotensi:** `PaymentEvent.providerEventId` = `transaction_id + ":" + transaction_status + ":" + status_code + ":" + fraud_status`. Pengiriman ulang event yang sama tidak menggandakan `paidAmount`.

## Manual payment (admin)

Admin dapat mencatat pembayaran tanpa Midtrans:

| Field | Aturan |
|---|---|
| Jenis | `deposit` atau `settlement` |
| Metode | `cash`, `transfer`, `qris_static`, `other` |
| Nominal | > 0, tidak melebihi sisa tagihan kecuali ditandai `overpaid` |
| Referensi | opsional, maksimal 64 karakter (nomor transfer/ID QRIS) |
| Catatan | opsional, maksimal 280 karakter |
| Bukti | tidak ada upload di MVP |

Efek: `Payment` baru dengan `provider = manual`, status `paid`; `Booking.paidAmount` bertambah; jika booking `pending_payment` → `confirmed`. Audit log wajib.

## Refund

Refund adalah record terpisah, bukan perubahan status payment.

```text
Refund: id, paymentId, bookingId, amount, reason, status, requestedBy,
        approvedByUserId, processedByUserId, providerRefundId, createdAt, processedAt
```

Status: `requested` → `approved` → `processed`, atau `requested` → `rejected`.

Aturan:

1. Refund hanya untuk `Payment.status = paid`.
2. Total refund (`sum(amount)` status `approved|processed`) tidak boleh melebihi `Payment.amount`.
3. Refund penuh otomatis diusulkan bila:
   - pelanggan membatalkan ≥ 18 jam sebelum `startAt`;
   - venue membatalkan booking;
   - pembayaran orphan/duplikat.
4. Refund karena batal < 18 jam ditolak sistem (DP hangus), kecuali admin memilih override dengan alasan dan audit log.
5. Eksekusi refund di MVP: transfer manual dari rekening venue, lalu admin menandai `processed` + `providerRefundId` (nomor referensi transfer). Tidak ada panggilan API refund.
6. Setelah total refund = `Payment.amount`, `Payment.status = refunded`; jika sebagian, `partially_refunded`.
7. Refund konkuren: baca `Payment` dengan `SELECT ... FOR UPDATE` tidak tersedia di SQLite; gunakan transaksi `BEGIN IMMEDIATE` + hitung ulang total refund di dalam transaksi.

## Reconciliation

Worker setiap 10 menit:

1. Ambil `Payment` status `pending` dengan `createdAt < now - 10 menit` dan `providerOrderId` tidak null.
2. Panggil `GET /v2/<order_id>/status` ke Midtrans.
3. Terapkan status yang sama seperti webhook (lewat fungsi yang sama, bukan kode duplikat).
4. Jika transaksi tidak ditemukan dan `holdUntil` lewat → `expired`.

Rekonsiliasi harian (manual, fase 6): admin membandingkan daftar `Payment.paid` dengan mutasi Midtrans; selisih dicatat di **Pembayaran → Perlu Ditinjau**.

## Failure handling

| Kejadian | Dampak | Mitigasi |
|---|---|---|
| Snap tidak bisa dibuat | Pelanggan tidak bisa bayar online | Slot tetap hold; tampilkan WA venue; admin bisa catat manual |
| Webhook tidak pernah datang | Booking tetap `pending_payment` | Rekonsiliasi tiap 10 menit |
| Webhook ganda | `paidAmount` bisa dobel | `PaymentEvent` unik + cek status payment |
| Nominal tidak cocok | Pembayaran tidak boleh diterima | Tolak, `PAYMENT_AMOUNT_MISMATCH`, refund manual |
| Pembayaran setelah expired | Uang masuk, slot hilang | `isOrphan`, refund otomatis `requested`, alert admin |
| Server mati saat webhook | Midtrans retry | Handler idempoten |
| Refund melebihi nominal | Kerugian venue | Validasi total di dalam transaksi |
| Pelanggan bayar dua kali | Kelebihan dana | `isDuplicate`, refund manual |

## Security

- Signature diverifikasi dengan `crypto.timingSafeEqual`; jangan bandingkan string biasa.
- Webhook tidak memakai session/auth; keamanan berasal dari signature + pencocokan order.
- Jangan pernah mempercayai `transaction_status` dari query string atau body klien tanpa signature.
- Log tidak boleh memuat `server_key`, token kartu, atau payload penuh berisi data pribadi; simpan payload mentah di DB dengan akses admin saja.
- Endpoint pembuatan payment di-rate-limit 5/menit per booking.
- Harga dan DP selalu dihitung ulang server; klien tidak mengirim nominal.

## Testing checklist

- [ ] Nominal DP dibulatkan benar untuk 20 kombinasi harga.
- [ ] Webhook valid menandai booking `confirmed` dan menambah `paidAmount` sekali.
- [ ] Webhook yang sama dikirim 3× tidak menggandakan `paidAmount`.
- [ ] Signature salah ditolak 401 dan tidak mengubah data.
- [ ] `gross_amount` beda 1 rupiah ditolak.
- [ ] Pembayaran setelah hold expired menghasilkan `isOrphan` + `Refund.requested`.
- [ ] Refund 2× penuh ditolak pada percobaan kedua.
- [ ] Rekonsiliasi mengubah payment `pending` menjadi `paid` tanpa webhook.
- [ ] Semua test memakai Midtrans sandbox/mock, bukan production.
