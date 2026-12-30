"use server";

import { FieldValue } from "firebase-admin/firestore";
import { hasPermission } from "@/features/auth/access-control";
import { getCurrentUser } from "@/features/auth/server/session";
import { getActorLabel } from "@/features/auth/types";
import { getAdminFirestore } from "@/lib/firebase-admin";
import { isRecord, text } from "@/lib/validation";
import { loadDictionary } from "@/features/dictionaries/server/queries";
import {
  type AccountingStatus,
  type DictionaryRecord,
} from "@/features/dictionaries/types";
import { normalizeAccountingStatus } from "@/features/dictionaries/types";
import { getSerialAssetId } from "@/features/inventory/lib/ids";
import type {
  InventoryAsset,
  InventoryKind,
  InventoryState,
  QualityStatRow,
  StockBalance,
  StockMovementSummary,
  UnitStockBalance,
} from "@/features/inventory/types";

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

function toInventoryAsset(
  id: string,
  data: FirebaseFirestore.DocumentData,
): InventoryAsset | null {
  if (
    (data.kind !== "component" && data.kind !== "uav") ||
    (data.state !== "stock" &&
      data.state !== "issued" &&
      data.state !== "installed")
  ) {
    return null;
  }
  return {
    id,
    kind: data.kind as InventoryKind,
    itemId: String(data.itemId ?? ""),
    itemName: String(data.itemName ?? ""),
    ...(typeof data.nomenclatureCode === "string"
      ? { nomenclatureCode: data.nomenclatureCode }
      : {}),
    ...(typeof data.itemType === "string" ? { itemType: data.itemType } : {}),
    ...(typeof data.unitOfMeasure === "string"
      ? { unitOfMeasure: data.unitOfMeasure }
      : {}),
    serialNumber: String(data.serialNumber ?? ""),
    accountingStatus:
      normalizeAccountingStatus(data.accountingStatus) ?? "brigade",
    state: data.state as InventoryState,
    assignedUnitId:
      typeof data.assignedUnitId === "string" ? data.assignedUnitId : null,
    assignedUnitName:
      typeof data.assignedUnitName === "string"
        ? data.assignedUnitName
        : null,
    assignedDroneId:
      typeof data.assignedDroneId === "string" ? data.assignedDroneId : null,
    ...(typeof data.modelId === "string" ? { modelId: data.modelId } : {}),
    ...(typeof data.stackName === "string"
      ? { stackName: data.stackName }
      : {}),
    ...(typeof data.stackId === "string" ? { stackId: data.stackId } : {}),
    ...(typeof data.batchId === "string" ? { batchId: data.batchId } : {}),
    ...(typeof data.firmwareVersion === "string"
      ? { firmwareVersion: data.firmwareVersion }
      : {}),
    receivedAt: toIsoString(data.receivedAt) ?? toIsoString(data.createdAt),
  };
}

