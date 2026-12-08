/**
 * Normalize an Indonesian phone number to `628xxxxxxxxxx`.
 * Accepts `0812...`, `812...`, `+62812...`, `62812...`, and separators.
 * Returns null when the input cannot be a valid Indonesian mobile number.
 */
export function normalizePhone(input: string | null | undefined): string | null {
  if (!input) return null;
  let digits = input.replace(/[^\d]/g, "");
  if (!digits) return null;

  if (digits.startsWith("0062")) digits = digits.slice(2);
  if (digits.startsWith("0")) digits = `62${digits.slice(1)}`;
  else if (digits.startsWith("8")) digits = `62${digits}`;

  if (!digits.startsWith("62")) return null;
  if (digits.length < 9 || digits.length > 15) return null;
  // Indonesian mobile numbers start with 62 8.
  if (!/^628\d{6,12}$/.test(digits)) return null;
  return digits;
}

export function isValidPhone(input: string | null | undefined): boolean {
  return normalizePhone(input) !== null;
}

/** Last four digits of the normalized phone. */
export function phoneLast4(input: string | null | undefined): string | null {
  const normalized = normalizePhone(input);
  if (!normalized) return null;
  return normalized.slice(-4);
}

/** Display in local form: 6281234567890 -> 0812****7890 */
export function maskPhone(input: string | null | undefined): string {
  const normalized = normalizePhone(input);
  if (!normalized) return "—";
  const local = `0${normalized.slice(2)}`;
  return `${local.slice(0, 4)}****${local.slice(-4)}`;
}

/** WhatsApp chat id for WAHA. */
export function toWahaChatId(input: string | null | undefined): string | null {
  const normalized = normalizePhone(input);
  return normalized ? `${normalized}@c.us` : null;
}
