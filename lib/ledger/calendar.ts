export interface FiscalMonth {
  index: number;
  calendarMonth: number;
  label: string;
}

/** Australian financial year, July to June. Index 0 is July. */
export const MONTHS: FiscalMonth[] = [
  { index: 0, calendarMonth: 7, label: "Jul" },
  { index: 1, calendarMonth: 8, label: "Aug" },
  { index: 2, calendarMonth: 9, label: "Sep" },
  { index: 3, calendarMonth: 10, label: "Oct" },
  { index: 4, calendarMonth: 11, label: "Nov" },
  { index: 5, calendarMonth: 12, label: "Dec" },
  { index: 6, calendarMonth: 1, label: "Jan" },
  { index: 7, calendarMonth: 2, label: "Feb" },
  { index: 8, calendarMonth: 3, label: "Mar" },
  { index: 9, calendarMonth: 4, label: "Apr" },
  { index: 10, calendarMonth: 5, label: "May" },
  { index: 11, calendarMonth: 6, label: "Jun" },
];

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function calendarYear(fy: number, calendarMonth: number): number {
  return calendarMonth >= 7 ? fy - 1 : fy;
}

export function monthHeader(fy: number, calendarMonth: number): string {
  const year = calendarYear(fy, calendarMonth);
  return `${MONTH_NAMES[calendarMonth - 1]} ${String(year).slice(2)}`;
}

export function fyLabel(fy: number): string {
  return `FY${fy} · Jul ${fy - 1} – Jun ${fy}`;
}

export function defaultMonthIndex(fy: number, now = new Date()): number {
  const calendarMonth = now.getMonth() + 1;
  const year = now.getFullYear();
  const currentFy = calendarMonth >= 7 ? year + 1 : year;
  if (currentFy !== fy) return 0;
  return MONTHS.find((month) => month.calendarMonth === calendarMonth)?.index ?? 0;
}

export const DATA_START = { year: 2024, month: 7 };
export const DATA_END = { year: 2026, month: 11 };

export function eachWarehouseMonth(
  visit: (year: number, month: number) => void,
  start = DATA_START,
  end = DATA_END,
): void {
  let year = start.year;
  let month = start.month;
  while (year < end.year || (year === end.year && month <= end.month)) {
    visit(year, month);
    month += 1;
    if (month === 13) {
      month = 1;
      year += 1;
    }
  }
}
