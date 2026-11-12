import { z } from "zod";
import { QUERY_NAMES, WarehouseError, type QueryName, type QueryParam } from "@/lib/warehouse/types";

const fy = z.number().int().min(2000).max(2100);
const costCentre = z.string().min(1).max(64).nullable().optional();
const calendarMonth = z.number().int().min(1).max(12).nullable().optional();

const empty = z.object({}).strict();

interface QuerySpec<T> {
  sql: string;
  schema: z.ZodType<T>;
  bind: (params: T) => QueryParam[];
}

const monthlyAmounts = {
  sql: `SELECT account_code AS accountCode,
               calendar_year AS calendarYear,
               calendar_month AS calendarMonth,
               ROUND(SUM(amount), 2) AS amount
        FROM monthly_actuals
        WHERE ((calendar_month >= 7 AND calendar_year = ?)
            OR (calendar_month <= 6 AND calendar_year = ?))
          AND (? IS NULL OR cost_centre = ?)
          AND (? IS NULL OR calendar_month = ?)
        GROUP BY account_code, calendar_year, calendar_month
        ORDER BY account_code, calendar_year, calendar_month`,
  schema: z
    .object({
      fy,
      costCentre,
      calendarMonth,
    })
    .strict(),
  bind: (params) => [
    params.fy - 1,
    params.fy,
    params.costCentre ?? null,
    params.costCentre ?? null,
    params.calendarMonth ?? null,
    params.calendarMonth ?? null,
  ],
} satisfies QuerySpec<{ fy: number; costCentre?: string | null; calendarMonth?: number | null }>;

const annualBudgets = {
  sql: `SELECT account_code AS accountCode,
               ROUND(SUM(amount), 2) AS amount
        FROM annual_budgets
        WHERE fy = ?
          AND (? IS NULL OR cost_centre = ?)
        GROUP BY account_code
        ORDER BY account_code`,
  schema: z.object({ fy, costCentre }).strict(),
  bind: (params) => [params.fy, params.costCentre ?? null, params.costCentre ?? null],
} satisfies QuerySpec<{ fy: number; costCentre?: string | null }>;

const costCentres = {
  sql: `SELECT code, name FROM cost_centres ORDER BY sort_order`,
  schema: empty,
  bind: () => [],
} satisfies QuerySpec<Record<string, never>>;

const financialYears = {
  sql: `SELECT DISTINCT CASE
               WHEN calendar_month >= 7 THEN calendar_year + 1
               ELSE calendar_year
             END AS fy
        FROM monthly_actuals
        ORDER BY fy`,
  schema: empty,
  bind: () => [],
} satisfies QuerySpec<Record<string, never>>;

const accounts = {
  sql: `SELECT code, name, section, sign FROM accounts ORDER BY sort_order`,
  schema: empty,
  bind: () => [],
} satisfies QuerySpec<Record<string, never>>;

const QUERIES = {
  monthlyAmounts,
  annualBudgets,
  costCentres,
  financialYears,
  accounts,
} as const;

export interface BoundQuery {
  sql: string;
  values: QueryParam[];
}

export function resolveQuery(name: string, params: unknown): BoundQuery {
  if (!QUERY_NAMES.includes(name as QueryName)) {
    throw new WarehouseError(`Unknown warehouse query "${name}". Queries are named and parameterised; SQL is not accepted from the client.`);
  }
  const spec = QUERIES[name as QueryName] as QuerySpec<unknown>;
  const parsed = spec.schema.safeParse(params ?? {});
  if (!parsed.success) {
    const detail = parsed.error.issues.map((issue) => issue.message).join(" ");
    throw new WarehouseError(`Invalid parameters for ${name}. ${detail}`.trim());
  }
  return { sql: spec.sql, values: spec.bind(parsed.data) };
}
