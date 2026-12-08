import { createWriteStream, existsSync, mkdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { createCipheriv, createHash, randomBytes } from "node:crypto";
import { createGzip } from "node:zlib";
import { pipeline } from "node:stream/promises";
import { createReadStream } from "node:fs";
import dotenv from "dotenv";
import { PrismaClient } from "@prisma/client";

dotenv.config({ path: "/etc/arenaku/arenaku.env" });
dotenv.config({ path: "apps/api/.env" });
dotenv.config();

const backupDir = resolve(process.env.BACKUP_DIR ?? "./backup");
if (!existsSync(backupDir)) mkdirSync(backupDir, { recursive: true });

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const file = join(backupDir, `arenaku-${stamp}.db`);
const escaped = file.replace(/\\/g, "/").replace(/'/g, "''");

const prisma = new PrismaClient();
try {
  await prisma.$executeRawUnsafe(`VACUUM INTO '${escaped}'`);
  const gz = `${file}.gz`;
  await pipeline(createReadStream(file), createGzip({ level: 9 }), createWriteStream(gz));
  unlinkSync(file);

  const encryptionKey = process.env.BACKUP_ENCRYPTION_KEY;
  let finalPath = gz;
  if (encryptionKey) {
    finalPath = `${gz}.enc`;
    const key = createHash("sha256").update(encryptionKey).digest();
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", key, iv);
    const plaintext = readFileSync(gz);
    const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
    const authTag = cipher.getAuthTag();
    writeFileSync(finalPath, Buffer.concat([iv, authTag, ciphertext]));
    unlinkSync(gz);
  }

  const size = statSync(finalPath).size;
  console.log(
    `Backup dibuat: ${finalPath} (${(size / 1024 / 1024).toFixed(2)} MB)${
      encryptionKey ? " — terenkripsi AES-256-GCM" : " — belum terenkripsi"
    }`,
  );
  if (!encryptionKey) {
    console.warn(
      "Peringatan: set BACKUP_ENCRYPTION_KEY agar backup terenkripsi sebelum disalin ke storage eksternal.",
    );
  }
} finally {
  await prisma.$disconnect();
}
