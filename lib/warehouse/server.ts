import { createWarehouse } from "@/lib/warehouse/factory";
import type { Warehouse } from "@/lib/warehouse/types";

const globalForWarehouse = globalThis as unknown as { fylineWarehouse?: Warehouse };

export function getWarehouse(): Warehouse {
  if (!globalForWarehouse.fylineWarehouse) {
    globalForWarehouse.fylineWarehouse = createWarehouse();
  }
  return globalForWarehouse.fylineWarehouse;
}
