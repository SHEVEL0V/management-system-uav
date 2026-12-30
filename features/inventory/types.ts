import type { AccountingStatus } from "@/features/dictionaries/types";

export type InventoryKind = "component" | "uav";
export type InventoryState = "stock" | "issued" | "installed";

export type InventoryAsset = {
  id: string;
  kind: InventoryKind;
  itemId: string;
  itemName: string;
  nomenclatureCode?: string;
  itemType?: string;
  unitOfMeasure?: string;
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
  receivedAt?: string | null;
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
  nomenclatureCode?: string;
  itemType?: string;
  unitOfMeasure?: string;
  accountingStatus: AccountingStatus;
  quantity: number;
  warehouseQuantity: number;
  updatedAt?: string | null;
};

export type StockMovementSummary = {
  id: string;
  action: string;
  kind: InventoryKind;
  itemName: string;
  unitName: string | null;
  accountingStatus: AccountingStatus;
  quantity: number;
  serialNumbers: string[];
  performedByName: string;
  createdAt: string | null;
};

export type QualityStatRow = {
  modelName: string;
  accountingStatus: AccountingStatus;
  installedCount: number;
  removedCount: number;
};
