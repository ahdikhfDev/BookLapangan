# 01 — Tech Stack

## Required stack

| Layer | Choice | Responsibility |
|---|---|---|
| Frontend framework | React 19 + Vite 6 + TypeScript | SPA publik dan admin |
| Routing | React Router 7 (data router) | Route publik, admin, error boundary |
| Server state | TanStack Query 5 | Cache, retry, invalidasi setelah mutasi |
| Styling | Tailwind CSS 4 + shadcn/ui (Radix primitives) | Token, komponen aksesibel |
| Forms | React Hook Form + Zod resolver | Validasi klien yang sama dengan server |
| Icons | lucide-react | Ikon konsisten, ukuran 20/24 |
| Backend | Node.js 22 LTS + Express 5 + TypeScript | REST API, webhook, worker |
| Validation | Zod 3 | Schema request/response, env |
| ORM | Prisma 6 | Schema, migrasi, query type-safe |
| Database | SQLite 3 (WAL, `busy_timeout`) | Penyimpanan tunggal |
| Auth | `argon2` + cookie session (HttpOnly, SameSite=Lax) | Login admin/staff |
| Scheduler | `node-cron` (tiap menit) | Expire hold, kirim reminder, retry job |
| Logging | Pino + `pino-http` | Log JSON terstruktur, redaksi PII |
| ID | `cuid2` untuk ID internal, kode booking 8 karakter | Tidak ada ID berurutan di URL publik |
| Test | Vitest + Supertest + Playwright | Unit, integrasi, E2E |
| Lint/format | ESLint 9 (flat config) + Prettier | Gate kualitas |
| Deploy | Ubuntu 24.04, systemd, Caddy 2 | Satu VPS |
| Payment | Midtrans Snap (sandbox/production) | DP online |
| WhatsApp | WAHA self-hosted via REST | Konfirmasi & reminder |

## Reference architectures

Riset dilakukan via DeepWiki pada 8 Desember 2026. Jawaban DeepWiki adalah sumber sekunder buatan AI dan bisa usang; yang diambil hanya pola, bukan kode. Detail yang meragukan ditandai "verify during implementation".

| Repo | DeepWiki | What we took | Adopt / adapt / reject |
|---|---|---|---|
| calcom/cal.com | https://deepwiki.com/calcom/cal.com | Slot dihitung dari aturan availability, lalu disaring booking yang sudah ada; hold sementara (`selected slot`) dengan UID pemesan mencegah dua orang mengambil slot yang sama; booking limit per periode | **Adapt.** Ambil ide slot generation + hold, buang Redis, tim, host, round-robin, dan kalender eksternal. Hold disimpan di tabel booking, bukan cache |
| devlikeapro/waha | https://deepwiki.com/devlikeapro/waha | `POST /api/sendText` dengan `chatId`, `text`, `session`; session punya state `STARTING/SCAN_QR_CODE/WORKING/FAILED`; webhook `message.ack` untuk status terkirim/dibaca | **Adopt** bentuk API dan state session; **adapt** pengiriman lewat job table + retry, bukan panggilan langsung dari request handler |
| vercel/nextjs-subscription-payments | https://deepwiki.com/vercel/nextjs-subscription-payments | Webhook memverifikasi signature, lalu menulis state berdasarkan data terbaru dari provider; upsert by provider ID membuat pengiriman ulang aman | **Adapt** ke Midtrans: verifikasi signature SHA512, ambil status transaksi, upsert `Payment` + `PaymentEvent` unik. **Reject** Stripe/Supabase |
| medusajs/medusa | https://deepwiki.com/medusajs/medusa | Refund dicatat sebagai record terpisah dari payment; total refund tidak boleh melebihi dana tertangkap; refund konkuren diserialisasi dengan lock baris | **Adopt** model `Refund` terpisah + pengecekan total; **reject** workflow engine dan konsep capture multi-session |

Hal yang **tidak** diambil: monorepo Turborepo, tRPC, event bus, seat booking, recurring booking, dan abstraksi provider berlapis-lapis. Untuk satu venue, semua itu menambah biaya tanpa manfaat.

### Architecture decision

