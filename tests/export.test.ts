import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { buildXlsx } from "@/lib/export/xlsx";

describe("xlsx export", () => {
  it("writes values and formulas that Excel can recalculate", async () => {
    const bytes = await buildXlsx({
      sheetName: "FY2027",
      columnWidths: [240, 90],
      rows: [
        [
          { value: "Harbour & Co", formula: null, bold: true },
          { value: null, formula: null },
        ],
        [
          { value: "Product sales", formula: null },
          { value: null, formula: "=SUM(B3:B4)", format: '$#,##0;($#,##0);"–"', align: "right" },
        ],
      ],
    });
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(bytes as unknown as ExcelJS.Buffer);
    const sheet = workbook.getWorksheet("FY2027");
    expect(sheet?.getCell("A1").value).toBe("Harbour & Co");
    expect(sheet?.getCell("B2").value).toEqual({ formula: "SUM(B3:B4)" });
    expect(sheet?.getCell("B2").numFmt).toContain("#,##0");
  });
});
