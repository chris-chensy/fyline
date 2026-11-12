import ExcelJS from "exceljs";

export interface ExportCell {
  value: string | number | null;
  formula: string | null;
  background?: string | null;
  color?: string | null;
  bold?: boolean;
  format?: string | null;
  align?: "left" | "center" | "right";
}

function argb(color: string | null | undefined): string | undefined {
  if (!color) return undefined;
  const hex = color.trim().replace("#", "");
  if (!/^[0-9a-fA-F]{6}$/.test(hex)) return undefined;
  return `FF${hex.toUpperCase()}`;
}

export async function buildXlsx(options: {
  sheetName: string;
  rows: ExportCell[][];
  columnWidths: number[];
  freezeRows?: number;
  freezeCols?: number;
}): Promise<Uint8Array> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Fyline";
  workbook.created = new Date();
  const sheet = workbook.addWorksheet(options.sheetName.slice(0, 31) || "FY");
  options.rows.forEach((row, rowIndex) => {
    row.forEach((cell, colIndex) => {
      const target = sheet.getCell(rowIndex + 1, colIndex + 1);
      if (cell.formula) {
        target.value = { formula: cell.formula.replace(/^=/, "") };
      } else if (cell.value != null) {
        target.value = cell.value;
      }
      const fill = argb(cell.background);
      if (fill) {
        target.fill = { type: "pattern", pattern: "solid", fgColor: { argb: fill } };
      }
      const fontColor = argb(cell.color);
      if (cell.bold || fontColor) {
        target.font = {
          bold: Boolean(cell.bold),
          color: fontColor ? { argb: fontColor } : undefined,
          name: "Calibri",
          size: rowIndex === 0 ? 16 : 11,
        };
      }
      if (cell.format) target.numFmt = cell.format;
      if (cell.align) target.alignment = { horizontal: cell.align, vertical: "middle" };
    });
  });
  options.columnWidths.forEach((width, index) => {
    sheet.getColumn(index + 1).width = Math.max(8, Math.round(width / 7.5));
  });
  sheet.views = [
    {
      state: "frozen",
      xSplit: options.freezeCols ?? 1,
      ySplit: options.freezeRows ?? 3,
    },
  ];
  const raw = await workbook.xlsx.writeBuffer();
  return raw instanceof Uint8Array ? new Uint8Array(raw) : new Uint8Array(raw);
}
