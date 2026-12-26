"use server";

import { FieldValue } from "firebase-admin/firestore";
import { hasPermission } from "@/features/auth/access-control";
import { getAdminFirestore } from "@/lib/firebase-admin";
import { getCurrentUser } from "@/features/auth/server/session";
import type {
  MaintenanceEvent,
  RepairPageData,
} from "@/features/repairs/types";

type EventType = "work" | "install" | "remove" | "firmware";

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

function isEventType(value: unknown): value is EventType {
  return (
    value === "work" ||
    value === "install" ||
    value === "remove" ||
    value === "firmware"
  );
}

class RepairError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export async function getRepairPageData(
  droneIdValue?: unknown,
): Promise<RepairPageData | { error: string }> {
  const user = await getCurrentUser();
  if (
    !user ||
    !hasPermission(user.role, "repairs.view") ||
    !hasPermission(user.role, "inventory.view") ||
    !hasPermission(user.role, "dictionaries.view")
  ) {
    return { error: "Access denied." };
  }
  if (
    droneIdValue !== undefined &&
    (typeof droneIdValue !== "string" || droneIdValue.length > 128)
  ) {
    return { error: "Invalid UAV." };
  }

  const firestore = getAdminFirestore();
  const droneId = typeof droneIdValue === "string" ? droneIdValue : "";
  const eventsCollection = firestore.collection("maintenanceEvents");
  const eventsQuery = droneId
    ? eventsCollection
        .where("droneId", "==", droneId)
        .orderBy("createdAt", "desc")
        .limit(200)
    : eventsCollection.orderBy("createdAt", "desc").limit(200);
  const [eventSnapshot, componentSnapshot, assetSnapshot, dictionarySnapshot] =
    await Promise.all([
      eventsQuery.get(),
      droneId
        ? firestore
            .collection("droneComponents")
            .where("droneId", "==", droneId)
            .get()
        : Promise.resolve(null),
      firestore.collection("inventoryAssets").limit(500).get(),
      firestore
        .collection("dictionaries")
        .where("kind", "==", "component")
        .orderBy("name")
        .limit(500)
        .get(),
    ]);
  const events: MaintenanceEvent[] = eventSnapshot.docs.flatMap((document) => {
      const data = document.data();
      if (!isEventType(data.eventType)) return [];
      return [{
        id: document.id,
        droneId: String(data.droneId ?? ""),
        droneSerial: String(data.droneSerial ?? ""),
        eventType: data.eventType,
        workType: String(data.workType ?? ""),
        details: String(data.details ?? ""),
        componentName:
          typeof data.componentName === "string" ? data.componentName : null,
        componentSerial:
          typeof data.componentSerial === "string" ? data.componentSerial : null,
        firmwareVersion:
          typeof data.firmwareVersion === "string" ? data.firmwareVersion : null,
        requiresQualityAct: data.requiresQualityAct === true,
        performedBy: String(data.performedBy ?? ""),
        performedByName: String(data.performedByName ?? ""),
        createdAt:
          typeof data.createdAt?.toDate === "function"
            ? data.createdAt.toDate().toISOString()
            : null,
      }];
    });

  const assets: RepairPageData["assets"] = assetSnapshot.docs.map((document) => {
    const data = document.data();
    return {
      id: document.id,
      kind: data.kind === "uav" ? "uav" : "component",
      itemId: String(data.itemId ?? ""),
      itemName: String(data.itemName ?? ""),
      serialNumber: String(data.serialNumber ?? ""),
      accountingStatus:
        data.accountingStatus === "tracked" ? "tracked" : "brigade",
      state:
        data.state === "installed" || data.state === "issued"
          ? data.state
          : "stock",
      assignedUnitId:
        typeof data.assignedUnitId === "string" ? data.assignedUnitId : null,
      assignedUnitName:
        typeof data.assignedUnitName === "string"
          ? data.assignedUnitName
          : null,
      assignedDroneId:
        typeof data.assignedDroneId === "string" ? data.assignedDroneId : null,
      modelId: typeof data.modelId === "string" ? data.modelId : undefined,
      stackName: typeof data.stackName === "string" ? data.stackName : undefined,
      stackId: typeof data.stackId === "string" ? data.stackId : undefined,
      batchId: typeof data.batchId === "string" ? data.batchId : undefined,
      firmwareVersion:
        typeof data.firmwareVersion === "string"
          ? data.firmwareVersion
          : undefined,
    };
  });
  const components: RepairPageData["components"] = dictionarySnapshot.docs.map((document) => {
    const data = document.data();
    return {
      id: document.id,
      kind: "component",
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
  });

  return {
    events,
    assets,
    components,
    installedComponents:
      componentSnapshot?.docs.map((document) => ({
        id: document.id,
        droneId: document.data().droneId,
        componentId: document.data().componentId,
        componentName: document.data().componentName,
        quantity: document.data().quantity,
      })) ?? [],
  };
}

export async function recordMaintenanceEvent(
  payload: unknown,
): Promise<{ id: string } | { error: string }> {
  const user = await getCurrentUser();
  if (!user || !hasPermission(user.role, "repairs.manage")) {
    return { error: "Access denied." };
  }

  if (
    !isRecord(payload) ||
    !isEventType(payload.eventType) ||
    !text(payload.droneId, 128)
  ) {
    return { error: "Invalid maintenance event." };
  }

  const droneId = payload.droneId as string;
  const firestore = getAdminFirestore();
  const droneReference = firestore.collection("inventoryAssets").doc(droneId);
  const droneSnapshot = await droneReference.get();
  if (
    !droneSnapshot.exists ||
    droneSnapshot.data()?.kind !== "uav" ||
    droneSnapshot.data()?.state === "retired"
  ) {
    return { error: "UAV not found." };
  }

  const drone = droneSnapshot.data()!;
  const eventReference = firestore.collection("maintenanceEvents").doc();
  const movementReference = firestore.collection("stockMovements").doc();
  const performedByName = user.displayName || user.email || user.uid;

  try {
    if (payload.eventType === "work") {
      const workType = text(payload.workType, 120);
      const details = text(payload.details, 2000);
      if (!workType || !details) {
        return { error: "Enter the work type and details." };
      }

      await eventReference.set({
        droneId,
        droneSerial: drone.serialNumber,
        eventType: "work",
        workType,
        details,
        componentName: null,
        componentSerial: null,
        firmwareVersion: null,
        requiresQualityAct: false,
        performedBy: user.uid,
        performedByName,
        createdAt: FieldValue.serverTimestamp(),
      });
      return { id: eventReference.id };
    }

    if (payload.eventType === "firmware") {
      const moduleName = text(payload.moduleName, 120);
      const firmwareVersion = text(payload.firmwareVersion, 120);
      const details =
        typeof payload.details === "string" ? payload.details.trim() : "";
      const componentAssetId = payload.componentAssetId
        ? text(payload.componentAssetId, 128)
        : null;
      if (
        !moduleName ||
        !firmwareVersion ||
        details.length > 2000 ||
        (payload.componentAssetId && !componentAssetId)
      ) {
        return { error: "Enter a module and firmware version." };
      }

      if (componentAssetId) {
        const componentReference = firestore
          .collection("inventoryAssets")
          .doc(componentAssetId);
        await firestore.runTransaction(async (transaction) => {
          const componentSnapshot = await transaction.get(componentReference);
          if (
            !componentSnapshot.exists ||
            componentSnapshot.data()?.state !== "installed" ||
            componentSnapshot.data()?.assignedDroneId !== droneId
          ) {
            throw new RepairError(
              "The selected component is not installed on this UAV.",
              409,
            );
          }

          transaction.update(componentReference, {
            firmwareVersion,
            updatedAt: FieldValue.serverTimestamp(),
          });
          transaction.create(eventReference, {
            droneId,
            droneSerial: drone.serialNumber,
            eventType: "firmware",
            workType: "Встановлення прошивки",
            details,
            componentName: componentSnapshot.data()?.itemName ?? moduleName,
            componentSerial: componentSnapshot.data()?.serialNumber ?? null,
            firmwareVersion,
            requiresQualityAct: false,
            performedBy: user.uid,
            performedByName,
            createdAt: FieldValue.serverTimestamp(),
          });
        });
      } else {
        await eventReference.set({
          droneId,
          droneSerial: drone.serialNumber,
          eventType: "firmware",
          workType: "Встановлення прошивки",
          details,
          componentName: moduleName,
          componentSerial: null,
          firmwareVersion,
          requiresQualityAct: false,
          performedBy: user.uid,
          performedByName,
          createdAt: FieldValue.serverTimestamp(),
        });
      }
      return { id: eventReference.id };
    }

    const componentId = text(payload.componentId, 128);
    const componentAssetId = payload.componentAssetId
      ? text(payload.componentAssetId, 128)
      : null;
    const quantity = payload.quantity;
    if (
      !componentId ||
      (payload.componentAssetId && !componentAssetId) ||
      (!componentAssetId &&
        (!Number.isInteger(quantity) ||
          (quantity as number) < 1 ||
          (quantity as number) > 1000))
    ) {
      return { error: "Invalid component selection." };
    }

    const componentReference = firestore
      .collection("dictionaries")
      .doc(componentId);
    const componentSnapshot = await componentReference.get();
    if (
      !componentSnapshot.exists ||
      componentSnapshot.data()?.kind !== "component" ||
      componentSnapshot.data()?.active === false
    ) {
      return { error: "Component not found." };
    }

    const component = componentSnapshot.data()!;
    const componentName = String(component.name);
    const trackingMode =
      component.trackingMode === "serialized" ? "serialized" : "quantity";
    if (Boolean(componentAssetId) !== (trackingMode === "serialized")) {
      return { error: "Select a serial-numbered asset or a quantity item." };
    }

    const requiresQualityAct = component.accountingStatus === "tracked";
    const eventType = payload.eventType;

    if (componentAssetId) {
      const assetReference = firestore
        .collection("inventoryAssets")
        .doc(componentAssetId);
      await firestore.runTransaction(async (transaction) => {
        const [assetSnapshot, currentDroneSnapshot] = await Promise.all([
          transaction.get(assetReference),
          transaction.get(droneReference),
        ]);
        if (!currentDroneSnapshot.exists) {
          throw new RepairError("UAV not found.", 404);
        }
        const currentDrone = currentDroneSnapshot.data()!;
        if (
          !assetSnapshot.exists ||
          assetSnapshot.data()?.kind !== "component" ||
          assetSnapshot.data()?.itemId !== componentId
        ) {
          throw new RepairError("Component asset not found.", 404);
        }

        const asset = assetSnapshot.data()!;
        if (eventType === "install") {
          if (
            asset.state !== "stock" &&
            !(
              asset.state === "issued" &&
              asset.assignedUnitId === currentDrone.assignedUnitId
            )
          ) {
            throw new RepairError(
              "Component is not available for installation.",
              409,
            );
          }
          transaction.update(assetReference, {
            state: "installed",
            assignedDroneId: droneId,
            assignedUnitId: currentDrone.assignedUnitId ?? null,
            assignedUnitName: currentDrone.assignedUnitName ?? null,
            updatedAt: FieldValue.serverTimestamp(),
          });
        } else {
          if (
            asset.state !== "installed" ||
            asset.assignedDroneId !== droneId
          ) {
            throw new RepairError(
              "Component is not installed on this UAV.",
              409,
            );
          }
          transaction.update(assetReference, {
            state: currentDrone.assignedUnitId ? "issued" : "stock",
            assignedDroneId: null,
            assignedUnitId: currentDrone.assignedUnitId ?? null,
            assignedUnitName: currentDrone.assignedUnitName ?? null,
            updatedAt: FieldValue.serverTimestamp(),
          });
        }

        transaction.create(eventReference, {
          droneId,
          droneSerial: drone.serialNumber,
          eventType,
          workType:
            eventType === "install"
              ? "Встановлення комплектуючої"
              : "Зняття комплектуючої",
          details: typeof payload.details === "string" ? payload.details.trim() : "",
          componentId,
          componentName,
          componentSerial: asset.serialNumber,
          firmwareVersion: asset.firmwareVersion ?? null,
          requiresQualityAct,
          performedBy: user.uid,
          performedByName,
          createdAt: FieldValue.serverTimestamp(),
        });
        transaction.create(movementReference, {
          action: eventType,
          kind: "component",
          itemId: componentId,
          itemName: componentName,
          serialNumbers: [asset.serialNumber],
          droneId,
          performedBy: user.uid,
          performedByName,
          createdAt: FieldValue.serverTimestamp(),
        });
      });
    } else {
      const balanceReference = firestore
        .collection(
          drone.assignedUnitId ? "unitStockBalances" : "stockBalances",
        )
        .doc(
          drone.assignedUnitId
            ? `${drone.assignedUnitId}__${componentId}`
            : componentId,
        );
      const installedReference = firestore
        .collection("droneComponents")
        .doc(`${droneId}__${componentId}`);
      await firestore.runTransaction(async (transaction) => {
        const [balanceSnapshot, installedSnapshot, currentDroneSnapshot] = await Promise.all([
          transaction.get(balanceReference),
          transaction.get(installedReference),
          transaction.get(droneReference),
        ]);
        if (!currentDroneSnapshot.exists) {
          throw new RepairError("UAV not found.", 404);
        }
        const currentDrone = currentDroneSnapshot.data()!;
        if (currentDrone.assignedUnitId !== drone.assignedUnitId) {
          throw new RepairError("UAV assignment changed; retry the operation.", 409);
        }
        const balance = Number(balanceSnapshot.data()?.quantity ?? 0);
        const installed = Number(installedSnapshot.data()?.quantity ?? 0);
        const amount = quantity as number;

        if (eventType === "install" && balance < amount) {
          throw new RepairError("Insufficient component stock.", 409);
        }
        if (eventType === "remove" && installed < amount) {
          throw new RepairError(
            "The UAV does not have that many installed components.",
            409,
          );
        }

        const nextBalance =
          eventType === "install" ? balance - amount : balance + amount;
        const nextInstalled =
          eventType === "install" ? installed + amount : installed - amount;
        transaction.set(
          balanceReference,
          {
            unitId: drone.assignedUnitId ?? null,
            componentName,
            componentId,
            accountingStatus: component.accountingStatus,
            quantity: nextBalance,
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true },
        );
        transaction.set(
          installedReference,
          {
            droneId,
            componentId,
            componentName,
            quantity: nextInstalled,
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true },
        );
        transaction.create(eventReference, {
          droneId,
          droneSerial: drone.serialNumber,
          eventType,
          workType:
            eventType === "install"
              ? "Встановлення комплектуючої"
              : "Зняття комплектуючої",
          details: typeof payload.details === "string" ? payload.details.trim() : "",
          componentId,
          componentName,
          componentSerial: null,
          quantity: amount,
          firmwareVersion: null,
          requiresQualityAct,
          performedBy: user.uid,
          performedByName,
          createdAt: FieldValue.serverTimestamp(),
        });
        transaction.create(movementReference, {
          action: eventType,
          kind: "component",
          itemId: componentId,
          itemName: componentName,
          quantity: amount,
          droneId,
          performedBy: user.uid,
          performedByName,
          createdAt: FieldValue.serverTimestamp(),
        });
      });
    }

    return { id: eventReference.id };
  } catch (error) {
    if (error instanceof RepairError) {
      return { error: error.message };
    }
    throw error;
  }
}
