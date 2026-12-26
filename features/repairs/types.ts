import type { DictionaryRecord } from "@/features/dictionaries/types";
import type { InventoryAsset } from "@/features/inventory/types";

export type MaintenanceEvent = {
  id: string;
  droneId: string;
  droneSerial: string;
  eventType: "work" | "install" | "remove" | "firmware";
  workType: string;
  details: string;
  componentName: string | null;
  componentSerial: string | null;
  firmwareVersion: string | null;
  requiresQualityAct: boolean;
  performedBy: string;
  performedByName: string;
  createdAt: string | null;
};

export type InstalledComponent = {
  componentId: string;
  componentName: string;
  quantity: number;
};

export type RepairPageData = {
  assets: InventoryAsset[];
  components: DictionaryRecord[];
  events: MaintenanceEvent[];
  installedComponents: InstalledComponent[];
};
