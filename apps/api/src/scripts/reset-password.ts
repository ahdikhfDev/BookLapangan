import { createInterface } from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { parseArgs } from "node:util";
import { prisma } from "../lib/db.js";
import { audit } from "../services/audit.js";
import { hashPassword } from "../services/auth.js";

async function hiddenQuestion(prompt: string): Promise<string> {
  if (!input.isTTY) {
    const rl = createInterface({ input, output });
    const answer = await rl.question(prompt);
    rl.close();
    return answer;
  }

  output.write(prompt);
  return new Promise<string>((resolve, reject) => {
    let value = "";
    const onData = (chunk: Buffer) => {
      const text = chunk.toString("utf8");
      for (const char of text) {
        if (char === "\u0003") {
          input.setRawMode(false);
          input.pause();
          input.off("data", onData);
          output.write("\n");
          reject(new Error("Dibatalkan."));
          return;
        }
        if (char === "\r" || char === "\n") {
          input.setRawMode(false);
          input.pause();
          input.off("data", onData);
          output.write("\n");
          resolve(value);
          return;
        }
        if (char === "\u007f" || char === "\b") {
          value = value.slice(0, -1);
          continue;
        }
        value += char;
      }
    };
    input.setRawMode(true);
    input.resume();
    input.on("data", onData);
  });
}

async function main() {
  const { values } = parseArgs({
    options: {
      email: { type: "string" },
    },
  });
  const email = values.email?.trim().toLowerCase();
  if (!email) {
    console.error("Usage: npm run user:reset-password -- --email admin@example.com");
    process.exit(1);
  }
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) {
    console.error(`User dengan email ${email} tidak ditemukan.`);
    process.exit(1);
  }

  const password = await hiddenQuestion("Password baru (minimal 12 karakter): ");
  const confirmation = await hiddenQuestion("Ulangi password baru: ");
  if (password !== confirmation) {
    console.error("Password tidak sama.");
    process.exit(1);
  }
  if (password.length < 12) {
    console.error("Password minimal 12 karakter.");
    process.exit(1);
  }

  await prisma.user.update({
    where: { id: user.id },
    data: { passwordHash: await hashPassword(password) },
  });
  await prisma.session.deleteMany({ where: { userId: user.id } });
  await audit({
    action: "user.password_reset",
    entityType: "user",
    entityId: user.id,
    after: { email: user.email, sessionsRevoked: true },
  });
  console.log(`Password untuk ${email} sudah direset. Semua sesi lama dicabut.`);
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
