# 08 — Admin Operations

## Goal

Admin dan staff dapat menjalankan operasional harian venue dari satu dashboard: melihat jadwal, mencatat booking, menerima uang, menangani perubahan, dan menutup hari.

## Navigation

| Menu | Untuk | Isi |
|---|---|---|
| Hari Ini | admin, staff | Ringkasan + booking hari ini + aksi cepat |
| Jadwal | admin, staff | Papan timeline per lapangan |
| Booking | admin, staff | Daftar & detail booking, booking manual |
| Lapangan & Harga | admin | CRUD court, jam operasional, price rule, hari libur |
| Blokir Slot | admin | Closure |
| Pembayaran | admin | Payment, refund, rekonsiliasi |
| Pelanggan | admin, staff | Daftar pelanggan, riwayat |
| Notifikasi | admin | Log WA, retry |
| Laporan | admin | Pendapatan, okupansi |
| Pengaturan | admin | Venue, DP, jam reminder, WhatsApp |
| Audit Log | admin | Riwayat aksi |

## Dashboard "Hari Ini"

Kartu ringkasan (tanggal lokal hari ini):

1. **Booking hari ini** — jumlah booking `confirmed` + `completed`, dibanding kemarin.
2. **Pendapatan diterima** — total `Payment.paid` hari ini (DP + pelunasan), bukan nilai booking.
3. **Slot terisi** — `booking aktif / total slot tersedia` per lapangan, dalam persen.
4. **Menunggu DP** — booking `pending_payment` yang masih hold, dengan countdown.
5. **Perlu tindakan** — refund `requested`, notifikasi `failed`, payment `needsReview`/`isOrphan`.
6. **Jadwal berikutnya** — 5 booking terdekat hari ini.

Aksi cepat: **Booking Manual**, **Blokir Slot**, **Buka Papan Jadwal**.

Data dihitung ulang saat halaman dibuka dan setiap 60 detik; tidak memakai websocket di MVP.

## Papan Jadwal

- Satu tanggal per layar; navigasi hari sebelumnya/berikutnya dan date picker.
- Baris = lapangan; kolom = jam 08–23 (mengikuti jam operasional).
- Blok booking menampilkan: jam, nama pelanggan (2 kata pertama), status badge, sisa bayar.
- Klik slot kosong → modal **Booking Manual**.
- Klik booking → panel detail di samping (desktop) atau sheet (mobile).
- Slot `closed` menampilkan alasan singkat.
- Drag-and-drop reschedule **tidak** ada di MVP; reschedule lewat form.
- Warna: `pending_payment` kuning, `confirmed` hijau, `completed` abu-abu, `no_show` merah, `cancelled` tidak tampil, `closed` garis miring.

## Booking manual

Field wajib: nama, nomor HP, lapangan, tanggal, jam. Field opsional: email, catatan, sumber (`walk_in|phone|whatsapp`).

Pilihan pembayaran:

| Pilihan | Efek |
|---|---|
| Belum bayar | `confirmed`, `paidAmount = 0`, sisa = total |
| DP diterima | admin isi nominal + metode; `paidAmount = nominal`; sisa dihitung |
| Lunas | `paidAmount = total`; sisa 0 |

- Harga mengikuti price rule saat itu; admin boleh override harga dengan alasan wajib (maksimal 280 karakter) dan audit log.
- Jika slot sudah terisi, form menolak dan menampilkan slot terdekat.
- Checkbox "Kirim konfirmasi WA" default menyala jika pelanggan setuju; admin harus mengonfirmasi consent lisan dan mencentangnya.

## Mencatat pelunasan

1. Buka booking `confirmed` dengan sisa > 0.
2. Klik **Catat Pembayaran**, pilih `settlement`, metode, nominal (default = sisa).
3. Nominal tidak boleh melebihi sisa kecuali admin mencentang **Kelebihan bayar** dan mengisi alasan.
4. Setelah disimpan, `paidAmount` bertambah dan sisa berubah. Jika sisa 0, badge menjadi **Lunas**.
5. Jika pelanggan membayar DP dua kali, catat sebagai `overpaid` dan buat refund.

## Blokir slot (closure)

- Pilih lapangan (atau semua), tanggal, jam mulai–selesai, alasan (`maintenance`, `event`, `private`, `other` + catatan).
- Sistem menolak jika beririsan dengan booking aktif dan menampilkan daftar bentrok.
- Blokir berulang (setiap Senin 08:00–10:00) **tidak** ada di MVP; admin membuat satu per satu atau developer menambah fitur nanti.
- Menghapus blokir langsung membuka slot kembali; audit log dicatat.

## Lapangan & harga

