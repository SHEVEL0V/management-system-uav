"use server";

import { FieldValue } from "firebase-admin/firestore";
import { hasPermission } from "@/features/auth/access-control";
import { getCurrentUser } from "@/features/auth/server/session";
import { getAdminFirestore } from "@/lib/firebase-admin";
import { getSerialAssetId } from "@/features/inventory/lib/ids";
import type { DictionaryRecord } from "@/features/dictionaries/types";
import type { ProductionBatch } from "@/features/batches/types";
import { normalizeAccountingStatus } from "@/features/dictionaries/types";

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

function toDictionaryRecord(
  id: string,
  data: FirebaseFirestore.DocumentData,
): DictionaryRecord {
  return {
    id,
    kind: data.kind,
    name: String(data.name ?? ""),
    nomenclatureCode: String(data.nomenclatureCode ?? ""),
    category: String(data.category ?? ""),
    accountingStatus:
      normalizeAccountingStatus(data.accountingStatus),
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
                typeof component === "object" &&
                component !== null &&
                typeof component.componentId === "string" &&
                Number.isInteger(component.quantity),
            )
            .map((component) => ({
              componentId: component.componentId,
              quantity: component.quantity,
              firmwareVersion:
                typeof component.firmwareVersion === "string"
                  ? component.firmwareVersion
                  : "",
              source:
                component.source === "additional"
                  ? ("additional" as const)
                  : ("factory" as const),
            })),
        }
      : {}),
  };
}

async function authorize(permission: "batches.view" | "batches.manage") {
  const user = await getCurrentUser();
  if (!user || !hasPermission(user.role, permission)) return null;
  return user;
}

export async function getBatchPageData(): Promise<
  | {
      models: DictionaryRecord[];
      stacks: DictionaryRecord[];
      components: DictionaryRecord[];
      batches: ProductionBatch[];
    }
  | { error: string }
> {
  const user = await authorize("batches.view");
  if (!user) return { error: "Access denied." };

  const firestore = getAdminFirestore();
  const [modelsSnapshot, stacksSnapshot, componentsSnapshot, batchesSnapshot] = await Promise.all([
    firestore
      .collection("dictionaries")
      .where("kind", "==", "uavModel")
      .get(),
    firestore.collection("dictionaries").where("kind", "==", "stack").get(),
    firestore.collection("dictionaries").where("kind", "==", "component").get(),
    firestore.collection("productionBatches").limit(300).get(),
  ]);
  const batches = batchesSnapshot.docs
    .map((document) => {
      const data = document.data();
      return {
        id: document.id,
        name: String(data.name ?? ""),
        modelId: String(data.modelId ?? ""),
        modelName: String(data.modelName ?? ""),
        stackId: String(data.stackId ?? ""),
        stackName: String(data.stackName ?? ""),
        serialNumbers: Array.isArray(data.serialNumbers)
          ? data.serialNumbers.filter(
              (serial): serial is string => typeof serial === "string",
            )
          : [],
        createdAt:
          typeof data.createdAt?.toDate === "function"
            ? data.createdAt.toDate().toISOString()
            : null,
      };
    })
    .sort((left, right) =>
      String(right.createdAt ?? "").localeCompare(String(left.createdAt ?? "")),
    );

  return {
    models: modelsSnapshot.docs
      .map((document) => toDictionaryRecord(document.id, document.data()))
      .filter((record) => record.active),
    stacks: stacksSnapshot.docs.map((document) =>
      toDictionaryRecord(document.id, document.data()),
    ),
    components: componentsSnapshot.docs
      .map((document) => toDictionaryRecord(document.id, document.data()))
      .filter((record) => record.active),
    batches,
  };
}

