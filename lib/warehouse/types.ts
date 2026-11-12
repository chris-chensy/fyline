export const QUERY_NAMES = [
  "monthlyAmounts",
  "annualBudgets",
  "costCentres",
  "financialYears",
  "accounts",
] as const;

export type QueryName = (typeof QUERY_NAMES)[number];
export type QueryParam = string | number | null;

export interface MonthlyAmountRow {
  accountCode: string;
  calendarYear: number;
  calendarMonth: number;
  amount: number;
}

export interface BudgetRow {
  accountCode: string;
  amount: number;
}

export interface CostCentreRow {
  code: string;
  name: string;
}

export interface FinancialYearRow {
  fy: number;
}

export interface AccountRow {
  code: string;
  name: string;
  section: string;
  sign: string;
}

export interface Warehouse {
  readonly driver: string;
  run<T extends object>(name: QueryName, params?: Record<string, QueryParam>): Promise<T[]>;
}

export class WarehouseError extends Error {
  readonly status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = "WarehouseError";
    this.status = status;
  }
}
