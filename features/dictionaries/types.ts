export const dictionaryKinds = [
  "component",
  "uavModel",
  "unit",
  "stack",
  "workType",
  "category",
  "firmwareVersion",
] as const;

export type DictionaryKind = (typeof dictionaryKinds)[number];
export type AccountingStatus = "brigade" | "procurement" | "volunteers";

export const accountingStatusLabels: Record<AccountingStatus, string> = {
  brigade: "Бригада",
  procurement: "Закупівля",
  volunteers: "Волонтери",
};
export type TrackingMode = "serialized" | "quantity";
export type StackComponentSource = "factory" | "additional";

export function normalizeAccountingStatus(
  value: unknown,
): AccountingStatus | null {
  if (
    value === "brigade" ||
    value === "procurement" ||
    value === "volunteers"
  ) {
    return value;
  }
  if (value === "tracked") return "procurement";
  if (value === "Виробник") return "procurement";
  if (value === "На обліку") return "procurement";
  if (value === "Бригадне майно") return "brigade";
  return null;
}

export type DictionaryRecord = {
  id: string;
  kind: DictionaryKind;
  name: string;
  nomenclatureCode: string;
  category: string;
  accountingStatus: AccountingStatus | null;
  trackingMode: TrackingMode | null;
  note: string;
  active: boolean;
  modelId?: string;
  components?: Array<{
    componentId: string;
    quantity: number;
    firmwareVersion: string;
    source: StackComponentSource;
  }>;
};
