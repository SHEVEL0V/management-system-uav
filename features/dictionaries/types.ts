export const dictionaryKinds = [
  "component",
  "uavModel",
  "unit",
  "stack",
] as const;

export type DictionaryKind = (typeof dictionaryKinds)[number];
export type AccountingStatus = "tracked" | "brigade";
export type TrackingMode = "serialized" | "quantity";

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
    position: string;
  }>;
};
