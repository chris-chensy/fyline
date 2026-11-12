import { WarehouseError, type Warehouse } from "@/lib/warehouse/types";

interface DriverSpec {
  driver: "postgres" | "snowflake" | "databricks";
  required: string[];
  hint: string;
}

const DRIVERS: Record<DriverSpec["driver"], DriverSpec> = {
  postgres: {
    driver: "postgres",
    required: ["POSTGRES_URL"],
    hint: "Implement lib/warehouse/drivers.ts execute() with a Postgres client. Bind resolveQuery() values as $1, $2, … Never concatenate parameter values into SQL.",
  },
  snowflake: {
    driver: "snowflake",
    required: ["SNOWFLAKE_ACCOUNT", "SNOWFLAKE_USER", "SNOWFLAKE_PASSWORD", "SNOWFLAKE_WAREHOUSE", "SNOWFLAKE_DATABASE"],
    hint: "Implement execute() with the Snowflake Node driver and bind resolveQuery() values. Do not commit credentials.",
  },
  databricks: {
    driver: "databricks",
    required: ["DATABRICKS_SERVER_HOSTNAME", "DATABRICKS_HTTP_PATH", "DATABRICKS_TOKEN"],
    hint: "Implement execute() with @databricks/sql. Pass resolveQuery().sql and the bound values to Statement.execute. The token stays in the environment and is never logged.",
  },
};

export function createExternalWarehouse(driver: DriverSpec["driver"], env: Record<string, string | undefined>): Warehouse {
  const spec = DRIVERS[driver];
  const missing = spec.required.filter((key) => !env[key]);
  if (missing.length > 0) {
    throw new WarehouseError(
      `WAREHOUSE_DRIVER=${driver} requires ${missing.join(", ")}. No credentials are bundled with this prototype. ${spec.hint}`,
      501,
    );
  }
  return {
    driver,
    async run<T extends object>(): Promise<T[]> {
      throw new WarehouseError(
        `${driver} is selected and the environment is present, but the driver is still a swap-in point. ${spec.hint}`,
        501,
      );
    },
  };
}
