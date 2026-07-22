import { describe, expect, test } from "bun:test";
import { comb, passAtK, passHatK } from "../src/metrics";

describe("comb", () => {
  test("hand cases", () => {
    expect(comb(5, 2)).toBe(10);
    expect(comb(5, 0)).toBe(1);
    expect(comb(5, 5)).toBe(1);
    expect(comb(3, 5)).toBe(0);
  });
});

describe("passAtK", () => {
  test("n=5 c=3 k=2 → 1 - C(2,2)/C(5,2) = 0.9", () => {
    expect(passAtK(5, 3, 2)).toBeCloseTo(0.9, 12);
  });
  test("c=0 → 0; c=n → 1", () => {
    expect(passAtK(4, 0, 2)).toBe(0);
    expect(passAtK(4, 4, 2)).toBe(1);
  });
  test("k=n degenerates to 'any success'", () => {
    expect(passAtK(3, 1, 3)).toBe(1);
  });
  test("k > n throws", () => {
    expect(() => passAtK(2, 1, 3)).toThrow();
  });
});

describe("passHatK", () => {
  test("n=5 c=3 k=2 → C(3,2)/C(5,2) = 0.3", () => {
    expect(passHatK(5, 3, 2)).toBeCloseTo(0.3, 12);
  });
  test("c<k → 0; c=n → 1", () => {
    expect(passHatK(5, 1, 2)).toBe(0);
    expect(passHatK(5, 5, 2)).toBe(1);
  });
  test("reliability is never above capability", () => {
    for (let n = 1; n <= 8; n++)
      for (let c = 0; c <= n; c++)
        for (let k = 1; k <= n; k++)
          expect(passHatK(n, c, k)).toBeLessThanOrEqual(passAtK(n, c, k) + 1e-12);
  });
});
