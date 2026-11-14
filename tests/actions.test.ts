import { describe, expect, it } from "vitest";
import { evaluateEnabled } from "@/lib/actions/enable";
import { runRegisteredAction } from "@/lib/actions/handlers";
import { COL, columnFormula, FIRST_LINE_ROW, sheetRow } from "@/lib/ledger/grid";
import { createDefaultMeta, type LedgerMeta, type SheetLine } from "@/lib/ledger/model";
import { paintWorkbook, readMeta, scanPopulatedMonths } from "@/lib/sheet/paint";
import { MemorySheet } from "@/lib/sheet/types";
import type { QueryName, QueryParam, Warehouse } from "@/lib/warehouse/types";

const centres = [
  { code: "HQ", name: "Head Office" },
  { code: "ENG", name: "Engineering" },
];

function sheetWithTemplate(meta: LedgerMeta = createDefaultMeta()) {
  const sheet = new MemorySheet();
  paintWorkbook(sheet, meta, centres, new Map([["4000", 1_000_000]]));
  return sheet;
}

class FakeWarehouse implements Warehouse {
  readonly driver = "fake";
  readonly calls: { name: string; params: Record<string, QueryParam> }[] = [];

  constructor(private readonly responder: (name: QueryName, params: Record<string, QueryParam>) => Record<string, unknown>[]) {}

  async run<T extends object>(name: QueryName, params: Record<string, QueryParam> = {}): Promise<T[]> {
    this.calls.push({ name, params });
    return this.responder(name, params) as T[];
  }
}

function sessionCounter() {
  let batches = 0;
  return {
    get batches() {
      return batches;
    },
    async batch<T>(fn: () => Promise<T>) {
      batches += 1;
      return fn();
    },
  };
}

describe("ledger template", () => {
  it("writes gross profit, YTD, and variance formulas from the line model", () => {
    const meta = createDefaultMeta();
    const sheet = sheetWithTemplate(meta);
    const product = meta.lines.findIndex((line) => line.accountCode === "4000");
    const gross = meta.lines.findIndex((line) => line.id === "profit-gp");
    expect(sheet.getFormula(sheetRow(product), COL.ytd)).toBe(`=SUM(B${sheetRow(product) + 1}:M${sheetRow(product) + 1})`);
    expect(sheet.getFormula(sheetRow(product), COL.variance)).toBe(`=N${sheetRow(product) + 1}-O${sheetRow(product) + 1}`);
    expect(sheet.getFormula(sheetRow(product), COL.varPct)).toBe(`=IF(O${sheetRow(product) + 1}=0,"",P${sheetRow(product) + 1}/O${sheetRow(product) + 1})`);
    expect(sheet.getFormula(sheetRow(gross), COL.monthStart)).toBe(columnFormula(meta.lines, meta.lines[gross], COL.monthStart));
    expect(sheet.getFormula(sheetRow(gross), COL.monthStart)).toBe("=B10-B16");
    expect(sheet.getValue(sheetRow(product), COL.budget)).toBe(1_000_000);
    expect(readMeta(sheet)?.fy).toBe(2027);
  });
});

