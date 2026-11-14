import { resolveQuery } from "@/lib/warehouse/queries";
import { WarehouseError, type QueryName, type QueryParam, type Warehouse } from "@/lib/warehouse/types";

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
    required: [
      "DATABRICKS_SERVER_HOSTNAME",
      "DATABRICKS_HTTP_PATH",
      "DATABRICKS_TOKEN",
      "DATABRICKS_CATALOG",
      "DATABRICKS_SCHEMA",
    ],
    hint: "Configure @databricks/sql with the server hostname, HTTP path, token, catalog, and schema. Keep credentials in the environment.",
  },
};

export function createExternalWarehouse(driver: DriverSpec["driver"], env: Record<string, string | undefined>): Warehouse {
  if (driver === "databricks") {
    return createDatabricksWarehouse(env);
  }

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

function createDatabricksWarehouse(env: Record<string, string | undefined>): Warehouse {
  const serverHostname = env.DATABRICKS_SERVER_HOSTNAME;
  const httpPath = env.DATABRICKS_HTTP_PATH;
  const token = env.DATABRICKS_TOKEN;
  const catalog = env.DATABRICKS_CATALOG;
  const schema = env.DATABRICKS_SCHEMA;
  const missing = DRIVERS.databricks.required.filter((key) => !env[key]);

  if (missing.length > 0 || !serverHostname || !httpPath || !token || !catalog || !schema) {
    throw new WarehouseError(
      `WAREHOUSE_DRIVER=databricks requires ${missing.join(", ")}. No credentials are bundled with this prototype.`,
      501,
    );
  }

  return {
    driver: "databricks",
    async run<T extends object>(name: QueryName, params?: Record<string, QueryParam>): Promise<T[]> {
      const bound = resolveQuery(name, params ?? {});
      const { DBSQLClient } = await import("@databricks/sql");
      const client = new DBSQLClient();
      let session: Awaited<ReturnType<typeof client.openSession>> | undefined;

      try {
        await client.connect({
          host: serverHostname,
          path: httpPath,
          token,
          telemetryEnabled: false,
        });
        session = await client.openSession({
          initialCatalog: catalog,
          initialSchema: schema,
        });
        const operation = await session.executeStatement(bound.sql, {
          ordinalParameters: bound.values,
        });

        try {
          return (await operation.fetchAll()) as T[];
        } finally {
          await operation.close();
        }
      } finally {
        try {
          await session?.close();
        } finally {
          await client.close();
        }
      }
    },
  };
}