```mermaid
flowchart LR
    subgraph Client
        P[Public SPA<br/>React + Vite]
        A[Admin SPA<br/>route /admin]
    end

    subgraph Server["Node.js + Express (single process)"]
        API[REST API]
        WH[Webhook handler<br/>/api/webhooks/midtrans]
        WK[Worker<br/>node-cron 60s]
        SVC[Domain services<br/>booking, pricing, payment, notify]
    end

    DB[(SQLite<br/>Prisma)]
    MT[Midtrans Snap]
    WA[WAHA server]

    P -->|JSON /api/public| API
    A -->|JSON /api/admin| API
    API --> SVC
    WH --> SVC
    WK --> SVC
    SVC --> DB
    SVC -->|create transaction| MT
    MT -->|webhook status| WH
    WK -->|sendText| WA
    WA -->|ack webhook| API
```

**Why this shape fits the MVP:**

- Satu proses berarti tidak ada koordinasi antar-service; SQLite transaksi cukup untuk mencegah double booking.
- Worker berbagi kode domain dengan API, jadi aturan harga dan status tidak diduplikasi.
- Midtrans dan WAHA adalah satu-satunya dependensi eksternal; keduanya diakses lewat adapter sehingga bisa diganti.
- Semua job persisten di database, jadi restart server tidak menghilangkan pengingat.
- Tidak ada cache; query slot diindeks dan volumenya kecil (maksimal 4 lapangan × 15 slot × 30 hari).

## Keep dependencies lean

- Tambah paket hanya jika tidak bisa diselesaikan < 50 baris kode sendiri.
- Tidak ada state manager global (Redux/Zustand) di MVP; TanStack Query + `useState` cukup.
- Tidak ada UI kit kedua di samping shadcn/ui.
- Tidak ada ORM kedua, tidak ada query builder mentah selain `prisma.$queryRaw` untuk laporan agregat.
- Setiap paket baru harus lolos: dipelihara, TypeScript types tersedia, lisensi permisif, tidak menambah service runtime.

## Project layout

```text
arenaku/
├─ apps/
│  ├─ web/                        # React + Vite
│  │  ├─ src/
│  │  │  ├─ pages/public/         # landing, court, booking, status
│  │  │  ├─ pages/admin/          # dashboard, schedule, bookings, settings
│  │  │  ├─ components/           # ui/, booking/, admin/
│  │  │  ├─ lib/                  # api client, formatters, query keys
│  │  │  ├─ styles/tokens.css
│  │  │  └─ main.tsx
│  │  └─ vite.config.ts
│  └─ api/                        # Express + Prisma
│     ├─ src/
│     │  ├─ routes/public/
│     │  ├─ routes/admin/
│     │  ├─ routes/webhooks/
│     │  ├─ services/             # booking, pricing, availability, payment, notify
│     │  ├─ jobs/                 # worker, expire-holds, reminders, retry
│     │  ├─ integrations/         # midtrans/, waha/
│     │  ├─ middleware/           # auth, error, rate-limit, request-id
│     │  ├─ lib/                  # env, logger, time, money, phone
│     │  └─ server.ts
│     ├─ prisma/schema.prisma
│     └─ prisma/seed.ts
├─ packages/
│  └─ shared/                     # tipe DTO + schema Zod + enum
├─ e2e/                           # Playwright
├─ scripts/                       # backup, seed-demo
├─ Caddyfile
└─ package.json                   # npm workspaces
```

## Development commands (target)

```bash
npm install                 # install semua workspace
npm run dev                 # web :5173 + api :3000 (concurrently)
npm run build               # build web + api
npm run start               # jalankan api hasil build + serve web statis
npm run lint                # eslint
npm run typecheck           # tsc --noEmit di semua workspace
npm test                    # vitest unit + integration
npm run test:e2e            # playwright
npm run db:migrate          # prisma migrate dev
npm run db:seed             # seed venue, courts, admin, harga
npm run db:studio           # prisma studio (lokal saja)
npm run backup              # sqlite .backup ke folder backup
```

## Versions and external limits

- Versi paket di tabel adalah target; kunci versi aktual saat implementasi dan commit lockfile.
- Batas Midtrans (minimum transaksi, biaya, masa berlaku Snap) dan WAHA (fitur per tier, risiko pemblokiran nomor) **verify during implementation** di dokumentasi resmi masing-masing.
- Node 22 LTS dan SQLite 3.45+ diasumsikan tersedia di VPS.
