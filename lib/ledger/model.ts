import { z } from "zod";
import { ACCOUNTS, SECTIONS, subtotalLabel, type SectionId } from "@/lib/ledger/chart";

export const lineKindSchema = z.enum(["section", "account", "subtotal", "profit", "spacer"]);
export const lineSignSchema = z.enum(["revenue", "cost", "profit", "none"]);

export const sheetLineSchema = z.object({
  id: z.string(),
  kind: lineKindSchema,
  label: z.string(),
  accountCode: z.string().optional(),
  sectionId: z.string().optional(),
  sign: lineSignSchema,
  profitOf: z
    .object({
      left: z.string(),
      op: z.literal("-"),
      right: z.string(),
    })
    .optional(),
});

export const ledgerMetaSchema = z.object({
  fy: z.number().int(),
  costCentre: z.string().nullable(),
  lines: z.array(sheetLineSchema),
  thresholdPct: z.number().nullable(),
});

export type SheetLine = z.infer<typeof sheetLineSchema>;
export type LedgerMeta = z.infer<typeof ledgerMetaSchema>;

export const DEFAULT_FY = 2027;

function sectionBlock(section: (typeof SECTIONS)[number]): SheetLine[] {
  return [
    {
      id: `sec-${section.id}`,
      kind: "section",
      label: section.label,
      sectionId: section.id,
      sign: section.sign,
    },
    ...ACCOUNTS.filter((account) => account.section === section.id).map(
      (account): SheetLine => ({
        id: `acct-${account.code}`,
        kind: "account",
        label: account.name,
        accountCode: account.code,
        sectionId: section.id,
        sign: account.sign,
      }),
    ),
    {
      id: `sub-${section.id}`,
      kind: "subtotal",
      label: subtotalLabel(section.id),
      sectionId: section.id,
      sign: section.sign,
    },
  ];
}

export function createDefaultLines(): SheetLine[] {
  const [revenue, cogs, opex, other] = SECTIONS.map(sectionBlock);
  return [
    ...revenue,
    ...cogs,
    {
      id: "profit-gp",
      kind: "profit",
      label: "Gross profit",
      sign: "profit",
      profitOf: { left: "sub-revenue", op: "-", right: "sub-cogs" },
    },
    ...opex,
    {
      id: "profit-op",
      kind: "profit",
      label: "Operating profit",
      sign: "profit",
      profitOf: { left: "profit-gp", op: "-", right: "sub-opex" },
    },
    ...other,
    {
      id: "profit-np",
      kind: "profit",
      label: "Net profit",
      sign: "profit",
      profitOf: { left: "profit-op", op: "-", right: "sub-other" },
    },
  ];
}

export function createDefaultMeta(fy = DEFAULT_FY): LedgerMeta {
  return {
    fy,
    costCentre: null,
    lines: createDefaultLines(),
    thresholdPct: null,
  };
}

export function lineRow(lines: SheetLine[], id: string): number {
  const index = lines.findIndex((line) => line.id === id);
  if (index < 0) throw new Error(`Unknown ledger line ${id}.`);
  return index;
}

export function sectionOf(id: SectionId): (typeof SECTIONS)[number] {
  const section = SECTIONS.find((item) => item.id === id);
  if (!section) throw new Error(`Unknown section ${id}.`);
  return section;
}
