import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { resolveQuery } from "@/lib/warehouse/queries";
import { seedDatabase } from "@/lib/warehouse/seed";
import type { QueryName, QueryParam, Warehouse } from "@/lib/warehouse/types";

export function defaultSqlitePath(): string {
  return path.join(process.cwd(), "data", "warehouse.sqlite");
}

export class SqliteWarehouse implements Warehouse {
  readonly driver = "sqlite";
  private readonly db: DatabaseSync;

  constructor(file = defaultSqlitePath()) {
    if (file !== ":memory:") {
      fs.mkdirSync(path.dirname(file), { recursive: true });
    }
    this.db = new DatabaseSync(file);
    if (file !== ":memory:") this.db.exec("PRAGMA journal_mode = WAL");
    seedDatabase(this.db);
  }

  async run<T extends object>(name: QueryName, params?: Record<string, QueryParam>): Promise<T[]> {
    const bound = resolveQuery(name, params ?? {});
    const statement = this.db.prepare(bound.sql);
    const rows = statement.all(...bound.values) as Record<string, unknown>[];
    return rows.map((row) => ({ ...row }) as T);
  }

  close(): void {
    this.db.close();
  }
}
