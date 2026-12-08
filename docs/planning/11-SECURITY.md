# 11 — Security

## Baseline

Arenaku menyimpan data pribadi pelanggan (nama, nomor HP, riwayat booking), menangani uang, dan punya akses ke akun WhatsApp venue. Baseline keamanan: least privilege, validasi di server, rahasia hanya di env, dan semua aksi yang mengubah uang/jadwal tercatat.

## Secrets

| Secret | Lokasi | Aturan |
|---|---|---|
| `MIDTRANS_SERVER_KEY` | env server | Tidak pernah ke browser, tidak di log, rotasi jika bocor |
| `MIDTRANS_CLIENT_KEY` | env server, dikirim ke Snap | Boleh publik sesuai desain Midtrans |
| `WAHA_API_KEY` | env server | Hanya header ke WAHA |
| `WAHA_WEBHOOK_SECRET` | env server | Verifikasi webhook masuk |
| `SESSION_SECRET` | env server | Minimal 32 byte acak; tandatangan cookie |
| `CRON_SECRET` | env server | Endpoint internal development |
| `SEED_ADMIN_PASSWORD` | env saat seed | Ganti setelah login pertama; seed production menolak default |
| Password user | hash Argon2id di DB | Tidak pernah dikirim balik lewat API |

- `.env` tidak masuk git; sediakan `.env.example` tanpa nilai.
- Secret tidak ditulis di planning, chat, issue, atau log. Log Pino memakai `redact` untuk `password`, `token`, `authorization`, `signature_key`, `phone`.
- Akses server memakai SSH key, bukan password; port 22 dibatasi IP admin bila memungkinkan.

## Input validation

- Semua body/query/param divalidasi Zod di boundary; tipe dari `packages/shared` dipakai ulang di frontend.
- String: trim, batas panjang, tolak karakter kontrol. Nama 2–80, telepon 9–15 digit setelah normalisasi, catatan ≤ 280/500.
- Angka: integer, rentang positif; tidak ada `parseFloat` untuk uang.
- Tanggal: ISO valid, harus kelipatan slot, berada di jam operasional, tidak di masa lalu.
- URL foto: hanya `https://`, host tidak boleh `localhost`/IP privat (mencegah SSRF saat fetch preview; MVP tidak fetch, hanya simpan).
- Jangan pernah mengeksekusi HTML dari input. React meng-escape by default; `dangerouslySetInnerHTML` dilarang, termasuk untuk `termsText` (simpan markdown sederhana, render dengan parser yang membatasi tag).
- Query mentah (`$queryRaw`) hanya dengan parameter binding.

## Permissions

- Setiap route admin memakai `requireAuth` + `requireRole`; tidak ada pengecekan role hanya di UI.
- Resource-level check: staff hanya boleh melihat nomor HP lengkap untuk booking hari ini; detail pelanggan di luar itu tersamar.
- Pelanggan hanya bisa mengakses booking miliknya lewat cookie grant; jangan percaya `code` saja.
- Objek yang tidak ditemukan dan objek milik orang lain mengembalikan respons yang sama (404) untuk mencegah enumerasi.
- Aksi refund, ubah harga, dan hapus blokir hanya `admin`.

## Payment security

- Harga dan DP dihitung server; body klien yang memuat nominal diabaikan.
- Webhook: signature SHA512 + `timingSafeEqual`, cek `order_id`, cek `gross_amount` numerik, cek status booking.
- Jangan mengubah status berdasarkan halaman `finish` di browser; hanya webhook/rekonsiliasi.
- `snapToken` hanya dikembalikan ke pemilik booking (cookie grant), bukan ke daftar publik.
- Refund: total tidak boleh melebihi `Payment.amount`, dicek di dalam transaksi.
- Jangan mencatat payload kartu; Midtrans menangani data kartu.

## WhatsApp security

- WAHA tidak terbuka ke internet publik; hanya localhost/VPN.
- Webhook masuk diverifikasi secret/HMAC; isi pesan diperlakukan sebagai data, bukan perintah.
- Pesan masuk `STOP` hanya mematikan opt-in; tidak ada perintah admin lewat WhatsApp di MVP.
- Jangan mengirim tautan yang bisa mengubah status tanpa verifikasi (tautan status tetap meminta 4 digit HP).
- Risiko pemblokiran nomor: batasi laju, jangan spam, siapkan nomor cadangan.

## Web security

| Control | Setting |
|---|---|
| HTTPS | Wajib di production, HSTS 6 bulan |
| Cookie | `HttpOnly`, `Secure`, `SameSite=Lax`, path `/` |
| CSRF | Double-submit cookie + header untuk semua mutasi admin |
| CORS | Hanya origin `APP_BASE_URL`; tidak ada `*` dengan credentials |
| Security headers | `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, CSP dasar |
| CSP | `default-src 'self'; img-src 'self' https: data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self' https://app.midtrans.com https://app.sandbox.midtrans.com` |
| Rate limit | Lihat `10-API-REFERENCE.md` |
| Body size | Maksimal 100 KB untuk JSON; tidak ada upload |
| Timeout | Request 15 detik; koneksi DB `busy_timeout` 5 detik |

