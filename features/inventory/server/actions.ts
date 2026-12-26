"use server";

import { FieldValue } from "firebase-admin/firestore";
import { hasPermission } from "@/features/auth/access-control";
import { getCurrentUser } from "@/features/auth/server/session";
import { getAdminFirestore } from "@/lib/firebase-admin";
import {
  dictionaryKinds,
  type AccountingStatus,
  type DictionaryKind,
  type DictionaryRecord,
} from "@/features/dictionaries/types";
import { getSerialAssetId } from "@/features/inventory/lib/ids";
import type {
  InventoryAsset,
  InventoryKind,
  InventoryState,
  StockBalance,
  UnitStockBalance,
} from "@/features/inventory/types";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown, maxLength: number): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim();
  return normalized.length > 0 && normalized.length <= maxLength
    ? normalized
    : null;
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
    serialNumber: String(data.serialNumber ?? ""),
    accountingStatus:
      data.accountingStatus === "tracked" ? "tracked" : "brigade",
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
  };
}

function toDictionaryRecord(
  id: string,
  data: FirebaseFirestore.DocumentData,
): DictionaryRecord {
  const kind = dictionaryKinds.find((candidate) => candidate === data.kind);
  if (!kind) throw new Error("Stored dictionary entry has an invalid kind.");
  return {
    id,
    kind: kind as DictionaryKind,
    name: String(data.name ?? ""),
    nomenclatureCode: String(data.nomenclatureCode ?? ""),
    category: String(data.category ?? ""),
    accountingStatus:
      data.accountingStatus === "tracked" || data.accountingStatus === "brigade"
        ? data.accountingStatus
        : null,
    trackingMode:
      data.trackingMode === "serialized" || data.trackingMode === "quantity"
        ? data.trackingMode
        : null,
    note: String(data.note ?? ""),
    active: data.active !== false,
  };
}

async function loadInventory() {
  const firestore = getAdminFirestore();
  const [assets, balances, unitBalances] = await Promise.all([
    firestore.collection("inventoryAssets").limit(500).get(),
    firestore.collection("stockBalances").limit(500).get(),
    firestore.collection("unitStockBalances").limit(500).get(),
  ]);
  return {
    assets: assets.docs
      .map((document) => toInventoryAsset(document.id, document.data()))
      .filter((asset): asset is InventoryAsset => asset !== null),
    balances: balances.docs.map(
      (document): StockBalance => ({
        componentId: document.id,
        componentName: String(document.get("componentName") ?? ""),
        quantity: Number(document.get("quantity") ?? 0),
        accountingStatus:
          document.get("accountingStatus") === "tracked"
            ? "tracked"
            : "brigade",
      }),
    ),
    unitBalances: unitBalances.docs.map(
      (document): UnitStockBalance => ({
        id: document.id,
        unitId: String(document.get("unitId") ?? ""),
        unitName: String(document.get("unitName") ?? ""),
        componentId: String(document.get("componentId") ?? ""),
        componentName: String(document.get("componentName") ?? ""),
        accountingStatus:
          document.get("accountingStatus") === "tracked"
            ? "tracked"
            : "brigade",
        quantity: Number(document.get("quantity") ?? 0),
      }),
    ),
  };
}

