"use server";

import { FieldValue } from "firebase-admin/firestore";
import { hasPermission } from "@/features/auth/access-control";
import { getCurrentUser } from "@/features/auth/server/session";
import { getActorLabel } from "@/features/auth/types";
import { getAdminFirestore } from "@/lib/firebase-admin";
import {
  normalizeAccountingStatus,
  type DictionaryKind,
  type DictionaryRecord,
} from "@/features/dictionaries/types";
import { getSerialAssetId } from "@/features/inventory/lib/ids";
import type {
  RequestStatus,
  RequestTask,
  UnitRequest,
} from "@/features/requests/types";

const requestStatuses: RequestStatus[] = [
  "new",
  "approved",
  "in_progress",
  "completed",
  "rejected",
];

const allowedTransitions: Partial<Record<RequestStatus, RequestStatus[]>> = {
  new: ["approved", "rejected"],
  approved: ["in_progress", "rejected"],
  in_progress: ["completed", "rejected"],
};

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

function isRequestStatus(value: unknown): value is RequestStatus {
  return requestStatuses.some((status) => status === value);
}

function toDictionaryRecord(
  id: string,
  data: FirebaseFirestore.DocumentData,
): DictionaryRecord {
  return {
    id,
    kind: data.kind as DictionaryKind,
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

export async function getRequestsPageData(): Promise<
  | {
      requests: UnitRequest[];
      units: DictionaryRecord[];
      models: DictionaryRecord[];
      stacks: DictionaryRecord[];
    }
  | { error: string }
> {
  const user = await getCurrentUser();
  if (
    !user ||
    !hasPermission(user, "requests.view")
  ) {
    return { error: "Access denied." };
  }

  const firestore = getAdminFirestore();
  const [requestSnapshot, units, models, stacks] = await Promise.all([
    firestore.collection("requests").limit(500).get(),
    loadDictionary("unit"),
    loadDictionary("uavModel"),
    loadDictionary("stack"),
  ]);
  const requests = requestSnapshot.docs
    .sort((left, right) =>
      String(left.data().requestedDate).localeCompare(
        String(right.data().requestedDate),
      ),
    )
    .map((document): UnitRequest => {
      const data = document.data();
      return {
        id: document.id,
        unitId: String(data.unitId ?? ""),
        unitName: String(data.unitName ?? ""),
        modelId: String(data.modelId ?? ""),
        modelName: String(data.modelName ?? ""),
        stackId: typeof data.stackId === "string" && data.stackId ? data.stackId : null,
        stackName:
          typeof data.stackName === "string" && data.stackName
            ? data.stackName
            : null,
        droneSerial:
          typeof data.droneSerial === "string" ? data.droneSerial : null,
        requestedDate: String(data.requestedDate ?? ""),
        note: String(data.note ?? ""),
        status: isRequestStatus(data.status) ? data.status : "new",
        tasks: Array.isArray(data.tasks)
          ? data.tasks
              .filter(
                (task): task is Record<string, unknown> =>
                  isRecord(task) &&
                  typeof task.id === "string" &&
                  typeof task.label === "string",
              )
              .map(
                (task): RequestTask => ({
                  id: String(task.id),
                  label: String(task.label),
                  done: task.done === true,
                  completedByName:
                    typeof task.completedByName === "string"
                      ? task.completedByName
                      : null,
                  completedAt:
                    typeof task.completedAt === "string"
                      ? task.completedAt
                      : null,
                }),
              )
          : [],
        createdByName: String(data.createdByName ?? ""),
      };
    });

  return {
    requests,
    units: units.filter((record) => record.active),
    models: models.filter((record) => record.active),
    stacks,
  };
}

export async function createUnitRequest(
  payload: unknown,
): Promise<{ id?: string; error?: string }> {
  const user = await getCurrentUser();
  if (!user || !hasPermission(user, "requests.manage")) {
    return { error: "Access denied." };
  }
  if (!isRecord(payload)) return { error: "Invalid request." };

  const unitId = text(payload.unitId, 128);
  const modelId = text(payload.modelId, 128);
  const stackId = payload.stackId ? text(payload.stackId, 128) : null;
  const requestedDate = text(payload.requestedDate, 10);
  const droneSerial = payload.droneSerial
    ? text(payload.droneSerial, 128)
    : null;
  const note = typeof payload.note === "string" ? payload.note.trim() : "";
  const rawTasks = Array.isArray(payload.tasks) ? payload.tasks : [];
  const tasks: RequestTask[] = rawTasks
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 30)
    .map((label, index) => ({
      id: `task-${Date.now()}-${index}`,
      label: label.slice(0, 160),
      done: false,
      completedByName: null,
      completedAt: null,
    }));
  const [year = 0, month = 0, day = 0] =
    requestedDate?.split("-").map(Number) ?? [];
  const dateIsValid =
    !!requestedDate &&
    !Number.isNaN(year) &&
    !Number.isNaN(month) &&
    !Number.isNaN(day) &&
    (() => {
      const date = new Date(0);
      date.setUTCFullYear(year, month - 1, day);
      return (
        date.getUTCFullYear() === year &&
        date.getUTCMonth() === month - 1 &&
        date.getUTCDate() === day
      );
    })();

  if (
    !unitId ||
    !modelId ||
    !requestedDate ||
    !/^\d{4}-\d{2}-\d{2}$/.test(requestedDate) ||
    !dateIsValid ||
    note.length > 1000 ||
    (payload.stackId && !stackId) ||
    (payload.droneSerial && !droneSerial)
  ) {
    return { error: "Check the request fields." };
  }

  const firestore = getAdminFirestore();
  const [unitSnapshot, modelSnapshot, stackSnapshot] = await Promise.all([
    firestore.collection("dictionaries").doc(unitId).get(),
    firestore.collection("dictionaries").doc(modelId).get(),
    stackId
      ? firestore.collection("dictionaries").doc(stackId).get()
      : Promise.resolve(null),
  ]);
  if (
    !unitSnapshot.exists ||
    unitSnapshot.data()?.kind !== "unit" ||
    unitSnapshot.data()?.active === false
  ) {
    return { error: "Unit not found." };
  }
  if (
    !modelSnapshot.exists ||
    modelSnapshot.data()?.kind !== "uavModel" ||
    modelSnapshot.data()?.active === false
  ) {
    return { error: "UAV model not found." };
  }
  if (
    stackId &&
    (!stackSnapshot?.exists ||
      stackSnapshot.data()?.kind !== "stack" ||
      stackSnapshot.data()?.modelId !== modelId ||
      stackSnapshot.data()?.active === false)
  ) {
    return { error: "Stack does not match the UAV model." };
  }

  if (droneSerial) {
    const drone = await firestore
      .collection("inventoryAssets")
      .doc(getSerialAssetId("uav", modelId, droneSerial))
      .get();
    if (
      !drone.exists ||
      drone.data()?.kind !== "uav" ||
      drone.data()?.assignedUnitId !== unitId
    ) {
      return { error: "The selected UAV is not assigned to this unit." };
    }
  }

  const actorLabel = getActorLabel(user);
  const reference = firestore.collection("requests").doc();
  await reference.set({
    unitId,
    unitName: String(unitSnapshot.data()?.name),
    modelId,
    modelName: String(modelSnapshot.data()?.name),
    stackId,
    stackName: stackSnapshot ? String(stackSnapshot.data()?.name) : null,
    droneSerial,
    requestedDate,
    note,
    status: "new" satisfies RequestStatus,
    tasks,
    createdBy: user.uid,
    createdByName: actorLabel,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });
  return { id: reference.id };
}

export async function toggleUnitRequestTask(
  payload: unknown,
): Promise<{ status?: "updated"; error?: string }> {
  const user = await getCurrentUser();
  if (!user || !hasPermission(user, "requests.manage")) {
    return { error: "Access denied." };
  }
  if (!isRecord(payload) || typeof payload.done !== "boolean") {
    return { error: "Invalid request task update." };
  }
  const id = text(payload.id, 128);
  const taskId = text(payload.taskId, 128);
  if (!id || !taskId) return { error: "Invalid request task update." };

  const firestore = getAdminFirestore();
  const reference = firestore.collection("requests").doc(id);
  const actorLabel = getActorLabel(user);
  const result = await firestore.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(reference);
    if (!snapshot.exists) return "not-found";
    const currentTasks = Array.isArray(snapshot.data()?.tasks)
      ? snapshot.data()!.tasks
      : [];
    let found = false;
    const nextTasks = currentTasks.map((task: Record<string, unknown>) => {
      if (task.id !== taskId) return task;
      found = true;
      return {
        ...task,
        done: payload.done,
        completedByName: payload.done ? actorLabel : null,
        completedAt: payload.done ? new Date().toISOString() : null,
      };
    });
    if (!found) return "not-found";
    transaction.update(reference, {
      tasks: nextTasks,
      updatedAt: FieldValue.serverTimestamp(),
      updatedBy: user.uid,
      updatedByName: actorLabel,
    });
    return "updated";
  });
  if (result === "not-found") return { error: "Task not found." };
  return { status: "updated" };
}

