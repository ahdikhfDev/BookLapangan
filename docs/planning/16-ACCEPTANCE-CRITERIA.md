# 16 — Acceptance Criteria

Daftar selesai untuk MVP. Setiap item harus bisa diamati dan diuji. Centang hanya setelah terbukti di build yang sama dengan yang akan dirilis.

## Product & design

- [ ] Landing menampilkan nama venue, alamat, telepon, jam operasional, dan 2–4 lapangan aktif.
- [ ] Harga mulai tampil dalam format `Rp150.000` tanpa desimal.
- [ ] Aksen lime hanya untuk aksi utama dan slot terpilih; teks di atas lime berwarna ink.
- [ ] Font heading Plus Jakarta Sans, body Inter; ukuran mengikuti `02`.
- [ ] Semua status memakai teks Indonesia + warna token; tidak ada status yang dibedakan warna saja.
- [ ] Tanggal tampil `8 Des 2026`, jam `19.00–20.00`.
- [ ] Halaman publik dapat dipakai pada lebar 360px tanpa scroll horizontal.
- [ ] Target sentuh slot dan tombol minimal 44×44px.
- [ ] Tidak ada teks contoh yang belum diganti di UI.
- [ ] Halaman 404, error server, dan sesi habis punya desain yang sama dengan aplikasi.

## Availability & pricing

- [ ] Grid menampilkan slot 08:00–23:00 (15 slot) untuk `slotMinutes=60`, dan 30 slot untuk 30 menit.
- [ ] Slot yang mulai ≤ sekarang + 15 menit berstatus `past` dan tidak bisa dipesan.
- [ ] Slot yang sudah dibooking berstatus `booked`; tidak ada nama/nomor pelanggan yang tampil.
- [ ] Slot yang diblokir berstatus `closed` dan tidak bisa dipesan.
- [ ] Hari Sabtu/Minggu memakai harga weekend; hari libur memakai harga holiday.
- [ ] Jika tidak ada rule holiday, hari libur memakai harga weekend.
- [ ] Mengubah price rule di admin langsung mengubah harga pada tanggal yang belum dipesan.
- [ ] Booking lama tidak berubah harganya saat price rule diubah.
- [ ] Booking pada court nonaktif ditolak.
- [ ] Booking dengan `startAt` bukan kelipatan slot ditolak.
- [ ] Booking pada tanggal > H+13 ditolak.
- [ ] Booking hanya untuk satu slot per transaksi; UI tidak menjanjikan durasi 2 jam dalam satu booking.

## Booking engine

- [ ] Booking sukses membuat `Booking` (`pending_payment`), satu `BookingSlot`, dan `Payment` (`pending`) dalam satu transaksi.
- [ ] `holdUntil` = waktu booking + 15 menit dan ditampilkan sebagai countdown.
- [ ] Dua request bersamaan untuk slot yang sama menghasilkan satu sukses dan satu `409 SLOT_UNAVAILABLE`.
- [ ] Request ulang dengan `Idempotency-Key` sama mengembalikan booking yang sama, bukan booking baru.
- [ ] Server mengabaikan nominal harga dari body klien.
- [ ] Satu nomor HP tidak bisa punya lebih dari 2 booking `pending_payment` aktif.
- [ ] Nomor HP yang sama tidak bisa membuat lebih dari 3 hold per hari.
- [ ] Hold yang lewat 15 menit menjadi `expired` dan slotnya hilang dari grid.
- [ ] Booking `cancelled`/`expired` tidak memiliki `BookingSlot`.
- [ ] Booking `completed`/`no_show` tetap menutup slot.
- [ ] Transisi status ilegal (mis. `completed` → `confirmed`) ditolak.
- [ ] Kode booking 8 karakter, unik, tanpa karakter `0`, `O`, `1`, `I`.
- [ ] Pelanggan bisa membuka booking dengan kode + 4 digit terakhir HP; 4 digit salah → 404.
- [ ] Akses booking tanpa verifikasi tidak mungkin walau kode benar.
- [ ] Booking manual admin `unpaid` menghasilkan `confirmed` dengan `paidAmount = 0`.
- [ ] Booking manual dengan DP menghasilkan `paidAmount` sesuai nominal dan sisa yang benar.
- [ ] Booking manual `paid_full` menghasilkan sisa 0.
- [ ] Admin bisa menandai `completed` dan `no_show`; keduanya tercatat di audit log.

