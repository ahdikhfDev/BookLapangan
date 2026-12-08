# Deployment — satu VPS, satu venue

Panduan ini mengikuti `docs/planning/14-DEPLOYMENT.md`. Tidak ada Docker Compose untuk aplikasi, load balancer, atau Redis. Satu proses Node (API + worker), satu file SQLite, Caddy di depan.

## 1. Prasyarat VPS

- Ubuntu 24.04 LTS, 2 vCPU / 2 GB RAM / 40 GB disk.
- Node.js 22 LTS, npm 10+.
- Caddy 2.
- Docker hanya untuk WAHA (atau binary WAHA).
- Domain dengan A record ke IP VPS.
- Akun Midtrans dan nomor WhatsApp khusus venue.

## 2. Build

Di mesin build/CI:

```bash
npm ci
npm run lint
npm run typecheck
npm test
npm run build
```

Hasil yang dibutuhkan di server:

```text
apps/api/dist/            # Express + worker (tsup)
apps/api/node_modules/    # atau root node_modules hasil npm ci --omit=dev
apps/api/prisma/          # schema + migrasi
apps/web/dist/            # static Vite
package.json
```

## 3. Instalasi di server

```bash
sudo useradd --system --home /opt/arenaku --shell /usr/sbin/nologin arenaku
sudo mkdir -p /opt/arenaku /var/lib/arenaku /var/backups/arenaku /var/log/arenaku /etc/arenaku
sudo chown -R arenaku:arenaku /opt/arenaku /var/lib/arenaku /var/backups/arenaku /var/log/arenaku

# salin build ke /opt/arenaku
sudo -u arenaku rsync -a --delete ./ /opt/arenaku/

# env production
sudo cp deploy/arenaku.env.example /etc/arenaku/arenaku.env
sudo chmod 600 /etc/arenaku/arenaku.env
sudo chown arenaku:arenaku /etc/arenaku/arenaku.env
# isi SESSION_SECRET, MIDTRANS_*, WAHA_*, domain, dsb.

cd /opt/arenaku
sudo -u arenaku npm ci --omit=dev
sudo -u arenaku bash -c 'set -a; . /etc/arenaku/arenaku.env; set +a; npx prisma migrate deploy'
sudo -u arenaku bash -c 'set -a; . /etc/arenaku/arenaku.env; set +a; npm run db:seed'
sudo systemctl daemon-reload
sudo systemctl enable --now arenaku
```

Backup DB sebelum migrasi production berikutnya:

```bash
sqlite3 /var/lib/arenaku/arenaku.db ".backup '/var/backups/arenaku/pre-migrate.db'"
# atau: npm run backup
```

## 4. Caddy

```bash
sudo cp deploy/Caddyfile /etc/caddy/Caddyfile
sudo nano /etc/caddy/Caddyfile   # ganti arenaku.example
sudo systemctl reload caddy
```

Webhook Midtrans: `https://<domain>/api/webhooks/midtrans`. Daftarkan URL ini di dashboard Midtrans dan kirim test notification.

## 5. systemd

```bash
sudo cp deploy/arenaku.service /etc/systemd/system/arenaku.service
sudo systemctl daemon-reload
sudo systemctl enable --now arenaku
sudo systemctl status arenaku
```

Catatan: `ProtectSystem=strict` membutuhkan `ReadWritePaths` untuk DB, backup, dan log. Jika Prisma membutuhkan path lain, tambahkan eksplisit; jangan matikan proteksi.

## 6. Log & backup

```bash
sudo cp deploy/logrotate.conf /etc/logrotate.d/arenaku
```

Backup harian (cron `arenaku`):

```cron
0 2 * * * cd /opt/arenaku && /usr/bin/npm run backup >> /var/log/arenaku/backup.log 2>&1
```

`npm run backup` memakai `VACUUM INTO` (konsisten saat server hidup) lalu gzip ke `BACKUP_DIR`. Isi `BACKUP_ENCRYPTION_KEY` (minimal 32 karakter) agar hasilnya dienkripsi AES-256-GCM. Retensi 30 hari; salin mingguan terenkripsi ke object storage bila tersedia. Uji restore minimal sebulan sekali:

```bash
sudo systemctl stop arenaku
cd /opt/arenaku
sudo -u arenaku npm run backup:restore -- /var/backups/arenaku/arenaku-....db.gz.enc /tmp/restored.db
# validasi isi, lalu salin ke DATABASE_URL setelah backup file aktif
sudo systemctl start arenaku
```

## 7. WAHA

```bash
docker run -d --name waha \
  -p 127.0.0.1:3001:3000 \
  --env-file /etc/arenaku/waha.env \
  -e WHATSAPP_HOOK_URL="https://<domain>/api/webhooks/waha" \
  -e WHATSAPP_HOOK_EVENTS="message,message.ack" \
  -v /var/lib/waha:/app/.sessions \
  devlikeapro/waha:latest
```

- Jangan expose port 3001 ke publik.
- Scan QR sekali; pastikan volume `/var/lib/waha` persisten.
- Isi `WAHA_API_KEY` dan `WAHA_WEBHOOK_SECRET` di env aplikasi dan WAHA.
- Pantau status sesi di **Pengaturan → WhatsApp**.

## 8. Go-live checklist

- [ ] Domain HTTPS aktif; HTTP redirect ke HTTPS.
- [ ] `SESSION_SECRET` acak, `SEED_ADMIN_PASSWORD` bukan default, lalu dikosongkan.
- [ ] Migrasi production + seed venue selesai.
- [ ] Midtrans production key, webhook URL, dan test notification sukses.
- [ ] WAHA `WORKING`, pesan test diterima, QR tidak terbuka publik.
- [ ] Harga, jam operasional, dan lapangan sesuai data venue.
- [ ] Backup harian + restore drill lulus.
- [ ] Health check eksternal tiap 5 menit.
- [ ] Log tidak memuat secret/PII.
- [ ] Admin/staff punya akun masing-masing.
- [ ] Satu booking nyata: DP masuk, WA terkirim, admin melihat, pelunasan tercatat.

## 9. Rollback

1. Simpan tag rilis sebelumnya dan backup DB terbaru.
2. `sudo systemctl stop arenaku`.
3. Checkout/rsync build versi sebelumnya.
4. `sudo -u arenaku npx prisma migrate deploy` (migrasi additive).
5. `sudo systemctl start arenaku`.
6. Restore DB hanya jika migrasi merusak data.

## Capacity notes

SQLite + satu proses Node cukup untuk puluhan booking/hari dan < 5.000 booking/bulan. Jangan menjalankan dua instance terhadap file SQLite yang sama di mesin berbeda. Jika venue menambah cabang, migrasi ke PostgreSQL + multi-tenant, bukan menambah instance SQLite.
