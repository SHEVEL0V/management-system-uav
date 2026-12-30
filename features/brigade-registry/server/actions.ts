"use server";

import { FieldValue } from "firebase-admin/firestore";
import { hasPermission } from "@/features/auth/access-control";
import { getCurrentUser } from "@/features/auth/server/session";
import { getActorLabel } from "@/features/auth/types";
import { getAdminFirestore } from "@/lib/firebase-admin";
import { isRecord, text } from "@/lib/validation";
import { getSerialAssetId } from "@/features/inventory/lib/ids";
import type { InventoryKind } from "@/features/inventory/types";
import type { BrigadeRegistryItem } from "@/features/brigade-registry/types";

function toIsoString(value: unknown): string | null {
  if (
    value &&
    typeof value === "object" &&
    "toDate" in value &&
    typeof (value as { toDate?: unknown }).toDate === "function"
  ) {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  return null;
}

function toBrigadeItem(
  id: string,
  data: FirebaseFirestore.DocumentData,
): BrigadeRegistryItem {
  return {
    id,
    date: String(data.date ?? ""),
    name: String(data.name ?? ""),
    nomenclatureCode: String(data.nomenclatureCode ?? ""),
    serialNumber: String(data.serialNumber ?? ""),
    type: String(data.type ?? ""),
    quantity:
      typeof data.quantity === "number" &&
      Number.isFinite(data.quantity) &&
      data.quantity > 0
        ? data.quantity
        : 1,
    unitOfMeasure: String(data.unitOfMeasure ?? "од."),
    unitName: String(data.unitName ?? ""),
    updatedAt: toIsoString(data.updatedAt),
  };
}

export async function lookupBrigadeRegistry(
  codeValue: unknown,
): Promise<{ item: BrigadeRegistryItem | null } | { error: string }> {
  const user = await getCurrentUser();
  if (!user || !hasPermission(user, "inventory.view")) {
    return { error: "Access denied." };
  }

  const code = text(codeValue, 128);
  if (!code) return { item: null };

  const normalized = code.toLocaleLowerCase("uk");
  const firestore = getAdminFirestore();
  const collection = firestore.collection("brigadeRegistry");

  const [bySerial, byCode] = await Promise.all([
    collection.where("serialNumberLower", "==", normalized).limit(1).get(),
    collection.where("nomenclatureCodeLower", "==", normalized).limit(1).get(),
  ]);

  const match = bySerial.docs[0] ?? byCode.docs[0];
  if (match) {
    return { item: toBrigadeItem(match.id, match.data()) };
  }

  // Fallback substring scan for combined codes like "70209560 - Y-70209560"
  const recent = await collection.get();
  const fallback = recent.docs.find((document) => {
    const data = document.data();
    const sn = String(data.serialNumber ?? "").toLocaleLowerCase("uk");
    const nc = String(data.nomenclatureCode ?? "").toLocaleLowerCase("uk");
    return (sn && sn === normalized) || (nc && nc.includes(normalized));
  });

  return { item: fallback ? toBrigadeItem(fallback.id, fallback.data()) : null };
}

export async function getBrigadeRegistryList(): Promise<
  { items: BrigadeRegistryItem[] } | { error: string }
> {
  const user = await getCurrentUser();
  if (!user || !hasPermission(user, "inventory.view")) {
    return { error: "Access denied." };
  }

  const snapshot = await getAdminFirestore()
    .collection("brigadeRegistry")
    .get();
  const items = snapshot.docs
    .map((document) => toBrigadeItem(document.id, document.data()))
    .sort((left, right) => right.date.localeCompare(left.date));

  return { items };
}

export async function receiveFromBrigadeRegistry(
  payload: unknown,
): Promise<{ quantity?: number; error?: string }> {
  const user = await getCurrentUser();
  if (!user || !hasPermission(user, "inventory.manage")) {
    return { error: "Access denied." };
  }
  if (!isRecord(payload)) return { error: "Invalid request." };

  const registryId = text(payload.registryId, 128);
  const kind: InventoryKind = payload.kind === "uav" ? "uav" : "component";
  const receiveMode = payload.receiveMode === "return" ? "return" : "new";
  const quantity =
    typeof payload.quantity === "number" &&
    Number.isInteger(payload.quantity) &&
    payload.quantity >= 1 &&
    payload.quantity <= 100000
      ? payload.quantity
      : 1;

  if (!registryId) return { error: "Оберіть запис із бази бригади." };

  const firestore = getAdminFirestore();
  const registrySnapshot = await firestore
    .collection("brigadeRegistry")
    .doc(registryId)
    .get();
  if (!registrySnapshot.exists) {
    return { error: "Запис у базі бригади не знайдено." };
  }

  const entry = toBrigadeItem(registrySnapshot.id, registrySnapshot.data()!);
  const performedByName = getActorLabel(user);

  // Match unit dictionary entry by name (or use normalized unitName as ID key)
  const unitsSnapshot = await firestore
    .collection("dictionaries")
    .where("kind", "==", "unit")
    .get();
  const matchedUnit = unitsSnapshot.docs.find(
    (doc) =>
      String(doc.data().name ?? "")
        .trim()
        .toLocaleLowerCase("uk") === entry.unitName.toLocaleLowerCase("uk"),
  );
  const unitId = matchedUnit ? matchedUnit.id : `brigade-unit-${entry.unitName.slice(0, 64).replace(/[^a-zA-Z0-9\u0400-\u04FF_-]/g, "_")}`;
  const unitName = matchedUnit ? String(matchedUnit.data().name) : entry.unitName;

  const itemId = `brigade-${entry.nomenclatureCode || entry.name}`
    .slice(0, 120)
    .replace(/[^a-zA-Z0-9\u0400-\u04FF_-]/g, "_");

  const movementRef = firestore.collection("stockMovements").doc();

  if (entry.serialNumber) {
    const assetRef = firestore
      .collection("inventoryAssets")
      .doc(getSerialAssetId(kind, itemId, entry.serialNumber));
    const normalizedName = entry.name.trim().toLocaleLowerCase("uk");
    const normalizedSerial = entry.serialNumber.trim().toLocaleLowerCase("uk");
    try {
      await firestore.runTransaction(async (transaction) => {
        const existing = await transaction.get(assetRef);
        if (receiveMode === "return") {
          if (!existing.exists) {
            throw new Error(
              `Серійний номер «${entry.serialNumber}» не зареєстровано як виданий.`,
            );
          }
          if (existing.data()?.state !== "issued") {
            throw new Error(
              `Серійний номер «${entry.serialNumber}» зараз не виданий підрозділу.`,
            );
          }
          transaction.update(assetRef, {
            state: "stock",
            updatedAt: FieldValue.serverTimestamp(),
          });
          transaction.create(movementRef, {
            action: "return",
            kind,
            itemId,
            itemName: entry.name,
            nomenclatureCode: entry.nomenclatureCode,
            unitId,
            unitName,
            accountingStatus: "brigade",
            quantity: 1,
            serialNumbers: [entry.serialNumber],
            performedBy: user.uid,
            performedByName,
            createdAt: FieldValue.serverTimestamp(),
          });
          return;
        }
        if (existing.exists) {
          throw new Error(
            `Позицію «${entry.name}» з СН «${entry.serialNumber}» уже прийнято на склад.`,
          );
        }
        const bySerialSnapshot = await transaction.get(
          firestore
            .collection("inventoryAssets")
            .where("serialNumber", "==", entry.serialNumber),
        );
        const duplicate = bySerialSnapshot.docs.find((doc) => {
          const data = doc.data();
          return (
            String(data.itemName ?? "")
              .trim()
              .toLocaleLowerCase("uk") === normalizedName &&
            String(data.serialNumber ?? "")
              .trim()
              .toLocaleLowerCase("uk") === normalizedSerial
          );
        });
        if (duplicate) {
          throw new Error(
            `Позицію «${entry.name}» з СН «${entry.serialNumber}» уже прийнято на склад.`,
          );
        }
        transaction.create(assetRef, {
          kind,
          itemId,
          itemName: entry.name,
          nomenclatureCode: entry.nomenclatureCode,
          itemType: entry.type,
          unitOfMeasure: entry.unitOfMeasure,
          serialNumber: entry.serialNumber,
          accountingStatus: "brigade",
          state: "stock",
          assignedUnitId: unitId,
          assignedUnitName: unitName,
          assignedDroneId: null,
          brigadeRegistryId: entry.id,
          receivedAt: FieldValue.serverTimestamp(),
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });
        transaction.create(movementRef, {
          action: "receive",
          kind,
          itemId,
          itemName: entry.name,
          nomenclatureCode: entry.nomenclatureCode,
          unitId,
          unitName,
          accountingStatus: "brigade",
          quantity: 1,
          serialNumbers: [entry.serialNumber],
          performedBy: user.uid,
          performedByName,
          createdAt: FieldValue.serverTimestamp(),
        });
      });
      return { quantity: 1 };
    } catch (error) {
      return {
        error:
          error instanceof Error
            ? error.message
            : "Не вдалося прийняти майно з бази бригади.",
      };
    }
  }

  const unitBalanceRef = firestore
    .collection("unitStockBalances")
    .doc(`${unitId}__${itemId}__brigade`);
  await firestore.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(unitBalanceRef);
    const warehouseQuantity = Number(snapshot.data()?.warehouseQuantity ?? 0);
    const issuedQuantity = Number(snapshot.data()?.quantity ?? 0);
    if (receiveMode === "return" && issuedQuantity < quantity) {
      throw new Error(
        "У вибраного підрозділу немає такої кількості для повернення.",
      );
    }
    transaction.set(
      unitBalanceRef,
      {
        unitId,
        unitName,
        componentId: itemId,
        componentName: entry.name,
        nomenclatureCode: entry.nomenclatureCode,
        itemType: entry.type,
        unitOfMeasure: entry.unitOfMeasure,
        accountingStatus: "brigade",
        quantity:
          receiveMode === "return" ? issuedQuantity - quantity : issuedQuantity,
        warehouseQuantity: warehouseQuantity + quantity,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    );
    transaction.create(movementRef, {
      action: receiveMode === "return" ? "return" : "receive",
      kind,
      itemId,
      itemName: entry.name,
      nomenclatureCode: entry.nomenclatureCode,
      unitId,
      unitName,
      accountingStatus: "brigade",
      quantity,
      serialNumbers: [],
      performedBy: user.uid,
      performedByName,
      createdAt: FieldValue.serverTimestamp(),
    });
  });

  return { quantity };
}