**Court:** nama, deskripsi singkat, foto URL, `basePricePerHour`, `isActive`, urutan tampil. Menonaktifkan court ditolak jika ada booking aktif di masa depan.

**Jam operasional:** buka, tutup, `slotMinutes` (30/60). Perubahan berlaku untuk slot baru; booking lama tidak berubah.

**Price rule:** court (atau semua), day type, jam mulai–selesai, harga per jam. Validasi tumpang tindih. Menghapus rule = soft delete.

**Hari libur:** tanggal + nama. Tanggal libur memakai `dayType = holiday`; jika tidak ada rule holiday, fallback ke weekend.

## Pembayaran dan refund

- Daftar payment dengan filter status, tanggal, metode, pencarian kode booking.
- **Perlu Ditinjau:** `needsReview`, `isOrphan`, `isDuplicate`, nominal tidak cocok.
- Detail payment menampilkan payload Midtrans (hanya admin), audit trail, dan tautan ke booking.
- **Proses Refund:**
  1. Buka refund `requested`.
  2. Periksa alasan dan kelayakan (sistem menampilkan jumlah hari sebelum jadwal).
  3. Setujui atau tolak dengan catatan.
  4. Setelah transfer manual dilakukan, klik **Tandai Diproses** dan isi nomor referensi.
  5. Pelanggan tidak menerima notifikasi otomatis kecuali admin mengirim WA manual (template `booking_cancelled` sudah menyebut refund).
- Refund tidak pernah mengubah harga booking; hanya mencatat uang keluar.

## Laporan

Rentang tanggal default: bulan berjalan.

| Laporan | Definisi |
|---|---|
| Pendapatan diterima | `sum(Payment.amount)` status `paid` pada rentang, dikurangi refund `processed` |
| Nilai booking | `sum(Booking.totalPrice)` untuk booking `confirmed|completed` dengan `startAt` pada rentang |
| Sisa piutang | `sum(totalPrice - paidAmount)` booking `confirmed|completed` |
| Jumlah booking | per status, per lapangan, per sumber |
| Okupansi | `slot terisi / slot tersedia` per lapangan per hari |
| Metode pembayaran | total per `payment.method` |
| Refund | total `processed` + jumlah permintaan |

Ekspor CSV/Excel ditunda ke fase lanjut; MVP menampilkan tabel + tombol cetak browser.

Definisi penting: **pendapatan diakui saat uang diterima**, bukan saat booking dibuat. DP dan pelunasan dihitung pada tanggal `paidAt`.

## Pengaturan venue

| Setting | Default | Catatan |
|---|---|---|
| Nama venue | Arenaku | tampil di publik & WA |
| Alamat, telepon | kosong | wajib diisi sebelum go-live |
| Zona waktu | Asia/Jakarta | perubahan butuh restart + verifikasi |
| Jam buka/tutup | 08:00/23:00 | |
| Slot | 60 menit | |
| DP default | 50% | 0–100 |
| Batas batal refund | 18 jam | |
| Jam reminder H-1 | 09:00 | |
| Reminder 2 jam | aktif | |
| Nomor WA | — | read-only dari sesi WAHA |
| Teks syarat | template | tampil di halaman kebijakan |

Perubahan setting dicatat di audit log dengan nilai sebelum/sesudah.

## Tutup hari (daily close)

Checklist yang ditampilkan di dashboard setelah pukul 22:00:

1. Semua booking hari ini berstatus final (`completed`, `cancelled`, atau `no_show`).
2. Semua booking `confirmed` dengan sisa > 0 sudah dicatat pelunasannya atau ditandai piutang.
3. Tidak ada payment `needsReview`/`isOrphan` yang belum ditangani.
4. Tidak ada notifikasi `failed` yang belum di-retry atau dihubungi manual.
5. Total kas fisik (jika ada) dicocokkan dengan total pembayaran manual `cash` hari itu; selisih diisi catatan.

Tutup hari tidak mengunci data; ini checklist, bukan status. Tujuannya agar staff shift berikutnya tidak mewarisi masalah.

## Shift handover

Halaman **Hari Ini** menyediakan ringkasan yang bisa dicetak/difoto:

- booking tersisa hari ini,
- pelanggan belum lunas,
- slot yang diblokir besok,
- permintaan refund/reschedule yang menunggu,
- nomor WA pelanggan yang perlu dihubungi manual.

## Staff restrictions

Staff tidak bisa melihat menu **Lapangan & Harga**, **Pengaturan**, **Audit Log**, dan **Laporan**. Staff bisa melihat nomor HP lengkap hanya untuk booking hari ini; di luar itu nomor ditampilkan tersamar. Semua pembatasan ditegakkan di API, bukan hanya di UI.