## Payments

- [ ] Booking online membuat transaksi Snap dengan `order_id` `ARK-<code>-<attempt>` dan nominal = DP.
- [ ] Halaman pembayaran menampilkan nominal DP, sisa, dan countdown hold.
- [ ] Webhook `settlement`/`capture` yang valid mengubah `Payment` menjadi `paid` dan `Booking` menjadi `confirmed`.
- [ ] Webhook yang sama dikirim 3× tidak menggandakan `paidAmount`.
- [ ] Webhook dengan signature salah → 401 dan tidak ada perubahan.
- [ ] Webhook dengan `gross_amount` berbeda → ditolak dan `Payment.needsReview = true`.
- [ ] Pembayaran setelah hold habis menghasilkan `isOrphan = true`, `Refund` status `requested`, dan booking tetap `expired`.
- [ ] Pembayaran kedua untuk booking yang sama ditandai `isDuplicate` dan tidak menambah `paidAmount`.
- [ ] Rekonsiliasi mengubah payment `pending` yang sudah dibayar menjadi `paid` tanpa webhook.
- [ ] Admin bisa mencatat pembayaran tunai/transfer dan `paidAmount` bertambah.
- [ ] Admin tidak bisa mencatat pembayaran melebihi sisa tanpa flag `overpaid`.
- [ ] Refund `requested` bisa di-approve, ditolak, dan ditandai `processed`.
- [ ] Total refund tidak bisa melebihi `Payment.amount`.
- [ ] Refund penuh mengubah `Payment.status` menjadi `refunded`; sebagian menjadi `partially_refunded`.
- [ ] `depositAmount + remainingAmount = totalPrice` untuk semua booking tanpa penyesuaian.
- [ ] Semua pengujian memakai Midtrans sandbox/mock, tidak ada transaksi production saat test.
- [ ] Tidak ada server key Midtrans di bundle frontend atau log.

## WhatsApp

- [ ] Checkbox consent WA terpisah dari syarat dan default tidak dicentang.
- [ ] Tanpa consent, tidak ada pesan WA yang dikirim.
- [ ] Booking `confirmed` mengirim `booking_confirmed` dalam ≤ 60 detik (mode test).
- [ ] Reminder H-1 terkirim sekali pada 09:00 untuk booking besok.
- [ ] Reminder 2 jam terkirim sekali untuk booking yang memenuhi jendela waktu.
- [ ] Booking yang dibuat < 2 jam sebelum main tidak menerima `reminder_h2`.
- [ ] Reschedule disetujui mengirim `booking_rescheduled`.
- [ ] Pembatalan mengirim `booking_cancelled` dengan baris refund yang benar.
- [ ] Balasan `STOP` menandai opt-out dan menghentikan semua job berikutnya.
- [ ] WAHA mati: job `failed` setelah 3 percobaan; booking tetap `confirmed`.
- [ ] Kirim ulang manual dari admin membuat job baru tanpa menghapus riwayat.
- [ ] Nomor `0812…`, `+62812…`, `62812…` dinormalisasi ke format yang sama.
- [ ] Payload pesan tidak memuat data kartu/VA lengkap.
- [ ] Nama dan nomor pelanggan tidak bocor ke log.

## Auth & roles

