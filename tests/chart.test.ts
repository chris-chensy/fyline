import { describe, expect, it } from "vitest";
import { ACCOUNTS, COST_CENTRES } from "@/lib/ledger/chart";

describe("chart of accounts", () => {
  it("splits every account across cost centres that sum to one", () => {
    for (const account of ACCOUNTS) {
      const total = Object.values(account.weights).reduce((sum, weight) => sum + weight, 0);
      expect(total).toBeCloseTo(1, 6);
      for (const code of Object.keys(account.weights)) {
        expect(COST_CENTRES.some((centre) => centre.code === code)).toBe(true);
      }
    }
  });
});