CSP `style-src 'unsafe-inline'` diperlukan untuk Tailwind runtime? Tailwind menghasilkan file CSS, jadi seharusnya tidak; longgarkan hanya jika benar-benar perlu dan catat alasannya.

## Privacy and PII

- Kumpulkan hanya: nama, nomor HP, email opsional, riwayat booking. Tidak ada NIK, alamat, atau tanggal lahir.
- Tampilkan nomor tersamar di tabel admin kecuali kebutuhan operasional hari ini.
- Consent WA dicatat dengan timestamp; opt-out dihormati.
- Data retention: job WA 90 hari; audit 1 tahun; booking & payment disimpan selama venue beroperasi (kewajiban pembukuan).
- Permintaan penghapusan data: admin dapat menganonimkan nama/HP pelanggan setelah tidak ada kewajiban pembukuan; booking tetap ada dengan penanda `anonymized`.
- Jangan mengirim PII ke DeepWiki, AI, atau layanan analitik pihak ketiga.

## Threat model

| Ancaman | Dampak | Mitigasi |
|---|---|---|
| Bot memesan semua slot | Slot habis, pelanggan asli tidak bisa booking | Rate limit per IP + nomor, maksimal 2 hold aktif, hold 15 menit, opsional Turnstile sebelum go-live |
| Double booking karena race | Dua pelanggan di jam sama | Unique index + transaksi serial + cek ulang |
| Webhook palsu | Booking confirmed tanpa bayar | Signature + nominal + status |
| Pembayaran setelah expired | Uang masuk tanpa slot | `isOrphan` + refund requested + alert |
| Pencurian session admin | Akses penuh | Cookie HttpOnly, rotasi, idle timeout, rate limit login |
| Enumerasi kode booking | Data pelanggan bocor | Butuh 4 digit HP + rate limit + cookie grant |
| XSS lewat nama/catatan | Session admin dicuri | React escaping, CSP, tanpa `dangerouslySetInnerHTML` |
| SQL injection | Data rusak/bocor | Prisma + parameter binding |
| Kebocoran secret di log | Akses Midtrans/WAHA | Redaksi Pino, review log |
| Refund ganda | Kerugian | Validasi total dalam transaksi |
| Akses fisik ke server | Semua data | SSH key, firewall, enkripsi disk bila tersedia |
| Backup bocor | PII bocor | Backup terenkripsi, akses terbatas, retensi 30 hari |
| Nomor WA diblokir | Notifikasi mati | Batas laju, konten transaksional, monitoring sesi |

## Dependencies and supply chain

- Kunci versi di lockfile; `npm ci` di CI/deploy.
- `npm audit` setiap minggu; perbaiki high/critical sebelum rilis berikutnya.
- Tidak menambah paket tanpa memeriksa lisensi dan maintenance.
- Jangan menjalankan `postinstall` dari paket yang tidak dikenal; review jika ada.

## Logging and monitoring

- Log JSON: `ts`, `level`, `requestId`, `route`, `status`, `durationMs`, `userId?`, `errorCode?`. Tanpa body penuh.
- Error 5xx memicu alert ke admin (lihat `14-DEPLOYMENT.md`).
- Webhook gagal 3× berturut-turut untuk order yang sama memicu alert.
- Akses audit log hanya admin, read-only.

## Incident response (ringkas)

1. Cabut session semua user (`DELETE FROM sessions`) dan rotasi `SESSION_SECRET`.
2. Rotasi `MIDTRANS_SERVER_KEY` dan `WAHA_API_KEY` jika dicurigai bocor.
3. Simpan log dan snapshot DB sebelum memperbaiki.
4. Identifikasi transaksi terdampak; jangan menghapus bukti.
5. Perbaiki, uji, deploy, lalu tulis catatan insiden (waktu, dampak, akar masalah, tindakan).
6. Beri tahu pelanggan jika data pribadi mereka terdampak.

## Security acceptance

- [ ] Tidak ada secret di repo, file planning, atau log.
- [ ] Semua endpoint admin menolak request tanpa role yang tepat.
- [ ] Webhook tanpa signature valid → 401 dan tidak mengubah data.
- [ ] Booking dengan kode benar + 4 digit salah → 404/403 tanpa membocorkan keberadaan booking.
- [ ] Cookie tidak dapat dibaca JavaScript dan tidak terkirim lintas situs pada request POST.
- [ ] Rate limit aktif pada booking, lookup, dan login.
- [ ] CSP dan security headers terpasang di production.
- [ ] Backup terenkripsi dan restore diuji.
