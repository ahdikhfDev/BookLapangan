import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { createDecipheriv, createHash } from "node:crypto";
import { gunzipSync } from "node:zlib";
import dotenv from "dotenv";

dotenv.config({ path: "/etc/arenaku/arenaku.env" });
dotenv.config({ path: "apps/api/.env" });
dotenv.config();

const input = process.argv[2];
const output = process.argv[3] ?? input?.replace(/\.gz(\.enc)?$/, "").replace(/\.enc$/, "");
if (!input || !output) {
  console.error("Usage: node scripts/restore-backup.mjs <backup-file> [output.db]");
  process.exit(1);
}
if (!existsSync(input)) {
  console.error(`Backup tidak ditemukan: ${input}`);
  process.exit(1);
}
if (existsSync(output)) {
  console.error(`Target sudah ada: ${output}. Hapus/rename dulu agar tidak menimpa data.`);
  process.exit(1);
}

let archive = readFileSync(resolve(input));
if (input.endsWith(".enc")) {
  const encryptionKey = process.env.BACKUP_ENCRYPTION_KEY;
  if (!encryptionKey) {
    console.error("BACKUP_ENCRYPTION_KEY belum diisi. Tidak bisa mendekripsi backup.");
    process.exit(1);
  }
  if (archive.length < 29) {
    console.error("File backup terenkripsi tidak valid.");
    process.exit(1);
  }
  const key = createHash("sha256").update(encryptionKey).digest();
  const iv = archive.subarray(0, 12);
  const authTag = archive.subarray(12, 28);
  const ciphertext = archive.subarray(28);
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(authTag);
  archive = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

const database = input.endsWith(".gz") || input.endsWith(".enc") ? gunzipSync(archive) : archive;
writeFileSync(output, database);
console.log(`Database dipulihkan ke: ${resolve(output)} (${(database.length / 1024 / 1024).toFixed(2)} MB)`);
console.log("Hentikan aplikasi sebelum menyalin file ini ke DATABASE_URL, lalu jalankan migrasi/health check.");
