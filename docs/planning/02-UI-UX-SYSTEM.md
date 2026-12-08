# 02 — UI/UX System

## Design source

Tidak ada mockup atau brand reference dari user. Arah berikut dipilih planner dan menjadi sumber kebenaran sampai user memberi referensi baru.

**Arah:** sporty, bersih, dan cepat. Latar terang untuk halaman publik agar terbaca di bawah matahari lapangan; permukaan navy untuk elemen harga dan status; aksen lime untuk aksi utama. Tidak ada gradien ramai, tidak ada ilustrasi kartun.

## Design tokens

| Token | Value | Usage |
|---|---|---|
| `--color-ink` | `#0B1220` | Teks utama, header admin |
| `--color-navy` | `#111A2B` | Kartu harga, footer, sidebar admin |
| `--color-lime` | `#C6F24E` | CTA utama, highlight slot terpilih |
| `--color-lime-strong` | `#A8D92E` | Hover CTA, focus ring alternatif |
| `--color-bg` | `#F6F7F9` | Latar halaman publik |
| `--color-surface` | `#FFFFFF` | Kartu, modal, tabel |
| `--color-border` | `#E2E8F0` | Garis kartu, divider tabel |
| `--color-muted` | `#5B6B84` | Teks sekunder |
| `--color-disabled` | `#CBD5E1` | Slot terisi, tombol nonaktif |
| `--color-success` | `#2F9E44` | Status confirmed/sent/paid |
| `--color-warning` | `#F59F00` | Status pending, hold |
| `--color-danger` | `#E5484D` | Error, batal, no-show |
| `--color-info` | `#1C7ED6` | Info netral, tautan |
| `--radius-sm` | `8px` | Input, badge |
| `--radius-md` | `12px` | Kartu |
| `--radius-lg` | `20px` | Panel, modal |
| `--shadow-card` | `0 1px 2px rgba(11,18,32,.06), 0 8px 24px rgba(11,18,32,.06)` | Kartu terangkat |
| `--space-unit` | `4px` | Skala 4/8/12/16/24/32/48/64 |

Kontras teks utama di atas `bg` = 17.5:1; lime di atas ink = 14.5:1. Jangan menaruh teks putih di atas lime (kontras 1.3:1).

## Typography

| Role | Font | Size / line-height | Weight |
|---|---|---|---|
| Display / H1 | Plus Jakarta Sans | 36/44 (mobile 30/38) | 700, tracking -0.02em |
| H2 | Plus Jakarta Sans | 28/36 | 700 |
| H3 | Plus Jakarta Sans | 20/28 | 600 |
| Body | Inter | 16/26 | 400 |
| Body small | Inter | 14/22 | 400 |
| Label / button | Inter | 14/20 | 600 |
| Numeric (harga, jam) | Inter `font-variant-numeric: tabular-nums` | sesuai konteks | 600 |

Font dimuat dari Google Fonts dengan `display=swap` dan preconnect. Fallback: `system-ui, -apple-system, Segoe UI, sans-serif`.

## Visual language

**Do:**

- Grid slot berbentuk tombol persegi panjang dengan sudut 8px; jam di kiri, harga di kanan.
- Warna status selalu disertai teks (bukan hanya warna): "Terisi", "Menunggu DP", "Lunas".
- Foto lapangan rasio 4:3, sudut 12px, `object-fit: cover`.
- Angka uang memakai format `Rp150.000` (tanpa desimal, titik ribuan).
- Satu aksi primer per layar. Aksi sekunder memakai outline.

**Avoid:**

- Tombol "Book now" ganda di satu layar.
- Countdown hold yang berkedip atau memicu suara.
- Modal lebih dari satu lapis.
- Warna status baru di luar token.
- Teks ALL CAPS untuk kalimat panjang.

## Application shell

**Publik (mobile-first):**

```text
┌─────────────────────────────┐
│ Arenaku        [Cek Booking]│  header sticky, 56px
├─────────────────────────────┤
│                             │
│   konten halaman            │
│                             │
├─────────────────────────────┤
│ footer: alamat, jam, WA     │
└─────────────────────────────┘
```

- Lebar konten maksimal 1120px, padding 16px (mobile) / 24px (desktop).
- Header transparan di landing, menjadi putih + border saat scroll > 24px.
- Tidak ada bottom navigation di MVP; alur booking linear.

**Admin:**

```text
┌──────────┬──────────────────────────────┐
│ sidebar  │ topbar: tanggal | user menu  │
│ 240px    ├──────────────────────────────┤
│          │ konten                       │
│          │                              │
└──────────┴──────────────────────────────┘
```

- Sidebar navy, item aktif lime dengan teks ink.
- Di bawah 1024px sidebar menjadi drawer; topbar tetap.
- Tabel admin: header sticky, baris 48px, aksi di kolom kanan.
- Papan jadwal memakai scroll horizontal dengan kolom jam 64px dan nama lapangan sticky di kiri.

## Required screens

### Publik

1. **Landing** — menjelaskan venue, 2–4 kartu lapangan, harga mulai, jam operasional, CTA "Pesan Sekarang", tautan cek booking.
2. **Pilih Jadwal** — date picker 14 hari ke depan, filter lapangan, grid slot per lapangan. Slot `available`, `selected`, `booked`, `closed`, `past` dibedakan teks + warna.
3. **Detail Slot & Harga** — ringkasan lapangan, tanggal, jam, durasi, harga, DP, sisa bayar di venue.
4. **Form Booking** — nama, nomor HP, email opsional, checkbox setuju syarat + persetujuan WA, tombol "Lanjut ke Pembayaran". Menampilkan countdown 15 menit setelah submit.
5. **Pembayaran** — instruksi, ringkasan DP, tombol "Bayar dengan Midtrans" yang membuka Snap; status "menunggu pembayaran" dengan countdown.
6. **Status Booking** — kode booking, status, detail jadwal, jumlah dibayar, sisa, tombol cek WA, ajukan batal/reschedule.
7. **Cek Booking** — input kode booking + 4 digit terakhir HP.
8. **Kebijakan** — syarat booking, aturan pembatalan, refund, keterlambatan.
9. **Halaman error** — 404, pembayaran gagal, sesi hold kedaluwarsa, server error.

