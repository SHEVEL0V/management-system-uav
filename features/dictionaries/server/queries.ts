import "server-only";

import { getAdminFirestore } from "@/lib/firebase-admin";
import { isRecord } from "@/lib/validation";
import {
  dictionaryKinds,
  normalizeAccountingStatus,
  type DictionaryKind,
  type DictionaryRecord,
  type StackComponentSource,
} from "@/features/dictionaries/types";

export function toDictionaryRecord(
  id: string,
  data: FirebaseFirestore.DocumentData,
): DictionaryRecord {
  const kind = dictionaryKinds.find((candidate) => candidate === data.kind);
  if (!kind) throw new Error("Stored dictionary entry has an invalid kind.");
  const simpleKind =
    kind === "unit" ||
    kind === "workType" ||
    kind === "category" ||
    kind === "firmwareVersion";
  return {
    id,
    kind: kind as DictionaryKind,
    name: String(data.name ?? ""),
    nomenclatureCode:
      simpleKind || kind === "stack" ? "" : String(data.nomenclatureCode ?? ""),
    category: simpleKind ? "" : String(data.category ?? ""),
    accountingStatus: normalizeAccountingStatus(data.accountingStatus),
    trackingMode:
      data.trackingMode === "serialized" || data.trackingMode === "quantity"
        ? data.trackingMode
        : null,
    note: String(data.note ?? ""),
    active: data.active !== false,
    ...(typeof data.modelId === "string" ? { modelId: data.modelId } : {}),
    ...(Array.isArray(data.components)
      ? {
          components: data.components
            .filter(
              (component) =>
                isRecord(component) &&
                typeof component.componentId === "string" &&
                Number.isInteger(component.quantity),
            )
            .map((component) => ({
              componentId: component.componentId as string,
              quantity: component.quantity as number,
              firmwareVersion:
                typeof component.firmwareVersion === "string"
                  ? component.firmwareVersion
                  : "",
              source:
                component.source === "additional"
                  ? ("additional" as StackComponentSource)
                  : ("factory" as StackComponentSource),
            })),
        }
      : {}),
  };
}

export async function loadDictionary(
  kind: DictionaryKind,
  sortByName = false,
): Promise<DictionaryRecord[]> {
  const snapshot = await getAdminFirestore()
    .collection("dictionaries")
    .where("kind", "==", kind)
    .get();
  const docs = sortByName
    ? [...snapshot.docs].sort((left, right) =>
        String(left.data().name).localeCompare(String(right.data().name), "uk"),
      )
    : snapshot.docs;
  return docs.map((document) =>
    toDictionaryRecord(document.id, document.data()),
  );
}
