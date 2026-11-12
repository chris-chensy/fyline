export type SectionId = "revenue" | "cogs" | "opex" | "other";
export type AccountSign = "revenue" | "cost";
export type Season = "retail" | "services" | "flat" | "campaign";

export interface CostCentreDef {
  code: string;
  name: string;
}

export interface AccountDef {
  code: string;
  name: string;
  section: SectionId;
  sign: AccountSign;
  /** Typical month before seasonality, growth, and cost-centre split. */
  baseMonthly: number;
  season: Season;
  /** Multiplier applied to actuals so a few lines sit visibly off budget. */
  bias: number;
  weights: Record<string, number>;
}

export const COST_CENTRES: CostCentreDef[] = [
  { code: "HQ", name: "Head Office" },
  { code: "SAL", name: "Sales" },
  { code: "ENG", name: "Engineering" },
  { code: "OPS", name: "Operations" },
  { code: "MKT", name: "Marketing" },
];

export const SECTIONS: { id: SectionId; label: string; sign: AccountSign }[] = [
  { id: "revenue", label: "Revenue", sign: "revenue" },
  { id: "cogs", label: "Cost of goods sold", sign: "cost" },
  { id: "opex", label: "Operating expenses", sign: "cost" },
  { id: "other", label: "Other expenses", sign: "cost" },
];

export const ACCOUNTS: AccountDef[] = [
  { code: "4000", name: "Product sales", section: "revenue", sign: "revenue", baseMonthly: 420_000, season: "retail", bias: 0.93, weights: { SAL: 0.64, OPS: 0.22, MKT: 0.08, HQ: 0.04, ENG: 0.02 } },
  { code: "4100", name: "Professional services", section: "revenue", sign: "revenue", baseMonthly: 186_000, season: "services", bias: 1.04, weights: { ENG: 0.58, SAL: 0.27, OPS: 0.15 } },
  { code: "4200", name: "Support retainers", section: "revenue", sign: "revenue", baseMonthly: 74_000, season: "flat", bias: 1.06, weights: { ENG: 0.45, OPS: 0.4, SAL: 0.15 } },
  { code: "4900", name: "Other income", section: "revenue", sign: "revenue", baseMonthly: 9_500, season: "flat", bias: 1, weights: { HQ: 0.7, SAL: 0.3 } },
  { code: "5000", name: "Materials and hardware", section: "cogs", sign: "cost", baseMonthly: 148_000, season: "retail", bias: 1.02, weights: { OPS: 0.72, SAL: 0.18, ENG: 0.1 } },
  { code: "5100", name: "Direct labour", section: "cogs", sign: "cost", baseMonthly: 82_000, season: "services", bias: 1, weights: { ENG: 0.5, OPS: 0.35, SAL: 0.15 } },
  { code: "5200", name: "Subcontractors", section: "cogs", sign: "cost", baseMonthly: 46_000, season: "services", bias: 1.08, weights: { ENG: 0.62, OPS: 0.28, SAL: 0.1 } },
  { code: "5300", name: "Freight and duty", section: "cogs", sign: "cost", baseMonthly: 18_500, season: "retail", bias: 1.05, weights: { OPS: 0.85, HQ: 0.15 } },
  { code: "6100", name: "Salaries and wages", section: "opex", sign: "cost", baseMonthly: 168_000, season: "flat", bias: 1, weights: { ENG: 0.38, SAL: 0.24, OPS: 0.16, HQ: 0.14, MKT: 0.08 } },
  { code: "6150", name: "Superannuation", section: "opex", sign: "cost", baseMonthly: 19_320, season: "flat", bias: 1, weights: { ENG: 0.38, SAL: 0.24, OPS: 0.16, HQ: 0.14, MKT: 0.08 } },
  { code: "6200", name: "Rent and occupancy", section: "opex", sign: "cost", baseMonthly: 46_000, season: "flat", bias: 1, weights: { HQ: 1 } },
  { code: "6300", name: "Marketing", section: "opex", sign: "cost", baseMonthly: 24_000, season: "campaign", bias: 1.22, weights: { MKT: 0.88, SAL: 0.12 } },
  { code: "6400", name: "Software and subscriptions", section: "opex", sign: "cost", baseMonthly: 17_400, season: "flat", bias: 1.04, weights: { ENG: 0.45, HQ: 0.3, SAL: 0.12, OPS: 0.08, MKT: 0.05 } },
  { code: "6500", name: "Travel and entertainment", section: "opex", sign: "cost", baseMonthly: 9_800, season: "campaign", bias: 1.16, weights: { SAL: 0.42, ENG: 0.22, MKT: 0.18, HQ: 0.12, OPS: 0.06 } },
  { code: "6600", name: "Utilities", section: "opex", sign: "cost", baseMonthly: 7_600, season: "flat", bias: 1, weights: { HQ: 0.55, OPS: 0.45 } },
  { code: "6700", name: "Professional fees", section: "opex", sign: "cost", baseMonthly: 11_200, season: "flat", bias: 0.96, weights: { HQ: 0.75, ENG: 0.25 } },
  { code: "6800", name: "Insurance", section: "opex", sign: "cost", baseMonthly: 6_400, season: "flat", bias: 1, weights: { HQ: 1 } },
  { code: "6900", name: "Depreciation", section: "opex", sign: "cost", baseMonthly: 15_500, season: "flat", bias: 1, weights: { HQ: 0.4, ENG: 0.35, OPS: 0.25 } },
  { code: "7100", name: "Interest expense", section: "other", sign: "cost", baseMonthly: 4_600, season: "flat", bias: 1, weights: { HQ: 1 } },
  { code: "7200", name: "Income tax expense", section: "other", sign: "cost", baseMonthly: 18_000, season: "flat", bias: 0.9, weights: { HQ: 1 } },
];

export const SEASONALITY: Record<Season, Record<number, number>> = {
  retail: { 1: 0.88, 2: 0.9, 3: 1.04, 4: 0.97, 5: 1, 6: 1.1, 7: 0.94, 8: 0.98, 9: 1.08, 10: 1.16, 11: 1.24, 12: 1.18 },
  services: { 1: 0.82, 2: 0.96, 3: 1.05, 4: 1.02, 5: 1.04, 6: 1.06, 7: 0.98, 8: 1, 9: 1.03, 10: 1.05, 11: 1.04, 12: 0.86 },
  flat: { 1: 1, 2: 1, 3: 1, 4: 1, 5: 1, 6: 1, 7: 1, 8: 1, 9: 1, 10: 1, 11: 1, 12: 1 },
  campaign: { 1: 0.7, 2: 1.25, 3: 1.05, 4: 0.9, 5: 1.2, 6: 0.95, 7: 0.8, 8: 1.35, 9: 1.1, 10: 1.15, 11: 1.05, 12: 0.75 },
};

const SUBTOTAL_LABEL: Record<SectionId, string> = {
  revenue: "Total revenue",
  cogs: "Total cost of goods sold",
  opex: "Total operating expenses",
  other: "Total other expenses",
};

export function subtotalLabel(section: SectionId): string {
  return SUBTOTAL_LABEL[section];
}
