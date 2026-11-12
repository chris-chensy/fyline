import type { EnableRule } from "@/lib/actions/enable";

export type IconName =
  | "database"
  | "calendar-range"
  | "calendar-plus"
  | "refresh"
  | "building"
  | "calendar"
  | "rows"
  | "plus"
  | "sigma"
  | "eraser"
  | "highlighter"
  | "check"
  | "layers";

export type FieldSpec =
  | { type: "month"; name: string; label: string }
  | { type: "costCentre"; name: string; label: string; allowAll?: boolean }
  | { type: "percent"; name: string; label: string; min: number; max: number; defaultValue: number }
  | { type: "text"; name: string; label: string; placeholder?: string; defaultValue?: string };

export interface PromptSpec {
  title: string;
  description: string;
  submitLabel?: string;
  fields: FieldSpec[];
}

export interface TreeNodeConfig {
  id: string;
  label: string;
  icon: IconName;
  hint?: string;
  actionId?: string;
  params?: Record<string, string | number | boolean | null>;
  prompt?: PromptSpec;
  enabledWhen?: EnableRule;
  children?: TreeNodeConfig[];
  dynamic?: "months";
}

export const TREE_CONFIG: TreeNodeConfig[] = [
  {
    id: "populate",
    label: "Populate",
    icon: "database",
    children: [
      {
        id: "populate-full-year",
        label: "Populate full year",
        icon: "calendar-range",
        hint: "Fill every month that exists in the warehouse and refresh budgets.",
        actionId: "populateFullYear",
        enabledWhen: { op: "always" },
      },
      {
        id: "populate-month",
        label: "Populate month…",
        icon: "calendar-plus",
        hint: "Pull one month of actuals into that column.",
        actionId: "populateMonth",
        prompt: {
          title: "Populate a month",
          description: "Actuals are read from the warehouse for the sheet’s current cost centre.",
          submitLabel: "Populate",
          fields: [{ type: "month", name: "monthIndex", label: "Month" }],
        },
        enabledWhen: { op: "always" },
      },
      {
        id: "refresh-selection",
        label: "Refresh selected range",
        icon: "refresh",
        hint: "Re-query the account rows and month or budget columns in the selection.",
        actionId: "refreshSelection",
        enabledWhen: { op: "all", rules: [{ op: "intersectsAccount" }, { op: "intersectsActualOrBudget" }] },
      },
      {
        id: "fill-cost-centre",
        label: "Fill by cost centre…",
        icon: "building",
        hint: "Replace this year’s actuals and budgets with one cost centre.",
        actionId: "fillByCostCentre",
        prompt: {
          title: "Fill by cost centre",
          description: "The sheet switches to this cost centre and reloads the year.",
          submitLabel: "Fill year",
          fields: [{ type: "costCentre", name: "costCentre", label: "Cost centre" }],
        },
        enabledWhen: { op: "always" },
      },
      {
        id: "show-all-centres",
        label: "Show all cost centres",
        icon: "layers",
        hint: "Clear the cost-centre filter and reload the year.",
        actionId: "fillByCostCentre",
        params: { costCentre: "*" },
        enabledWhen: { op: "costCentreSet" },
      },
    ],
  },
  {
    id: "months",
    label: "Months",
    icon: "calendar",
    dynamic: "months",
  },
  {
    id: "structure",
    label: "Structure",
    icon: "rows",
    children: [
      {
        id: "insert-section",
        label: "Insert section template",
        icon: "plus",
        hint: "Header, three lines, and a SUM subtotal, inserted after the selection.",
        actionId: "insertSectionTemplate",
        prompt: {
          title: "Insert a section",
          description: "The new lines are not in the warehouse until you give them codes that exist there.",
          submitLabel: "Insert",
          fields: [{ type: "text", name: "sectionName", label: "Section name", defaultValue: "New section" }],
        },
        enabledWhen: { op: "always" },
      },
      {
        id: "add-variance",
        label: "Add variance formulas",
        icon: "sigma",
        hint: "YTD, variance, variance %, and section subtotals.",
        actionId: "addVarianceFormulas",
        enabledWhen: { op: "always" },
      },
      {
        id: "clear-month",
        label: "Clear month",
        icon: "eraser",
        hint: "Select a month column, or right-click a month.",
        actionId: "clearMonth",
        enabledWhen: { op: "singleMonthColumn" },
      },
    ],
  },
  {
    id: "review",
    label: "Review",
    icon: "highlighter",
    children: [
      {
        id: "highlight",
        label: "Highlight variances > …%",
        icon: "highlighter",
        hint: "Green when the variance is favourable, red when it is not.",
        actionId: "highlightVariances",
        prompt: {
          title: "Highlight variances",
          description: "Compares year-to-date actuals with the annual budget. Costs over budget are unfavourable. Revenue under budget is unfavourable.",
          submitLabel: "Highlight",
          fields: [{ type: "percent", name: "thresholdPct", label: "Threshold (%)", min: 0, max: 100, defaultValue: 10 }],
        },
        enabledWhen: { op: "always" },
      },
    ],
  },
];
