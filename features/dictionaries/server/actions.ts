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
  type TrackingMode,
  type StackComponentSource,
  normalizeAccountingStatus,
} from "@/features/dictionaries/types";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(
  value: unknown,
  maxLength: number,
  allowEmpty = false,
): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim();
  return (
    (allowEmpty || normalized.length > 0) && normalized.length <= maxLength
  )
    ? normalized
    : null;
}

function isAccountingStatus(value: unknown): value is AccountingStatus {
  return normalizeAccountingStatus(value) !== null;
}

function isTrackingMode(value: unknown): value is TrackingMode {
  return value === "serialized" || value === "quantity";
}

function isDictionaryKind(value: unknown): value is DictionaryKind {
  return dictionaryKinds.some((kind) => kind === value);
}

function toDictionaryRecord(
  id: string,
  data: FirebaseFirestore.DocumentData,
): DictionaryRecord {
  return {
    id,
    kind: data.kind,
    name: String(data.name ?? ""),
    nomenclatureCode:
      data.kind === "unit" || data.kind === "workType"
        ? ""
        : String(data.nomenclatureCode ?? ""),
    category:
      data.kind === "unit" || data.kind === "workType"
        ? ""
        : String(data.category ?? ""),
    accountingStatus: isAccountingStatus(data.accountingStatus)
      ? normalizeAccountingStatus(data.accountingStatus)
      : null,
    trackingMode: isTrackingMode(data.trackingMode)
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

async function authorize(permission: "dictionaries.view" | "dictionaries.manage") {
  const user = await getCurrentUser();
  if (!user || !hasPermission(user, permission)) return null;
  return user;
}

async function loadRecords(
  kind: DictionaryKind,
): Promise<DictionaryRecord[]> {
  const snapshot = await getAdminFirestore()
    .collection("dictionaries")
    .where("kind", "==", kind)
    .get();
  return snapshot.docs
    .sort((left, right) =>
      String(left.data().name).localeCompare(String(right.data().name), "uk"),
    )
    .map((document) => toDictionaryRecord(document.id, document.data()));
}

export async function getAllDictionaryRecords(): Promise<
  | { recordsByKind: Partial<Record<DictionaryKind, DictionaryRecord[]>> }
  | { error: string }
> {
  const user = await authorize("dictionaries.view");
  if (!user) return { error: "Access denied." };

  const entries = await Promise.all(
    dictionaryKinds.map(async (kind) => [kind, await loadRecords(kind)] as const),
  );
  return {
    recordsByKind: Object.fromEntries(entries) as Partial<
      Record<DictionaryKind, DictionaryRecord[]>
    >,
  };
}

export async function getDictionaryRecords(
  value: unknown,
): Promise<{ records?: DictionaryRecord[]; error?: string }> {
  const user = await authorize("dictionaries.view");
  if (!user) return { error: "Access denied." };
  if (!isDictionaryKind(value)) return { error: "Invalid dictionary kind." };
  return { records: await loadRecords(value) };
}

export async function saveDictionaryRecord(
  payload: unknown,
): Promise<{ id?: string; error?: string }> {
  const user = await authorize("dictionaries.manage");
  if (!user) return { error: "Access denied." };
  if (!isRecord(payload) || !isDictionaryKind(payload.kind)) {
    return { error: "Invalid dictionary record." };
  }

  const name = text(payload.name, 120);
  const nomenclatureCode = text(payload.nomenclatureCode ?? "", 64, true);
  const category = text(payload.category ?? "", 80, true);
  const note = typeof payload.note === "string" ? payload.note.trim() : "";
  if (
    !name ||
    nomenclatureCode === null ||
    category === null ||
    note.length > 1000
  ) {
    return { error: "Check the dictionary fields." };
  }

  const data: Record<string, unknown> = {
    kind: payload.kind,
    name,
    nomenclatureCode:
      payload.kind === "unit" || payload.kind === "workType"
        ? ""
        : nomenclatureCode,
    category:
      payload.kind === "unit" || payload.kind === "workType" ? "" : category,
    note,
    active: payload.active !== false,
    updatedAt: FieldValue.serverTimestamp(),
    updatedBy: user.uid,
  };

  if (payload.kind === "component" || payload.kind === "uavModel") {
    const accountingStatus = normalizeAccountingStatus(
      payload.accountingStatus,
    );
    if (!accountingStatus) {
      return { error: "Invalid accounting status." };
    }
    data.accountingStatus = accountingStatus;
  }

  if (payload.kind === "component") {
    if (!isTrackingMode(payload.trackingMode)) {
      return { error: "Invalid component tracking mode." };
    }
    data.trackingMode = payload.trackingMode;
  }

  if (payload.kind === "stack") {
    const modelId = text(payload.modelId, 128);
    if (
      !modelId ||
      !Array.isArray(payload.components) ||
      payload.components.length === 0 ||
      payload.components.length > 100
    ) {
      return { error: "Invalid stack configuration." };
    }

    const components: Array<{
      componentId: string;
      quantity: number;
      firmwareVersion: string;
      source: StackComponentSource;
    }> = [];
    for (const candidate of payload.components) {
      if (!isRecord(candidate)) {
        return { error: "Invalid stack component." };
      }

      const componentId = text(candidate.componentId, 128);
      const firmwareVersion = text(
        candidate.firmwareVersion ?? "",
        120,
        true,
      );
      const source =
        candidate.source === "additional" ? "additional" : "factory";
      if (
        !componentId ||
        firmwareVersion === null ||
        !Number.isInteger(candidate.quantity) ||
        (candidate.quantity as number) < 1 ||
        (candidate.quantity as number) > 1000
      ) {
        return { error: "Invalid stack component." };
      }
      components.push({
        componentId,
        firmwareVersion,
        source,
        quantity: candidate.quantity as number,
      });
    }
    if (
      new Set(components.map(({ componentId }) => componentId)).size !==
      components.length
    ) {
      return { error: "A component can appear only once in a stack." };
    }

    const firestore = getAdminFirestore();
    const [model, ...componentSnapshots] = await Promise.all([
      firestore.collection("dictionaries").doc(modelId).get(),
      ...components.map(({ componentId }) =>
        firestore.collection("dictionaries").doc(componentId).get(),
      ),
    ]);
    if (
      !model.exists ||
      model.data()?.kind !== "uavModel" ||
      model.data()?.active === false
    ) {
      return { error: "UAV model not found." };
    }
    if (
      componentSnapshots.some(
        (snapshot) =>
          !snapshot.exists ||
          snapshot.data()?.kind !== "component" ||
          snapshot.data()?.active === false,
      )
    ) {
      return { error: "A stack component is unavailable." };
    }

    data.modelId = modelId;
    data.components = components;
  }

  const firestore = getAdminFirestore();
  const idForDuplicateCheck = text(payload.id, 128);
  if (payload.id && !idForDuplicateCheck) {
    return { error: "Invalid dictionary record ID." };
  }
  const sameKindRecords = await firestore
    .collection("dictionaries")
    .where("kind", "==", payload.kind)
    .get();
  const duplicateName = sameKindRecords.docs.find(
    (document) =>
      document.id !== idForDuplicateCheck &&
      String(document.data().name ?? "").trim().toLocaleLowerCase("uk") ===
        name.toLocaleLowerCase("uk"),
  );
  if (duplicateName) {
    return { error: "Запис із такою назвою вже існує в цьому довіднику." };
  }
  if (
    payload.kind !== "unit" &&
    payload.kind !== "workType" &&
    nomenclatureCode &&
    sameKindRecords.docs.some(
      (document) =>
        document.id !== idForDuplicateCheck &&
        String(document.data().nomenclatureCode ?? "").trim() ===
          nomenclatureCode,
    )
  ) {
    return {
      error: "Запис із таким номенклатурним кодом уже існує в цьому довіднику.",
    };
  }

  const id = text(payload.id, 128);
  if (!payload.id) {
    const reference = firestore.collection("dictionaries").doc();
    await reference.set({
      ...data,
      createdAt: FieldValue.serverTimestamp(),
      createdBy: user.uid,
    });
    return { id: reference.id };
  }
  if (!id) return { error: "Invalid dictionary record ID." };

  const reference = firestore.collection("dictionaries").doc(id);
  const existing = await reference.get();
  if (!existing.exists || existing.data()?.kind !== payload.kind) {
    return { error: "Dictionary record not found." };
  }

  if (
    payload.kind === "component" &&
    existing.data()?.trackingMode !== data.trackingMode
  ) {
    const [assets, centralBalance, unitBalances, installedComponents] =
      await Promise.all([
        firestore
          .collection("inventoryAssets")
          .where("itemId", "==", id)
          .limit(1)
          .get(),
        firestore.collection("stockBalances").doc(id).get(),
        firestore
          .collection("unitStockBalances")
          .where("componentId", "==", id)
          .limit(1)
          .get(),
        firestore
          .collection("droneComponents")
          .where("componentId", "==", id)
          .limit(1)
          .get(),
      ]);
    if (
      !assets.empty ||
      centralBalance.exists ||
      !unitBalances.empty ||
      !installedComponents.empty
    ) {
      return {
        error:
          "Tracking mode cannot change after inventory or installation records exist.",
      };
    }
  }

  await reference.update(data);
  return { id };
}
