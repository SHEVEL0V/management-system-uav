import "server-only";

import { createHash } from "node:crypto";
import type { InventoryKind } from "@/features/inventory/types";

export function getSerialAssetId(
  kind: InventoryKind,
  itemId: string,
  serialNumber: string,
): string {
  return createHash("sha256")
    .update(`${kind}\0${itemId}\0${serialNumber}`)
    .digest("hex");
}