async function loadInventory() {
  const firestore = getAdminFirestore();
  const [assets, balances, unitBalances, movementsSnapshot, eventsSnapshot] =
    await Promise.all([
      firestore.collection("inventoryAssets").get(),
      firestore.collection("stockBalances").get(),
      firestore.collection("unitStockBalances").get(),
      firestore
        .collection("stockMovements")
        .orderBy("createdAt", "desc")
        .limit(200)
        .get(),
      firestore.collection("maintenanceEvents").get(),
    ]);

  const mappedAssets = assets.docs
    .map((document) => toInventoryAsset(document.id, document.data()))
    .filter((asset): asset is InventoryAsset => asset !== null);

  const uavModelById = new Map(
    mappedAssets
      .filter((asset) => asset.kind === "uav")
      .map((asset) => [asset.id, asset.itemName]),
  );

  const statsMap = new Map<string, QualityStatRow>();
  for (const document of eventsSnapshot.docs) {
    const data = document.data();
    const eventType = data.eventType;
    if (eventType !== "install" && eventType !== "remove") continue;
    const modelName =
      typeof data.droneModelName === "string" && data.droneModelName
        ? data.droneModelName
        : uavModelById.get(String(data.droneId ?? "")) ?? "Невідома модель";
    const accountingStatus =
      normalizeAccountingStatus(data.accountingStatus) ?? "brigade";
    const quantity =
      typeof data.quantity === "number" && Number.isFinite(data.quantity)
        ? data.quantity
        : 1;
    const key = `${modelName}\0${accountingStatus}`;
    const current = statsMap.get(key) ?? {
      modelName,
      accountingStatus,
      installedCount: 0,
      removedCount: 0,
    };
    if (eventType === "install") {
      current.installedCount += quantity;
    } else {
      current.removedCount += quantity;
    }
    statsMap.set(key, current);
  }

  return {
    assets: mappedAssets,
    balances: balances.docs
      .map(
        (document): StockBalance => ({
          componentId: document.id,
          componentName: String(document.get("componentName") ?? ""),
          quantity: Number(document.get("quantity") ?? 0),
          accountingStatus:
            normalizeAccountingStatus(document.get("accountingStatus")) ??
            "brigade",
        }),
      )
      .filter((balance) => balance.quantity > 0),
    unitBalances: unitBalances.docs.map(
      (document): UnitStockBalance => ({
        id: document.id,
        unitId: String(document.get("unitId") ?? ""),
        unitName: String(document.get("unitName") ?? ""),
        componentId: String(document.get("componentId") ?? ""),
        componentName: String(document.get("componentName") ?? ""),
        nomenclatureCode:
          typeof document.get("nomenclatureCode") === "string"
            ? String(document.get("nomenclatureCode"))
            : "",
        itemType:
          typeof document.get("itemType") === "string"
            ? String(document.get("itemType"))
            : "",
        unitOfMeasure:
          typeof document.get("unitOfMeasure") === "string"
            ? String(document.get("unitOfMeasure"))
            : "од.",
        accountingStatus:
          normalizeAccountingStatus(document.get("accountingStatus")) ??
          "brigade",
        quantity: Number(document.get("quantity") ?? 0),
        warehouseQuantity: Number(document.get("warehouseQuantity") ?? 0),
        updatedAt: toIsoString(document.get("updatedAt")),
      }),
    ),
    movements: movementsSnapshot.docs.map(
      (document): StockMovementSummary => {
        const data = document.data();
        return {
          id: document.id,
          action: String(data.action ?? ""),
          kind: data.kind === "uav" ? "uav" : "component",
          itemName: String(data.itemName ?? ""),
          unitName: typeof data.unitName === "string" ? data.unitName : null,
          accountingStatus:
            normalizeAccountingStatus(data.accountingStatus) ?? "brigade",
          quantity: Number(data.quantity ?? 0),
          serialNumbers: Array.isArray(data.serialNumbers)
            ? data.serialNumbers.filter(
                (serial): serial is string => typeof serial === "string",
              )
            : [],
          performedByName: String(data.performedByName ?? ""),
          createdAt: toIsoString(data.createdAt),
        };
      },
    ),
    qualityStats: Array.from(statsMap.values()).sort(
      (left, right) =>
        left.modelName.localeCompare(right.modelName, "uk") ||
        left.accountingStatus.localeCompare(right.accountingStatus),
    ),
  };
}

export async function getInventoryPageData(): Promise<
  | {
      inventory: Awaited<ReturnType<typeof loadInventory>>;
      components: DictionaryRecord[];
      models: DictionaryRecord[];
      units: DictionaryRecord[];
    }
  | { error: string }
> {
  const user = await getCurrentUser();
  if (!user || !hasPermission(user, "inventory.view")) {
    return { error: "Access denied." };
  }

  const [inventory, components, models, units] = await Promise.all([
    loadInventory(),
    loadDictionary("component"),
    loadDictionary("uavModel"),
    loadDictionary("unit"),
  ]);
  return { inventory, components, models, units };
}

export async function getDroneAssets(): Promise<
  { assets: InventoryAsset[] } | { error: string }
> {
  const user = await getCurrentUser();
  if (!user || !hasPermission(user, "drones.view")) {
    return { error: "Access denied." };
  }
  const snapshot = await getAdminFirestore()
    .collection("inventoryAssets")
    .where("kind", "==", "uav")
    .get();
  const assets = snapshot.docs
    .map((document) => toInventoryAsset(document.id, document.data()))
    .filter((asset): asset is InventoryAsset => asset !== null);
  return { assets };
}