export async function createBatch(
  payload: unknown,
): Promise<{ id?: string; error?: string }> {
  const user = await authorize("batches.manage");
  if (!user) return { error: "Access denied." };
  if (!isRecord(payload)) return { error: "Invalid batch." };

  const name = text(payload.name, 120);
  const modelId = text(payload.modelId, 128);
  const stackId = text(payload.stackId, 128);
  if (!name || !modelId || !stackId || !Array.isArray(payload.serialNumbers)) {
    return { error: "Complete all batch fields." };
  }

  const serialNumbers = payload.serialNumbers.map((value) =>
    typeof value === "string" ? value.trim() : "",
  );
  if (
    serialNumbers.length === 0 ||
    serialNumbers.length > 100 ||
    serialNumbers.some((serial) => !serial || serial.length > 128) ||
    new Set(serialNumbers).size !== serialNumbers.length
  ) {
    return { error: "Enter up to 100 unique UAV serial numbers." };
  }

  const firestore = getAdminFirestore();
  const [modelSnapshot, stackSnapshot] = await Promise.all([
    firestore.collection("dictionaries").doc(modelId).get(),
    firestore.collection("dictionaries").doc(stackId).get(),
  ]);
  if (
    !modelSnapshot.exists ||
    modelSnapshot.data()?.kind !== "uavModel" ||
    modelSnapshot.data()?.active === false
  ) {
    return { error: "UAV model not found." };
  }
  if (
    !stackSnapshot.exists ||
    stackSnapshot.data()?.kind !== "stack" ||
    stackSnapshot.data()?.modelId !== modelId ||
    stackSnapshot.data()?.active === false
  ) {
    return { error: "Stack does not match the UAV model." };
  }

  const model = modelSnapshot.data()!;
  const stack = stackSnapshot.data()!;
  const batchReference = firestore.collection("productionBatches").doc();
  const movementReference = firestore.collection("stockMovements").doc();
  const assetReferences = serialNumbers.map((serialNumber) =>
    firestore
      .collection("inventoryAssets")
      .doc(getSerialAssetId("uav", modelId, serialNumber)),
  );

  try {
    await firestore.runTransaction(async (transaction) => {
      const existingAssets = await Promise.all(
        assetReferences.map((reference) => transaction.get(reference)),
      );
      if (existingAssets.some((asset) => asset.exists)) {
        throw new Error("One or more UAV serial numbers are already registered.");
      }

      transaction.create(batchReference, {
        name,
        modelId,
        modelName: String(model.name),
        stackId,
        stackName: String(stack.name),
        stackComponents: stack.components ?? [],
        serialNumbers,
        createdAt: FieldValue.serverTimestamp(),
        createdBy: user.uid,
        createdByName: user.displayName || user.email || user.uid,
      });

      assetReferences.forEach((reference, index) => {
        transaction.create(reference, {
          kind: "uav",
          itemId: modelId,
          itemName: String(model.name),
          serialNumber: serialNumbers[index],
          accountingStatus:
            normalizeAccountingStatus(model.accountingStatus) ?? "brigade",
          state: "stock",
          assignedUnitId: null,
          assignedUnitName: null,
          assignedDroneId: null,
          batchId: batchReference.id,
          stackId,
          stackName: String(stack.name),
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });
      });

      const stackComponents = Array.isArray(stack.components)
        ? stack.components.filter(
            (component) =>
              typeof component === "object" &&
              component !== null &&
              typeof component.componentId === "string" &&
              Number.isInteger(component.quantity),
          )
        : [];
      assetReferences.forEach((reference, index) => {
        for (const component of stackComponents) {
          if (component.source === "additional") continue;
          transaction.set(
            firestore
              .collection("droneComponents")
              .doc(
                `${getSerialAssetId("uav", modelId, serialNumbers[index])}__${component.componentId}`,
              ),
            {
              droneId: getSerialAssetId(
                "uav",
                modelId,
                serialNumbers[index],
              ),
              componentId: component.componentId,
              componentName: "",
              quantity: component.quantity,
              firmwareVersion:
                typeof component.firmwareVersion === "string"
                  ? component.firmwareVersion
                  : null,
              installationSource: "factory",
              updatedAt: FieldValue.serverTimestamp(),
            },
            { merge: true },
          );
        }
      });

      transaction.create(movementReference, {
        action: "batch-receipt",
        kind: "uav",
        itemId: modelId,
        itemName: String(model.name),
        batchId: batchReference.id,
        stackId,
        quantity: serialNumbers.length,
        serialNumbers,
        performedBy: user.uid,
        performedByName: user.displayName || user.email || user.uid,
        createdAt: FieldValue.serverTimestamp(),
      });
    });
  } catch (error) {
    if (
      error instanceof Error &&
      error.message === "One or more UAV serial numbers are already registered."
    ) {
      return { error: error.message };
    }
    throw error;
  }

  return { id: batchReference.id };
}
