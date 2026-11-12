import { describe, expect, it } from "vitest";
import { ACCOUNTS } from "@/lib/ledger/chart";
import { createWarehouse } from "@/lib/warehouse/factory";
import { resolveQuery } from "@/lib/warehouse/queries";
import { actualAmount, annualBudget } from "@/lib/warehouse/seed";
import { SqliteWarehouse } from "@/lib/warehouse/sqlite";
import type { AccountRow, BudgetRow, CostCentreRow, FinancialYearRow, MonthlyAmountRow } from "@/lib/warehouse/types";

describe("warehouse queries", () => {
  it("binds parameters and refuses to splice values into SQL", () => {
    const malicious = "HQ' OR '1'='1";
    const bound = resolveQuery("monthlyAmounts", { fy: 2026, costCentre: malicious, calendarMonth: 7 });
    expect(bound.sql).not.toContain(malicious);
    expect(bound.sql).not.toContain("OR '1'");
    expect(bound.values).toContain(malicious);
    expect(() => resolveQuery("DROP TABLE monthly_actuals", {})).toThrow(/Unknown warehouse query/);
  });

  it("seeds a deterministic Australian financial year and filters in SQL", async () => {
    const warehouse = new SqliteWarehouse(":memory:");
    const rent = ACCOUNTS.find((account) => account.code === "6200");
    if (!rent) throw new Error("missing rent account");
    const expected = actualAmount(rent, "HQ", 2024, 7);
    const july = await warehouse.run<MonthlyAmountRow>("monthlyAmounts", {
      fy: 2025,
      costCentre: "HQ",
      calendarMonth: 7,
    });
    expect(july.find((row) => row.accountCode === "6200")).toMatchObject({
      calendarYear: 2024,
      calendarMonth: 7,
      amount: expected,
    });

    const injection = await warehouse.run<MonthlyAmountRow>("monthlyAmounts", {
      fy: 2026,
      costCentre: "HQ' OR '1'='1",
      calendarMonth: null,
    });
    expect(injection).toEqual([]);

    const fy2027 = await warehouse.run<MonthlyAmountRow>("monthlyAmounts", { fy: 2027, costCentre: null, calendarMonth: null });
    const months = [...new Set(fy2027.map((row) => row.calendarMonth))].sort((a, b) => a - b);
    expect(months).toEqual([7, 8, 9, 10, 11]);

    const fy2026 = await warehouse.run<MonthlyAmountRow>("monthlyAmounts", { fy: 2026, costCentre: null, calendarMonth: null });
    expect(new Set(fy2026.map((row) => row.calendarMonth)).size).toBe(12);

    const allBudgets = await warehouse.run<BudgetRow>("annualBudgets", { fy: 2026, costCentre: null });
    const salesBudget = await warehouse.run<BudgetRow>("annualBudgets", { fy: 2026, costCentre: "SAL" });
    const productAll = allBudgets.find((row) => row.accountCode === "4000")?.amount ?? 0;
    const productSales = salesBudget.find((row) => row.accountCode === "4000")?.amount ?? 0;
    expect(productSales).toBeGreaterThan(0);
    expect(productSales).toBeLessThan(productAll);

    const salesAccount = ACCOUNTS.find((account) => account.code === "4000");
    if (!salesAccount) throw new Error("missing sales");
    const expectedSalesBudget = COST_CENTRE_SUM(salesAccount, 2026);
    expect(productAll).toBeCloseTo(expectedSalesBudget, 1);

    const accounts = await warehouse.run<AccountRow>("accounts");
    expect(accounts.map((row) => row.code)).toEqual(ACCOUNTS.map((account) => account.code));
    const centres = await warehouse.run<CostCentreRow>("costCentres");
    expect(centres.map((row) => row.code)).toEqual(["HQ", "SAL", "ENG", "OPS", "MKT"]);
    const years = await warehouse.run<FinancialYearRow>("financialYears");
    expect(years.map((row) => row.fy)).toEqual([2025, 2026, 2027]);
    warehouse.close();
  });
});

function COST_CENTRE_SUM(account: (typeof ACCOUNTS)[number], fy: number): number {
  return ["HQ", "SAL", "ENG", "OPS", "MKT"].reduce((sum, code) => sum + annualBudget(account, code, fy), 0);
}

describe("driver factory", () => {
  it("stays on sqlite by default and does not echo external secrets", async () => {
    const sqlite = createWarehouse({ WAREHOUSE_DRIVER: "sqlite", SQLITE_PATH: ":memory:" });
    expect(sqlite.driver).toBe("sqlite");
    await sqlite.run("costCentres", {});
    if ("close" in sqlite && typeof sqlite.close === "function") sqlite.close();

    expect(() => createWarehouse({ WAREHOUSE_DRIVER: "databricks" })).toThrow(/DATABRICKS_SERVER_HOSTNAME/);
    const databricks = createWarehouse({
      WAREHOUSE_DRIVER: "databricks",
      DATABRICKS_SERVER_HOSTNAME: "example.cloud.databricks.com",
      DATABRICKS_HTTP_PATH: "/sql/1.0/warehouses/demo",
      DATABRICKS_TOKEN: "super-secret-token",
    });
    await expect(databricks.run("costCentres", {})).rejects.toThrow(/swap-in/);
    await expect(databricks.run("accounts", {})).rejects.not.toThrow(/super-secret-token/);
  });
});