class InventoryError extends Error {}

export async function recordInventoryMovement(
  payload: unknown,
): Promise<{ quantity?: number; error?: string }> {
  const user = await getCurrentUser();
  if (!user || !hasPermission(user, "inventory.manage")) {
    return { error: "Access denied." };
  }
  if (
    !isRecord(payload) ||
    (payload.action !== "receive" && payload.action !== "issue") ||
    (payload.kind !== "component" && payload.kind !== "uav")
  ) {
    return { error: "Invalid stock operation." };
  }

  const itemId = text(payload.itemId, 128);
  if (!itemId) return { error: "Оберіть номенклатуру." };

  const unitId = text(payload.unitId, 128);
  if (!unitId) {
    return {
      error: "Обов’язково оберіть підрозділ, за яким обліковується майно.",
    };
  }

  const kind: InventoryKind = payload.kind;
  const action = payload.action;
  const receiveMode = payload.receiveMode === "return" ? "return" : "new";
  const firestore = getAdminFirestore();
  const [dictionary, unit] = await Promise.all([
    firestore.collection("dictionaries").doc(itemId).get(),
    firestore.collection("dictionaries").doc(unitId).get(),
  ]);
  const expectedDictionaryKind = kind === "uav" ? "uavModel" : "component";
  if (
    !dictionary.exists ||
    dictionary.data()?.kind !== expectedDictionaryKind ||
    dictionary.data()?.active === false
  ) {
    return { error: "Номенклатуру не знайдено." };
  }
  if (
    !unit.exists ||
    unit.data()?.kind !== "unit" ||
    unit.data()?.active === false
  ) {
    return { error: "Підрозділ не знайдено." };
  }

  const item = dictionary.data()!;
  const itemName = String(item.name);
  const unitName = String(unit.data()?.name);
  const requestedStatus = normalizeAccountingStatus(payload.accountingStatus);
  const accountingStatus: AccountingStatus =
    requestedStatus ??
    normalizeAccountingStatus(item.accountingStatus) ??
    "volunteers";
  if (
    action === "receive" &&
    receiveMode === "new" &&
    accountingStatus === "brigade"
  ) {
    return {
      error:
        "Майно з типом обліку «Бригада» приймається через пошук у базі бригади. Для позицій зі словника оберіть «Волонтери» або «Закупівля».",
    };
  }
  const isSerialized = kind === "uav" || item.trackingMode === "serialized";
  const performedByName = getActorLabel(user);

  const movementRef = firestore.collection("stockMovements").doc();
  const movementBase = {
    action: action === "receive" && receiveMode === "return" ? "return" : action,
    kind,
    itemId,
    itemName,
    unitId,
    unitName,
    accountingStatus,
    performedBy: user.uid,
    performedByName,
    createdAt: FieldValue.serverTimestamp(),
  };

  try {
    if (isSerialized) {
      if (
        !Array.isArray(payload.serialNumbers) ||
        !payload.serialNumbers.every(
          (serial): serial is string => typeof serial === "string",
        )
      ) {
        return { error: "Серійні номери мають бути текстом." };
      }
      const serialNumbers = payload.serialNumbers.map((serial) => serial.trim());
      if (
        serialNumbers.length === 0 ||
        serialNumbers.length > 100 ||
        serialNumbers.some((serial) => !serial || serial.length > 128) ||
        new Set(serialNumbers).size !== serialNumbers.length
      ) {
        return { error: "Вкажіть до 100 унікальних серійних номерів." };
      }

      const assetRefs = serialNumbers.map((serialNumber) =>
        firestore
          .collection("inventoryAssets")
          .doc(getSerialAssetId(kind, itemId, serialNumber)),
      );
      await firestore.runTransaction(async (transaction) => {
        const snapshots = await Promise.all(
          assetRefs.map((reference) => transaction.get(reference)),
        );
        if (action === "issue") {
          for (let index = 0; index < snapshots.length; index++) {
            const snapshot = snapshots[index];
            const serial = serialNumbers[index];
            if (!snapshot.exists || snapshot.data()?.state !== "stock") {
              throw new InventoryError(
                `Серійний номер «${serial}» відсутній на складі.`,
              );
            }
            const assignedUnitId = snapshot.data()?.assignedUnitId;
            if (assignedUnitId && assignedUnitId !== unitId) {
              throw new InventoryError(
                `Серійний номер «${serial}» закріплений за іншим підрозділом (${snapshot.data()?.assignedUnitName || assignedUnitId}).`,
              );
            }
          }
          snapshots.forEach((_, index) => {
            transaction.update(assetRefs[index], {
              state: "issued" satisfies InventoryState,
              assignedUnitId: unitId,
              assignedUnitName: unitName,
              updatedAt: FieldValue.serverTimestamp(),
            });
          });
        } else {
          for (let index = 0; index < snapshots.length; index++) {
            const snapshot = snapshots[index];
            const serial = serialNumbers[index];
            if (!snapshot.exists) {
              if (receiveMode === "return") {
                throw new InventoryError(
                  `Серійний номер «${serial}» не зареєстровано для повернення.`,
                );
              }
              continue;
            }
            if (snapshot.data()?.state !== "issued") {
              throw new InventoryError(
                `Серійний номер «${serial}» уже знаходиться на складі або встановлений.`,
              );
            }
            if (
              snapshot.data()?.assignedUnitId &&
              snapshot.data()?.assignedUnitId !== unitId
            ) {
              throw new InventoryError(
                `Серійний номер «${serial}» належить іншому підрозділу (${snapshot.data()?.assignedUnitName || snapshot.data()?.assignedUnitId}).`,
              );
            }
          }
          snapshots.forEach((snapshot, index) => {
            if (!snapshot.exists) {
              transaction.create(assetRefs[index], {
                kind,
                itemId,
                itemName,
                serialNumber: serialNumbers[index],
                accountingStatus,
                state: "stock",
                assignedUnitId: unitId,
                assignedUnitName: unitName,
                assignedDroneId: null,
                receivedAt: FieldValue.serverTimestamp(),
                createdAt: FieldValue.serverTimestamp(),
                updatedAt: FieldValue.serverTimestamp(),
              });
              return;
            }
            transaction.update(assetRefs[index], {
              state: "stock" satisfies InventoryState,
              assignedUnitId: unitId,
              assignedUnitName: unitName,
              updatedAt: FieldValue.serverTimestamp(),
            });
          });
        }
        transaction.create(movementRef, {
          ...movementBase,
          quantity: serialNumbers.length,
          serialNumbers,
        });
      });
      return { quantity: serialNumbers.length };
    }

    const quantity = payload.quantity;
    if (
      typeof quantity !== "number" ||
      !Number.isInteger(quantity) ||
      quantity < 1 ||
      quantity > 100000
    ) {
      return { error: "Вкажіть кількість від 1 до 100000." };
    }

    const optionalSerials = Array.isArray(payload.serialNumbers)
      ? Array.from(
          new Set(
            payload.serialNumbers
              .filter((serial): serial is string => typeof serial === "string")
              .map((serial) => serial.trim())
              .filter(Boolean),
          ),
        )
      : [];
    if (
      optionalSerials.length > 100 ||
      optionalSerials.some((serial) => serial.length > 128)
    ) {
      return { error: "Вкажіть до 100 коректних серійних номерів." };
    }

    const unitBalanceRef = firestore
      .collection("unitStockBalances")
      .doc(`${unitId}__${itemId}__${accountingStatus}`);
    const legacyBalanceRef = firestore
      .collection("unitStockBalances")
      .doc(`${unitId}__${itemId}`);
    await firestore.runTransaction(async (transaction) => {
      const [scopedSnapshot, legacySnapshot] = await Promise.all([
        transaction.get(unitBalanceRef),
        transaction.get(legacyBalanceRef),
      ]);
      const useLegacy =
        !scopedSnapshot.exists &&
        legacySnapshot.exists &&
        (normalizeAccountingStatus(legacySnapshot.data()?.accountingStatus) ??
          "brigade") === accountingStatus;
      const targetRef = useLegacy ? legacyBalanceRef : unitBalanceRef;
      const targetSnapshot = useLegacy ? legacySnapshot : scopedSnapshot;
      const issuedQuantity = Number(targetSnapshot.data()?.quantity ?? 0);
      const warehouseQuantity = Number(
        targetSnapshot.data()?.warehouseQuantity ?? 0,
      );
      const amount = quantity;

      let nextWarehouse = warehouseQuantity;
      let nextIssued = issuedQuantity;
      if (action === "receive") {
        if (receiveMode === "return") {
          if (issuedQuantity < amount) {
            throw new InventoryError(
              "У вибраного підрозділу немає такої кількості для повернення за цим обліком.",
            );
          }
          nextIssued = issuedQuantity - amount;
        }
        nextWarehouse = warehouseQuantity + amount;
      } else {
        if (warehouseQuantity < amount) {
          throw new InventoryError(
            "Недостатній залишок на складі для вибраного підрозділу та обліку.",
          );
        }
        nextWarehouse = warehouseQuantity - amount;
        nextIssued = issuedQuantity + amount;
      }

      transaction.set(
        targetRef,
        {
          unitId,
          unitName,
          componentId: itemId,
          componentName: itemName,
          accountingStatus,
          quantity: nextIssued,
          warehouseQuantity: nextWarehouse,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true },
      );
      transaction.create(movementRef, {
        ...movementBase,
        quantity,
        ...(optionalSerials.length > 0
          ? { serialNumbers: optionalSerials }
          : {}),
      });
    });
    return { quantity };
  } catch (error) {
    if (error instanceof InventoryError) return { error: error.message };
    throw error;
  }
}

