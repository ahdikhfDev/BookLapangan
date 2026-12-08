import { describe, expect, it } from "vitest";
import { isValidPhone, maskPhone, normalizePhone, phoneLast4, toWahaChatId } from "../src/phone.js";

describe("phone normalization", () => {
  it("normalizes Indonesian mobile formats to 628...", () => {
    expect(normalizePhone("081234567890")).toBe("6281234567890");
    expect(normalizePhone("+62 812-3456-7890")).toBe("6281234567890");
    expect(normalizePhone("6281234567890")).toBe("6281234567890");
    expect(normalizePhone("81234567890")).toBe("6281234567890");
    expect(normalizePhone("0062 812 3456 7890")).toBe("6281234567890");
  });

  it("rejects invalid numbers", () => {
    expect(normalizePhone("")).toBeNull();
    expect(normalizePhone("12345")).toBeNull();
    expect(normalizePhone("62123")).toBeNull();
    expect(normalizePhone("abc")).toBeNull();
  });

  it("extracts last four digits and masks for display", () => {
    expect(phoneLast4("081234567890")).toBe("7890");
    expect(maskPhone("081234567890")).toBe("0812****7890");
    expect(isValidPhone("081234567890")).toBe(true);
    expect(toWahaChatId("081234567890")).toBe("6281234567890@c.us");
  });
});
