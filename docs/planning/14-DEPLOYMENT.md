# 14 — Deployment

## Target

Satu VPS Linux untuk satu venue. Tidak ada container orchestration, load balancer, atau multi-region. Aplikasi berjalan sebagai satu proses Node; WAHA berjalan sebagai container terpisah di mesin yang sama (atau VPS terpisah bila kapasitas memaksa).

```text
Internet
   │
 Caddy (443, TLS otomatis)
   ├─ /api/*        → 127.0.0.1:3000 (termasuk /api/webhooks/*)
   └─ /*            → file statis web (build Vite)
        │
   Node API + worker (systemd)
        │
   SQLite /var/lib/arenaku/arenaku.db
        │
   WAHA container (127.0.0.1:3001, volume /var/lib/waha)
```

## Prerequisites

- Ubuntu 24.04 LTS, 2 vCPU, 2GB RAM, 40GB disk (kapasitas awal; pantau).
- Node.js 22 LTS dari NodeSource, `npm` 10+.
- Caddy 2 dari repo resmi.
- Docker (hanya untuk WAHA), atau WAHA binary.
- Domain `arenaku.example` (ganti) dengan A record ke IP VPS.
- Akun Midtrans (sandbox untuk UAT, production untuk go-live).
- Nomor WhatsApp khusus venue.

## Environment variables

```dotenv
NODE_ENV=production
APP_BASE_URL=https://arenaku.example
PORT=3000
DATABASE_URL=file:/var/lib/arenaku/arenaku.db
VENUE_TIMEZONE=Asia/Jakarta

SESSION_SECRET=            # 32+ byte acak
SEED_ADMIN_EMAIL=admin@arenaku.example
SEED_ADMIN_PASSWORD=       # hanya saat seed pertama, lalu kosongkan

MIDTRANS_IS_PRODUCTION=true
MIDTRANS_SERVER_KEY=
MIDTRANS_CLIENT_KEY=

WAHA_BASE_URL=http://127.0.0.1:3001
WAHA_API_KEY=
WAHA_SESSION=arenaku
WAHA_WEBHOOK_SECRET=

CRON_SECRET=               # endpoint internal, development saja
LOG_LEVEL=info
BACKUP_DIR=/var/backups/arenaku
```

Aturan: semua nilai production disimpan di `/etc/arenaku/arenaku.env` dengan permission `600`, owner `arenaku`. Jangan menaruh env di repo atau shell history.

## Build and release

```bash
# di mesin build / CI
npm ci
npm run lint
npm run typecheck
npm test
npm run build          # apps/web/dist + apps/api/dist
npm prune --omit=dev

# di server
sudo -u arenaku rsync -a --delete build/ /opt/arenaku/
sudo -u arenaku npm ci --omit=dev
sudo -u arenaku npx prisma migrate deploy
sudo systemctl restart arenaku
```

Aturan rilis:

1. Tag rilis (`v0.1.0`) dan catat changelog.
2. Backup DB sebelum migrasi.
3. Migrasi harus backward-compatible untuk satu versi (deploy kode setelah migrasi).
4. Rollback: checkout tag sebelumnya, `systemctl restart`, restore DB hanya jika migrasi merusak data (jarang; SQLite migration biasanya additive).
5. Jangan mengedit file di server langsung; semua lewat build.

## systemd unit

```ini
[Unit]
Description=Arenaku API
After=network.target

[Service]
Type=simple
User=arenaku
Group=arenaku
WorkingDirectory=/opt/arenaku
EnvironmentFile=/etc/arenaku/arenaku.env
ExecStart=/usr/bin/node apps/api/dist/server.js
Restart=always
RestartSec=3
LimitNOFILE=4096
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=/var/lib/arenaku /var/backups/arenaku /var/log/arenaku
StandardOutput=append:/var/log/arenaku/app.log
StandardError=append:/var/log/arenaku/app.log

[Install]
WantedBy=multi-user.target
```

Catatan: `ProtectSystem=strict` mengharuskan `ReadWritePaths` mencakup DB dan log. Uji unit ini di staging sebelum production; jika Prisma membutuhkan path lain, tambahkan secara eksplisit, jangan matikan proteksi.

## Caddy

```caddy
arenaku.example {
    encode gzip

    handle /api/* {
        reverse_proxy 127.0.0.1:3000
    }
    handle {
        root * /opt/arenaku/apps/web/dist
        try_files {path} /index.html
        file_server
    }

    header {
        Strict-Transport-Security "max-age=15552000; includeSubDomains"
        X-Content-Type-Options "nosniff"
        X-Frame-Options "DENY"
        Referrer-Policy "strict-origin-when-cross-origin"
    }
}
```

- Jangan pernah menaruh folder `/var/lib/arenaku` di bawah `root` Caddy.
- Webhook Midtrans harus bisa mencapai `https://arenaku.example/api/webhooks/midtrans`; daftarkan URL ini di dashboard Midtrans.
- Caddy mengurus TLS otomatis; pastikan port 80/443 terbuka dan domain sudah mengarah ke VPS.

