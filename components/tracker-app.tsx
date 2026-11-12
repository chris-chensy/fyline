"use client";

import { Download, Redo2, RotateCcw, Save, Undo2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Panel, PanelGroup, PanelResizeHandle } from "react-resizable-panels";
import { ParameterDialog } from "@/components/parameter-dialog";
import type { SheetHandle, SheetSnapshot } from "@/components/spreadsheet-pane";
import { TreePanel } from "@/components/tree-panel";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { describeSelection } from "@/lib/ledger/grid";
import { DEFAULT_FY } from "@/lib/ledger/model";
import { buildTree, markPopulated, type TreeMenuItem, type TreeViewNode } from "@/lib/tree/build";
import type { PromptSpec } from "@/lib/tree/config";
import { warehouseQuery } from "@/lib/warehouse/client";
import type { CostCentreRow, FinancialYearRow } from "@/lib/warehouse/types";

type SheetComponent = typeof import("@/components/spreadsheet-pane").SpreadsheetPane;

const EMPTY: SheetSnapshot = {
  meta: null,
  populatedMonths: [],
  selection: null,
  savedAt: null,
  ready: false,
  error: null,
};

export function TrackerApp() {
  const sheetRef = useRef<SheetHandle>(null);
  const [SheetPane, setSheetPane] = useState<SheetComponent | null>(null);
  const [sheet, setSheet] = useState<SheetSnapshot>(EMPTY);
  const [centres, setCentres] = useState<CostCentreRow[]>([]);
  const [years, setYears] = useState<number[]>([2025, 2026, 2027]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("Choose a month or populate the year.");
  const [actionError, setActionError] = useState<string | null>(null);
  const [prompt, setPrompt] = useState<PromptSpec | null>(null);
  const [pending, setPending] = useState<{ actionId: string; params: Record<string, string | number | boolean | null> } | null>(null);
  const [narrow, setNarrow] = useState(false);
  const [mobileView, setMobileView] = useState<"ledger" | "sheet">("ledger");

  useEffect(() => {
    let cancelled = false;
    void import("@/components/spreadsheet-pane")
      .then((mod) => {
        if (!cancelled) setSheetPane(() => mod.SpreadsheetPane);
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setActionError(error instanceof Error ? error.message : "Could not open the spreadsheet.");
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const media = window.matchMedia("(max-width: 860px)");
    const apply = () => setNarrow(media.matches);
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const [centreRows, yearRows] = await Promise.all([
          warehouseQuery<CostCentreRow>("costCentres"),
          warehouseQuery<FinancialYearRow>("financialYears"),
        ]);
        if (cancelled) return;
        setCentres(centreRows);
        if (yearRows.length > 0) setYears(yearRows.map((row) => Number(row.fy)));
      } catch (error) {
        if (!cancelled) setActionError(error instanceof Error ? error.message : "Could not reach the warehouse.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    sheetRef.current?.relayout();
  }, [mobileView, narrow]);

  const meta = sheet.meta;
  const nodes = useMemo(() => {
    if (!meta) return [];
    const tree = buildTree(meta, { selection: sheet.selection, lines: meta.lines, costCentre: meta.costCentre });
    return markPopulated(tree, sheet.populatedMonths);
  }, [meta, sheet.selection, sheet.populatedMonths]);

  async function execute(actionId: string, params: Record<string, unknown>) {
    setBusy(true);
    setActionError(null);
    try {
      const summary = await sheetRef.current?.run(actionId, params);
      if (summary) setNotice(summary);
      if (narrow) setMobileView("sheet");
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "The action failed.");
    } finally {
      setBusy(false);
    }
  }

  function openOrRun(node: TreeViewNode, menu?: TreeMenuItem) {
    const actionId = menu?.actionId ?? node.actionId;
    if (!actionId) return;
    const disabled = menu ? menu.disabled : node.disabled;
    if (disabled) return;
    const params = { ...(node.params ?? {}), ...(menu?.params ?? {}) };
    const nextPrompt = menu?.prompt ?? (menu ? undefined : node.prompt);
    if (nextPrompt && Object.keys(menu?.params ?? {}).length === 0 && !node.params) {
      setPending({ actionId, params });
      setPrompt(nextPrompt);
      return;
    }
    void execute(actionId, params);
  }

  const selectionText = describeSelection(sheet.selection, meta?.lines ?? [], meta?.fy ?? DEFAULT_FY);
  const savedLabel = sheet.savedAt ? `Saved ${new Date(sheet.savedAt).toLocaleTimeString()}` : "Not saved yet";
  const banner = actionError || sheet.error;

  const tree = (
    <TreePanel
      nodes={nodes}
      fy={meta?.fy ?? null}
      costCentre={meta?.costCentre ?? null}
      centres={centres}
      populatedCount={sheet.populatedMonths.length}
      notice={sheet.ready ? notice : "Opening the ledger…"}
      busy={busy || !sheet.ready}
      onActivate={(node) => openOrRun(node)}
      onMenu={(node, item) => openOrRun(node, item)}
    />
  );

  const workbook = (
    <div className="flex h-full min-h-0 flex-col bg-[#e7e1d6]">
      <div className="flex min-h-0 flex-1 flex-col px-3 pb-3">
        {SheetPane ? (
          <SheetPane ref={sheetRef} costCentres={centres} onState={setSheet} />
        ) : (
          <SheetSkeleton label="Opening the ledger…" />
        )}
      </div>
    </div>
  );

  return (
    <div className="flex h-dvh min-h-0 flex-col bg-[#efeae2] text-[#1c1915]">
      <header className="flex flex-wrap items-center gap-2 border-b border-[#ddd4c4] bg-[#f7f4ee] px-3 py-2 sm:px-4">
        <div className="mr-2 min-w-0">
          <p className="font-[family-name:var(--font-display)] text-xl leading-none">Fyline</p>
          <p className="mt-1 truncate text-xs text-[#6d6458]">{selectionText}</p>
        </div>
        <label className="flex items-center gap-2 text-xs text-[#6d6458]">
          Year
          <Select
            value={String(meta?.fy ?? DEFAULT_FY)}
            onValueChange={(value) => value && void execute("setFinancialYear", { fy: Number(value) })}
            disabled={!sheet.ready || busy}
          >
            <SelectTrigger className="w-[108px] bg-white" aria-label="Financial year">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {years.map((year) => (
                <SelectItem key={year} value={String(year)}>
                  FY{year}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </label>
        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          <span className="hidden text-xs text-[#6d6458] sm:inline">{savedLabel}</span>
          <Button
            variant="outline"
            size="sm"
            disabled={!sheet.ready || busy}
            onClick={() => void sheetRef.current?.undo().then(() => setNotice("Undid the last change."))}
          >
            <Undo2 /> Undo
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={!sheet.ready || busy}
            onClick={() => void sheetRef.current?.redo().then(() => setNotice("Redid the last change."))}
          >
            <Redo2 /> Redo
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={!sheet.ready}
            onClick={() => {
              const saved = sheetRef.current?.save();
              if (saved) setNotice("Workbook saved in this browser.");
            }}
          >
            <Save /> Save
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={!sheet.ready || busy}
            onClick={() =>
              void sheetRef.current?.exportXlsx().then(
                () => setNotice("Exported an .xlsx workbook."),
                (error: unknown) => setActionError(error instanceof Error ? error.message : "Export failed."),
              )
            }
          >
            <Download /> Export
          </Button>
          <Button
            variant="ghost"
            size="sm"
            disabled={busy}
            onClick={() => {
              sheetRef.current?.reset();
              setNotice("Template reset. Budgets reload from the warehouse.");
              setActionError(null);
            }}
          >
            <RotateCcw /> Reset
          </Button>
        </div>
      </header>
      {banner ? (
        <div role="alert" className="border-b border-[#e7c1ba] bg-[#fde4df] px-4 py-2 text-sm text-[#7f2d2d]">
          {banner}
        </div>
      ) : null}
      {narrow ? (
        <div className="flex items-center gap-2 border-b border-[#ddd4c4] bg-[#f7f4ee] px-3 py-2">
          <Button size="sm" variant={mobileView === "ledger" ? "default" : "outline"} onClick={() => setMobileView("ledger")}>
            Ledger
          </Button>
          <Button size="sm" variant={mobileView === "sheet" ? "default" : "outline"} onClick={() => setMobileView("sheet")}>
            Sheet
          </Button>
        </div>
      ) : null}
      <div className="min-h-0 flex-1">
        {narrow ? (
          <div className="h-full">
            <div className={mobileView === "ledger" ? "h-full" : "hidden"}>{tree}</div>
            <div className={mobileView === "sheet" ? "h-full" : "hidden"}>{workbook}</div>
          </div>
        ) : (
          <PanelGroup direction="horizontal" className="h-full">
            <Panel defaultSize={28} minSize={18} maxSize={42}>
              {tree}
            </Panel>
            <PanelResizeHandle className="w-1.5 bg-[#d9d0c2] transition-colors hover:bg-[#1c3d36]" />
            <Panel defaultSize={72} minSize={40}>
              {workbook}
            </Panel>
          </PanelGroup>
        )}
      </div>
      <ParameterDialog
        prompt={prompt}
        meta={meta}
        selection={sheet.selection}
        costCentres={centres}
        busy={busy}
        onClose={() => {
          setPrompt(null);
          setPending(null);
        }}
        onSubmit={(params) => {
          const actionId = pending?.actionId;
          setPrompt(null);
          setPending(null);
          if (actionId) void execute(actionId, { ...pending?.params, ...params });
        }}
      />
    </div>
  );
}

function SheetSkeleton({ label }: { label: string }) {
  return (
    <div className="flex h-full items-center justify-center bg-[#f7f4ee] text-sm text-[#6d6458]">{label}</div>
  );
}
