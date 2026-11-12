import { DatabaseSync } from "node:sqlite";
import { ACCOUNTS, COST_CENTRES, SEASONALITY, type AccountDef } from "@/lib/ledger/chart";
import { calendarYear, eachWarehouseMonth, MONTHS } from "@/lib/ledger/calendar";

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function hashString(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function unitNoise(seed: string): number {
  let state = hashString(seed) | 0;
  state = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function growth(year: number, month: number): number {
  const serial = (year - 2024) * 12 + (month - 7);
  return 1.005 ** serial;
}

export function plannedMonth(account: AccountDef, weight: number, year: number, month: number): number {
  return account.baseMonthly * SEASONALITY[account.season][month] * weight * growth(year, month);
}

export function actualAmount(account: AccountDef, costCentre: string, year: number, month: number): number {
  const weight = account.weights[costCentre] ?? 0;
  if (weight === 0) return 0;
  const noise = 0.97 + unitNoise(`${account.code}|${costCentre}|${year}|${month}`) * 0.06;
  return round2(plannedMonth(account, weight, year, month) * account.bias * noise);
}

export function annualBudget(account: AccountDef, costCentre: string, fy: number): number {
  const weight = account.weights[costCentre] ?? 0;
  if (weight === 0) return 0;
  let total = 0;
  for (const month of MONTHS) {
    const year = calendarYear(fy, month.calendarMonth);
    total += plannedMonth(account, weight, year, month.calendarMonth) * 1.03;
  }
  return round2(total);
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS accounts (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  section TEXT NOT NULL,
  sign TEXT NOT NULL,
  sort_order INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS cost_centres (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  sort_order INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS monthly_actuals (
  account_code TEXT NOT NULL,
  cost_centre TEXT NOT NULL,
  calendar_year INTEGER NOT NULL,
  calendar_month INTEGER NOT NULL,
  amount REAL NOT NULL,
  PRIMARY KEY (account_code, cost_centre, calendar_year, calendar_month)
);
CREATE TABLE IF NOT EXISTS annual_budgets (
  account_code TEXT NOT NULL,
  cost_centre TEXT NOT NULL,
  fy INTEGER NOT NULL,
  amount REAL NOT NULL,
  PRIMARY KEY (account_code, cost_centre, fy)
);
`;

export function seedDatabase(db: DatabaseSync): void {
  db.exec(SCHEMA);
  const existing = db.prepare("SELECT COUNT(*) AS count FROM accounts").get() as { count: number } | undefined;
  if (existing && existing.count > 0) return;

  const insertAccount = db.prepare(
    "INSERT INTO accounts (code, name, section, sign, sort_order) VALUES (?, ?, ?, ?, ?)",
  );
  const insertCentre = db.prepare("INSERT INTO cost_centres (code, name, sort_order) VALUES (?, ?, ?)");
  const insertActual = db.prepare(
    "INSERT INTO monthly_actuals (account_code, cost_centre, calendar_year, calendar_month, amount) VALUES (?, ?, ?, ?, ?)",
  );
  const insertBudget = db.prepare(
    "INSERT INTO annual_budgets (account_code, cost_centre, fy, amount) VALUES (?, ?, ?, ?)",
  );

  db.exec("BEGIN");
  try {
    COST_CENTRES.forEach((centre, index) => insertCentre.run(centre.code, centre.name, index + 1));
    ACCOUNTS.forEach((account, index) => {
      insertAccount.run(account.code, account.name, account.section, account.sign, index + 1);
      for (const centre of COST_CENTRES) {
        if ((account.weights[centre.code] ?? 0) === 0) continue;
        eachWarehouseMonth((year, month) => {
          insertActual.run(account.code, centre.code, year, month, actualAmount(account, centre.code, year, month));
        });
        for (const fy of [2025, 2026, 2027]) {
          insertBudget.run(account.code, centre.code, fy, annualBudget(account, centre.code, fy));
        }
      }
    });
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