## SQLite operations

- Jalankan `PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON;` di setiap koneksi.
- File: `arenaku.db`, `arenaku.db-wal`, `arenaku.db-shm`. Jangan pernah copy hanya `.db` saat server hidup.
- Backup harian 02:00:

```bash
sqlite3 /var/lib/arenaku/arenaku.db ".backup '/var/backups/arenaku/arenaku-$(date +%F).db'"
gzip -9 /var/backups/arenaku/arenaku-$(date +%F).db
```

- Retensi 30 hari lokal; salinan mingguan terenkripsi ke object storage (rclone/restic) bila tersedia.
- Uji restore setiap bulan: buka backup di mesin lain, jalankan aplikasi, cek 5 booking terakhir.

## WAHA

```bash
# /etc/arenaku/waha.env berisi WHATSAPP_API_KEY dan secret webhook, permission 600
docker run -d --name waha \
  -p 127.0.0.1:3001:3000 \
  --env-file /etc/arenaku/waha.env \
  -e WHATSAPP_HOOK_URL="https://arenaku.example/api/webhooks/waha" \
  -e WHATSAPP_HOOK_EVENTS="message,message.ack" \
  -v /var/lib/waha:/app/.sessions \
  devlikeapro/waha:latest
```

- Nama image/tag **verify during implementation**; kunci versi setelah lolos UAT.
- Scan QR sekali, lalu pastikan volume persisten.
- Jangan expose port 3001 ke publik.
- Monitor status sesi di halaman admin; restart container jika `FAILED`.
- Risiko pemblokiran: gunakan hanya untuk pesan transaksional, batasi laju.

## Monitoring and logs

- Uptime monitor eksternal (healthchecks.io/UpTimeRobot) memanggil `https://arenaku.example/api/health` tiap 5 menit.
- Log: `/var/log/arenaku/app.log`, rotasi harian, simpan 14 hari:

```text
/var/log/arenaku/app.log {
    daily
    rotate 14
    compress
    missingok
    notifempty
    copytruncate
}
```

- Disk alert > 80%; DB alert > 500MB.
- Cek harian manual: dashboard **Perlu tindakan**, job WA `failed`, payment `needsReview`.
- Tidak ada APM berbayar; jika nanti perlu, tambahkan Sentry untuk error frontend/backend (out of scope MVP).

## Security hardening

- Firewall: hanya 22 (dibatasi IP admin bila bisa), 80, 443.
- SSH key only, password login off.
- `unattended-upgrades` aktif untuk patch keamanan.
- User `arenaku` tanpa sudo; deploy lewat user deploy terpisah.
- `fail2ban` untuk SSH.
- Database file permission `640` milik `arenaku:arenaku`.
- Jangan menjalankan aplikasi sebagai root.
- Simpan secret di env file, bukan argumen `docker run` yang terlihat di `ps`.

## Go-live checklist

- [ ] Domain mengarah ke VPS, HTTPS aktif, redirect HTTP → HTTPS.
- [ ] Migrasi production dijalankan dan seed venue/admin selesai.
- [ ] Password admin default sudah diganti; `SEED_ADMIN_PASSWORD` dikosongkan.
- [ ] Midtrans production key terpasang; webhook URL terdaftar dan test notification sukses.
- [ ] WAHA `WORKING`; pesan test diterima; QR tidak tampil di publik.
- [ ] Harga, jam operasional, dan 4 court sudah sesuai data venue.
- [ ] Backup harian berjalan; restore diuji minimal sekali.
- [ ] Health check eksternal aktif.
- [ ] Log tidak memuat secret/PII (periksa 20 baris pertama).
- [ ] UAT manual `13-TESTING.md` selesai.
- [ ] Nomor WA venue dan tautan kebijakan tampil di landing.
- [ ] Admin dan staff sudah diberi akun masing-masing.
- [ ] Rencana rollback jelas: tag sebelumnya + backup terbaru.

## Capacity and scaling notes

- 1 proses Node menangani ± 50 request/detik untuk endpoint baca; booking menulis diserialisasi SQLite.
- Jika venue menambah cabang: pindah ke PostgreSQL dan multi-tenant, bukan menambah instance SQLite.
- Jangan menjalankan dua instance aplikasi terhadap satu file SQLite di mesin berbeda (network filesystem tidak aman).
- Jika traffic publik naik tajam (mis. viral), pasang cache HTTP pendek (10 detik) untuk `/api/public/availability`; jangan cache ketersediaan lebih lama dari 10 detik.

## Cost estimate (perkiraan, verifikasi)

| Item | Perkiraan/bulan |
|---|---|
| VPS 2 vCPU/2GB | Rp70.000–150.000 |
| Domain | Rp150.000/tahun |
| Midtrans | biaya per transaksi sesuai kontrak |
| WAHA | gratis (self-hosted) |
| Backup storage | < Rp20.000 |

Angka adalah kisaran pasar, bukan penawaran; verifikasi saat membeli.
