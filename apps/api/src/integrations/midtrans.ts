import { createHash, timingSafeEqual } from "node:crypto";
import { env, midtransMock } from "../env.js";
import { logger } from "../lib/logger.js";

export interface SnapCustomer {
  name: string;
  phone: string;
  email?: string | null;
}

export interface CreateSnapInput {
  orderId: string;
  amount: number;
  itemName: string;
  customer: SnapCustomer;
  finishUrl: string;
  expiresMinutes: number;
}

export interface SnapResult {
  token: string;
  redirectUrl: string;
  raw: unknown;
}

export interface MidtransStatus {
  transaction_status: string;
  fraud_status?: string;
  status_code?: string;
  transaction_id?: string;
  payment_type?: string;
  gross_amount?: string;
  settlement_time?: string;
  transaction_time?: string;
  order_id: string;
}

function baseUrl(): string {
  return env.MIDTRANS_IS_PRODUCTION
    ? "https://app.midtrans.com"
    : "https://app.sandbox.midtrans.com";
}

function authHeader(): string {
  return `Basic ${Buffer.from(`${env.MIDTRANS_SERVER_KEY}:`).toString("base64")}`;
}

export function isMidtransMock(): boolean {
  return midtransMock;
}

export async function createSnapTransaction(input: CreateSnapInput): Promise<SnapResult> {
  if (midtransMock) {
    const token = `mock_${input.orderId}`;
    logger.info({ orderId: input.orderId, amount: input.amount }, "midtrans (mock) transaction");
    return {
      token,
      redirectUrl: `${input.finishUrl}?demo_payment=1`,
      raw: { mock: true, token, order_id: input.orderId },
    };
  }

  const response = await fetch(`${baseUrl()}/snap/v1/transactions`, {
    method: "POST",
    headers: {
      Authorization: authHeader(),
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      transaction_details: {
        order_id: input.orderId,
        gross_amount: input.amount,
      },
      item_details: [
        {
          id: `DP-${input.orderId}`.slice(0, 50),
          price: input.amount,
          quantity: 1,
          name: input.itemName.slice(0, 50),
        },
      ],
      customer_details: {
        first_name: input.customer.name.split(/\s+/)[0]?.slice(0, 50) ?? "Pelanggan",
        phone: input.customer.phone,
        ...(input.customer.email ? { email: input.customer.email } : {}),
      },
      callbacks: { finish: input.finishUrl },
      expiry: { unit: "minutes", duration: Math.max(1, input.expiresMinutes) },
    }),
    signal: AbortSignal.timeout(10_000),
  });

  if (!response.ok) {
    const body = await response.text().catch(() => "");
    logger.error({ status: response.status, body: body.slice(0, 500) }, "midtrans snap failed");
    throw new Error(`MIDTRANS_${response.status}`);
  }

  const data = (await response.json()) as { token?: string; redirect_url?: string };
  if (!data.token || !data.redirect_url) throw new Error("MIDTRANS_INVALID_RESPONSE");
  return { token: data.token, redirectUrl: data.redirect_url, raw: data };
}

export async function getTransactionStatus(orderId: string): Promise<MidtransStatus | null> {
  if (midtransMock) return null;
  const response = await fetch(`${baseUrl()}/v2/${encodeURIComponent(orderId)}/status`, {
    headers: { Authorization: authHeader(), Accept: "application/json" },
    signal: AbortSignal.timeout(10_000),
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`MIDTRANS_STATUS_${response.status}`);
  return (await response.json()) as MidtransStatus;
}

export function verifyMidtransSignature(input: {
  orderId: string;
  statusCode: string;
  grossAmount: string;
  signatureKey: string;
}): boolean {
  if (!env.MIDTRANS_SERVER_KEY) return false;
  const expected = createHash("sha512")
    .update(`${input.orderId}${input.statusCode}${input.grossAmount}${env.MIDTRANS_SERVER_KEY}`)
    .digest("hex");
  const actual = input.signatureKey.toLowerCase();
  if (expected.length !== actual.length) return false;
  try {
    return timingSafeEqual(Buffer.from(expected), Buffer.from(actual));
  } catch {
    return false;
  }
}

export function parseAmount(value: string | number): number {
  return Math.round(Number(value));
}
