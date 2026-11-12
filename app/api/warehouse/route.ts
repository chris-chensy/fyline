import { NextRequest } from "next/server";
import { z } from "zod";
import { getWarehouse } from "@/lib/warehouse/server";
import { QUERY_NAMES, WarehouseError, type QueryName, type QueryParam } from "@/lib/warehouse/types";

const bodySchema = z.object({
  query: z.string(),
  params: z.record(z.string(), z.union([z.string(), z.number(), z.null()])).optional(),
});

export async function POST(request: NextRequest) {
  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return Response.json({ error: "Expected a JSON body with a query name and parameters." }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return Response.json({ error: "Query requests must be { query, params }. SQL text is not accepted." }, { status: 400 });
  }
  if (!QUERY_NAMES.includes(parsed.data.query as QueryName)) {
    return Response.json(
      { error: `Unknown warehouse query "${parsed.data.query}". Use a named query from the catalog.` },
      { status: 400 },
    );
  }

  try {
    const rows = await getWarehouse().run(parsed.data.query as QueryName, parsed.data.params as Record<string, QueryParam> | undefined);
    return Response.json({ rows });
  } catch (error) {
    const status = error instanceof WarehouseError ? error.status : 500;
    const message = error instanceof Error ? error.message : "Warehouse query failed.";
    return Response.json({ error: message }, { status });
  }
}
