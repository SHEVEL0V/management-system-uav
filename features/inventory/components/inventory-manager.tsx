"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Chip,
  FormControl,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Stack,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TablePagination,
  TableRow,
  Tabs,
  TextField,
  Typography,
} from "@mui/material";
import type { SelectChangeEvent } from "@mui/material/Select";
import BarcodeScanner from "@/features/shared/components/barcode-scanner";
import {
  getInventoryPageData,
  issueAssetsBySerials,
  reconcileUnassignedBalance,
  recordInventoryMovement,
} from "@/features/inventory/server/actions";
import {
  getBrigadeRegistryList,
  lookupBrigadeRegistry,
  receiveBatchFromBrigadeRegistry,
} from "@/features/brigade-registry/server/actions";
import type { BrigadeRegistryItem } from "@/features/brigade-registry/types";
import type {
  InventoryAsset,
  InventoryKind,
  StockBalance,
  StockMovementSummary,
  UnitStockBalance,
} from "@/features/inventory/types";
import {
  accountingStatusLabels,
  type AccountingStatus,
  type DictionaryRecord,
} from "@/features/dictionaries/types";

type StockData = {
  assets: InventoryAsset[];
  balances: StockBalance[];
  unitBalances: UnitStockBalance[];
  movements: StockMovementSummary[];
};

type InventoryLoad = {
  stock: StockData;
  items: DictionaryRecord[];
  units: DictionaryRecord[];
};

type BrigadeReceiveQueueItem = {
  entry: BrigadeRegistryItem;
  kind: InventoryKind;
  quantity: number;
};

function guessInventoryKind(entry: BrigadeRegistryItem): InventoryKind {
  const haystack = `${entry.type} ${entry.name}`.toLocaleLowerCase("uk");
  if (
    haystack.includes("бпла") ||
    haystack.includes("бпак") ||
    haystack.includes("fpv") ||
    haystack.includes("бомбер")
  ) {
    return "uav";
  }
  return "component";
}

const stateLabels = {
  stock: "На складі",
  issued: "Видано",
  installed: "Встановлено",
};

const movementActionLabels: Record<string, string> = {
  receive: "Прийом на склад",
  return: "Повернення",
  issue: "Видача підрозділу",
  install: "Встановлення",
  remove: "Зняття",
  reconcile: "Розподіл",
};

function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("uk-UA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function splitScannedCodes(raw: string): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const part of raw.split(/[\s,;]+/)) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const key = trimmed.toLocaleLowerCase("uk");
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
  }
  return result;
}