- [ ] Login admin berhasil dengan email/password; password salah → pesan generik.
- [ ] 6 percobaan login gagal dalam 15 menit → 429.
- [ ] Cookie session `HttpOnly`, `Secure` di production, `SameSite=Lax`.
- [ ] Logout mencabut session di server.
- [ ] Staff tidak bisa membuka `/admin/laporan`, `/admin/pengaturan`, `/admin/audit`; API mengembalikan 403.
- [ ] Staff bisa membuat booking manual dan mencatat pelunasan.
- [ ] Hanya admin yang bisa memproses refund, mengubah harga, dan memblokir slot.
- [ ] Semua mutasi admin memerlukan `X-CSRF-Token` valid.
- [ ] Session admin tidak bisa dipakai untuk endpoint publik seolah pelanggan.
- [ ] Password tidak pernah dikembalikan API atau ditulis di log.
- [ ] Seed production menolak password default; admin pertama wajib ganti password.

## Admin operations

- [ ] Dashboard "Hari Ini" menampilkan booking hari ini, pendapatan diterima, slot terisi, dan "Perlu tindakan".
- [ ] Papan jadwal menampilkan booking dan closure per court untuk satu tanggal.
- [ ] Klik slot kosong membuka booking manual; setelah disimpan, blok muncul di grid.
- [ ] Blokir slot yang bentrok booking aktif ditolak dengan daftar bentrok.
- [ ] Menghapus blokir membuat slot tersedia lagi.
- [ ] Menonaktifkan court dengan booking aktif ditolak.
- [ ] Price rule yang tumpang tindih ditolak dengan pesan jelas.
- [ ] Daftar booking bisa difilter tanggal, status, court, dan dicari dengan kode/nama/4 digit HP.
- [ ] Detail booking menampilkan payment, refund, notifikasi, dan audit.
- [ ] Laporan pendapatan hanya menghitung `Payment.paid` pada rentang `paidAt`, dikurangi refund `processed`.
- [ ] Laporan piutang = `totalPrice - paidAmount` untuk booking `confirmed|completed`.
- [ ] Okupansi dihitung `slot terisi / slot tersedia` per court.
- [ ] Tutup hari menampilkan checklist dan status setiap item.
- [ ] Semua aksi uang/jadwal muncul di audit log dengan pelaku dan waktu.

## Database & API

- [ ] Semua tabel dan enum sesuai `09`; tidak ada tabel yatim.
- [ ] Setiap entitas dipakai minimal satu endpoint atau flow.
- [ ] `BookingSlot` memiliki unique `(courtId, startAt)` di database.
- [ ] `Booking.idempotencyKey` unik.
- [ ] `Payment.providerOrderId` unik.
- [ ] `PaymentEvent.providerEventId` unik.
- [ ] Semua nominal adalah integer rupiah.
- [ ] Semua timestamp disimpan UTC; tanggal operasional memakai `Asia/Jakarta`.
- [ ] Slot tidak pernah melewati tengah malam.
- [ ] API memakai envelope `{ data }` dan error `{ error: { code, message, requestId } }`.
- [ ] Pagination `page`/`limit` bekerja dan maksimal 100.
- [ ] `GET /api/public/availability` tidak memuat data pribadi.
- [ ] Endpoint admin tanpa session → 401; role salah → 403.
- [ ] Health check mengembalikan status DB.
- [ ] Tidak ada endpoint yang menerima role/userId dari body untuk menaikkan akses.

## Security

- [ ] HTTPS + HSTS aktif di production; HTTP redirect ke HTTPS.
- [ ] Semua secret hanya di env, tidak ada di repo/log/bundle.
- [ ] Webhook tanpa signature valid ditolak.
- [ ] Rate limit booking, lookup, login, dan payment terbukti.
- [ ] CSP dan security headers terpasang; tidak memblokir Snap/font.
- [ ] File SQLite tidak dapat diakses lewat URL.
- [ ] Backup terenkripsi dan restore diuji di mesin lain.
- [ ] `npm audit` tidak menyisakan high/critical yang belum ditangani.
- [ ] Log tidak memuat password, token, nomor HP lengkap, atau payload kartu.
- [ ] Akses booking orang lain tidak mungkin lewat manipulasi kode/ID.
- [ ] WAHA tidak terbuka ke internet publik.
- [ ] Halaman kebijakan menjelaskan DP, pembatalan, refund, dan penggunaan WhatsApp.

## Error handling

