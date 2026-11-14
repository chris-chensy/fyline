# Fyline

Monthly financial tracker for Harbour & Co. A ledger tree on the left drives a live Univer workbook: populate a month, fill a financial year, filter by cost centre, insert a section, and highlight variances. Actuals and budgets come from a SQL warehouse. The prototype seeds local SQLite by default, with an optional Databricks SQL connection; every query is in a named, parameterised catalog.

The workbook uses the Australian financial year, July to June. The seeded warehouse covers FY2025 and FY2026 in full, and FY2027 through November 2026.

## Run locally

```bash
npm install
npm run dev
```

Open [http://127.0.0.1:43123](http://127.0.0.1:43123).

```bash
npm test
npm run lint
npm run typecheck
npm run build
```

## Self-host

```bash
docker compose up --build
```

The app listens on `127.0.0.1:43123`. SQLite data is stored in the `warehouse-data` volume at `/app/data/warehouse.sqlite` inside the container. No credentials are required.

To use Databricks instead, copy `.env.example` to `.env`, set `WAREHOUSE_DRIVER=databricks`, and provide the Databricks server hostname, HTTP path, token, catalog, and schema. Then run `docker compose up --build`. Keep `.env` private; it is ignored by Git.

## Architecture

```
ledger tree (config + enabled-when rules)
        │  action id + params
        ▼
action registry ── one undo group ──► Univer sheet
        │
        ▼
POST /api/warehouse { query, params }
        │
        ▼
named query catalog (SQL + bound values)
        │
        ▼
Warehouse driver (SQLite or Databricks)
```

- `lib/tree/config.ts` is the tree. Nodes carry a label, icon, children, an `enabledWhen` rule, an action id, and an optional parameter prompt.
- `lib/actions/handlers.ts` is the registry. Each handler receives the sheet writer, the current selection, the params, and the warehouse. The sheet host wraps the call in Univer's `beginUndoRedoGroup(..., "append")`, so the whole action is one undo step.
- `lib/warehouse/queries.ts` is the only place SQL lives. The browser sends a query name and JSON values. The server validates them and binds `?` placeholders. It never concatenates client input into SQL.
- `lib/warehouse/factory.ts` reads `WAREHOUSE_DRIVER`. `sqlite` is the default. Databricks uses `@databricks/sql`; its catalog and schema are set on each session. Postgres and Snowflake remain swap-in points.
- The sheet stores its own line model as JSON in a hidden cell, so undo restores both numbers and tree state (financial year, cost centre, inserted sections, variance threshold). Month ticks are scanned from account values, so they follow undo as well.
- Save writes the Univer snapshot to `localStorage`. Export builds an `.xlsx` with ExcelJS, including formulas.

## Add a tree action

1. Write a handler in `lib/actions/handlers.ts` with the `ActionHandler` signature. Read the warehouse through `ctx.warehouse.run("monthlyAmounts", { fy, costCentre, calendarMonth })`. Write cells through `ctx.sheet`. Persist tree state with `writeMeta`.
2. Register it on `ACTION_HANDLERS`.
3. Add a node to `TREE_CONFIG` in `lib/tree/config.ts`:

```ts
{
  id: "my-action",
  label: "Do the thing…",
  icon: "sigma",
  actionId: "myAction",
  enabledWhen: { op: "singleMonthColumn" },
  prompt: {
    title: "Do the thing",
    description: "Shown in the dialog.",
    fields: [{ type: "percent", name: "thresholdPct", label: "Threshold (%)", min: 0, max: 100, defaultValue: 10 }],
  },
}
```

`enabledWhen` can be `always`, `singleMonthColumn`, `intersectsAccount`, `intersectsActualOrBudget`, `costCentreSet`, or `{ op: "all", rules: [...] }`. A `prompt` opens the parameter dialog before the action runs. Context menus are generated from the same node, and month nodes add Populate and Clear.

Cover the handler with a `MemorySheet` and a fake `Warehouse` in `tests/actions.test.ts`. The registry test checks that `runRegisteredAction` invokes the undo batch once.

## Plug in a real warehouse

Set `WAREHOUSE_DRIVER` and the variables in `.env.example`. Databricks is implemented; Postgres and Snowflake still need an `execute(sql, values)` implementation inside `createExternalWarehouse`. Return rows shaped like the catalog:

| Query | Parameters | Rows |
| --- | --- | --- |
| `monthlyAmounts` | `fy`, optional `costCentre`, optional `calendarMonth` | `accountCode`, `calendarYear`, `calendarMonth`, `amount` |
| `annualBudgets` | `fy`, optional `costCentre` | `accountCode`, `amount` |
| `costCentres` | none | `code`, `name` |
| `financialYears` | none | `fy` |
| `accounts` | none | `code`, `name`, `section`, `sign` |

Use `resolveQuery(name, params)` and pass `sql` plus `values` to the driver. Databricks receives ordinal parameters and opens each session in the configured catalog and schema. For Postgres, map placeholders to `$1…`. Do not interpolate values. Keep `DATABRICKS_TOKEN` in the environment and out of logs. The sheet and the tree do not change when the driver changes.
