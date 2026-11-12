import { createExternalWarehouse } from "@/lib/warehouse/drivers";
import { SqliteWarehouse } from "@/lib/warehouse/sqlite";
import { WarehouseError, type Warehouse } from "@/lib/warehouse/types";

export function createWarehouse(env: Record<string, string | undefined> = process.env): Warehouse {
  const driver = (env.WAREHOUSE_DRIVER ?? "sqlite").toLowerCase();
  if (driver === "sqlite") {
    return new SqliteWarehouse(env.SQLITE_PATH || undefined);
  }
  if (driver === "postgres" || driver === "snowflake" || driver === "databricks") {
    return createExternalWarehouse(driver, env);
  }
  throw new WarehouseError(
    `Unknown WAREHOUSE_DRIVER "${driver}". Expected sqlite, postgres, snowflake, or databricks.`,
  );
}