- [ ] Form yang gagal validasi mempertahankan semua isian.
- [ ] Slot bentrok memuat ulang grid dan memberi pesan spesifik.
- [ ] Hold habis menampilkan panel "slot dilepas" + CTA pesan lagi.
- [ ] Error Midtrans menampilkan pesan gangguan + opsi hubungi WA, tanpa stack trace.
- [ ] Semua 5xx menyertakan `requestId` dan tercatat di log.
- [ ] Retry WAHA berhenti setelah 3 percobaan.
- [ ] Tidak ada `alert()` browser dan tidak ada error console di alur utama.
- [ ] Setiap kode error di `12` punya test atau bukti manual.

## Testing & engineering

- [ ] `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` hijau.
- [ ] E2E 12 skenario di `13` lulus (atau 8 minimum bila fase awal, dengan daftar yang belum).
- [ ] Unit test pricing, DP, availability, dan state transition lengkap.
- [ ] Integration test double booking dan webhook idempotency lulus.
- [ ] Tidak ada test yang memakai Midtrans/WAHA production.
- [ ] Seed development menghasilkan data relatif terhadap hari ini, bukan tanggal hardcode.
- [ ] Tidak ada `console.log` di kode produksi.
- [ ] Semua environment variable terdokumentasi di `.env.example`.

## Deployment & operations

- [ ] Aplikasi berjalan di VPS dengan systemd dan restart otomatis.
- [ ] Caddy melayani HTTPS dan meneruskan `/api` + `/webhooks` ke Node.
- [ ] Webhook Midtrans production terdaftar dan test notification sukses.
- [ ] WAHA `WORKING` dengan nomor venue; QR hanya bisa dilihat admin.
- [ ] Backup harian berjalan; retensi 30 hari; restore drill lulus.
- [ ] Health check eksternal aktif dan alert dikonfigurasi.
- [ ] Log rotate 14 hari; disk terpantau.
- [ ] Rollback diuji minimal sekali (kembali ke tag sebelumnya).
- [ ] Admin dan staff punya akun masing-masing; tidak ada akun bersama.
- [ ] Data venue nyata (nama, alamat, telepon, harga, jam) sudah terisi.
- [ ] Satu booking production nyata berhasil: DP masuk, WA terkirim, admin melihat, pelunasan tercatat.

## Traceability matrix

| MVP item (README) | Flow | Domain/UI | Database | API | Roadmap | Acceptance |
|---|---|---|---|---|---|---|
| Lihat lapangan & harga | 03 main | 02 landing, 08 court | Court, PriceRule | GET courts, venue | 2 | Product, Availability |
| Lihat slot kosong | 03 main | 02 pilih jadwal | BookingSlot, Closure | GET availability | 2 | Availability |
| Booking + hold | 03 main | 02 form, pembayaran | Booking, BookingSlot | POST bookings | 3 | Booking engine |
| Bayar DP online | 03 main | 02 pembayaran | Payment, PaymentEvent | Snap, webhook | 4 | Payments |
| Konfirmasi & reminder WA | 03 WA | 02 status | NotificationJob | adapter + worker | 5 | WhatsApp |
| Cek status booking | 03 main | 02 status, cek booking | Booking, Customer | lookup, GET booking | 3 | Booking engine |
| Batal/reschedule | 03 batal/reschedule | 02 status | Refund, RescheduleRequest | cancel, reschedule | 6 | Booking, Payments |
| Kelola lapangan & harga | 03 first launch | 08 lapangan | Court, PriceRule, Holiday | admin courts/rules | 2 | Admin ops |
| Papan jadwal & booking manual | 03 manual | 08 jadwal | Booking | schedule, POST admin bookings | 3 | Admin ops |
| Blokir slot & no-show | 03 blokir/check-in | 08 | Closure | closures, status | 2/3/6 | Admin ops |
| Laporan & pembayaran | 03 main | 08 laporan | Payment, Refund | reports | 4/6 | Payments, Admin ops |

Jika ada baris tanpa bukti di kolom mana pun, item tersebut belum selesai.