export async function receiveBatchFromBrigadeRegistry(payload: unknown): Promise<{
  succeeded: number;
  failed: Array<{ registryId: string; label: string; error: string }>;
  error?: string;
}> {
  const user = await getCurrentUser();
  if (!user || !hasPermission(user, "inventory.manage")) {
    return { succeeded: 0, failed: [], error: "Access denied." };
  }
  if (!isRecord(payload) || !Array.isArray(payload.items)) {
    return { succeeded: 0, failed: [], error: "Invalid request." };
  }

  const receiveMode = payload.receiveMode === "return" ? "return" : "new";
  const rawItems = payload.items.slice(0, 200);
  if (rawItems.length === 0) {
    return {
      succeeded: 0,
      failed: [],
      error: "Додайте хоча б одну позицію до пачки прийому.",
    };
  }

  let succeeded = 0;
  const failed: Array<{ registryId: string; label: string; error: string }> =
    [];

  for (const rawItem of rawItems) {
    if (!isRecord(rawItem)) continue;
    const registryId = text(rawItem.registryId, 128);
    const label = text(rawItem.label, 240) || registryId || "Невідома позиція";
    if (!registryId) {
      failed.push({
        registryId: "",
        label,
        error: "Некоректний ідентифікатор запису.",
      });
      continue;
    }

    const result = await receiveFromBrigadeRegistry({
      registryId,
      kind: rawItem.kind === "uav" ? "uav" : "component",
      receiveMode,
      quantity: rawItem.quantity,
    });

    if (result.error) {
      failed.push({ registryId, label, error: result.error });
    } else {
      succeeded += result.quantity ?? 1;
    }
  }

  return { succeeded, failed };
}
