"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { defaultMonthIndex, monthHeader, MONTHS } from "@/lib/ledger/calendar";
import { monthIndexFromColumn, type SelectionSnapshot } from "@/lib/ledger/grid";
import type { LedgerMeta } from "@/lib/ledger/model";
import type { PromptSpec } from "@/lib/tree/config";
import type { CostCentreRow } from "@/lib/warehouse/types";

interface ParameterDialogProps {
  prompt: PromptSpec | null;
  meta: LedgerMeta | null;
  selection: SelectionSnapshot | null;
  costCentres: CostCentreRow[];
  busy: boolean;
  onClose: () => void;
  onSubmit: (params: Record<string, string | number>) => void;
}

function initialValues(
  prompt: PromptSpec,
  meta: LedgerMeta | null,
  selection: SelectionSnapshot | null,
  costCentres: CostCentreRow[],
): Record<string, string> {
  const values: Record<string, string> = {};
  for (const field of prompt.fields) {
    if (field.type === "month") {
      const selected =
        selection && selection.startColumn === selection.endColumn ? monthIndexFromColumn(selection.startColumn) : null;
      values[field.name] = String(selected ?? defaultMonthIndex(meta?.fy ?? 2027));
    } else if (field.type === "costCentre") {
      values[field.name] = costCentres[0]?.code ?? "";
    } else if (field.type === "percent") {
      values[field.name] = String(meta?.thresholdPct ?? field.defaultValue);
    } else {
      values[field.name] = field.defaultValue ?? "";
    }
  }
  return values;
}

export function ParameterDialog({
  prompt,
  meta,
  selection,
  costCentres,
  busy,
  onClose,
  onSubmit,
}: ParameterDialogProps) {
  return (
    <Dialog open={prompt != null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        {prompt ? (
          <ParameterForm
            key={`${prompt.title}:${meta?.fy ?? ""}:${selection?.startColumn ?? ""}`}
            prompt={prompt}
            meta={meta}
            selection={selection}
            costCentres={costCentres}
            busy={busy}
            onClose={onClose}
            onSubmit={onSubmit}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function ParameterForm({
  prompt,
  meta,
  selection,
  costCentres,
  busy,
  onClose,
  onSubmit,
}: ParameterDialogProps & { prompt: PromptSpec }) {
  const [values, setValues] = useState(() => initialValues(prompt, meta, selection, costCentres));

  return (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              const params: Record<string, string | number> = {};
              for (const field of prompt.fields) {
                const raw = values[field.name] ?? "";
                if (field.type === "month" || field.type === "percent") params[field.name] = Number(raw);
                else params[field.name] = raw;
              }
              onSubmit(params);
            }}
          >
            <DialogHeader>
              <DialogTitle>{prompt.title}</DialogTitle>
              <DialogDescription>{prompt.description}</DialogDescription>
            </DialogHeader>
            <div className="mt-4 grid gap-3">
              {prompt.fields.map((field) => (
                <div key={field.name} className="grid gap-1.5">
                  <Label htmlFor={field.name}>{field.label}</Label>
                  {field.type === "month" ? (
                    <Select value={values[field.name] ?? ""} onValueChange={(value) => value && setValues((current) => ({ ...current, [field.name]: value }))}>
                      <SelectTrigger id={field.name} className="w-full">
                        <SelectValue placeholder="Choose a month" />
                      </SelectTrigger>
                      <SelectContent>
                        {MONTHS.map((month) => (
                          <SelectItem key={month.index} value={String(month.index)}>
                            {monthHeader(meta?.fy ?? 2027, month.calendarMonth)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : field.type === "costCentre" ? (
                    <Select value={values[field.name] ?? ""} onValueChange={(value) => value && setValues((current) => ({ ...current, [field.name]: value }))}>
                      <SelectTrigger id={field.name} className="w-full">
                        <SelectValue placeholder="Choose a cost centre" />
                      </SelectTrigger>
                      <SelectContent>
                        {field.allowAll ? <SelectItem value="*">All cost centres</SelectItem> : null}
                        {costCentres.map((centre) => (
                          <SelectItem key={centre.code} value={centre.code}>
                            {centre.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <Input
                      id={field.name}
                      type={field.type === "percent" ? "number" : "text"}
                      min={field.type === "percent" ? field.min : undefined}
                      max={field.type === "percent" ? field.max : undefined}
                      step={field.type === "percent" ? "0.5" : undefined}
                      placeholder={field.type === "text" ? field.placeholder : undefined}
                      value={values[field.name] ?? ""}
                      onChange={(event) => setValues((current) => ({ ...current, [field.name]: event.target.value }))}
                    />
                  )}
                </div>
              ))}
            </div>
            <DialogFooter className="mt-4">
              <Button type="button" variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                {prompt.submitLabel ?? "Apply"}
              </Button>
            </DialogFooter>
          </form>
  );
}
