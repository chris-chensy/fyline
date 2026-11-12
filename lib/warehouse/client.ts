import type { QueryName, QueryParam } from "@/lib/warehouse/types";

export async function warehouseQuery<T extends object>(
  query: QueryName,
  params: Record<string, QueryParam> = {},
): Promise<T[]> {
  const response = await fetch("/api/warehouse", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ query, params }),
  });
  const body = (await response.json().catch(() => ({}))) as { rows?: T[]; error?: string };
  if (!response.ok) {
    throw new Error(body.error || `Warehouse query failed (${response.status}).`);
  }
  return body.rows ?? [];
}
