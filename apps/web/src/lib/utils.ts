import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

export function initials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

export function waLink(phone: string | null | undefined, text?: string): string {
  const digits = (phone ?? "").replace(/\D/g, "");
  const normalized = digits.startsWith("0")
    ? `62${digits.slice(1)}`
    : digits.startsWith("62")
      ? digits
      : `62${digits}`;
  const suffix = text ? `?text=${encodeURIComponent(text)}` : "";
  return `https://wa.me/${normalized}${suffix}`;
}

export function shortCode(code: string): string {
  return code.toUpperCase();
}
