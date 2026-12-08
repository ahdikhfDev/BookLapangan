import { toWahaChatId, maskPhone } from "@arenaku/shared";
import { env, wahaMock } from "../env.js";
import { logger } from "../lib/logger.js";
import { newId } from "../lib/ids.js";

export type WahaSessionState =
  | "WORKING"
  | "SCAN_QR_CODE"
  | "STARTING"
  | "FAILED"
  | "STOPPED"
  | "UNKNOWN";

export interface SendTextResult {
  providerMessageId: string;
}

function authHeaders(): Record<string, string> {
  return env.WAHA_API_KEY ? { "X-Api-Key": env.WAHA_API_KEY } : {};
}

function redactPhoneText(value: string): string {
  return value.replace(/\b(?:62|0)\d{8,13}\b/g, "[phone]");
}

export async function getSessionStatus(session = env.WAHA_SESSION): Promise<WahaSessionState> {
  if (wahaMock) return "WORKING";
  try {
    const response = await fetch(
      `${env.WAHA_BASE_URL.replace(/\/$/, "")}/api/sessions/${encodeURIComponent(session)}`,
      {
        headers: authHeaders(),
        signal: AbortSignal.timeout(10_000),
      },
    );
    if (!response.ok) return "UNKNOWN";
    const data = (await response.json()) as { status?: string };
    const status = String(data.status ?? "UNKNOWN").toUpperCase();
    return [
      "WORKING",
      "SCAN_QR_CODE",
      "STARTING",
      "FAILED",
      "STOPPED",
    ].includes(status)
      ? (status as WahaSessionState)
      : "UNKNOWN";
  } catch (error) {
    logger.warn({ err: error }, "WAHA session status check failed");
    return "UNKNOWN";
  }
}

export async function sendText(input: {
  to: string;
  text: string;
  session?: string;
}): Promise<SendTextResult> {
  const chatId = toWahaChatId(input.to);
  if (!chatId) throw new Error("invalid_phone");

  if (wahaMock) {
    const id = `mock_${newId()}`;
    logger.info(
      {
        to: maskPhone(input.to),
        chars: input.text.length,
        preview: input.text.slice(0, 60),
        providerMessageId: id,
      },
      "whatsapp (mock) message queued",
    );
    return { providerMessageId: id };
  }

  const response = await fetch(`${env.WAHA_BASE_URL.replace(/\/$/, "")}/api/sendText`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify({
      session: input.session ?? env.WAHA_SESSION,
      chatId,
      text: input.text,
    }),
    signal: AbortSignal.timeout(15_000),
  });

  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new Error(`WAHA_${response.status}: ${redactPhoneText(body).slice(0, 300)}`);
  }
  const data = (await response.json().catch(() => ({}))) as { id?: string; key?: { id?: string } };
  return { providerMessageId: data.id ?? data.key?.id ?? `waha_${newId()}` };
}

export function isWhatsAppMock(): boolean {
  return wahaMock;
}
