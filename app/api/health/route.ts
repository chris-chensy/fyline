import { connection } from "next/server";
import { getWarehouse } from "@/lib/warehouse/server";
import type { FinancialYearRow } from "@/lib/warehouse/types";

export async function GET() {
  await connection();
  try {
    const warehouse = getWarehouse();
    const years = await warehouse.run<FinancialYearRow>("financialYears", {});
    return Response.json({
      ok: true,
      driver: warehouse.driver,
      financialYears: years.map((row) => row.fy),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Warehouse unavailable.";
    return Response.json({ ok: false, error: message }, { status: 503 });
  }
}