describe("action registry", () => {
  it("populates one month as a single batch and marks it from the values", async () => {
    const meta = createDefaultMeta();
    const sheet = sheetWithTemplate(meta);
    const warehouse = new FakeWarehouse((name) => {
      if (name !== "monthlyAmounts") return [];
      return [{ accountCode: "4000", calendarYear: 2026, calendarMonth: 7, amount: 1234.5 }];
    });
    const session = sessionCounter();
    const result = await runRegisteredAction(
      "populateMonth",
      {
        sheet,
        selection: null,
        params: { monthIndex: 0 },
        warehouse,
        meta,
        costCentres: centres,
      },
      session,
    );
    const product = meta.lines.findIndex((line) => line.accountCode === "4000");
    const services = meta.lines.findIndex((line) => line.accountCode === "4100");
    expect(session.batches).toBe(1);
    expect(result.summary).toMatch(/Jul 26/);
    expect(sheet.getValue(sheetRow(product), COL.monthStart)).toBe(1234.5);
    expect(sheet.getValue(sheetRow(services), COL.monthStart)).toBe(0);
    expect(scanPopulatedMonths(sheet, meta.lines)).toEqual([0]);
    expect(warehouse.calls[0]?.params).toMatchObject({ fy: 2027, calendarMonth: 7, costCentre: null });
  });

  it("populates actuals and budgets by account code when model and sheet row orders differ", async () => {
    const meta = createDefaultMeta();
    const sheet = sheetWithTemplate(meta);
    const lines = meta.lines.slice();
    const productIndex = lines.findIndex((line) => line.accountCode === "4000");
    const servicesIndex = lines.findIndex((line) => line.accountCode === "4100");
    [lines[productIndex], lines[servicesIndex]] = [lines[servicesIndex], lines[productIndex]];
    const reorderedMeta = { ...meta, lines };
    let refreshed = false;
    const warehouse = new FakeWarehouse((name) => {
      if (name === "monthlyAmounts") {
        return [
          { accountCode: "4000", calendarYear: 2026, calendarMonth: 7, amount: refreshed ? 55 : 50 },
          { accountCode: "4100", calendarYear: 2026, calendarMonth: 7, amount: 80 },
        ];
      }
      if (name === "annualBudgets") {
        return [
          { accountCode: "4000", amount: 500 },
          { accountCode: "4100", amount: 800 },
        ];
      }
      return [];
    });

    await runRegisteredAction(
      "populateFullYear",
      {
        sheet,
        selection: null,
        params: {},
        warehouse,
        meta: reorderedMeta,
        costCentres: centres,
      },
      sessionCounter(),
    );

    const productRow = sheetRow(meta.lines.findIndex((line) => line.accountCode === "4000"));
    const servicesRow = sheetRow(meta.lines.findIndex((line) => line.accountCode === "4100"));
    expect(sheet.getValue(productRow, COL.monthStart)).toBe(50);
    expect(sheet.getValue(servicesRow, COL.monthStart)).toBe(80);
    expect(sheet.getValue(productRow, COL.budget)).toBe(500);
    expect(sheet.getValue(servicesRow, COL.budget)).toBe(800);

    refreshed = true;
    await runRegisteredAction(
      "refreshSelection",
      {
        sheet,
        selection: {
          startRow: productRow,
          endRow: productRow,
          startColumn: COL.monthStart,
          endColumn: COL.monthStart,
        },
        params: {},
        warehouse,
        meta: reorderedMeta,
        costCentres: centres,
      },
      sessionCounter(),
    );
    expect(sheet.getValue(productRow, COL.monthStart)).toBe(55);
    expect(sheet.getValue(servicesRow, COL.monthStart)).toBe(80);
  });

  it("clears a populated month and drops the tick", async () => {
    const meta = createDefaultMeta();
    const sheet = sheetWithTemplate(meta);
    const warehouse = new FakeWarehouse(() => [
      { accountCode: "4000", calendarYear: 2026, calendarMonth: 7, amount: 10 },
    ]);
    const session = sessionCounter();
    const ctx = { sheet, selection: null, params: { monthIndex: 0 }, warehouse, meta, costCentres: centres };
    await runRegisteredAction("populateMonth", ctx, session);
    await runRegisteredAction("clearMonth", ctx, session);
    expect(session.batches).toBe(2);
    expect(scanPopulatedMonths(sheet, meta.lines)).toEqual([]);
  });

  it("refreshes only the selected account and month", async () => {
    const meta = createDefaultMeta();
    const sheet = sheetWithTemplate(meta);
    const product = meta.lines.findIndex((line) => line.accountCode === "4000");
    const services = meta.lines.findIndex((line) => line.accountCode === "4100");
    sheet.setValue(sheetRow(product), COL.monthStart, 1);
    sheet.setValue(sheetRow(services), COL.monthStart, 1);
    const warehouse = new FakeWarehouse(() => [
      { accountCode: "4000", calendarYear: 2026, calendarMonth: 7, amount: 50 },
      { accountCode: "4100", calendarYear: 2026, calendarMonth: 7, amount: 80 },
    ]);
    await runRegisteredAction(
      "refreshSelection",
      {
        sheet,
        selection: {
          startRow: sheetRow(product),
          endRow: sheetRow(product),
          startColumn: COL.monthStart,
          endColumn: COL.monthStart,
        },
        params: {},
        warehouse,
        meta,
        costCentres: centres,
      },
      sessionCounter(),
    );
    expect(sheet.getValue(sheetRow(product), COL.monthStart)).toBe(50);
    expect(sheet.getValue(sheetRow(services), COL.monthStart)).toBe(1);
  });

  it("highlights favourable and unfavourable variances above the threshold", async () => {
    const meta = createDefaultMeta();
    const sheet = sheetWithTemplate(meta);
    const revenue = meta.lines.find((line) => line.accountCode === "4000") as SheetLine;
    const cost = meta.lines.find((line) => line.accountCode === "5000") as SheetLine;
    const quiet = meta.lines.find((line) => line.accountCode === "4900") as SheetLine;
    const row = (line: SheetLine) => sheetRow(meta.lines.findIndex((item) => item.id === line.id));
    sheet.setValue(row(revenue), COL.monthStart, 500);
    sheet.setValue(row(revenue), COL.budget, 1000);
    sheet.setValue(row(cost), COL.monthStart, 800);
    sheet.setValue(row(cost), COL.budget, 1000);
    sheet.setValue(row(quiet), COL.monthStart, 100);
    sheet.setValue(row(quiet), COL.budget, 103);
    await runRegisteredAction(
      "highlightVariances",
      {
        sheet,
        selection: null,
        params: { thresholdPct: 10 },
        warehouse: new FakeWarehouse(() => []),
        meta,
        costCentres: centres,
      },
      sessionCounter(),
    );
    expect(sheet.getStyle(row(revenue), COL.varPct).background).toBe("#fde4df");
    expect(sheet.getStyle(row(cost), COL.varPct).background).toBe("#e5f2dc");
    expect(sheet.getStyle(row(quiet), COL.varPct).background).not.toBe("#fde4df");
    expect(readMeta(sheet)?.thresholdPct).toBe(10);
  });

  it("inserts a section and keeps gross profit pointed at the original rows", async () => {
    const meta = createDefaultMeta();
    const sheet = sheetWithTemplate(meta);
    const before = sheet.getFormula(sheetRow(meta.lines.findIndex((line) => line.id === "profit-gp")), COL.monthStart);
    await runRegisteredAction(
      "insertSectionTemplate",
      {
        sheet,
        selection: null,
        params: { sectionName: "Projects" },
        warehouse: new FakeWarehouse(() => []),
        meta,
        costCentres: centres,
      },
      sessionCounter(),
    );
    const next = readMeta(sheet);
    expect(next?.lines.some((line) => line.label === "Projects")).toBe(true);
    expect(next?.lines.filter((line) => line.sectionId?.startsWith("custom-") && line.kind === "account")).toHaveLength(3);
    const gross = next?.lines.findIndex((line) => line.id === "profit-gp") ?? -1;
    expect(sheet.getFormula(sheetRow(gross), COL.monthStart)).toBe(before);
    const subtotal = next?.lines.find((line) => line.kind === "subtotal" && line.label === "Total Projects");
    expect(subtotal && next && sheet.getFormula(sheetRow(next.lines.findIndex((line) => line.id === subtotal.id)), COL.monthStart)).toMatch(/^=SUM\(/);
  });

  it("rejects an unknown action inside the same batch boundary", async () => {
    const session = sessionCounter();
    await expect(
      runRegisteredAction(
        "nope",
        {
          sheet: new MemorySheet(),
          selection: null,
          params: {},
          warehouse: new FakeWarehouse(() => []),
          meta: createDefaultMeta(),
          costCentres: centres,
        },
        session,
      ),
    ).rejects.toThrow(/Unknown action/);
    expect(session.batches).toBe(0);
  });
});

describe("enabled-when rules", () => {
  const lines = createDefaultMeta().lines;
  const accountRow = sheetRow(lines.findIndex((line) => line.kind === "account"));

  it("enables refresh only when the selection hits an account and a month or budget", () => {
    const rule = { op: "all" as const, rules: [{ op: "intersectsAccount" as const }, { op: "intersectsActualOrBudget" as const }] };
    expect(evaluateEnabled(rule, { selection: null, lines, costCentre: null }).ok).toBe(false);
    expect(
      evaluateEnabled(rule, {
        selection: { startRow: accountRow, endRow: accountRow, startColumn: COL.monthStart, endColumn: COL.monthStart + 1 },
        lines,
        costCentre: null,
      }).ok,
    ).toBe(true);
    expect(
      evaluateEnabled(rule, {
        selection: { startRow: FIRST_LINE_ROW, endRow: FIRST_LINE_ROW, startColumn: COL.label, endColumn: COL.label },
        lines,
        costCentre: null,
      }).ok,
    ).toBe(false);
  });

  it("enables clear month only for a single month column", () => {
    const rule = { op: "singleMonthColumn" as const };
    expect(
      evaluateEnabled(rule, {
        selection: { startRow: 2, endRow: 20, startColumn: COL.monthStart + 4, endColumn: COL.monthStart + 4 },
        lines,
        costCentre: null,
      }).ok,
    ).toBe(true);
    expect(
      evaluateEnabled(rule, {
        selection: { startRow: 2, endRow: 20, startColumn: COL.monthStart, endColumn: COL.monthStart + 1 },
        lines,
        costCentre: null,
      }).reason,
    ).toMatch(/single month/);
  });
});
