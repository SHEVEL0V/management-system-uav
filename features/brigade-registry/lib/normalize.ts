import "server-only";

import { createHash } from "node:crypto";
import { isRecord } from "@/lib/validation";

export type NormalizedBrigadeRow = {
  id: string;
  date: string;
  name: string;
  nomenclatureCode: string;
  serialNumber: string;
  type: string;
  unitOfMeasure: string;
  unitName: string;
};

function readField(row: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const value = row[key];
    if (typeof value === "string") {
      const trimmed = value.trim();
      if (trimmed) return trimmed;
    } else if (typeof value === "number" && Number.isFinite(value)) {
      return String(value);
    }
  }
  return "";
}

export function normalizeBrigadeRow(
  input: unknown,
): NormalizedBrigadeRow | null {
  if (!isRecord(input)) return null;

  const date = readField(input, ["date", "Дата", "Date"]).slice(0, 64);
  const name = readField(input, ["name", "Назва", "Name"]).slice(0, 240);
  const nomenclatureCode = readField(input, [
    "nomenclatureCode",
    "Номенклатурний код",
    "Код",
    "code",
  ]).slice(0, 128);
  const serialNumber = readField(input, [
    "serialNumber",
    "Серійний номер",
    "Інв. №",
    "СН",
    "serial",
  ]).slice(0, 128);
  const type = readField(input, ["type", "Тип", "Type"]).slice(0, 160);
  const unitOfMeasure =
    readField(input, ["unitOfMeasure", "Од.", "Одиниця", "uom"]).slice(0, 32) ||
    "од.";
  const unitName = readField(input, ["unitName", "Підрозділ", "unit"]).slice(
    0,
    200,
  );

  if (!name || !unitName) return null;

  const idSource = serialNumber
    ? `sn\0${nomenclatureCode}\0${serialNumber}`
    : `code\0${nomenclatureCode}\0${name}\0${unitName}\0${date}`;
  const id = createHash("sha256").update(idSource).digest("hex");

  return {
    id,
    date,
    name,
    nomenclatureCode,
    serialNumber,
    type,
    unitOfMeasure,
    unitName,
  };
}