export default function InventoryManager({
  canManage,
}: {
  canManage: boolean;
}) {
  const [inventory, setInventory] = useState<StockData>({
    assets: [],
    balances: [],
    unitBalances: [],
    movements: [],
  });
  const [items, setItems] = useState<DictionaryRecord[]>([]);
  const [units, setUnits] = useState<DictionaryRecord[]>([]);
  const [kind, setKind] = useState<InventoryKind>("component");
  const [itemId, setItemId] = useState("");
  const [unitId, setUnitId] = useState("");
  const [action, setAction] = useState<"receive" | "issue">("receive");
  const [receiveMode, setReceiveMode] = useState<"new" | "return">("new");
  const [accountingStatus, setAccountingStatus] =
    useState<AccountingStatus>("volunteers");
  const [brigadeQuery, setBrigadeQuery] = useState("");
  const [brigadeQueue, setBrigadeQueue] = useState<BrigadeReceiveQueueItem[]>(
    [],
  );
  const [brigadeError, setBrigadeError] = useState("");
  const [brigadeNotFound, setBrigadeNotFound] = useState(false);
  const [brigadeItems, setBrigadeItems] = useState<BrigadeRegistryItem[]>([]);
  const [isLookingUpBrigade, setIsLookingUpBrigade] = useState(false);
  const [issueSerialQuery, setIssueSerialQuery] = useState("");
  const [issueQueue, setIssueQueue] = useState<InventoryAsset[]>([]);
  const [issueError, setIssueError] = useState("");
  const [serialInput, setSerialInput] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [reconcileUnitByComponent, setReconcileUnitByComponent] = useState<
    Record<string, string>
  >({});
  const [reconcileQtyByComponent, setReconcileQtyByComponent] = useState<
    Record<string, number>
  >({});
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [activeTab, setActiveTab] = useState<"stock" | "brigade" | "movements">(
    "stock",
  );
  const [stockSearch, setStockSearch] = useState("");
  const [stockTrackingFilter, setStockTrackingFilter] = useState<
    "all" | "serialized" | "quantity"
  >("all");
  const [stockKindFilter, setStockKindFilter] = useState<"all" | InventoryKind>(
    "all",
  );
  const [stockStateFilter, setStockStateFilter] = useState<
    "all" | InventoryAsset["state"]
  >("all");
  const [stockAccountingFilter, setStockAccountingFilter] = useState<
    "all" | AccountingStatus
  >("all");
  const [stockUnitFilter, setStockUnitFilter] = useState("all");
  const [brigadeListSearch, setBrigadeListSearch] = useState("");
  const [brigadeTypeFilter, setBrigadeTypeFilter] = useState("all");
  const [brigadeUnitFilter, setBrigadeUnitFilter] = useState("all");
  const [brigadePage, setBrigadePage] = useState(0);
  const [brigadeRowsPerPage, setBrigadeRowsPerPage] = useState(50);
  const [movementSearch, setMovementSearch] = useState("");
  const [movementActionFilter, setMovementActionFilter] = useState("all");

  const selectedItem = useMemo(
    () => items.find((item) => item.id === itemId) ?? null,
    [itemId, items],
  );
  const isSerialized =
    kind === "uav" || selectedItem?.trackingMode === "serialized";

  const loadInventory = useCallback(async () => {
    const result = await getInventoryPageData();
    if ("error" in result) throw new Error(result.error);
    return {
      stock: result.inventory,
      items: (kind === "component" ? result.components : result.models).filter(
        (record) => record.active !== false,
      ),
      units: result.units.filter(
        (record) => record.active !== false,
      ),
    } satisfies InventoryLoad;
  }, [kind]);

  useEffect(() => {
    let active = true;

    void loadInventory()
      .then((data) => {
        if (!active) return;
        setInventory(data.stock);
        setItems(data.items);
        setUnits(data.units);
      })
      .catch((error: unknown) => {
        if (active) {
          setErrorMessage(
            error instanceof Error
              ? error.message
              : "Не вдалося завантажити складські дані.",
          );
        }
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    void getBrigadeRegistryList().then((result) => {
      if (active && !("error" in result)) {
        setBrigadeItems(result.items);
      }
    });

    return () => {
      active = false;
    };
  }, [loadInventory]);

  function changeKind(event: SelectChangeEvent<InventoryKind>) {
    selectKind(event.target.value as InventoryKind);
  }

  function selectKind(nextKind: InventoryKind) {
    setKind(nextKind);
    setItemId("");
    setSerialInput("");
  }

  function appendScannedSerial(raw: string) {
    const scanned = splitScannedCodes(raw);
    if (scanned.length === 0) return;
    setSerialInput((current) => {
      const existing = current
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);
      const seen = new Set(existing.map((line) => line.toLocaleLowerCase("uk")));
      const next = [...existing];
      for (const serial of scanned) {
        const key = serial.toLocaleLowerCase("uk");
        if (!seen.has(key)) {
          seen.add(key);
          next.push(serial);
        }
      }
      return next.join("\n");
    });
  }

  function addSerialToIssueQueue(codeOverride?: string) {
    const raw = (codeOverride ?? issueSerialQuery).trim();
    if (!raw) return;
    if (codeOverride !== undefined) setIssueSerialQuery("");
    setIssueError("");

    const codes = splitScannedCodes(raw);
    if (codes.length === 0) return;

    const toAdd: InventoryAsset[] = [];
    const errors: string[] = [];
    const queuedIds = new Set(issueQueue.map((item) => item.id));

    for (const serial of codes) {
      const normalized = serial.toLocaleLowerCase("uk");
      const asset = inventory.assets.find(
        (item) =>
          item.serialNumber.trim().toLocaleLowerCase("uk") === normalized,
      );
      if (!asset) {
        errors.push(`«${serial}» не знайдено`);
        continue;
      }
      if (asset.state !== "stock") {
        errors.push(`«${serial}» не на складі (${stateLabels[asset.state]})`);
        continue;
      }
      if (queuedIds.has(asset.id)) {
        errors.push(`«${serial}» уже в списку`);
        continue;
      }
      queuedIds.add(asset.id);
      toAdd.push(asset);
    }

    if (toAdd.length > 0) {
      setIssueQueue((current) => [...current, ...toAdd]);
    }
    if (errors.length > 0) {
      setIssueError(
        codes.length === 1
          ? `Серійний номер ${errors[0]}.`
          : `Пропущено (${errors.length}): ${errors.join(", ")}.`,
      );
    }
    setIssueSerialQuery("");
  }

  async function confirmIssueQueue() {
    if (issueQueue.length === 0) return;
    setErrorMessage("");
    setIssueError("");
    setSuccessMessage("");
    setIsSaving(true);
    try {
      const result = await issueAssetsBySerials({
        serialNumbers: issueQueue.map((asset) => asset.serialNumber),
      });
      if (result.error) throw new Error(result.error);
      const data = await loadInventory();
      setInventory(data.stock);
      setItems(data.items);
      setUnits(data.units);
      setIssueQueue([]);
      setIssueSerialQuery("");
      setSuccessMessage(`Видано зі складу: ${result.quantity ?? 0}.`);
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Не вдалося підтвердити видачу.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  async function searchBrigadeRegistry(codeOverride?: string) {
    const query = (codeOverride ?? brigadeQuery).trim();
    if (!query) return;
    if (codeOverride !== undefined) setBrigadeQuery("");
    setIsLookingUpBrigade(true);
    setBrigadeNotFound(false);
    setBrigadeError("");
    setErrorMessage("");
    try {
      const normalizedQuery = query.toLocaleLowerCase("uk");
      const tokens = splitScannedCodes(query);
      const exactFullMatch =
        tokens.length > 1
          ? brigadeItems.find((item) => {
              const sn = item.serialNumber.trim().toLocaleLowerCase("uk");
              const nc = item.nomenclatureCode.trim().toLocaleLowerCase("uk");
              return (
                (sn && sn === normalizedQuery) ||
                (nc && nc === normalizedQuery)
              );
            })
          : undefined;

      const lookupQueries =
        tokens.length > 1 && !exactFullMatch ? tokens : [query];
      const isBatchScan = lookupQueries.length > 1;

      const matchedResults = await Promise.all(
        lookupQueries.map(async (q) => {
          const norm = q.toLocaleLowerCase("uk");
          const localMatch = brigadeItems.find((item) => {
            const sn = item.serialNumber.trim().toLocaleLowerCase("uk");
            const nc = item.nomenclatureCode.trim().toLocaleLowerCase("uk");
            return (sn && sn === norm) || (nc && nc === norm);
          });
          if (localMatch) return { query: q, item: localMatch };
          const result = await lookupBrigadeRegistry(q);
          if ("error" in result) throw new Error(result.error);
          return { query: q, item: result.item };
        }),
      );

      const toAdd: BrigadeReceiveQueueItem[] = [];
      const errors: string[] = [];
      const queuedIds = new Set(brigadeQueue.map((item) => item.entry.id));
      const queuedKeys = new Set(
        brigadeQueue
          .filter((item) => item.entry.serialNumber.trim())
          .map(
            (item) =>
              `${item.entry.name.trim().toLocaleLowerCase("uk")}\0${item.entry.serialNumber.trim().toLocaleLowerCase("uk")}`,
          ),
      );
      let foundAny = false;

      for (const { query: q, item: matched } of matchedResults) {
        if (!matched) {
          errors.push(`«${q}» не знайдено`);
          continue;
        }
        foundAny = true;
        const normalizedName = matched.name.trim().toLocaleLowerCase("uk");
        const normalizedSerial = matched.serialNumber
          .trim()
          .toLocaleLowerCase("uk");
        const nameSerialKey = `${normalizedName}\0${normalizedSerial}`;

        if (
          queuedIds.has(matched.id) ||
          (normalizedSerial && queuedKeys.has(nameSerialKey))
        ) {
          errors.push(
            isBatchScan
              ? `«${matched.serialNumber || matched.name}» уже в пачці`
              : `Позицію «${matched.serialNumber || matched.name}» уже додано до пачки прийому`,
          );
          continue;
        }
        if (
          receiveMode === "new" &&
          normalizedSerial &&
          inventory.assets.some(
            (asset) =>
              asset.itemName.trim().toLocaleLowerCase("uk") ===
                normalizedName &&
              asset.serialNumber.trim().toLocaleLowerCase("uk") ===
                normalizedSerial,
          )
        ) {
          errors.push(
            isBatchScan
              ? `«${matched.serialNumber}» уже на складі`
              : `Дубль: «${matched.name}» з СН «${matched.serialNumber}» уже прийнято на склад`,
          );
          continue;
        }
        queuedIds.add(matched.id);
        if (normalizedSerial) queuedKeys.add(nameSerialKey);
        toAdd.push({
          entry: matched,
          kind: guessInventoryKind(matched),
          quantity: matched.serialNumber ? 1 : matched.quantity || 1,
        });
      }

      if (toAdd.length > 0) {
        setBrigadeQueue((current) => [...current, ...toAdd]);
      }

      if (!foundAny) {
        setBrigadeNotFound(true);
        setAccountingStatus("volunteers");
        if (codeOverride !== undefined && !isBatchScan) {
          setBrigadeQuery(query);
        }
        if (isBatchScan && errors.length > 0) {
          setBrigadeError(
            `Не знайдено в базі бригади (${errors.length}): ${errors.join(", ")}.`,
          );
        }
        return;
      }

      if (errors.length > 0) {
        setBrigadeError(
          isBatchScan
            ? `Пропущено (${errors.length}): ${errors.join(", ")}.`
            : `${errors[0]}.`,
        );
      }
      setBrigadeQuery("");
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Не вдалося виконати пошук у базі бригади.",
      );
    } finally {
      setIsLookingUpBrigade(false);
    }
  }

  async function submitBrigadeQueue() {
    if (brigadeQueue.length === 0) return;
    setErrorMessage("");
    setBrigadeError("");
    setSuccessMessage("");
    setIsSaving(true);
    try {
      const result = await receiveBatchFromBrigadeRegistry({
        receiveMode,
        items: brigadeQueue.map(({ entry, kind: itemKind, quantity: qty }) => ({
          registryId: entry.id,
          kind: itemKind,
          quantity: entry.serialNumber ? 1 : qty,
          label: entry.serialNumber
            ? `${entry.name} — ${entry.serialNumber}`
            : entry.name,
        })),
      });
      if (result.error) throw new Error(result.error);

      const data = await loadInventory();
      setInventory(data.stock);
      setItems(data.items);
      setUnits(data.units);

      const failedIds = new Set(result.failed.map((item) => item.registryId));
      setBrigadeQueue((current) =>
        current.filter((item) => failedIds.has(item.entry.id)),
      );
      setBrigadeQuery("");

      if (result.succeeded > 0) {
        setSuccessMessage(
          `${receiveMode === "return" ? "Повернуто" : "Прийнято"} з бази бригади: ${result.succeeded}. Облік: Бригада.`,
        );
      }
      if (result.failed.length > 0) {
        setBrigadeError(
          result.failed
            .map((item) => `${item.label}: ${item.error}`)
            .join(" · "),
        );
      }
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Не вдалося прийняти майно з бази бригади.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  const parsedSerials = useMemo(
    () =>
      serialInput
        .split(/\r?\n/)
        .map((serial) => serial.trim())
        .filter(Boolean),
    [serialInput],
  );
  const uniqueSerialCount = useMemo(
    () => new Set(parsedSerials).size,
    [parsedSerials],
  );

  async function submitMovement(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage("");
    setSuccessMessage("");
    setIsSaving(true);

    try {
      const result = await recordInventoryMovement({
        action,
        receiveMode,
        kind,
        itemId,
        unitId,
        accountingStatus,
        ...(isSerialized
          ? { serialNumbers: parsedSerials }
          : {
              quantity,
              ...(parsedSerials.length > 0
                ? { serialNumbers: parsedSerials }
                : {}),
            }),
      });
      if (result.error) {
        throw new Error(result.error || "Не вдалося провести складську операцію.");
      }

      const data = await loadInventory();
      setInventory(data.stock);
      setItems(data.items);
      setUnits(data.units);
      setSerialInput("");
      setQuantity(1);
      setSuccessMessage(
        `${action === "receive" ? (receiveMode === "return" ? "Повернуто" : "Прийнято") : "Видано"}: ${result.quantity ?? 0}.`,
      );
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Не вдалося провести складську операцію.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  async function handleReconcile(balance: StockBalance) {
    const targetUnitId = reconcileUnitByComponent[balance.componentId] ?? "";
    const targetQty =
      reconcileQtyByComponent[balance.componentId] ?? balance.quantity;
    if (!targetUnitId) {
      setErrorMessage("Оберіть підрозділ для розподілу залишку.");
      return;
    }
    setErrorMessage("");
    setSuccessMessage("");
    setIsSaving(true);
    try {
      const result = await reconcileUnassignedBalance({
        componentId: balance.componentId,
        unitId: targetUnitId,
        quantity: targetQty,
      });
      if (result.error) throw new Error(result.error);
      const data = await loadInventory();
      setInventory(data.stock);
      setItems(data.items);
      setUnits(data.units);
      setSuccessMessage("Залишок розподілено на вибраний підрозділ.");
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Не вдалося розподілити залишок.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  const stockUnitOptions = useMemo(() => {
    const names = new Set<string>();
    for (const asset of inventory.assets) {
      if (asset.assignedUnitName) names.add(asset.assignedUnitName);
    }
    for (const balance of inventory.unitBalances) {
      if (balance.unitName) names.add(balance.unitName);
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b, "uk"));
  }, [inventory.assets, inventory.unitBalances]);

  const brigadeTypeOptions = useMemo(() => {
    const types = new Set<string>();
    for (const item of brigadeItems) {
      if (item.type) types.add(item.type);
    }
    return Array.from(types).sort((a, b) => a.localeCompare(b, "uk"));
  }, [brigadeItems]);

  const brigadeUnitOptions = useMemo(() => {
    const names = new Set<string>();
    for (const item of brigadeItems) {
      if (item.unitName) names.add(item.unitName);
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b, "uk"));
  }, [brigadeItems]);

  const visibleAssets = useMemo(() => {
    const q = stockSearch.trim().toLocaleLowerCase("uk");
    return inventory.assets.filter((asset) => {
      if (stockKindFilter !== "all" && asset.kind !== stockKindFilter) {
        return false;
      }
      if (stockStateFilter !== "all" && asset.state !== stockStateFilter) {
        return false;
      }
      if (
        stockAccountingFilter !== "all" &&
        asset.accountingStatus !== stockAccountingFilter
      ) {
        return false;
      }
      if (
        stockUnitFilter !== "all" &&
        (asset.assignedUnitName || "") !== stockUnitFilter
      ) {
        return false;
      }
      if (q) {
        const hay = [
          asset.itemName,
          asset.serialNumber,
          asset.assignedUnitName || "",
          asset.assignedDroneId || "",
        ]
          .join(" ")
          .toLocaleLowerCase("uk");
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    inventory.assets,
    stockAccountingFilter,
    stockKindFilter,
    stockSearch,
    stockStateFilter,
    stockUnitFilter,
  ]);

  const visibleBalances = inventory.balances;

  const visibleUnitBalances = useMemo(() => {
    const q = stockSearch.trim().toLocaleLowerCase("uk");
    return inventory.unitBalances.filter((balance) => {
      if (stockKindFilter === "uav") return false;
      if (
        stockAccountingFilter !== "all" &&
        balance.accountingStatus !== stockAccountingFilter
      ) {
        return false;
      }
      if (stockUnitFilter !== "all" && balance.unitName !== stockUnitFilter) {
        return false;
      }
      if (stockStateFilter === "stock" && balance.warehouseQuantity <= 0) {
        return false;
      }
      if (stockStateFilter === "issued" && balance.quantity <= 0) {
        return false;
      }
      if (stockStateFilter === "installed") return false;
      if (q) {
        const hay = `${balance.componentName} ${balance.unitName}`.toLocaleLowerCase(
          "uk",
        );
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    inventory.unitBalances,
    stockAccountingFilter,
    stockKindFilter,
    stockSearch,
    stockStateFilter,
    stockUnitFilter,
  ]);

  const filteredBrigadeItems = useMemo(() => {
    const q = brigadeListSearch.trim().toLocaleLowerCase("uk");
    return brigadeItems.filter((item) => {
      if (brigadeTypeFilter !== "all" && item.type !== brigadeTypeFilter) {
        return false;
      }
      if (brigadeUnitFilter !== "all" && item.unitName !== brigadeUnitFilter) {
        return false;
      }
      if (q) {
        const hay = [
          item.name,
          item.serialNumber,
          item.nomenclatureCode,
          item.unitName,
          item.type,
        ]
          .join(" ")
          .toLocaleLowerCase("uk");
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [brigadeItems, brigadeListSearch, brigadeTypeFilter, brigadeUnitFilter]);

  const filteredMovements = useMemo(() => {
    const q = movementSearch.trim().toLocaleLowerCase("uk");
    return inventory.movements.filter((movement) => {
      if (
        movementActionFilter !== "all" &&
        movement.action !== movementActionFilter
      ) {
        return false;
      }
      if (q) {
        const hay = [
          movement.itemName,
          movement.unitName || "",
          movement.performedByName || "",
        ]
          .join(" ")
          .toLocaleLowerCase("uk");
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [inventory.movements, movementActionFilter, movementSearch]);

  const pagedBrigadeItems = useMemo(() => {
    const start = brigadePage * brigadeRowsPerPage;
    return filteredBrigadeItems.slice(start, start + brigadeRowsPerPage);
  }, [brigadePage, brigadeRowsPerPage, filteredBrigadeItems]);

  const hasStockFilters =
    stockSearch.trim() !== "" ||
    stockTrackingFilter !== "all" ||
    stockKindFilter !== "all" ||
    stockStateFilter !== "all" ||
    stockAccountingFilter !== "all" ||
    stockUnitFilter !== "all";

  const hasBrigadeFilters =
    brigadeListSearch.trim() !== "" ||
    brigadeTypeFilter !== "all" ||
    brigadeUnitFilter !== "all";

  const hasMovementFilters =
    movementSearch.trim() !== "" || movementActionFilter !== "all";

  return (
    <Box
      component="section"
      sx={{
        width: "100%",
        maxWidth: 1600,
        mx: "auto",
        px: { xs: 1.5, sm: 2.5, md: 4, xl: 5 },
        py: { xs: 2, md: 4.5 },
      }}
    >
      <Box sx={{ display: { xs: "none", md: "block" } }}>
        <Typography
          color="primary.main"
          sx={{ mb: 1, fontSize: 10, fontWeight: 750, letterSpacing: "0.14em" }}
        >
          ОБЛІК МАЙНА
        </Typography>
        <Typography
          component="h1"
          sx={{ fontSize: { xs: 26, sm: 34 }, fontWeight: 750 }}
        >
          Склад
        </Typography>
        <Typography color="text.secondary" sx={{ mt: 1, mb: 3 }}>
          Приймайте та видавайте серійне обладнання або кількісні комплектуючі.
        </Typography>
      </Box>

      <Stack spacing={2.5}>
        {errorMessage && (
          <Alert severity="error" onClose={() => setErrorMessage("")}>
            {errorMessage}
          </Alert>
        )}
        {successMessage && (
          <Alert severity="success" onClose={() => setSuccessMessage("")}>
            {successMessage}
          </Alert>
        )}

        {canManage && (
          <Paper
            component="form"
            variant="outlined"
            onSubmit={submitMovement}
            sx={{ p: { xs: 2, md: 3 } }}
          >
            <Stack spacing={2}>
              <Typography sx={{ fontSize: 18, fontWeight: 700 }}>
                Складська операція
              </Typography>

              <Stack direction={{ xs: "column", md: "row" }} spacing={2}>
                <FormControl fullWidth>
                  <InputLabel id="movement-action-label">Операція</InputLabel>
                  <Select
                    labelId="movement-action-label"
                    value={action}
                    label="Операція"
                    onChange={(event) => {
                      const nextAction = event.target.value as
                        | "receive"
                        | "issue";
                      setAction(nextAction);
                      setBrigadeQueue([]);
                      setBrigadeError("");
                      setBrigadeNotFound(false);
                    }}
                  >
                    <MenuItem value="receive">Прийом на склад</MenuItem>
                    <MenuItem value="issue">Видача підрозділу</MenuItem>
                  </Select>
                </FormControl>
                {action === "receive" && (
                  <FormControl fullWidth>
                    <InputLabel id="receive-mode-label">Тип прийому</InputLabel>
                    <Select
                      labelId="receive-mode-label"
                      value={receiveMode}
                      label="Тип прийому"
                      onChange={(event) => {
                        setReceiveMode(
                          event.target.value as "new" | "return",
                        );
                        setBrigadeQueue([]);
                        setBrigadeError("");
                        setBrigadeNotFound(false);
                      }}
                    >
                      <MenuItem value="new">Нове надходження</MenuItem>
                      <MenuItem value="return">
                        Повернення з підрозділу
                      </MenuItem>
                    </Select>
                  </FormControl>
                )}
              </Stack>

              {action === "receive" && (
                <Paper
                  variant="outlined"
                  sx={{ p: 2, bgcolor: "action.hover" }}
                >
                  <Stack spacing={1.5}>
                    <Typography sx={{ fontSize: 14, fontWeight: 700 }}>
                      Пошук у базі бригади (штрихкод / СН / номенклатурний код)
                    </Typography>
                    <Stack
                      direction={{ xs: "column", md: "row" }}
                      spacing={1.5}
                      sx={{ alignItems: { md: "center" } }}
                    >
                      <TextField
                        size="small"
                        fullWidth
                        label="Штрихкод, СН або номенклатурний код"
                        value={brigadeQuery}
                        onChange={(event) => {
                          setBrigadeQuery(event.target.value);
                          setBrigadeNotFound(false);
                          setBrigadeError("");
                        }}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") {
                            event.preventDefault();
                            void searchBrigadeRegistry();
                          }
                        }}
                      />
                      <Button
                        type="button"
                        variant="contained"
                        disabled={isLookingUpBrigade || !brigadeQuery.trim()}
                        onClick={() => void searchBrigadeRegistry()}
                      >
                        {isLookingUpBrigade ? "Пошук…" : "Додати"}
                      </Button>
                      <BarcodeScanner
                        onDetected={(value) =>
                          void searchBrigadeRegistry(value)
                        }
                      />
                    </Stack>

                    {brigadeError && (
                      <Alert
                        severity="warning"
                        onClose={() => setBrigadeError("")}
                      >
                        {brigadeError}
                      </Alert>
                    )}

                    {brigadeQueue.length > 0 && (
                      <Stack spacing={1}>
                        <Typography sx={{ fontSize: 13, fontWeight: 700 }}>
                          {receiveMode === "return"
                            ? `До повернення (${brigadeQueue.length}):`
                            : `До прийому (${brigadeQueue.length}):`}
                        </Typography>
                        {brigadeQueue.map(({ entry, kind: itemKind, quantity: qty }) => (
                          <Stack
                            key={entry.id}
                            direction={{ xs: "column", md: "row" }}
                            spacing={1.5}
                            sx={{
                              alignItems: { md: "center" },
                              justifyContent: "space-between",
                              px: 1.5,
                              py: 1,
                              border: 1,
                              borderColor: "divider",
                              borderRadius: 1,
                              bgcolor: "background.paper",
                            }}
                          >
                            <Box sx={{ minWidth: 0, flex: 1 }}>
                              <Typography
                                variant="body2"
                                sx={{ fontWeight: 700 }}
                              >
                                {entry.name}
                                {entry.serialNumber
                                  ? ` — ${entry.serialNumber}`
                                  : ""}
                              </Typography>
                              <Typography
                                variant="caption"
                                color="text.secondary"
                                sx={{ display: "block" }}
                              >
                                Код: {entry.nomenclatureCode || "—"} · СН:{" "}
                                {entry.serialNumber || "без СН"} · Тип майна:{" "}
                                {itemKind === "uav" ? "БпЛА" : "Комплектуюча"} ·
                                Од.: {entry.unitOfMeasure} · Облік: Бригада
                              </Typography>
                            </Box>
                            <Stack
                              direction={{ xs: "column", sm: "row" }}
                              spacing={1}
                              sx={{
                                alignItems: { xs: "stretch", sm: "center" },
                                flexShrink: 0,
                              }}
                            >
                              <TextField
                                size="small"
                                label="Підрозділ"
                                value={entry.unitName}
                                slotProps={{ input: { readOnly: true } }}
                                sx={{ minWidth: { sm: 220 } }}
                              />
                              <Stack
                                direction="row"
                                spacing={1}
                                sx={{
                                  alignItems: "center",
                                  justifyContent: {
                                    xs: "space-between",
                                    sm: "flex-start",
                                  },
                                }}
                              >
                                {!entry.serialNumber && (
                                  <TextField
                                    size="small"
                                    type="number"
                                    label="Кількість"
                                    value={qty}
                                    disabled={isSaving}
                                    onChange={(event) => {
                                      const nextQty = Math.max(
                                        1,
                                        Math.min(
                                          100000,
                                          Number(event.target.value) || 1,
                                        ),
                                      );
                                      setBrigadeQueue((current) =>
                                        current.map((item) =>
                                          item.entry.id === entry.id
                                            ? { ...item, quantity: nextQty }
                                            : item,
                                        ),
                                      );
                                    }}
                                    slotProps={{
                                      htmlInput: { min: 1, max: 100000 },
                                    }}
                                    sx={{
                                      minWidth: 128,
                                      width: { xs: 140, sm: 128 },
                                      flexShrink: 0,
                                    }}
                                  />
                                )}
                                <Button
                                  type="button"
                                  size="small"
                                  color="error"
                                  disabled={isSaving}
                                  sx={{ flexShrink: 0 }}
                                  onClick={() =>
                                    setBrigadeQueue((current) =>
                                      current.filter(
                                        (item) => item.entry.id !== entry.id,
                                      ),
                                    )
                                  }
                                >
                                  Прибрати
                                </Button>
                              </Stack>
                            </Stack>
                          </Stack>
                        ))}
                        <Stack direction="row" spacing={1.5}>
                          <Button
                            type="button"
                            variant="contained"
                            color="success"
                            disabled={isSaving}
                            onClick={() => void submitBrigadeQueue()}
                          >
                            {isSaving
                              ? "Проведення…"
                              : receiveMode === "return"
                                ? "Повернути на склад"
                                : "Прийняти на склад"}
                          </Button>
                          {brigadeQueue.length > 1 && (
                            <Button
                              type="button"
                              color="error"
                              disabled={isSaving}
                              onClick={() => {
                                setBrigadeQueue([]);
                                setBrigadeError("");
                              }}
                            >
                              Очистити
                            </Button>
                          )}
                        </Stack>
                      </Stack>
                    )}

                    {brigadeNotFound && (
                      <Alert severity="info">
                        Не знайдено в базі бригади — оберіть обладнання зі
                        словника нижче. Джерело обліку підтягнеться автоматично.
                      </Alert>
                    )}
                  </Stack>
                </Paper>
              )}

              {action === "issue" && (
                <Paper
                  variant="outlined"
                  sx={{ p: 2, bgcolor: "action.hover" }}
                >
                  <Stack spacing={1.5}>
                    <Typography sx={{ fontSize: 14, fontWeight: 700 }}>
                      Пошук у базі майстерні (скануйте або введіть СН)
                    </Typography>
                    <Stack
                      direction={{ xs: "column", md: "row" }}
                      spacing={1.5}
                      sx={{ alignItems: { md: "center" } }}
                    >
                      <TextField
                        size="small"
                        fullWidth
                        label="Серійний номер"
                        value={issueSerialQuery}
                        onChange={(event) => {
                          setIssueSerialQuery(event.target.value);
                          setIssueError("");
                        }}
                      />
                      <Button
                        type="button"
                        variant="contained"
                        disabled={!issueSerialQuery.trim()}
                        onClick={() => addSerialToIssueQueue()}
                      >
                        Додати
                      </Button>
                      <BarcodeScanner
                        onDetected={(value) => addSerialToIssueQueue(value)}
                      />
                    </Stack>
                    {issueError && (
                      <Alert severity="warning">{issueError}</Alert>
                    )}
                    {issueQueue.length > 0 && (
                      <Stack spacing={1}>
                        <Typography sx={{ fontSize: 13, fontWeight: 700 }}>
                          До видачі ({issueQueue.length}):
                        </Typography>
                        {issueQueue.map((asset) => (
                          <Stack
                            key={asset.id}
                            direction={{ xs: "column", sm: "row" }}
                            spacing={1}
                            sx={{
                              alignItems: { sm: "center" },
                              justifyContent: "space-between",
                              px: 1.5,
                              py: 0.75,
                              border: 1,
                              borderColor: "divider",
                              borderRadius: 1,
                              bgcolor: "background.paper",
                            }}
                          >
                            <Box>
                              <Typography
                                variant="body2"
                                sx={{ fontWeight: 600 }}
                              >
                                {asset.itemName} — {asset.serialNumber}
                              </Typography>
                              <Typography
                                variant="caption"
                                color="text.secondary"
                              >
                                {asset.kind === "uav" ? "БпЛА" : "Комплектуюча"}{" "}
                                · {accountingStatusLabels[asset.accountingStatus]}{" "}
                                ·{" "}
                                {asset.assignedUnitName ||
                                  asset.assignedUnitId ||
                                  "—"}
                              </Typography>
                            </Box>
                            <Button
                              type="button"
                              size="small"
                              color="error"
                              disabled={isSaving}
                              onClick={() =>
                                setIssueQueue((current) =>
                                  current.filter((item) => item.id !== asset.id),
                                )
                              }
                            >
                              Прибрати
                            </Button>
                          </Stack>
                        ))}
                        <Stack direction="row" spacing={1.5}>
                          <Button
                            type="button"
                            variant="contained"
                            color="success"
                            disabled={isSaving}
                            onClick={() => void confirmIssueQueue()}
                          >
                            {isSaving
                              ? "Видача…"
                              : `Підтвердити видачу (${issueQueue.length})`}
                          </Button>
                          {issueQueue.length > 1 && (
                            <Button
                              type="button"
                              color="error"
                              disabled={isSaving}
                              onClick={() => setIssueQueue([])}
                            >
                              Очистити
                            </Button>
                          )}
                        </Stack>
                      </Stack>
                    )}
                  </Stack>
                </Paper>
              )}

              {action === "receive" && brigadeNotFound && (
                <>
                  <Stack direction={{ xs: "column", md: "row" }} spacing={2}>
                    <FormControl fullWidth>
                      <InputLabel id="inventory-kind-label">
                        Тип майна
                      </InputLabel>
                      <Select
                        labelId="inventory-kind-label"
                        value={kind}
                        label="Тип майна"
                        onChange={changeKind}
                      >
                        <MenuItem value="component">Комплектуюча</MenuItem>
                        <MenuItem value="uav">БпЛА</MenuItem>
                      </Select>
                    </FormControl>
                    <FormControl fullWidth required>
                      <InputLabel id="inventory-item-label">
                        Обладнання (словник)
                      </InputLabel>
                      <Select
                        labelId="inventory-item-label"
                        value={itemId}
                        label="Обладнання (словник)"
                        onChange={(event) => {
                          const nextId = event.target.value;
                          setItemId(nextId);
                          const nextItem = items.find(
                            (item) => item.id === nextId,
                          );
                          if (nextItem?.accountingStatus) {
                            setAccountingStatus(nextItem.accountingStatus);
                          }
                        }}
                      >
                        {items.map((item) => (
                          <MenuItem key={item.id} value={item.id}>
                            {item.name}
                          </MenuItem>
                        ))}
                      </Select>
                    </FormControl>
                    <FormControl fullWidth required>
                      <InputLabel id="inventory-unit-label">
                        Підрозділ (за ким рахується)
                      </InputLabel>
                      <Select
                        labelId="inventory-unit-label"
                        value={unitId}
                        label="Підрозділ (за ким рахується)"
                        onChange={(event) => setUnitId(event.target.value)}
                        required
                      >
                        {units.map((unit) => (
                          <MenuItem key={unit.id} value={unit.id}>
                            {unit.name}
                          </MenuItem>
                        ))}
                      </Select>
                    </FormControl>
                    {action === "receive" && receiveMode === "new" ? (
                      <TextField
                        fullWidth
                        label="Джерело обліку (зі словника)"
                        value={
                          selectedItem?.accountingStatus
                            ? accountingStatusLabels[
                                selectedItem.accountingStatus
                              ]
                            : "—"
                        }
                        slotProps={{ input: { readOnly: true } }}
                      />
                    ) : (
                      (action === "receive" || !isSerialized) && (
                        <FormControl fullWidth>
                          <InputLabel id="accounting-source-label">
                            Джерело обліку
                          </InputLabel>
                          <Select
                            labelId="accounting-source-label"
                            value={accountingStatus}
                            label="Джерело обліку"
                            onChange={(event) =>
                              setAccountingStatus(
                                event.target.value as AccountingStatus,
                              )
                            }
                          >
                            <MenuItem value="brigade">Бригада</MenuItem>
                            <MenuItem value="procurement">Закупівля</MenuItem>
                            <MenuItem value="volunteers">Волонтери</MenuItem>
                          </Select>
                        </FormControl>
                      )
                    )}
                  </Stack>

                  {isSerialized ? (
                    <Stack spacing={1}>
                      <TextField
                        label="Серійні номери — по одному в рядку"
                        value={serialInput}
                        onChange={(event) => setSerialInput(event.target.value)}
                        multiline
                        minRows={3}
                        helperText={`Кількість унікальних СН: ${uniqueSerialCount}`}
                        required
                      />
                      <BarcodeScanner onDetected={appendScannedSerial} />
                    </Stack>
                  ) : (
                    <Stack spacing={1.5}>
                      <TextField
                        label="Кількість"
                        type="number"
                        value={quantity}
                        onChange={(event) =>
                          setQuantity(Number(event.target.value))
                        }
                        slotProps={{ htmlInput: { min: 1, max: 100000 } }}
                        required
                      />
                      <TextField
                        label="Серійні номери (необов’язково, по одному в рядку)"
                        value={serialInput}
                        onChange={(event) => setSerialInput(event.target.value)}
                        multiline
                        minRows={2}
                        helperText={
                          uniqueSerialCount > 0
                            ? `Відскановано унікальних СН: ${uniqueSerialCount}`
                            : "Можна залишити порожнім для кількісного обліку"
                        }
                      />
                      <BarcodeScanner onDetected={appendScannedSerial} />
                    </Stack>
                  )}

                  <Button
                    type="submit"
                    variant="contained"
                    disabled={
                      isSaving ||
                      !itemId ||
                      !unitId ||
                      (isSerialized && parsedSerials.length === 0)
                    }
                    sx={{ alignSelf: "flex-start" }}
                  >
                    {isSaving
                      ? "Проведення…"
                      : action === "receive"
                        ? receiveMode === "return"
                          ? "Повернути на склад"
                          : "Прийняти на склад"
                        : "Видати підрозділу"}
                  </Button>
                </>
              )}
            </Stack>
          </Paper>
        )}

        <Paper variant="outlined" sx={{ overflow: "hidden" }}>
          <Tabs
            value={activeTab}
            onChange={(_event, nextTab: "stock" | "brigade" | "movements") =>
              setActiveTab(nextTab)
            }
            variant="scrollable"
            scrollButtons="auto"
            allowScrollButtonsMobile
            sx={{
              borderBottom: 1,
              borderColor: "divider",
              px: { xs: 1, sm: 2 },
            }}
          >
            <Tab
              value="stock"
              label={`Залишки (${inventory.assets.length + inventory.unitBalances.length})`}
            />
            <Tab
              value="brigade"
              label={`База бригади (${brigadeItems.length})`}
            />
            <Tab
              value="movements"
              label={`Журнал рухів (${inventory.movements.length})`}
            />
          </Tabs>
        </Paper>

        {activeTab === "stock" && (
          <Stack spacing={2.5}>
            <Paper variant="outlined" sx={{ p: { xs: 1.5, sm: 2.5 } }}>
              <Stack spacing={1.5}>
                <Stack
                  direction="row"
                  spacing={1}
                  sx={{
                    alignItems: "center",
                    justifyContent: "space-between",
                    flexWrap: "wrap",
                    gap: 1,
                  }}
                >
                  <Stack
                    direction="row"
                    spacing={1}
                    sx={{ flexWrap: "wrap", gap: 0.75 }}
                  >
                    <Chip
                      size="small"
                      label={`Усі: ${visibleAssets.length + visibleUnitBalances.length}`}
                      color={
                        stockTrackingFilter === "all" ? "primary" : "default"
                      }
                      variant={
                        stockTrackingFilter === "all" ? "filled" : "outlined"
                      }
                      onClick={() => setStockTrackingFilter("all")}
                    />
                    <Chip
                      size="small"
                      label={`Серійні: ${visibleAssets.length}`}
                      color={
                        stockTrackingFilter === "serialized"
                          ? "primary"
                          : "default"
                      }
                      variant={
                        stockTrackingFilter === "serialized"
                          ? "filled"
                          : "outlined"
                      }
                      onClick={() => setStockTrackingFilter("serialized")}
                    />
                    <Chip
                      size="small"
                      label={`Кількісні: ${visibleUnitBalances.length}`}
                      color={
                        stockTrackingFilter === "quantity"
                          ? "primary"
                          : "default"
                      }
                      variant={
                        stockTrackingFilter === "quantity"
                          ? "filled"
                          : "outlined"
                      }
                      onClick={() => setStockTrackingFilter("quantity")}
                    />
                  </Stack>
                  {hasStockFilters && (
                    <Button
                      size="small"
                      onClick={() => {
                        setStockSearch("");
                        setStockTrackingFilter("all");
                        setStockKindFilter("all");
                        setStockStateFilter("all");
                        setStockAccountingFilter("all");
                        setStockUnitFilter("all");
                      }}
                    >
                      Скинути фільтри
                    </Button>
                  )}
                </Stack>
                <Stack
                  direction={{ xs: "column", md: "row" }}
                  spacing={1.5}
                  sx={{ alignItems: { md: "center" } }}
                >
                  <TextField
                    size="small"
                    fullWidth
                    label="Пошук (назва, СН, підрозділ)"
                    value={stockSearch}
                    onChange={(event) => setStockSearch(event.target.value)}
                  />
                  <BarcodeScanner
                    onDetected={(value) => setStockSearch(value)}
                  />
                </Stack>
                <Box
                  sx={{
                    display: "grid",
                    gridTemplateColumns: {
                      xs: "1fr",
                      sm: "repeat(2, 1fr)",
                      lg: "repeat(4, 1fr)",
                    },
                    gap: 1.5,
                  }}
                >
                  <FormControl size="small" fullWidth>
                    <InputLabel id="stock-kind-filter-label">Тип</InputLabel>
                    <Select
                      labelId="stock-kind-filter-label"
                      value={stockKindFilter}
                      label="Тип"
                      onChange={(event) =>
                        setStockKindFilter(
                          event.target.value as "all" | InventoryKind,
                        )
                      }
                    >
                      <MenuItem value="all">Усі типи</MenuItem>
                      <MenuItem value="uav">БпЛА</MenuItem>
                      <MenuItem value="component">Комплектуюча</MenuItem>
                    </Select>
                  </FormControl>
                  <FormControl size="small" fullWidth>
                    <InputLabel id="stock-state-filter-label">Стан</InputLabel>
                    <Select
                      labelId="stock-state-filter-label"
                      value={stockStateFilter}
                      label="Стан"
                      onChange={(event) =>
                        setStockStateFilter(
                          event.target.value as "all" | InventoryAsset["state"],
                        )
                      }
                    >
                      <MenuItem value="all">Усі стани</MenuItem>
                      <MenuItem value="stock">На складі</MenuItem>
                      <MenuItem value="issued">Видано</MenuItem>
                      <MenuItem value="installed">Встановлено</MenuItem>
                    </Select>
                  </FormControl>
                  <FormControl size="small" fullWidth>
                    <InputLabel id="stock-accounting-filter-label">
                      Джерело обліку
                    </InputLabel>
                    <Select
                      labelId="stock-accounting-filter-label"
                      value={stockAccountingFilter}
                      label="Джерело обліку"
                      onChange={(event) =>
                        setStockAccountingFilter(
                          event.target.value as "all" | AccountingStatus,
                        )
                      }
                    >
                      <MenuItem value="all">Усі джерела</MenuItem>
                      <MenuItem value="brigade">Бригада</MenuItem>
                      <MenuItem value="procurement">Закупівля</MenuItem>
                      <MenuItem value="volunteers">Волонтери</MenuItem>
                    </Select>
                  </FormControl>
                  <FormControl size="small" fullWidth>
                    <InputLabel id="stock-unit-filter-label">
                      Підрозділ
                    </InputLabel>
                    <Select
                      labelId="stock-unit-filter-label"
                      value={stockUnitFilter}
                      label="Підрозділ"
                      onChange={(event) =>
                        setStockUnitFilter(event.target.value)
                      }
                    >
                      <MenuItem value="all">Усі підрозділи</MenuItem>
                      {stockUnitOptions.map((unitName) => (
                        <MenuItem key={unitName} value={unitName}>
                          {unitName}
                        </MenuItem>
                      ))}
                    </Select>
                  </FormControl>
                </Box>
              </Stack>
            </Paper>

            <Paper variant="outlined" sx={{ p: { xs: 1.5, md: 3 } }}>
              <Typography sx={{ mb: 1.5, fontSize: 17, fontWeight: 700 }}>
                Залишки на складі
              </Typography>
              <TableContainer sx={{ maxHeight: "65vh" }}>
                <Table size="small" stickyHeader>
                  <TableHead>
                    <TableRow>
                      <TableCell>Дата</TableCell>
                      <TableCell>Назва</TableCell>
                      <TableCell>Номенклатурний код</TableCell>
                      <TableCell>Серійний номер</TableCell>
                      <TableCell>Тип</TableCell>
                      <TableCell>К-сть</TableCell>
                      <TableCell>Од.</TableCell>
                      <TableCell>Підрозділ</TableCell>
                      <TableCell>Облік</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {stockTrackingFilter !== "quantity" &&
                      visibleAssets.map((asset) => (
                        <TableRow key={`asset-${asset.id}`}>
                          <TableCell>{formatDate(asset.receivedAt)}</TableCell>
                          <TableCell>{asset.itemName}</TableCell>
                          <TableCell>{asset.nomenclatureCode || "—"}</TableCell>
                          <TableCell>{asset.serialNumber || "—"}</TableCell>
                          <TableCell>
                            {asset.itemType ||
                              (asset.kind === "uav" ? "БпЛА" : "Комплектуюча")}
                          </TableCell>
                          <TableCell>1</TableCell>
                          <TableCell>{asset.unitOfMeasure || "од."}</TableCell>
                          <TableCell>
                            {asset.assignedUnitName ||
                              asset.assignedUnitId ||
                              asset.assignedDroneId ||
                              "—"}
                          </TableCell>
                          <TableCell>
                            {accountingStatusLabels[asset.accountingStatus]}
                          </TableCell>
                        </TableRow>
                      ))}
                    {stockTrackingFilter !== "serialized" &&
                      visibleUnitBalances.map((balance) => (
                        <TableRow key={`qty-${balance.id}`}>
                          <TableCell>{formatDate(balance.updatedAt)}</TableCell>
                          <TableCell>{balance.componentName}</TableCell>
                          <TableCell>
                            {balance.nomenclatureCode || "—"}
                          </TableCell>
                          <TableCell>—</TableCell>
                          <TableCell>
                            {balance.itemType || "Комплектуюча"}
                          </TableCell>
                          <TableCell>{balance.warehouseQuantity}</TableCell>
                          <TableCell>
                            {balance.unitOfMeasure || "од."}
                          </TableCell>
                          <TableCell>{balance.unitName || "—"}</TableCell>
                          <TableCell>
                            {accountingStatusLabels[balance.accountingStatus]}
                          </TableCell>
                        </TableRow>
                      ))}
                    {isLoading && (
                      <TableRow>
                        <TableCell colSpan={9} align="center">
                          Завантаження…
                        </TableCell>
                      </TableRow>
                    )}
                    {!isLoading &&
                      (stockTrackingFilter === "quantity"
                        ? visibleUnitBalances.length === 0
                        : stockTrackingFilter === "serialized"
                          ? visibleAssets.length === 0
                          : visibleAssets.length === 0 &&
                            visibleUnitBalances.length === 0) && (
                        <TableRow>
                          <TableCell colSpan={9} align="center">
                            {hasStockFilters
                              ? "За обраними фільтрами нічого не знайдено."
                              : "Залишків на складі ще немає."}
                          </TableCell>
                        </TableRow>
                      )}
                  </TableBody>
                </Table>
              </TableContainer>
            </Paper>

            {visibleBalances.length > 0 && (
              <Paper variant="outlined" sx={{ p: { xs: 1.5, md: 3 } }}>
                <Typography sx={{ mb: 1, fontSize: 17, fontWeight: 700 }}>
                  Нерозподілені залишки
                </Typography>
                <Typography
                  color="text.secondary"
                  sx={{ mb: 2, fontSize: 13 }}
                >
                  Історичні залишки без закріпленого підрозділу. Розподіліть їх
                  вручну.
                </Typography>
                <TableContainer sx={{ maxHeight: "65vh" }}>
                  <Table size="small" stickyHeader>
                    <TableHead>
                      <TableRow>
                        <TableCell>Комплектуюча</TableCell>
                        <TableCell>Залишок</TableCell>
                        <TableCell>Облік</TableCell>
                        {canManage && <TableCell>Підрозділ</TableCell>}
                        {canManage && <TableCell>Кількість</TableCell>}
                        {canManage && <TableCell>Дія</TableCell>}
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {visibleBalances.map((balance) => (
                        <TableRow key={balance.componentId}>
                          <TableCell>{balance.componentName}</TableCell>
                          <TableCell>{balance.quantity}</TableCell>
                          <TableCell>
                            {accountingStatusLabels[balance.accountingStatus]}
                          </TableCell>
                          {canManage && (
                            <>
                              <TableCell sx={{ minWidth: 180 }}>
                                <Select
                                  size="small"
                                  fullWidth
                                  displayEmpty
                                  value={
                                    reconcileUnitByComponent[
                                      balance.componentId
                                    ] ?? ""
                                  }
                                  onChange={(event) =>
                                    setReconcileUnitByComponent((current) => ({
                                      ...current,
                                      [balance.componentId]: event.target.value,
                                    }))
                                  }
                                >
                                  <MenuItem value="">
                                    Оберіть підрозділ
                                  </MenuItem>
                                  {units.map((unit) => (
                                    <MenuItem key={unit.id} value={unit.id}>
                                      {unit.name}
                                    </MenuItem>
                                  ))}
                                </Select>
                              </TableCell>
                              <TableCell sx={{ width: 110 }}>
                                <TextField
                                  size="small"
                                  type="number"
                                  value={
                                    reconcileQtyByComponent[
                                      balance.componentId
                                    ] ?? balance.quantity
                                  }
                                  onChange={(event) =>
                                    setReconcileQtyByComponent((current) => ({
                                      ...current,
                                      [balance.componentId]: Number(
                                        event.target.value,
                                      ),
                                    }))
                                  }
                                  slotProps={{
                                    htmlInput: { min: 1, max: balance.quantity },
                                  }}
                                />
                              </TableCell>
                              <TableCell>
                                <Button
                                  size="small"
                                  variant="outlined"
                                  disabled={isSaving}
                                  onClick={() => void handleReconcile(balance)}
                                >
                                  Розподілити
                                </Button>
                              </TableCell>
                            </>
                          )}
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TableContainer>
              </Paper>
            )}
          </Stack>
        )}

        {activeTab === "brigade" && (
          <Stack spacing={2}>
            <Paper variant="outlined" sx={{ p: { xs: 1.5, sm: 2.5 } }}>
              <Stack spacing={1.5}>
                <Stack
                  direction="row"
                  spacing={1}
                  sx={{
                    alignItems: "center",
                    justifyContent: "space-between",
                    flexWrap: "wrap",
                    gap: 1,
                  }}
                >
                  <Chip
                    size="small"
                    label={`Показано: ${filteredBrigadeItems.length} з ${brigadeItems.length}`}
                  />
                  {hasBrigadeFilters && (
                    <Button
                      size="small"
                      onClick={() => {
                        setBrigadeListSearch("");
                        setBrigadeTypeFilter("all");
                        setBrigadeUnitFilter("all");
                        setBrigadePage(0);
                      }}
                    >
                      Скинути фільтри
                    </Button>
                  )}
                </Stack>
                <Stack
                  direction={{ xs: "column", md: "row" }}
                  spacing={1.5}
                  sx={{ alignItems: { md: "center" } }}
                >
                  <TextField
                    size="small"
                    fullWidth
                    label="Пошук (назва, СН, код)"
                    value={brigadeListSearch}
                    onChange={(event) => {
                      setBrigadeListSearch(event.target.value);
                      setBrigadePage(0);
                    }}
                  />
                  <BarcodeScanner
                    onDetected={(value) => {
                      setBrigadeListSearch(value);
                      setBrigadePage(0);
                    }}
                  />
                </Stack>
                <Box
                  sx={{
                    display: "grid",
                    gridTemplateColumns: { xs: "1fr", sm: "repeat(2, 1fr)" },
                    gap: 1.5,
                  }}
                >
                  <FormControl size="small" fullWidth>
                    <InputLabel id="brigade-type-filter-label">Тип</InputLabel>
                    <Select
                      labelId="brigade-type-filter-label"
                      value={brigadeTypeFilter}
                      label="Тип"
                      onChange={(event) => {
                        setBrigadeTypeFilter(event.target.value);
                        setBrigadePage(0);
                      }}
                    >
                      <MenuItem value="all">Усі типи</MenuItem>
                      {brigadeTypeOptions.map((typeName) => (
                        <MenuItem key={typeName} value={typeName}>
                          {typeName}
                        </MenuItem>
                      ))}
                    </Select>
                  </FormControl>
                  <FormControl size="small" fullWidth>
                    <InputLabel id="brigade-unit-filter-label">
                      Підрозділ
                    </InputLabel>
                    <Select
                      labelId="brigade-unit-filter-label"
                      value={brigadeUnitFilter}
                      label="Підрозділ"
                      onChange={(event) => {
                        setBrigadeUnitFilter(event.target.value);
                        setBrigadePage(0);
                      }}
                    >
                      <MenuItem value="all">Усі підрозділи</MenuItem>
                      {brigadeUnitOptions.map((unitName) => (
                        <MenuItem key={unitName} value={unitName}>
                          {unitName}
                        </MenuItem>
                      ))}
                    </Select>
                  </FormControl>
                </Box>
              </Stack>
            </Paper>

            <Paper variant="outlined" sx={{ p: { xs: 1.5, md: 3 } }}>
              <Typography sx={{ mb: 1.5, fontSize: 17, fontWeight: 700 }}>
                База бригади (офіційне надходження)
              </Typography>
              <TableContainer sx={{ maxHeight: "65vh" }}>
                <Table size="small" stickyHeader>
                  <TableHead>
                    <TableRow>
                      <TableCell>Дата</TableCell>
                      <TableCell>Назва</TableCell>
                      <TableCell>Номенклатурний код</TableCell>
                      <TableCell>Серійний номер</TableCell>
                      <TableCell>Тип</TableCell>
                      <TableCell>К-сть</TableCell>
                      <TableCell>Од.</TableCell>
                      <TableCell>Підрозділ</TableCell>
                      <TableCell>Облік</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {pagedBrigadeItems.map((item) => (
                      <TableRow key={item.id}>
                        <TableCell>{formatDate(item.date)}</TableCell>
                        <TableCell>{item.name}</TableCell>
                        <TableCell>{item.nomenclatureCode || "—"}</TableCell>
                        <TableCell>{item.serialNumber || "—"}</TableCell>
                        <TableCell>{item.type || "—"}</TableCell>
                        <TableCell>{item.quantity}</TableCell>
                        <TableCell>{item.unitOfMeasure}</TableCell>
                        <TableCell>{item.unitName}</TableCell>
                        <TableCell>Бригада</TableCell>
                      </TableRow>
                    ))}
                    {filteredBrigadeItems.length === 0 && (
                      <TableRow>
                        <TableCell colSpan={9} align="center">
                          {hasBrigadeFilters
                            ? "За обраними фільтрами нічого не знайдено."
                            : "Дані ще не імпортовані."}
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </TableContainer>
              <TablePagination
                component="div"
                count={filteredBrigadeItems.length}
                page={brigadePage}
                onPageChange={(_event, nextPage) => setBrigadePage(nextPage)}
                rowsPerPage={brigadeRowsPerPage}
                onRowsPerPageChange={(event) => {
                  setBrigadeRowsPerPage(Number(event.target.value));
                  setBrigadePage(0);
                }}
                rowsPerPageOptions={[25, 50, 100, 200]}
                labelRowsPerPage="На сторінці:"
                labelDisplayedRows={({ from, to, count }) =>
                  `${from}–${to} з ${count}`
                }
              />
            </Paper>
          </Stack>
        )}

        {activeTab === "movements" && (
          <Stack spacing={2}>
            <Paper variant="outlined" sx={{ p: { xs: 1.5, sm: 2.5 } }}>
              <Stack spacing={1.5}>
                <Stack
                  direction="row"
                  spacing={1}
                  sx={{
                    alignItems: "center",
                    justifyContent: "space-between",
                    flexWrap: "wrap",
                    gap: 1,
                  }}
                >
                  <Chip
                    size="small"
                    label={`Показано: ${filteredMovements.length} з ${inventory.movements.length}`}
                  />
                  {hasMovementFilters && (
                    <Button
                      size="small"
                      onClick={() => {
                        setMovementSearch("");
                        setMovementActionFilter("all");
                      }}
                    >
                      Скинути фільтри
                    </Button>
                  )}
                </Stack>
                <Box
                  sx={{
                    display: "grid",
                    gridTemplateColumns: { xs: "1fr", sm: "2fr 1fr" },
                    gap: 1.5,
                  }}
                >
                  <TextField
                    size="small"
                    fullWidth
                    label="Пошук (назва, підрозділ, позивний)"
                    value={movementSearch}
                    onChange={(event) => setMovementSearch(event.target.value)}
                  />
                  <FormControl size="small" fullWidth>
                    <InputLabel id="movement-action-filter-label">
                      Операція
                    </InputLabel>
                    <Select
                      labelId="movement-action-filter-label"
                      value={movementActionFilter}
                      label="Операція"
                      onChange={(event) =>
                        setMovementActionFilter(event.target.value)
                      }
                    >
                      <MenuItem value="all">Усі операції</MenuItem>
                      {Object.entries(movementActionLabels).map(
                        ([key, label]) => (
                          <MenuItem key={key} value={key}>
                            {label}
                          </MenuItem>
                        ),
                      )}
                    </Select>
                  </FormControl>
                </Box>
              </Stack>
            </Paper>

            <Paper variant="outlined" sx={{ p: { xs: 1.5, md: 3 } }}>
              <Typography sx={{ mb: 1.5, fontSize: 17, fontWeight: 700 }}>
                Останні рухи складу
              </Typography>
              <TableContainer sx={{ maxHeight: "65vh" }}>
                <Table size="small" stickyHeader>
                  <TableHead>
                    <TableRow>
                      <TableCell>Дата</TableCell>
                      <TableCell>Операція</TableCell>
                      <TableCell>Номенклатура</TableCell>
                      <TableCell>Підрозділ</TableCell>
                      <TableCell>Облік</TableCell>
                      <TableCell>Кількість</TableCell>
                      <TableCell>Позивний</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {filteredMovements.map((movement) => (
                      <TableRow key={movement.id}>
                        <TableCell>{formatDate(movement.createdAt)}</TableCell>
                        <TableCell>
                          {movementActionLabels[movement.action] ??
                            movement.action}
                        </TableCell>
                        <TableCell>{movement.itemName}</TableCell>
                        <TableCell>{movement.unitName || "—"}</TableCell>
                        <TableCell>
                          {accountingStatusLabels[movement.accountingStatus]}
                        </TableCell>
                        <TableCell>{movement.quantity}</TableCell>
                        <TableCell>{movement.performedByName || "—"}</TableCell>
                      </TableRow>
                    ))}
                    {filteredMovements.length === 0 && (
                      <TableRow>
                        <TableCell colSpan={7} align="center">
                          {hasMovementFilters
                            ? "За обраними фільтрами нічого не знайдено."
                            : "Рухів ще немає."}
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </TableContainer>
            </Paper>
          </Stack>
        )}
      </Stack>
    </Box>
  );
}