export async function issueAssetsBySerials(
  payload: unknown,
): Promise<{ quantity?: number; error?: string }> {
  const user = await getCurrentUser();
  if (!user || !hasPermission(user, "inventory.manage")) {
    return { error: "Access denied." };
  }
  if (!isRecord(payload) || !Array.isArray(payload.serialNumbers)) {
    return { error: "Вкажіть серійні номери для видачі." };
  }

  const serialNumbers = Array.from(
    new Set(
      payload.serialNumbers
        .filter((s): s is string => typeof s === "string")
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  );
  if (
    serialNumbers.length === 0 ||
    serialNumbers.length > 100 ||
    serialNumbers.some((s) => s.length > 128)
  ) {
    return { error: "Вкажіть від 1 до 100 коректних серійних номерів." };
  }

  const firestore = getAdminFirestore();
  const stockSnapshot = await firestore
    .collection("inventoryAssets")
    .where("state", "==", "stock")
    .get();

  const bySerial = new Map<
    string,
    { id: string; data: FirebaseFirestore.DocumentData }
  >();
  for (const doc of stockSnapshot.docs) {
    const data = doc.data();
    const sn = String(data.serialNumber ?? "")
      .trim()
      .toLocaleLowerCase("uk");
    if (sn && !bySerial.has(sn)) {
      bySerial.set(sn, { id: doc.id, data });
    }
  }

  const missing = serialNumbers.filter(
    (s) => !bySerial.has(s.toLocaleLowerCase("uk")),
  );
  if (missing.length > 0) {
    return {
      error: `Не знайдено на складі майстерні: ${missing.join(", ")}.`,
    };
  }

  const performedByName = getActorLabel(user);
  const refs = serialNumbers.map((s) =>
    firestore
      .collection("inventoryAssets")
      .doc(bySerial.get(s.toLocaleLowerCase("uk"))!.id),
  );

  try {
    await firestore.runTransaction(async (transaction) => {
      const snapshots = await Promise.all(
        refs.map((ref) => transaction.get(ref)),
      );
      for (let i = 0; i < snapshots.length; i++) {
        const snap = snapshots[i];
        if (!snap.exists || snap.data()?.state !== "stock") {
          throw new InventoryError(
            `Серійний номер «${serialNumbers[i]}» уже відсутній на складі.`,
          );
        }
      }
      snapshots.forEach((snap, i) => {
        const data = snap.data()!;
        transaction.update(refs[i], {
          state: "issued" satisfies InventoryState,
          updatedAt: FieldValue.serverTimestamp(),
        });
        transaction.create(firestore.collection("stockMovements").doc(), {
          action: "issue",
          kind: data.kind === "uav" ? "uav" : "component",
          itemId: String(data.itemId ?? ""),
          itemName: String(data.itemName ?? ""),
          unitId:
            typeof data.assignedUnitId === "string"
              ? data.assignedUnitId
              : null,
          unitName:
            typeof data.assignedUnitName === "string"
              ? data.assignedUnitName
              : null,
          accountingStatus:
            normalizeAccountingStatus(data.accountingStatus) ?? "brigade",
          quantity: 1,
          serialNumbers: [String(data.serialNumber ?? serialNumbers[i])],
          performedBy: user.uid,
          performedByName,
          createdAt: FieldValue.serverTimestamp(),
        });
      });
    });
    return { quantity: serialNumbers.length };
  } catch (error) {
    if (error instanceof InventoryError) return { error: error.message };
    throw error;
  }
}

export async function reconcileUnassignedBalance(
  payload: unknown,
): Promise<{ status?: "updated"; error?: string }> {
  const user = await getCurrentUser();
  if (!user || !hasPermission(user, "inventory.manage")) {
    return { error: "Access denied." };
  }
  if (!isRecord(payload)) return { error: "Invalid request." };

  const componentId = text(payload.componentId, 128);
  const unitId = text(payload.unitId, 128);
  const quantity = payload.quantity;
  if (
    !componentId ||
    !unitId ||
    typeof quantity !== "number" ||
    !Number.isInteger(quantity) ||
    quantity < 1 ||
    quantity > 100000
  ) {
    return { error: "Вкажіть комплектуючу, підрозділ і коректну кількість." };
  }

  const firestore = getAdminFirestore();
  const unitSnapshot = await firestore.collection("dictionaries").doc(unitId).get();
  if (
    !unitSnapshot.exists ||
    unitSnapshot.data()?.kind !== "unit" ||
    unitSnapshot.data()?.active === false
  ) {
    return { error: "Підрозділ не знайдено." };
  }
  const unitName = String(unitSnapshot.data()?.name);

  const legacyRef = firestore.collection("stockBalances").doc(componentId);
  const performedByName = getActorLabel(user);

  try {
    await firestore.runTransaction(async (transaction) => {
      const legacySnapshot = await transaction.get(legacyRef);
      if (!legacySnapshot.exists) {
        throw new InventoryError("Нерозподілений залишок не знайдено.");
      }
      const legacyQuantity = Number(legacySnapshot.data()?.quantity ?? 0);
      if (legacyQuantity < quantity) {
        throw new InventoryError("Недостатньо нерозподіленого залишку.");
      }
      const componentName = String(legacySnapshot.data()?.componentName ?? "");
      const accountingStatus =
        normalizeAccountingStatus(legacySnapshot.data()?.accountingStatus) ??
        "brigade";
      const unitBalanceRef = firestore
        .collection("unitStockBalances")
        .doc(`${unitId}__${componentId}__${accountingStatus}`);
      const unitBalanceSnapshot = await transaction.get(unitBalanceRef);

      transaction.update(legacyRef, {
        quantity: legacyQuantity - quantity,
        updatedAt: FieldValue.serverTimestamp(),
      });
      transaction.set(
        unitBalanceRef,
        {
          unitId,
          unitName,
          componentId,
          componentName,
          accountingStatus,
          quantity: Number(unitBalanceSnapshot.data()?.quantity ?? 0),
          warehouseQuantity:
            Number(unitBalanceSnapshot.data()?.warehouseQuantity ?? 0) +
            quantity,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true },
      );
      transaction.create(
        firestore.collection("stockMovements").doc(),
        {
          action: "reconcile",
          kind: "component",
          itemId: componentId,
          itemName: componentName,
          unitId,
          unitName,
          accountingStatus,
          quantity,
          serialNumbers: [],
          performedBy: user.uid,
          performedByName,
          createdAt: FieldValue.serverTimestamp(),
        },
      );
    });
    return { status: "updated" };
  } catch (error) {
    if (error instanceof InventoryError) return { error: error.message };
    throw error;
  }
}
