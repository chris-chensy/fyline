"use client";

import {
  Building2,
  CalendarDays,
  CalendarPlus,
  CalendarRange,
  Check,
  ChevronDown,
  ChevronRight,
  Database,
  Eraser,
  Highlighter,
  Layers,
  Plus,
  RefreshCw,
  Rows3,
  Sigma,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Tree, type NodeRendererProps } from "react-arborist";
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuTrigger } from "@/components/ui/context-menu";
import { costCentreLabel } from "@/lib/sheet/paint";
import type { TreeMenuItem, TreeViewNode } from "@/lib/tree/build";
import type { IconName } from "@/lib/tree/config";

const ICONS: Record<IconName, LucideIcon> = {
  database: Database,
  "calendar-range": CalendarRange,
  "calendar-plus": CalendarPlus,
  refresh: RefreshCw,
  building: Building2,
  calendar: CalendarDays,
  rows: Rows3,
  plus: Plus,
  sigma: Sigma,
  eraser: Eraser,
  highlighter: Highlighter,
  check: Check,
  layers: Layers,
};

interface TreePanelProps {
  nodes: TreeViewNode[];
  fy: number | null;
  costCentre: string | null;
  centres: { code: string; name: string }[];
  populatedCount: number;
  notice: string;
  busy: boolean;
  onActivate: (node: TreeViewNode) => void;
  onMenu: (node: TreeViewNode, item: TreeMenuItem) => void;
}

function Row({
  node,
  style,
  onActivate,
  onMenu,
  busy,
}: NodeRendererProps<TreeViewNode> & {
  onActivate: (node: TreeViewNode) => void;
  onMenu: (node: TreeViewNode, item: TreeMenuItem) => void;
  busy: boolean;
}) {
  const Icon = ICONS[node.data.icon] ?? CalendarDays;
  const folder = node.isInternal;
  return (
    <ContextMenu>
      <ContextMenuTrigger
        className={`flex w-full items-center gap-2 rounded-md pr-2 text-left text-[13.5px] ${
          node.data.disabled ? "cursor-not-allowed text-[#8c8274]" : "text-[#f3efe6] hover:bg-[#2a241c]"
        } ${node.data.emphasized ? "bg-[#2c261c] shadow-[inset_2px_0_0_#e0b15a]" : ""}`}
        style={style}
        title={node.data.disabled ? node.data.reason : node.data.hint}
        aria-disabled={node.data.disabled}
        onClick={() => {
          if (folder && !node.data.actionId) {
            node.toggle();
            return;
          }
          if (!busy) onActivate(node.data);
        }}
      >
        {folder ? (
          node.isOpen ? <ChevronDown className="size-3.5 shrink-0 text-[#b7ab9a]" /> : <ChevronRight className="size-3.5 shrink-0 text-[#b7ab9a]" />
        ) : (
          <span className="size-3.5 shrink-0" />
        )}
        <Icon className={`size-3.5 shrink-0 ${node.data.populated ? "text-[#b7d7a8]" : "text-[#e0b15a]"}`} />
        <span className="truncate">{node.data.name}</span>
        {node.data.populated ? <Check className="ml-auto size-3.5 text-[#b7d7a8]" /> : null}
      </ContextMenuTrigger>
      <ContextMenuContent>
        {node.isInternal ? (
          <ContextMenuItem onClick={() => node.toggle()}>{node.isOpen ? "Collapse" : "Expand"}</ContextMenuItem>
        ) : null}
        {node.data.menu.map((item) => (
          <ContextMenuItem
            key={item.id}
            disabled={item.disabled || busy}
            variant={item.destructive ? "destructive" : "default"}
            onClick={() => onMenu(node.data, item)}
          >
            {item.label}
          </ContextMenuItem>
        ))}
      </ContextMenuContent>
    </ContextMenu>
  );
}

export function TreePanel({
  nodes,
  fy,
  costCentre,
  centres,
  populatedCount,
  notice,
  busy,
  onActivate,
  onMenu,
}: TreePanelProps) {
  const frameRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 300, height: 480 });

  useEffect(() => {
    const element = frameRef.current;
    if (!element) return;
    const observer = new ResizeObserver(() => {
      setSize({ width: element.clientWidth, height: element.clientHeight });
    });
    observer.observe(element);
    setSize({ width: element.clientWidth, height: element.clientHeight });
    return () => observer.disconnect();
  }, []);

  return (
    <aside className="flex h-full min-h-0 flex-col bg-[#1a1714] text-[#f3efe6]">
      <div className="border-b border-[#3a3228] px-4 py-4">
        <p className="font-[family-name:var(--font-display)] text-[1.65rem] leading-none tracking-tight">Ledger</p>
        <p className="mt-2 text-xs tracking-wide text-[#b7ab9a]">
          {fy ? `FY${fy}` : "Financial year"} · {costCentreLabel(costCentre, centres)}
        </p>
      </div>
      <div ref={frameRef} className="min-h-0 flex-1 px-2 py-2">
        {size.height > 0 ? (
          <Tree
            data={nodes}
            width={size.width}
            height={size.height}
            indent={16}
            rowHeight={34}
            openByDefault
            disableDrag
            disableDrop
            disableSelect
            aria-label="Ledger actions"
          >
            {(props) => <Row {...props} busy={busy} onActivate={onActivate} onMenu={onMenu} />}
          </Tree>
        ) : null}
      </div>
      <div className="border-t border-[#3a3228] px-4 py-3 text-xs leading-5 text-[#b7ab9a]">
        <p>
          {populatedCount} month{populatedCount === 1 ? "" : "s"} on the sheet · SQLite mock
        </p>
        <p className="mt-1 text-[#f3efe6]">{notice}</p>
      </div>
    </aside>
  );
}
