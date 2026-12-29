export type BrigadeRegistryItem = {
  id: string;
  date: string;
  name: string;
  nomenclatureCode: string;
  serialNumber: string;
  type: string;
  unitOfMeasure: string;
  unitName: string;
  updatedAt: string | null;
};

export type RawBrigadeRegistryRow = Record<string, unknown>;
