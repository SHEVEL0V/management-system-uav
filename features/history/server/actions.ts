"use server";

import { hasPermission } from "@/features/auth/access-control";
import { getCurrentUser } from "@/features/auth/server/session";
import { getAdminFirestore } from "@/lib/firebase-admin";
import {
  normalizeAccountingStatus,
  type AccountingStatus,
} from "@/features/dictionaries/types";

export type OperationSource = "repair" | "inventory";

export type OperationLogEntry = {
  id: string;
  source: OperationSource;
  action: string;
  title: string;
  serialNumbers: string[];
  unitName: string | null;
  accountingStatus: AccountingStatus | null;
  details: string;
  requiresQualityAct: boolean;
  performedByName: string;
  createdAt: string | null;
};

const movementActionLabels: Record<string, string> = {
  receive: "Прийом на склад",
  return: "Повернення з підрозділу",
  issue: "Видача підрозділу",
  install: "Встановлення",
  remove: "Зняття",
  reconcile: "Розподіл залишку",
};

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

export async function getOperationsHistory(): Promise<
  { entries: OperationLogEntry[] } | { error: string }
> {
  const user = await getCurrentUser();
  if (!user || !hasPermission(user, "history.view")) {
    return { error: "Access denied." };
  }

  const firestore = getAdminFirestore();
  const [eventsSnapshot, movementsSnapshot] = await Promise.all([
    firestore
      .collection("maintenanceEvents")
      .orderBy("createdAt", "desc")
      .limit(300)
      .get(),
    firestore
      .collection("stockMovements")
      .orderBy("createdAt", "desc")
      .limit(300)
      .get(),
  ]);

  const repairEntries: OperationLogEntry[] = eventsSnapshot.docs.map(
    (document) => {
      const data = document.data();
      const serials: string[] = [];
      if (typeof data.droneSerial === "string" && data.droneSerial.trim()) {
        serials.push(data.droneSerial.trim());
      }
      if (
        typeof data.componentSerial === "string" &&
        data.componentSerial.trim()
      ) {
        serials.push(data.componentSerial.trim());
      }
      const details = [
        typeof data.droneModelName === "string" ? data.droneModelName : null,
        typeof data.componentName === "string" ? data.componentName : null,
        typeof data.firmwareVersion === "string"
          ? `Прошивка ${data.firmwareVersion}`
          : null,
        typeof data.details === "string" && data.details.trim()
          ? data.details.trim()
          : null,
      ]
        .filter(Boolean)
        .join(" · ");

      return {
        id: `repair-${document.id}`,
        source: "repair",
        action: String(data.workType ?? data.eventType ?? "Ремонт"),
        title: String(data.droneSerial ?? data.componentName ?? "БпЛА"),
        serialNumbers: serials,
        unitName: null,
        accountingStatus: normalizeAccountingStatus(data.accountingStatus),
        details,
        requiresQualityAct: data.requiresQualityAct === true,
        performedByName: String(data.performedByName ?? ""),
        createdAt: toIsoString(data.createdAt),
      };
    },
  );

  const inventoryEntries: OperationLogEntry[] = movementsSnapshot.docs.map(
    (document) => {
      const data = document.data();
      const actionKey = String(data.action ?? "");
      const serialNumbers = Array.isArray(data.serialNumbers)
        ? data.serialNumbers.filter(
            (serial): serial is string => typeof serial === "string",
          )
        : [];
      const qty =
        typeof data.quantity === "number" && Number.isFinite(data.quantity)
          ? data.quantity
          : serialNumbers.length || 1;
      return {
        id: `inv-${document.id}`,
        source: "inventory",
        action: movementActionLabels[actionKey] ?? actionKey,
        title: `${String(data.itemName ?? "Майно")} × ${qty}`,
        serialNumbers,
        unitName: typeof data.unitName === "string" ? data.unitName : null,
        accountingStatus: normalizeAccountingStatus(data.accountingStatus),
        details: serialNumbers.length > 0 ? `СН: ${serialNumbers.join(", ")}` : "",
        requiresQualityAct: false,
        performedByName: String(data.performedByName ?? ""),
        createdAt: toIsoString(data.createdAt),
      };
    },
  );

  const entries = [...repairEntries, ...inventoryEntries].sort((left, right) =>
    String(right.createdAt ?? "").localeCompare(String(left.createdAt ?? "")),
  );

  return { entries };
}