export async function updateUnitRequestStatus(
  payload: unknown,
): Promise<{ status?: "updated"; error?: string }> {
  const user = await getCurrentUser();
  if (!user || !hasPermission(user, "requests.manage")) {
    return { error: "Access denied." };
  }
  if (!isRecord(payload) || !isRequestStatus(payload.status)) {
    return { error: "Invalid request status update." };
  }
  const id = text(payload.id, 128);
  if (!id) return { error: "Invalid request status update." };

  const firestore = getAdminFirestore();
  const reference = firestore.collection("requests").doc(id);
  const targetStatus = payload.status;
  const actorLabel = getActorLabel(user);
  const result = await firestore.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(reference);
    if (!snapshot.exists) return "not-found";
    const currentStatus = snapshot.data()?.status;
    if (currentStatus === targetStatus) return "updated";
    if (
      !isRequestStatus(currentStatus) ||
      !allowedTransitions[currentStatus]?.includes(targetStatus)
    ) {
      return "invalid-transition";
    }
    transaction.update(reference, {
      status: targetStatus,
      updatedAt: FieldValue.serverTimestamp(),
      updatedBy: user.uid,
      updatedByName: actorLabel,
    });
    return "updated";
  });
  if (result === "not-found") return { error: "Request not found." };
  if (result === "invalid-transition") {
    return { error: "Invalid request status transition." };
  }
  return { status: "updated" };
}
