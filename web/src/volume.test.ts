import { describe, expect, it } from "vitest";
import { clampDb, formatDb, MIN_DB, stepDb } from "./volume";

describe("dB scale", () => {
  it("shows dB, and -∞ for silence", () => {
    expect(formatDb(0)).toBe("0 dB");
    expect(formatDb(-12)).toBe("\u221212 dB");
    expect(formatDb(MIN_DB)).toBe("-\u221e dB");
    expect(formatDb(-5.4)).toBe("\u22125 dB");
  });

  it("never shows a percent sign", () => {
    for (const db of [0, -1, -12, -60]) {
      expect(formatDb(db)).toMatch(/dB$/);
      expect(formatDb(db)).not.toContain("%");
    }
  });

  it("steps by exactly 1 dB", () => {
    expect(stepDb(0, -1)).toBe(-1);
    expect(stepDb(-12, 1)).toBe(-11);
    expect(stepDb(MIN_DB, -1)).toBe(MIN_DB);
    expect(stepDb(0, 1)).toBe(0);
  });

  it("keeps levels inside the range", () => {
    expect(clampDb(4)).toBe(0);
    expect(clampDb(-80)).toBe(MIN_DB);
    expect(clampDb(-13.4)).toBe(-13);
  });
});
