# 00 — Project Overview

## Product vision

Arenaku membuat proses booking lapangan futsal selesai dalam kurang dari dua menit, tanpa telepon dan tanpa rebutan jadwal. Pemilik venue mendapat satu sumber kebenaran untuk jadwal, uang masuk, dan pengingat pelanggan — dari HP, bukan dari buku catatan.

## Product principles

1. **Slot adalah kebenaran.** Kalau slot tidak terlihat di grid, slot tidak bisa dipesan. Tidak ada booking "titipan" di luar sistem kecuali lewat booking manual admin yang memakai mekanisme yang sama.
2. **Bayar dulu, main kemudian.** Booking baru dianggap sah setelah DP diterima. Hold 15 menit mencegah satu orang mengunci banyak slot.
3. **Tiga klik ke lapangan.** Dari landing ke halaman pembayaran maksimal: pilih tanggal → pilih slot → isi data. Tidak ada registrasi wajib.
4. **Uang harus bisa ditelusuri.** Setiap rupiah yang masuk terhubung ke satu booking, satu payment record, dan satu baris laporan.
5. **Pesan hanya kalau perlu.** WhatsApp dipakai untuk konfirmasi dan pengingat, bukan promosi. Setiap pesan butuh persetujuan pelanggan.
6. **Satu venue, satu server.** Arsitektur sesederhana mungkin: satu aplikasi Node, satu file SQLite, satu worker. Skala dulu lewat kebersihan data, bukan infrastruktur.
7. **Admin tetap bisa bekerja saat integrasi mati.** Jika Midtrans atau WAHA gagal, admin masih bisa mencatat pembayaran tunai dan menghubungi pelanggan manual.

## User groups

| Group | Needs | Frequency | Technical comfort |
|---|---|---|---|
| Pelanggan (pemain) | Lihat slot, pesan cepat, bayar DP, pengingat | 1–4× per bulan | Rendah–menengah, mayoritas dari HP |
| Admin / pemilik | Atur harga & jadwal, pantau uang, tangani refund | Setiap hari | Menengah, terbiasa dashboard |
| Staff / penjaga venue | Cek jadwal hari ini, catat pelunasan, tandai no-show | Setiap shift | Rendah, butuh UI besar dan sedikit tombol |
| Planner / developer | Implementasi bertahap sesuai roadmap | Sekali proyek | Tinggi |

## Core user journey

`Lihat landing → pilih lapangan & tanggal → lihat slot kosong → pilih jam → isi nama & HP → setujui syarat → booking dibuat (hold 15 menit) → bayar DP di Midtrans → webhook mengonfirmasi → WA konfirmasi terkirim → datang & main → admin menandai selesai`

Journey admin:

`Login → dashboard hari ini → cek booking & pembayaran → tangani permintaan batal/reschedule → blokir slot maintenance → tutup hari & cocokkan kas`

## Scope boundaries

**In scope (MVP):**

- Katalog lapangan, harga per jam, jam operasional.
- Ketersediaan slot real-time per tanggal dan lapangan.
- Booking online dengan hold dan DP Midtrans.
- Booking manual oleh admin untuk pelanggan walk-in/telepon.
- Pembatalan, reschedule, refund manual, no-show.
- Notifikasi WhatsApp: konfirmasi, pengingat, pembatalan.
- Papan jadwal harian dan laporan pendapatan dasar.
- Audit log untuk aksi admin yang mengubah uang atau jadwal.

**Out of scope (MVP):**

- Multi-venue / SaaS multi-tenant.
- Turnamen, liga, sewa bulanan, membership.
- Aplikasi native, PWA offline, notifikasi push.
- Auto-refund dan rekonsiliasi otomatis dengan Midtrans.
- Dynamic pricing, promo, kupon, poin loyalitas.
- Integrasi kalender eksternal dan email transaksional.
- Pembayaran penuh online, cicilan, atau pembayaran di muka untuk banyak sesi sekaligus.
- Manajemen perlengkapan (sewa bola, rompi) dan F&B.
- Laporan akuntansi formal (pajak, jurnal, neraca).

## Success measures (untuk fase setelah MVP)

- Waktu dari landing ke pembayaran < 2 menit (median).
- < 2% booking `pending_payment` yang expired tanpa pembayaran.
- < 1% booking yang bentrok atau harus dipindah manual.
- > 90% booking online berhasil mengirim WA konfirmasi dalam 60 detik.
- Admin dapat menutup hari tanpa mencocokkan manual lebih dari 5 transaksi.

Angka di atas adalah target awal, bukan janji. Ukur setelah 4 minggu pemakaian.