### Admin

10. **Login** — email, password, error inline, tidak ada "remember me" lebih dari 30 hari.
11. **Dashboard Hari Ini** — ringkasan: booking hari ini, pendapatan DP, slot terisi, booking menunggu DP, job WA gagal.
12. **Papan Jadwal** — timeline per lapangan untuk satu tanggal; klik slot kosong → booking manual; klik booking → detail.
13. **Daftar Booking** — filter tanggal/status/lapangan/pencarian, pagination, ekspor CSV fase lanjut.
14. **Detail Booking** — data pelanggan, riwayat status, payment, refund, notifikasi; aksi konfirmasi, selesai, no-show, batal, refund, kirim ulang WA.
15. **Booking Manual** — form yang sama dengan publik tetapi tanpa Midtrans; pilih "bayar tunai/transfer" dan status awal.
16. **Lapangan & Harga** — CRUD lapangan, jam operasional, price rules, hari libur.
17. **Blokir Slot** — tanggal + rentang jam + alasan; muncul di grid sebagai `closed`.
18. **Pembayaran** — daftar transaksi, filter status, tautan ke detail booking, tombol refund.
19. **Pelanggan** — daftar pelanggan, nomor HP, jumlah booking, catatan.
20. **Notifikasi** — log job WA, status, error, tombol retry.
21. **Laporan** — pendapatan per hari/bulan, jumlah booking, okupansi per lapangan; rentang tanggal.
22. **Pengaturan** — nama venue, alamat, telepon, jam buka, DP default, teks syarat, jam reminder.
23. **Audit Log** — daftar aksi admin pada booking/payment/harga.

## Key components

| Component | Where | Rules |
|---|---|---|
| `SlotButton` | Pilih Jadwal, Papan Jadwal | 5 state; `disabled` untuk booked/closed/past; `aria-pressed` untuk selected |
| `CourtCard` | Landing | Foto, nama, harga mulai, badge "Tersedia hari ini" |
| `BookingSummary` | Detail, Pembayaran, Status | Total, DP, sisa; angka tabular; tidak bisa diedit |
| `CountdownHold` | Pembayaran | Teks "Slot ditahan 14:32"; berhenti di 00:00 dan menampilkan CTA kembali |
| `StatusBadge` | Semua | Enum → label Indonesia + warna token |
| `Money` | Semua | Format `Rp` + titik ribuan, tanpa desimal |
| `DateStrip` | Pilih Jadwal | 14 hari, hari ini terpilih default, scroll horizontal di mobile |
| `DataTable` | Admin | Sort, filter, empty state, loading skeleton |
| `ConfirmDialog` | Admin | Wajib untuk batal/refund/no-show; menampilkan dampak |
| `WaConsentField` | Form Booking | Checkbox terpisah dari syarat; default tidak dicentang |

## Empty, loading, and error states

| Screen | Empty | Loading | Error |
|---|---|---|---|
| Pilih Jadwal | "Belum ada slot untuk tanggal ini. Coba tanggal lain." + tombol ganti tanggal | Skeleton 2 kartu lapangan × 6 slot | "Gagal memuat jadwal." + tombol Coba lagi; pertahankan tanggal |
| Pembayaran | — | Tombol "Membuat pembayaran…" disabled | "Pembayaran belum bisa dibuat." + Coba lagi + tombol hubungi WA |
| Status Booking | — | Skeleton ringkasan | "Booking tidak ditemukan." + cek ulang kode |
| Papan Jadwal | "Tidak ada booking pada tanggal ini." | Skeleton grid | Banner "Gagal memuat jadwal" + retry |
| Daftar Booking | "Belum ada booking." + CTA booking manual | Skeleton baris | Banner retry; filter tetap |
| Notifikasi | "Belum ada pesan terkirim." | Skeleton | Tampilkan job `failed` dengan alasan singkat |
| Laporan | "Belum ada transaksi pada rentang ini." | Skeleton kartu | Banner retry |

Semua error yang bisa diulang harus punya tombol retry. Error validasi muncul di bawah field, bukan toast.

## Accessibility and motion

- Semua interaksi bisa dicapai dengan keyboard; urutan fokus mengikuti urutan visual.
- Focus ring: `2px solid var(--color-info)` dengan offset 2px; jangan menghapus outline.
- Slot memakai `<button>` dengan `aria-label` lengkap: "Lapangan A, 8 Desember, 19:00–20:00, tersedia, Rp200.000".
- Status tidak boleh hanya dibedakan warna; selalu ada teks atau ikon.
- Form: `label` eksplisit, `aria-describedby` untuk pesan error, `aria-invalid`.
- Modal: focus trap, `Esc` menutup, fokus kembali ke pemicu.
- Countdown memakai `aria-live="polite"` tetapi diumumkan maksimal tiap 5 menit, bukan tiap detik.
- Hormati `prefers-reduced-motion`: transisi maksimal opacity 120ms; tanpa parallax.
- Target sentuh minimal 44×44px.
- Bahasa teks Indonesia, tanggal `8 Des 2026`, jam `19.00–20.00`.