async function loadDictionary(kind: DictionaryKind) {
  const snapshot = await getAdminFirestore()
    .collection("dictionaries")
    .where("kind", "==", kind)
    .get();
  return snapshot.docs.map((document) =>
    toDictionaryRecord(document.id, document.data()),
  );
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
  if (
    !user ||
    !hasPermission(user.role, "inventory.view") ||
    !hasPermission(user.role, "dictionaries.view")
  ) {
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
  if (!user || !hasPermission(user.role, "drones.view")) {
    return { error: "Access denied." };
  }
  const inventory = await loadInventory();
  return { assets: inventory.assets.filter((asset) => asset.kind === "uav") };
}

class InventoryError extends Error {}

export async function recordInventoryMovement(
  payload: unknown,
): Promise<{ quantity?: number; error?: string }> {
  const user = await getCurrentUser();
  if (!user || !hasPermission(user.role, "inventory.manage")) {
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
  if (!itemId) return { error: "Select an inventory item." };

  const kind: InventoryKind = payload.kind;
  const action = payload.action;
  const firestore = getAdminFirestore();
  const dictionary = await firestore.collection("dictionaries").doc(itemId).get();
  const expectedDictionaryKind = kind === "uav" ? "uavModel" : "component";
  if (
    !dictionary.exists ||
    dictionary.data()?.kind !== expectedDictionaryKind ||
    dictionary.data()?.active === false
  ) {
    return { error: "Inventory item not found." };
  }

  const item = dictionary.data()!;
  const itemName = String(item.name);
  const accountingStatus: AccountingStatus =
    item.accountingStatus === "tracked" ? "tracked" : "brigade";
  const isSerialized = kind === "uav" || item.trackingMode === "serialized";
  const unitId = payload.unitId ? text(payload.unitId, 128) : null;
  if ((action === "issue" && !unitId) || (payload.unitId && !unitId)) {
    return { error: "Select the receiving unit." };
  }

  let unitName: string | null = null;
  if (unitId) {
    const unit = await firestore.collection("dictionaries").doc(unitId).get();
    if (
      !unit.exists ||
      unit.data()?.kind !== "unit" ||
      unit.data()?.active === false
    ) {
      return { error: "Unit not found." };
    }
    unitName = String(unit.data()?.name);
  }

  const movementRef = firestore.collection("stockMovements").doc();
  const movementBase = {
    action,
    kind,
    itemId,
    itemName,
    unitId,
    unitName,
    performedBy: user.uid,
    performedByName: user.displayName || user.email || user.uid,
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
        return { error: "Serial numbers must be text values." };
      }
      const serialNumbers = payload.serialNumbers.map((serial) => serial.trim());
      if (
        serialNumbers.length === 0 ||
        serialNumbers.length > 100 ||
        serialNumbers.some((serial) => !serial || serial.length > 128) ||
        new Set(serialNumbers).size !== serialNumbers.length
      ) {
        return { error: "Enter up to 100 unique serial numbers." };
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
          if (
            snapshots.some(
              (snapshot) =>
                !snapshot.exists || snapshot.data()?.state !== "stock",
            )
          ) {
            throw new InventoryError(
              "One or more serial numbers are not in stock.",
            );
          }
          snapshots.forEach((snapshot, index) => {
            transaction.update(assetRefs[index], {
              state: "issued" satisfies InventoryState,
              assignedUnitId: unitId,
              assignedUnitName: unitName,
              updatedAt: FieldValue.serverTimestamp(),
            });
          });
        } else {
          snapshots.forEach((snapshot, index) => {
            if (!snapshot.exists) {
              transaction.create(assetRefs[index], {
                kind,
                itemId,
                itemName,
                serialNumber: serialNumbers[index],
                accountingStatus,
                state: "stock",
                assignedUnitId: null,
                assignedUnitName: null,
                assignedDroneId: null,
                createdAt: FieldValue.serverTimestamp(),
                updatedAt: FieldValue.serverTimestamp(),
              });
              return;
            }
            if (snapshot.data()?.state !== "issued") {
              throw new InventoryError(
                `Serial number ${serialNumbers[index]} is already registered.`,
              );
            }
            if (
              !unitId ||
              snapshot.data()?.assignedUnitId !== unitId
            ) {
              throw new InventoryError(
                `Serial number ${serialNumbers[index]} belongs to another unit.`,
              );
            }
            transaction.update(assetRefs[index], {
              state: "stock" satisfies InventoryState,
              assignedUnitId: null,
              assignedUnitName: null,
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
      return { error: "Enter a quantity from 1 to 100000." };
    }

    const balanceRef = firestore.collection("stockBalances").doc(itemId);
    const unitBalanceRef = unitId
      ? firestore.collection("unitStockBalances").doc(`${unitId}__${itemId}`)
      : null;
    await firestore.runTransaction(async (transaction) => {
      const [balanceSnapshot, unitBalanceSnapshot] = await Promise.all([
        transaction.get(balanceRef),
        unitBalanceRef
          ? transaction.get(unitBalanceRef)
          : Promise.resolve(null),
      ]);
      const oldQuantity = Number(balanceSnapshot.data()?.quantity ?? 0);
      const unitQuantity = Number(unitBalanceSnapshot?.data()?.quantity ?? 0);
      const amount = quantity;
      const nextQuantity =
        action === "receive" ? oldQuantity + amount : oldQuantity - amount;
      if (nextQuantity < 0) {
        throw new InventoryError("Insufficient stock balance.");
      }
      if (action === "receive" && unitBalanceRef && unitQuantity < amount) {
        throw new InventoryError(
          "The selected unit does not have that quantity to return.",
        );
      }

      transaction.set(
        balanceRef,
        {
          componentName: itemName,
          accountingStatus,
          quantity: nextQuantity,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true },
      );
      if (unitBalanceRef && unitBalanceSnapshot) {
        const nextUnitQuantity =
          action === "issue" ? unitQuantity + amount : unitQuantity - amount;
        transaction.set(
          unitBalanceRef,
          {
            unitId,
            unitName,
            componentId: itemId,
            componentName: itemName,
            accountingStatus,
            quantity: nextUnitQuantity,
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true },
        );
      }
      transaction.create(movementRef, { ...movementBase, quantity });
    });
    return { quantity };
  } catch (error) {
    if (error instanceof InventoryError) return { error: error.message };
    throw error;
  }
}
