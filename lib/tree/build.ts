import { evaluateEnabled, type EnableContext } from "@/lib/actions/enable";
import { monthHeader, MONTHS } from "@/lib/ledger/calendar";
import { monthIndexFromColumn } from "@/lib/ledger/grid";
import type { LedgerMeta } from "@/lib/ledger/model";
import { TREE_CONFIG, type IconName, type PromptSpec, type TreeNodeConfig } from "@/lib/tree/config";

export interface TreeMenuItem {
  id: string;
  label: string;
  actionId?: string;
  params?: Record<string, string | number | boolean | null>;
  prompt?: PromptSpec;
  destructive?: boolean;
  disabled?: boolean;
  reason?: string;
}

export interface TreeViewNode {
  id: string;
  name: string;
  icon: IconName;
  hint?: string;
  disabled: boolean;
  reason?: string;
  actionId?: string;
  params?: Record<string, string | number | boolean | null>;
  prompt?: PromptSpec;
  populated?: boolean;
  emphasized?: boolean;
  menu: TreeMenuItem[];
  children?: TreeViewNode[];
}

function menuFor(node: TreeNodeConfig, disabled: boolean, reason?: string): TreeMenuItem[] {
  const items: TreeMenuItem[] = [];
  if (node.actionId) {
    items.push({
      id: `${node.id}-run`,
      label: node.prompt ? "Run…" : "Run",
      actionId: node.actionId,
      params: node.params,
      prompt: node.prompt,
      disabled,
      reason,
    });
  }
  return items;
}

function fromConfig(node: TreeNodeConfig, ctx: EnableContext, meta: LedgerMeta, activeMonth: number | null): TreeViewNode {
  if (node.dynamic === "months") {
    return {
      id: node.id,
      name: node.label,
      icon: node.icon,
      disabled: false,
      menu: [],
      children: MONTHS.map((month) => {
        const populated = false;
        const emphasized = activeMonth === month.index;
        return {
          id: `month-${month.index}`,
          name: monthHeader(meta.fy, month.calendarMonth),
          icon: "calendar" as const,
          disabled: false,
          actionId: "populateMonth",
          params: { monthIndex: month.index },
          populated,
          emphasized,
          hint: "Populate this month from the warehouse.",
          menu: [
            {
              id: `month-${month.index}-run`,
              label: "Populate this month",
              actionId: "populateMonth",
              params: { monthIndex: month.index },
            },
            {
              id: `month-${month.index}-clear`,
              label: "Clear this month",
              actionId: "clearMonth",
              params: { monthIndex: month.index },
              destructive: true,
            },
          ],
        };
      }),
    };
  }

  const gate = node.actionId ? evaluateEnabled(node.enabledWhen, ctx) : { ok: true, reason: undefined };
  const children = node.children?.map((child) => fromConfig(child, ctx, meta, activeMonth));
  let name = node.label;
  if (node.id === "highlight" && meta.thresholdPct != null) {
    name = `Highlight variances > ${meta.thresholdPct}%`;
  }
  return {
    id: node.id,
    name,
    icon: node.icon,
    hint: node.hint,
    disabled: Boolean(node.actionId) && !gate.ok,
    reason: gate.ok ? undefined : gate.reason,
    actionId: node.actionId,
    params: node.params,
    prompt: node.prompt,
    menu: menuFor(node, Boolean(node.actionId) && !gate.ok, gate.reason),
    children,
  };
}

export function buildTree(meta: LedgerMeta, ctx: EnableContext): TreeViewNode[] {
  const activeMonth =
    ctx.selection && ctx.selection.startColumn === ctx.selection.endColumn
      ? monthIndexFromColumn(ctx.selection.startColumn)
      : null;
  return TREE_CONFIG.map((node) => fromConfig(node, ctx, meta, activeMonth));
}

export function markPopulated(nodes: TreeViewNode[], populated: number[]): TreeViewNode[] {
  return nodes.map((node) => {
    if (node.id === "months" && node.children) {
      return {
        ...node,
        children: node.children.map((child) => {
          const monthIndex = Number(child.id.replace("month-", ""));
          const isPopulated = populated.includes(monthIndex);
          return { ...child, populated: isPopulated, icon: isPopulated ? "check" : "calendar" };
        }),
      };
    }
    return node.children ? { ...node, children: markPopulated(node.children, populated) } : node;
  });
}
