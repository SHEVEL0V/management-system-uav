import type { AccountingStatus } from "@/features/dictionaries/types";

export type InventoryKind = "component" | "uav";
export type InventoryState = "stock" | "issued" | "installed";

export type InventoryAsset = {
  id: string;
  kind: InventoryKind;
  itemId: string;
  itemName: string;
  serialNumber: string;
  accountingStatus: AccountingStatus;
  state: InventoryState;
  assignedUnitId: string | null;
  assignedUnitName?: string | null;
  assignedDroneId: string | null;
  modelId?: string;
  stackName?: string;
  stackId?: string;
  batchId?: string;
  firmwareVersion?: string;
};

export type StockBalance = {
  componentId: string;
  componentName: string;
  quantity: number;
  accountingStatus: AccountingStatus;
};

export type UnitStockBalance = {
  id: string;
  unitId: string;
  unitName: string;
  componentId: string;
  componentName: string;
  accountingStatus: AccountingStatus;
  quantity: number;
};
