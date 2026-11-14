import { beforeEach, describe, expect, it, vi } from "vitest";
import { createWarehouse } from "@/lib/warehouse/factory";
import { resolveQuery } from "@/lib/warehouse/queries";
import type { MonthlyAmountRow } from "@/lib/warehouse/types";

const databricksMocks = vi.hoisted(() => ({
  connect: vi.fn(),
  openSession: vi.fn(),
  executeStatement: vi.fn(),
  fetchAll: vi.fn(),
  closeOperation: vi.fn(),
  closeSession: vi.fn(),
  closeClient: vi.fn(),
}));

vi.mock("@databricks/sql", () => ({
  DBSQLClient: class {
    connect(...args: unknown[]) {
      return databricksMocks.connect(...args);
    }

    openSession(...args: unknown[]) {
      return databricksMocks.openSession(...args);
    }

    close(...args: unknown[]) {
      return databricksMocks.closeClient(...args);
    }
  },
}));

const config = {
  WAREHOUSE_DRIVER: "databricks",
  DATABRICKS_SERVER_HOSTNAME: "example.cloud.databricks.com",
  DATABRICKS_HTTP_PATH: "/sql/1.0/warehouses/demo",
  DATABRICKS_TOKEN: "test-token",
  DATABRICKS_CATALOG: "finance",
  DATABRICKS_SCHEMA: "reporting",
};

describe("Databricks warehouse", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    databricksMocks.connect.mockResolvedValue(undefined);
    databricksMocks.openSession.mockResolvedValue({
      executeStatement: databricksMocks.executeStatement,
      close: databricksMocks.closeSession,
    });
    databricksMocks.executeStatement.mockResolvedValue({
      fetchAll: databricksMocks.fetchAll,
      close: databricksMocks.closeOperation,
    });
    databricksMocks.fetchAll.mockResolvedValue([]);
    databricksMocks.closeOperation.mockResolvedValue(undefined);
    databricksMocks.closeSession.mockResolvedValue(undefined);
    databricksMocks.closeClient.mockResolvedValue(undefined);
  });

  it("opens the configured catalog/schema and binds query values", async () => {
    const rows = [{ accountCode: "6200", calendarYear: 2025, calendarMonth: 7, amount: 100 }] satisfies MonthlyAmountRow[];
    databricksMocks.fetchAll.mockResolvedValue(rows);

    const warehouse = createWarehouse(config);
    const actual = await warehouse.run<MonthlyAmountRow>("monthlyAmounts", {
      fy: 2026,
      costCentre: "HQ",
      calendarMonth: 7,
    });
    const bound = resolveQuery("monthlyAmounts", {
      fy: 2026,
      costCentre: "HQ",
      calendarMonth: 7,
    });

    expect(databricksMocks.connect).toHaveBeenCalledWith({
      host: config.DATABRICKS_SERVER_HOSTNAME,
      path: config.DATABRICKS_HTTP_PATH,
      token: config.DATABRICKS_TOKEN,
      telemetryEnabled: false,
    });
    expect(databricksMocks.openSession).toHaveBeenCalledWith({
      initialCatalog: config.DATABRICKS_CATALOG,
      initialSchema: config.DATABRICKS_SCHEMA,
    });
    expect(databricksMocks.executeStatement).toHaveBeenCalledWith(bound.sql, {
      ordinalParameters: bound.values,
    });
    expect(actual).toEqual(rows);
    expect(databricksMocks.closeOperation).toHaveBeenCalledOnce();
    expect(databricksMocks.closeSession).toHaveBeenCalledOnce();
    expect(databricksMocks.closeClient).toHaveBeenCalledOnce();
  });

  it("requires a catalog and schema before opening a connection", () => {
    const missingContext = {
      ...config,
      DATABRICKS_CATALOG: undefined,
      DATABRICKS_SCHEMA: undefined,
    };

    expect(() => createWarehouse(missingContext)).toThrow(/DATABRICKS_CATALOG, DATABRICKS_SCHEMA/);
    expect(databricksMocks.connect).not.toHaveBeenCalled();
  });

  it("propagates query failures and closes driver resources", async () => {
    databricksMocks.fetchAll.mockRejectedValue(new Error("Databricks query failed"));

    const warehouse = createWarehouse(config);
    await expect(warehouse.run("costCentres")).rejects.toThrow("Databricks query failed");
    expect(databricksMocks.closeOperation).toHaveBeenCalledOnce();
    expect(databricksMocks.closeSession).toHaveBeenCalledOnce();
    expect(databricksMocks.closeClient).toHaveBeenCalledOnce();
  });
});
