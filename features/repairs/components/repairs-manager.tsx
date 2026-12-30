"use client";

import { useEffect, useState } from "react";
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
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from "@mui/material";
import type { SelectChangeEvent } from "@mui/material/Select";
import {
  accountingStatusLabels,
  type AccountingStatus,
  type DictionaryRecord,
} from "@/features/dictionaries/types";
import type { InventoryAsset } from "@/features/inventory/types";
import BarcodeScanner from "@/features/shared/components/barcode-scanner";
import {
  getRepairPageData,
  recordMaintenanceEvent,
} from "@/features/repairs/server/actions";
import type {
  InstalledComponent,
  MaintenanceEvent,
} from "@/features/repairs/types";

type EventKind = MaintenanceEvent["eventType"];

const stateLabels: Record<InventoryAsset["state"], string> = {
  stock: "На складі",
  issued: "Видано",
  installed: "Встановлено",
};

const eventLabels: Record<EventKind, string> = {
  work: "Робота",
  install: "Встановлення комплектуючої",
  remove: "Зняття комплектуючої",
  firmware: "Прошивка",
};

export default function RepairsManager({
  canManage,
  initialDroneId,
}: {
  canManage: boolean;
  initialDroneId: string;
}) {
  const [drones, setDrones] = useState<InventoryAsset[]>([]);
  const [components, setComponents] = useState<DictionaryRecord[]>([]);
  const [workTypes, setWorkTypes] = useState<DictionaryRecord[]>([]);
  const [modules, setModules] = useState<DictionaryRecord[]>([]);
  const [firmwareVersions, setFirmwareVersions] = useState<DictionaryRecord[]>([]);
  const [events, setEvents] = useState<MaintenanceEvent[]>([]);
  const [installedComponents, setInstalledComponents] = useState<
    InstalledComponent[]
  >([]);
  const [droneId, setDroneId] = useState(initialDroneId);
  const [droneSearchQuery, setDroneSearchQuery] = useState("");
  const [droneSearchError, setDroneSearchError] = useState("");
  const [repairQueue, setRepairQueue] = useState<InventoryAsset[]>([]);
  const [droneSerialInput, setDroneSerialInput] = useState("");
  const [eventType, setEventType] = useState<EventKind>("work");
  const [componentId, setComponentId] = useState("");
  const [componentAssetId, setComponentAssetId] = useState("");
  const [componentSerialInput, setComponentSerialInput] = useState("");
  const [accountingStatus, setAccountingStatus] =
    useState<AccountingStatus>("brigade");
  const [workType, setWorkType] = useState("");
  const [moduleName, setModuleName] = useState("");
  const [firmwareVersion, setFirmwareVersion] = useState("");
  const [details, setDetails] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [pendingOperations, setPendingOperations] = useState<
    Array<{ id: string; summary: string; payload: Record<string, unknown> }>
  >([]);
  const [editingOperationId, setEditingOperationId] = useState<string | null>(
    null,
  );
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  const selectedComponent = components.find(
    (component) => component.id === componentId,
  );
  const selectedDrone = drones.find((drone) => drone.id === droneId) ?? null;
  const isSerialized = selectedComponent?.trackingMode === "serialized";
  const [allAssets, setAllAssets] = useState<InventoryAsset[]>([]);
  const availableComponentAssets = allAssets.filter((asset) => {
    if (asset.kind !== "component" || asset.itemId !== componentId) return false;
    if (eventType === "install") {
      return asset.state === "stock";
    }
    return asset.state === "installed" && asset.assignedDroneId === droneId;
  });
  const installedModuleAssets = allAssets.filter(
    (asset) =>
      asset.kind === "component" &&
      asset.state === "installed" &&
      asset.assignedDroneId === droneId,
  );

  useEffect(() => {
    let active = true;

    getRepairPageData(droneId)
      .then((result) => {
        if (!active) return;
        if ("error" in result) throw new Error(result.error);
        const assets = result.assets;
        setAllAssets(assets);
        setDrones(assets.filter((asset) => asset.kind === "uav"));
        setComponents(result.components.filter((record) => record.active));
        setWorkTypes(result.workTypes.filter((record) => record.active));
        setModules(result.modules.filter((record) => record.active));
        setFirmwareVersions(
          result.firmwareVersions.filter((record) => record.active),
        );
        setEvents(result.events);
        setInstalledComponents(result.installedComponents);
        const initialDrone = assets.find(
          (asset) =>
            asset.id === initialDroneId &&
            asset.kind === "uav" &&
            asset.state === "stock",
        );
        if (initialDrone) {
          setDroneSerialInput(initialDrone.serialNumber);
          setRepairQueue((current) =>
            current.length === 0 ? [initialDrone] : current,
          );
        }
        if (!assets.some((asset) => asset.id === initialDroneId)) {
          setDroneId(assets.find((asset) => asset.kind === "uav")?.id ?? "");
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setErrorMessage(
            error instanceof Error
              ? error.message
              : "Не вдалося завантажити дані ремонтів.",
          );
        }
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [droneId, initialDroneId]);

  const componentMode = selectedComponent?.trackingMode ?? "quantity";

  function resetComponentSelection() {
    setComponentId("");
    setComponentAssetId("");
    setComponentSerialInput("");
    setQuantity(1);
  }

  function changeEventType(event: SelectChangeEvent<EventKind>) {
    setEventType(event.target.value as EventKind);
    resetComponentSelection();
    setWorkType("");
    setModuleName("");
    setFirmwareVersion("");
  }

  function addDroneToRepairQueue(codeOverride?: string) {
    const query = (codeOverride ?? droneSearchQuery).trim();
    if (!query) return;
    if (codeOverride !== undefined) setDroneSearchQuery("");
    setDroneSearchError("");
    const normalized = query.toLocaleLowerCase("uk");
    const asset = allAssets.find(
      (item) =>
        item.kind === "uav" &&
        item.serialNumber.trim().toLocaleLowerCase("uk") === normalized,
    );
    if (!asset) {
      setDroneSearchError(
        `БпЛА з серійним номером «${query}» відсутній у прийнятому майні на складі.`,
      );
      return;
    }
    if (asset.state !== "stock") {
      setDroneSearchError(
        `БпЛА «${asset.itemName}» (${asset.serialNumber}) зараз не на складі (${stateLabels[asset.state]}).`,
      );
      return;
    }
    if (repairQueue.some((item) => item.id === asset.id)) {
      setDroneSearchError(
        `БпЛА «${asset.itemName} — ${asset.serialNumber}» уже додано до списку ремонту.`,
      );
      setDroneSearchQuery("");
      return;
    }
    setRepairQueue((current) => {
      const next = [...current, asset];
      setDroneSerialInput(next.map((item) => item.serialNumber).join("\n"));
      return next;
    });
    setDroneId(asset.id);
    setDroneSearchQuery("");
    setErrorMessage("");
  }

  function removeDroneFromRepairQueue(assetId: string) {
    setRepairQueue((current) => {
      const next = current.filter((item) => item.id !== assetId);
      setDroneSerialInput(next.map((item) => item.serialNumber).join("\n"));
      if (droneId === assetId) {
        setDroneId(next[0]?.id ?? "");
      }
      return next;
    });
  }

  function clearRepairQueue() {
    setRepairQueue([]);
    setDroneSerialInput("");
    setDroneSearchError("");
    setDroneId("");
  }

  async function reloadHistory() {
    if (!droneId) return;
    const result = await getRepairPageData(droneId);
    if ("error" in result) throw new Error(result.error);
    setEvents(result.events);
    setInstalledComponents(result.installedComponents);
    setAllAssets(result.assets);
  }

  function useScannedComponent(serial: string) {
    if (!componentId) {
      setErrorMessage("Спочатку оберіть комплектуючу.");
      return;
    }
    const asset = availableComponentAssets.find(
      (item) =>
        item.serialNumber.trim().toLocaleLowerCase("uk") ===
        serial.trim().toLocaleLowerCase("uk"),
    );
    if (!asset) {
      setErrorMessage(
        eventType === "install"
          ? `Обладнання «${serial}» відсутнє на складі майстерні або належить іншій номенклатурі.`
          : `Обладнання «${serial}» не встановлене на вибраному БпЛА.`,
      );
      setComponentAssetId("");
      return;
    }
    setComponentAssetId(asset.id);
    setErrorMessage("");
  }

  function buildCurrentOperation(): {
    summary: string;
    payload: Record<string, unknown>;
  } {
    const payload: Record<string, unknown> = {
      droneId,
      eventType,
      details,
      droneSerials: droneSerialInput
        .split(/\r?\n/)
        .map((serial) => serial.trim())
        .filter(Boolean),
    };
    let summary = eventLabels[eventType];
    if (eventType === "work") {
      payload.workType = workType;
      summary = details.trim() ? `${workType}: ${details.trim()}` : workType;
    }
    if (eventType === "firmware") {
      payload.moduleName = moduleName;
      payload.firmwareVersion = firmwareVersion;
      if (componentAssetId) payload.componentAssetId = componentAssetId;
      summary = `Прошивка ${moduleName} → ${firmwareVersion}`;
    }
    if (eventType === "install" || eventType === "remove") {
      payload.componentId = componentId;
      const compName = selectedComponent?.name ?? "Комплектуюча";
      if (isSerialized) {
        payload.componentAssetId = componentAssetId;
        const scannedAsset = allAssets.find(
          (asset) => asset.id === componentAssetId,
        );
        if (scannedAsset) payload.componentSerial = scannedAsset.serialNumber;
        summary = `${eventLabels[eventType]}: ${compName}${scannedAsset ? ` (${scannedAsset.serialNumber})` : ""}`;
      } else {
        payload.quantity = quantity;
        payload.accountingStatus = accountingStatus;
        if (componentSerialInput.trim()) {
          payload.componentSerial = componentSerialInput.trim();
        }
        summary = `${eventLabels[eventType]}: ${compName} × ${quantity} (${accountingStatusLabels[accountingStatus] ?? accountingStatus})`;
      }
    }
    return { summary, payload };
  }

  function addOperationToQueue() {
    if (!eventFormValid) return;
    const operation = buildCurrentOperation();
    if (editingOperationId) {
      setPendingOperations((current) =>
        current.map((item) =>
          item.id === editingOperationId ? { ...item, ...operation } : item,
        ),
      );
      setEditingOperationId(null);
    } else {
      setPendingOperations((current) => [
        ...current,
        {
          id: `${Date.now()}-${current.length}-${Math.random().toString(36).slice(2, 6)}`,
          ...operation,
        },
      ]);
    }
    resetComponentSelection();
    setWorkType("");
    setModuleName("");
    setFirmwareVersion("");
    setDetails("");
    setErrorMessage("");
  }

  function editQueuedOperation(operation: {
    id: string;
    payload: Record<string, unknown>;
  }) {
    const p = operation.payload;
    if (Array.isArray(p.droneSerials)) {
      setDroneSerialInput(p.droneSerials.join("\n"));
    }
    if (typeof p.droneId === "string" && p.droneId) {
      setDroneId(p.droneId);
    }
    const nextType = p.eventType as EventKind;
    setEventType(nextType);
    setDetails(typeof p.details === "string" ? p.details : "");
    setWorkType(typeof p.workType === "string" ? p.workType : "");
    setModuleName(typeof p.moduleName === "string" ? p.moduleName : "");
    setFirmwareVersion(
      typeof p.firmwareVersion === "string" ? p.firmwareVersion : "",
    );
    setComponentId(typeof p.componentId === "string" ? p.componentId : "");
    setComponentAssetId(
      typeof p.componentAssetId === "string" ? p.componentAssetId : "",
    );
    setComponentSerialInput(
      typeof p.componentSerial === "string" ? p.componentSerial : "",
    );
    setQuantity(typeof p.quantity === "number" ? p.quantity : 1);
    setAccountingStatus(
      p.accountingStatus === "brigade" ||
        p.accountingStatus === "procurement" ||
        p.accountingStatus === "volunteers"
        ? p.accountingStatus
        : "brigade",
    );
    setEditingOperationId(operation.id);
    setErrorMessage("");
  }

  function cancelEditingOperation() {
    setEditingOperationId(null);
    resetComponentSelection();
    setWorkType("");
    setModuleName("");
    setFirmwareVersion("");
    setDetails("");
  }

  async function submitEvent(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const queue =
      pendingOperations.length > 0
        ? pendingOperations
        : eventFormValid
          ? [{ id: "single", ...buildCurrentOperation() }]
          : [];
    if (queue.length === 0) return;

    setIsSaving(true);
    setErrorMessage("");
    setSuccessMessage("");

    let completedCount = 0;
    const remaining: typeof pendingOperations = [];

    try {
      for (let index = 0; index < queue.length; index++) {
        const op = queue[index];
        const result = await recordMaintenanceEvent(op.payload);
        if ("error" in result) {
          remaining.push(...queue.slice(index));
          throw new Error(
            queue.length > 1
              ? `Операція «${op.summary}» не виконана: ${result.error}`
              : result.error,
          );
        }
        completedCount += 1;
      }

      await reloadHistory();
      setPendingOperations([]);
      setEditingOperationId(null);
      resetComponentSelection();
      setWorkType("");
      setModuleName("");
      setFirmwareVersion("");
      setDetails("");
      setSuccessMessage(
        completedCount > 1
          ? `Виконано операцій: ${completedCount}.`
          : "Запис додано до історії обслуговування.",
      );
    } catch (error) {
      if (completedCount > 0) {
        await reloadHistory().catch(() => undefined);
      }
      if (pendingOperations.length > 0) {
        setPendingOperations(remaining);
      }
      setErrorMessage(
        error instanceof Error ? error.message : "Не вдалося зберегти запис.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  const isDictionaryWorkType =
    workTypes.length > 0 && workTypes.some((item) => item.name === workType);
  const isDictionaryFirmwareVersion =
    firmwareVersions.length > 0 &&
    firmwareVersions.some((item) => item.name === firmwareVersion);
  const emptyHistory = !isLoading && events.length === 0;
  const eventFormValid =
    !!droneSerialInput.trim() &&
    (eventType === "work"
      ? !!workType.trim()
      : eventType === "firmware"
        ? !!moduleName.trim() && !!firmwareVersion.trim()
        : !!componentId &&
          (isSerialized
            ? !!componentAssetId
            : Number.isInteger(quantity) && quantity > 0));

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
          ТЕХНІЧНЕ ОБСЛУГОВУВАННЯ
        </Typography>
        <Typography component="h1" sx={{ fontSize: { xs: 26, sm: 34 }, fontWeight: 750 }}>
          Ремонти та історія робіт
        </Typography>
        <Typography color="text.secondary" sx={{ mt: 1, mb: 3 }}>
          Фіксуйте роботи, встановлення комплектуючих і версії прошивок.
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
        <Paper variant="outlined" sx={{ p: { xs: 1.5, sm: 2.5 }, bgcolor: "action.hover" }}>
          <Stack spacing={1.5}>
            <Typography sx={{ fontSize: 14, fontWeight: 700 }}>
              Пошук у прийнятому майні (штрихкод / СН БпЛА)
            </Typography>
            <Stack
              direction={{ xs: "column", md: "row" }}
              spacing={1.5}
              sx={{ alignItems: { md: "center" } }}
            >
              <TextField
                size="small"
                fullWidth
                label="Серійний номер БпЛА"
                value={droneSearchQuery}
                onChange={(event) => {
                  setDroneSearchQuery(event.target.value);
                  setDroneSearchError("");
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    addDroneToRepairQueue();
                  }
                }}
              />
              <Button
                type="button"
                variant="contained"
                disabled={!droneSearchQuery.trim()}
                onClick={() => addDroneToRepairQueue()}
              >
                Додати
              </Button>
              <BarcodeScanner
                onDetected={(value) => addDroneToRepairQueue(value)}
              />
            </Stack>

            {droneSearchError && (
              <Alert
                severity="warning"
                onClose={() => setDroneSearchError("")}
              >
                {droneSearchError}
              </Alert>
            )}

            {repairQueue.length > 0 && (
              <Stack spacing={1}>
                <Typography sx={{ fontSize: 13, fontWeight: 700 }}>
                  У ремонті ({repairQueue.length}):
                </Typography>
                {repairQueue.map((asset) => (
                  <Stack
                    key={asset.id}
                    direction={{ xs: "column", md: "row" }}
                    spacing={1.5}
                    sx={{
                      alignItems: { md: "center" },
                      justifyContent: "space-between",
                      px: 1.5,
                      py: 1,
                      border: 1,
                      borderColor:
                        droneId === asset.id ? "primary.main" : "divider",
                      borderRadius: 1,
                      bgcolor: "background.paper",
                      cursor: "pointer",
                    }}
                    onClick={() => setDroneId(asset.id)}
                  >
                    <Box sx={{ minWidth: 0, flex: 1 }}>
                      <Typography variant="body2" sx={{ fontWeight: 700 }}>
                        {asset.itemName} — {asset.serialNumber}
                      </Typography>
                      <Typography
                        variant="caption"
                        color="text.secondary"
                        sx={{ display: "block" }}
                      >
                        Тип майна: БпЛА · Стан: {stateLabels[asset.state]} ·
                        Облік: {accountingStatusLabels[asset.accountingStatus]}
                      </Typography>
                    </Box>
                    <Stack
                      direction="row"
                      spacing={1}
                      sx={{ alignItems: "center", flexShrink: 0 }}
                      onClick={(event) => event.stopPropagation()}
                    >
                      <TextField
                        size="small"
                        label="Підрозділ"
                        value={
                          asset.assignedUnitName || asset.assignedUnitId || "—"
                        }
                        slotProps={{ input: { readOnly: true } }}
                        sx={{ minWidth: { xs: 160, sm: 220 } }}
                      />
                      <Button
                        type="button"
                        size="small"
                        color="error"
                        disabled={isSaving}
                        onClick={() => removeDroneFromRepairQueue(asset.id)}
                      >
                        Прибрати
                      </Button>
                    </Stack>
                  </Stack>
                ))}
                {repairQueue.length > 1 && (
                  <Box>
                    <Button
                      type="button"
                      color="error"
                      disabled={isSaving}
                      onClick={clearRepairQueue}
                    >
                      Очистити
                    </Button>
                  </Box>
                )}
              </Stack>
            )}
          </Stack>
        </Paper>

        {canManage && (
          <Paper
            component="form"
            variant="outlined"
            noValidate
            onSubmit={submitEvent}
            sx={{ p: { xs: 2, md: 3 } }}
          >
            <Stack spacing={2}>
              <Typography sx={{ fontSize: 18, fontWeight: 700 }}>
                Новий запис
              </Typography>
              <FormControl fullWidth>
                <InputLabel id="repair-event-label">Тип події</InputLabel>
                <Select
                  labelId="repair-event-label"
                  value={eventType}
                  label="Тип події"
                  onChange={changeEventType}
                >
                  {Object.entries(eventLabels).map(([value, label]) => (
                    <MenuItem key={value} value={value}>
                      {label}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>

              {eventType === "work" && (
                <Stack spacing={2}>
                  {workTypes.length > 0 && (
                    <FormControl fullWidth>
                      <InputLabel id="repair-work-type-label">
                        Вид робіт зі словника
                      </InputLabel>
                      <Select
                        labelId="repair-work-type-label"
                        value={isDictionaryWorkType ? workType : ""}
                        label="Вид робіт зі словника"
                        onChange={(event) => {
                          setWorkType(event.target.value);
                        }}
                      >
                        <MenuItem value="">Ввести вручну</MenuItem>
                        {workTypes.map((item) => (
                          <MenuItem key={item.id} value={item.name}>
                            {item.name}
                          </MenuItem>
                        ))}
                      </Select>
                    </FormControl>
                  )}
                  {!isDictionaryWorkType && (
                    <TextField
                      label="Вид робіт"
                      value={workType}
                      onChange={(event) => setWorkType(event.target.value)}
                      required
                    />
                  )}
                </Stack>
              )}

              {(eventType === "install" || eventType === "remove") && (
                <>
                  <FormControl fullWidth required>
                    <InputLabel id="repair-component-label">
                      Комплектуюча
                    </InputLabel>
                    <Select
                      labelId="repair-component-label"
                      value={componentId}
                      label="Комплектуюча"
                      onChange={(event) => {
                        setComponentId(event.target.value);
                        setComponentAssetId("");
                      }}
                    >
                      {components.map((component) => (
                        <MenuItem key={component.id} value={component.id}>
                          {component.name}
                        </MenuItem>
                      ))}
                    </Select>
                  </FormControl>
                  {componentMode === "serialized" ? (
                    <Stack spacing={1}>
                      <BarcodeScanner onDetected={useScannedComponent} />
                      <FormControl fullWidth required>
                        <InputLabel id="repair-asset-label">
                          Серійний номер
                        </InputLabel>
                        <Select
                          labelId="repair-asset-label"
                          value={componentAssetId}
                          label="Серійний номер"
                          onChange={(event) =>
                            setComponentAssetId(event.target.value)
                          }
                        >
                          {availableComponentAssets.map((asset) => {
                            const mismatch =
                              eventType === "install" &&
                              asset.assignedUnitId &&
                              selectedDrone?.assignedUnitId &&
                              asset.assignedUnitId !==
                                selectedDrone.assignedUnitId;
                            return (
                              <MenuItem
                                key={asset.id}
                                value={asset.id}
                                disabled={Boolean(mismatch)}
                              >
                                {asset.serialNumber} ({asset.itemName}
                                {asset.assignedUnitName
                                  ? ` · ${asset.assignedUnitName}`
                                  : ""}
                                {mismatch ? " — інший підрозділ" : ""})
                              </MenuItem>
                            );
                          })}
                        </Select>
                      </FormControl>
                    </Stack>
                  ) : (
                    <Stack spacing={1.5}>
                      <FormControl fullWidth>
                        <InputLabel id="repair-accounting-label">
                          Джерело обліку
                        </InputLabel>
                        <Select
                          labelId="repair-accounting-label"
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
                      <TextField
                        label="Кількість"
                        type="number"
                        value={quantity}
                        onChange={(event) =>
                          setQuantity(Number(event.target.value))
                        }
                        slotProps={{ htmlInput: { min: 1, max: 1000 } }}
                        required
                      />
                      <TextField
                        label="Серійний номер комплектуючої (необов’язково)"
                        value={componentSerialInput}
                        onChange={(event) =>
                          setComponentSerialInput(event.target.value)
                        }
                        slotProps={{ htmlInput: { maxLength: 128 } }}
                      />
                      <BarcodeScanner
                        onDetected={(value) => setComponentSerialInput(value)}
                      />
                      {eventType === "remove" && (
                        <Typography color="text.secondary" sx={{ fontSize: 12 }}>
                          Встановлено на БпЛА:{" "}
                          {installedComponents.find(
                            (item) => item.componentId === componentId,
                          )?.quantity ?? 0}
                        </Typography>
                      )}
                    </Stack>
                  )}
                </>
              )}

              {eventType === "firmware" && (
                <>
                  {modules.length > 0 ? (
                    <FormControl fullWidth required>
                      <InputLabel id="firmware-module-label">
                        Модуль (категорія)
                      </InputLabel>
                      <Select
                        labelId="firmware-module-label"
                        value={
                          modules.some((item) => item.name === moduleName)
                            ? moduleName
                            : ""
                        }
                        label="Модуль (категорія)"
                        onChange={(event) => setModuleName(event.target.value)}
                      >
                        {modules.map((item) => (
                          <MenuItem key={item.id} value={item.name}>
                            {item.name}
                          </MenuItem>
                        ))}
                      </Select>
                    </FormControl>
                  ) : (
                    <TextField
                      label="Модуль"
                      value={moduleName}
                      onChange={(event) => setModuleName(event.target.value)}
                      required
                    />
                  )}
                  <FormControl fullWidth>
                    <InputLabel id="firmware-asset-label">
                      Серійний модуль (необов’язково)
                    </InputLabel>
                    <Select
                      labelId="firmware-asset-label"
                      value={componentAssetId}
                      label="Серійний модуль (необов’язково)"
                      onChange={(event) => {
                        const asset = installedModuleAssets.find(
                          (item) => item.id === event.target.value,
                        );
                        setComponentAssetId(event.target.value);
                        if (asset) setModuleName(asset.itemName);
                      }}
                    >
                      <MenuItem value="">Без прив’язки до модуля</MenuItem>
                      {installedModuleAssets.map((asset) => (
                        <MenuItem key={asset.id} value={asset.id}>
                          {asset.itemName} — {asset.serialNumber}
                        </MenuItem>
                      ))}
                    </Select>
                  </FormControl>
                  {firmwareVersions.length > 0 && (
                    <FormControl fullWidth>
                      <InputLabel id="firmware-version-select-label">
                        Версія прошивки зі словника
                      </InputLabel>
                      <Select
                        labelId="firmware-version-select-label"
                        value={
                          isDictionaryFirmwareVersion ? firmwareVersion : ""
                        }
                        label="Версія прошивки зі словника"
                        onChange={(event) => {
                          setFirmwareVersion(event.target.value);
                        }}
                      >
                        <MenuItem value="">Ввести вручну</MenuItem>
                        {firmwareVersions.map((item) => (
                          <MenuItem key={item.id} value={item.name}>
                            {item.name}
                          </MenuItem>
                        ))}
                      </Select>
                    </FormControl>
                  )}
                  {!isDictionaryFirmwareVersion && (
                    <TextField
                      label="Версія прошивки"
                      value={firmwareVersion}
                      onChange={(event) => setFirmwareVersion(event.target.value)}
                      required
                    />
                  )}
                </>
              )}

              <TextField
                label="Примітка"
                value={details}
                onChange={(event) => setDetails(event.target.value)}
                multiline
                minRows={2}
              />
              {pendingOperations.length > 0 && (
                <Stack spacing={1}>
                  <Stack
                    direction="row"
                    sx={{
                      alignItems: "center",
                      justifyContent: "space-between",
                    }}
                  >
                    <Typography sx={{ fontSize: 13, fontWeight: 700 }}>
                      Заплановані операції ({pendingOperations.length}):
                    </Typography>
                    {pendingOperations.length > 1 && (
                      <Button
                        type="button"
                        size="small"
                        color="error"
                        disabled={isSaving}
                        onClick={() => {
                          setPendingOperations([]);
                          setEditingOperationId(null);
                        }}
                      >
                        Очистити чергу
                      </Button>
                    )}
                  </Stack>
                  {pendingOperations.map((op) => {
                    const serials = Array.isArray(op.payload.droneSerials)
                      ? (op.payload.droneSerials as string[]).join(", ")
                      : "";
                    const note =
                      typeof op.payload.details === "string"
                        ? op.payload.details.trim()
                        : "";
                    const isEditing = editingOperationId === op.id;
                    return (
                      <Stack
                        key={op.id}
                        direction={{ xs: "column", sm: "row" }}
                        spacing={1}
                        sx={{
                          alignItems: { sm: "center" },
                          justifyContent: "space-between",
                          px: 1.5,
                          py: 1,
                          border: 1,
                          borderColor: isEditing ? "primary.main" : "divider",
                          bgcolor: isEditing ? "action.selected" : "transparent",
                          borderRadius: 1,
                        }}
                      >
                        <Box>
                          <Typography variant="body2" sx={{ fontWeight: 600 }}>
                            {op.summary}
                          </Typography>
                          {(serials || note) && (
                            <Typography variant="caption" color="text.secondary">
                              {[serials ? `БпЛА: ${serials}` : null, note]
                                .filter(Boolean)
                                .join(" · ")}
                            </Typography>
                          )}
                        </Box>
                        <Stack direction="row" spacing={0.5}>
                          <Button
                            type="button"
                            size="small"
                            disabled={isSaving}
                            onClick={() => editQueuedOperation(op)}
                          >
                            Редагувати
                          </Button>
                          <Button
                            type="button"
                            size="small"
                            color="error"
                            disabled={isSaving}
                            onClick={() => {
                              setPendingOperations((current) =>
                                current.filter((item) => item.id !== op.id),
                              );
                              if (editingOperationId === op.id) {
                                cancelEditingOperation();
                              }
                            }}
                          >
                            Видалити
                          </Button>
                        </Stack>
                      </Stack>
                    );
                  })}
                </Stack>
              )}
              <Stack direction="row" spacing={1.5} sx={{ flexWrap: "wrap" }}>
                <Button
                  type="button"
                  variant="outlined"
                  disabled={!canManage || !eventFormValid || isSaving}
                  onClick={addOperationToQueue}
                >
                  {editingOperationId
                    ? "Зберегти зміни в черзі"
                    : "Додати в список"}
                </Button>
                {editingOperationId && (
                  <Button
                    type="button"
                    disabled={isSaving}
                    onClick={cancelEditingOperation}
                  >
                    Скасувати редагування
                  </Button>
                )}
                <Button
                  type="submit"
                  variant="contained"
                  disabled={
                    !canManage ||
                    isSaving ||
                    (pendingOperations.length === 0 && !eventFormValid)
                  }
                >
                  {isSaving
                    ? "Збереження…"
                    : pendingOperations.length > 0
                      ? `Виконати всі (${pendingOperations.length})`
                      : "Додати до історії"}
                </Button>
              </Stack>
            </Stack>
          </Paper>
        )}

        <Typography sx={{ fontSize: 18, fontWeight: 700 }}>
          Історія обслуговування
        </Typography>
        <TableContainer
          component={Paper}
          variant="outlined"
          sx={{ maxHeight: "65vh" }}
        >
          <Table stickyHeader>
            <TableHead>
              <TableRow>
                <TableCell>Дата</TableCell>
                <TableCell>БпЛА</TableCell>
                <TableCell>Подія</TableCell>
                <TableCell>Деталі</TableCell>
                <TableCell>Виконавець (позивний)</TableCell>
                <TableCell>Джерело обліку</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {events.map((event) => (
                <TableRow key={event.id}>
                  <TableCell>
                    {event.createdAt
                      ? new Date(event.createdAt).toLocaleString("uk-UA")
                      : "—"}
                  </TableCell>
                  <TableCell>
                    {event.droneSerial}
                    {event.droneModelName && (
                      <Typography
                        color="text.secondary"
                        variant="caption"
                        sx={{ display: "block" }}
                      >
                        {event.droneModelName}
                      </Typography>
                    )}
                  </TableCell>
                  <TableCell>{event.workType}</TableCell>
                  <TableCell>
                    {[
                      event.componentName,
                      event.componentSerial,
                      event.firmwareVersion
                        ? `Прошивка ${event.firmwareVersion}`
                        : null,
                      event.details,
                    ]
                      .filter(Boolean)
                      .join(" · ") || eventLabels[event.eventType]}
                    {event.requiresQualityAct && (
                      <Box sx={{ mt: 0.5 }}>
                        <Chip
                          size="small"
                          color="warning"
                          label="Зміна облікованого майна"
                        />
                      </Box>
                    )}
                  </TableCell>
                  <TableCell>{event.performedByName}</TableCell>
                  <TableCell>
                    {event.accountingStatus
                      ? accountingStatusLabels[event.accountingStatus] ??
                        event.accountingStatus
                      : "—"}
                    {event.requiresQualityAct ? " (акт)" : ""}
                  </TableCell>
                </TableRow>
              ))}
              {isLoading && (
                <TableRow>
                  <TableCell colSpan={6} align="center">
                    Завантаження…
                  </TableCell>
                </TableRow>
              )}
              {emptyHistory && (
                <TableRow>
                  <TableCell colSpan={6} align="center">
                    Історія робіт порожня.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </TableContainer>
      </Stack>
    </Box>
  );
}
