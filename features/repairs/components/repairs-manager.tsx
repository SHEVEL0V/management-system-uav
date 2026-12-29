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
import type { DictionaryRecord } from "@/features/dictionaries/types";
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

const eventLabels: Record<EventKind, string> = {
  work: "Робота",
  install: "Встановлення комплектуючої",
  remove: "Зняття комплектуючої",
  firmware: "Прошивка",
};

const accountingStatusLabels: Record<string, string> = {
  brigade: "Бригада",
  procurement: "Закупівля",
  volunteers: "Волонтери",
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
  const [events, setEvents] = useState<MaintenanceEvent[]>([]);
  const [installedComponents, setInstalledComponents] = useState<
    InstalledComponent[]
  >([]);
  const [droneId, setDroneId] = useState(initialDroneId);
  const [droneSerialInput, setDroneSerialInput] = useState("");
  const [eventType, setEventType] = useState<EventKind>("work");
  const [componentId, setComponentId] = useState("");
  const [componentAssetId, setComponentAssetId] = useState("");
  const [workType, setWorkType] = useState("");
  const [moduleName, setModuleName] = useState("");
  const [firmwareVersion, setFirmwareVersion] = useState("");
  const [details, setDetails] = useState("");
  const [quantity, setQuantity] = useState(1);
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
        setEvents(result.events);
        setInstalledComponents(result.installedComponents);
        const initialDrone = assets.find(
          (asset) => asset.id === initialDroneId,
        );
        if (initialDrone) setDroneSerialInput(initialDrone.serialNumber);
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
    setQuantity(1);
  }

  function changeEventType(event: SelectChangeEvent<EventKind>) {
    setEventType(event.target.value as EventKind);
    resetComponentSelection();
    setWorkType("");
    setModuleName("");
    setFirmwareVersion("");
  }

  function useScannedDrone(serial: string) {
    const normalized = serial.trim();
    if (!normalized) return;
    setDroneSerialInput((current) => {
      const lines = current
        .split(/\r?\n/)
        .map((value) => value.trim())
        .filter(Boolean);
      if (lines.includes(normalized)) return current;
      return lines.length ? `${lines.join("\n")}\n${normalized}` : normalized;
    });
    const asset = allAssets.find(
      (item) =>
        item.kind === "uav" &&
        item.serialNumber.trim().toLocaleLowerCase("uk") ===
          normalized.toLocaleLowerCase("uk"),
    );
    if (!asset) {
      setErrorMessage(`БПЛА зі серійним номером «${normalized}» не знайдено.`);
      return;
    }
    setDroneId(asset.id);
    setErrorMessage("");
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
          : `Обладнання «${serial}» не встановлене на вибраному БПЛА.`,
      );
      setComponentAssetId("");
      return;
    }
    setComponentAssetId(asset.id);
    setErrorMessage("");
  }

  async function submitEvent(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!droneId) return;

    setIsSaving(true);
    setErrorMessage("");
    setSuccessMessage("");
    const payload: Record<string, unknown> = {
      droneId,
      eventType,
      details,
      droneSerials: droneSerialInput
        .split(/\r?\n/)
        .map((serial) => serial.trim())
        .filter(Boolean),
    };
    if (eventType === "work") payload.workType = workType;
    if (eventType === "firmware") {
      payload.moduleName = moduleName;
      payload.firmwareVersion = firmwareVersion;
      if (componentAssetId) payload.componentAssetId = componentAssetId;
    }
    if (eventType === "install" || eventType === "remove") {
      payload.componentId = componentId;
      if (isSerialized) {
        payload.componentAssetId = componentAssetId;
        const scannedAsset = allAssets.find(
          (asset) => asset.id === componentAssetId,
        );
        if (scannedAsset) payload.componentSerial = scannedAsset.serialNumber;
      } else {
        payload.quantity = quantity;
      }
    }

    try {
      const result = await recordMaintenanceEvent(payload);
      if ("error" in result) throw new Error(result.error);

      await reloadHistory();
      resetComponentSelection();
      setDetails("");
      setSuccessMessage("Запис додано до історії обслуговування.");
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Не вдалося зберегти запис.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  const emptyHistory = !isLoading && events.length === 0;
  const eventFormValid =
    !!droneSerialInput.trim() &&
    (eventType === "work"
      ? !!workType.trim() && !!details.trim()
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
        px: { xs: 2.5, md: 4, xl: 5 },
        py: { xs: 3, md: 4.5 },
      }}
    >
      <Typography
        color="primary.main"
        sx={{ mb: 1, fontSize: 10, fontWeight: 750, letterSpacing: "0.14em" }}
      >
        ТЕХНІЧНЕ ОБСЛУГОВУВАННЯ
      </Typography>
      <Typography component="h1" sx={{ fontSize: 34, fontWeight: 750 }}>
        Ремонти та історія робіт
      </Typography>
      <Typography color="text.secondary" sx={{ mt: 1, mb: 3 }}>
        Фіксуйте роботи, встановлення комплектуючих і версії прошивок.
      </Typography>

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
        <Stack spacing={1}>
          <TextField
            label="Серійний номер БПЛА"
            value={droneSerialInput}
            onChange={(event) => {
              setDroneSerialInput(event.target.value);
              const serials = event.target.value
                .split(/\r?\n/)
                .map((serial) => serial.trim())
                .filter(Boolean);
              if (serials.length === 1) {
                const asset = drones.find(
                  (drone) =>
                    drone.serialNumber.trim().toLocaleLowerCase("uk") ===
                    serials[0].toLocaleLowerCase("uk"),
                );
                if (asset) {
                  setDroneId(asset.id);
                  setErrorMessage("");
                }
              }
            }}
            multiline
            minRows={1}
            helperText="Один номер або кілька номерів — по одному в рядку"
            required
          />
          <BarcodeScanner onDetected={useScannedDrone} />
          {droneSerialInput
            .split(/\r?\n/)
            .filter((serial) => serial.trim()).length > 1 && (
            <Typography color="text.secondary" sx={{ fontSize: 12 }}>
              Кількість БПЛА у ремонті:{" "}
              {
                new Set(
                  droneSerialInput
                    .split(/\r?\n/)
                    .map((serial) => serial.trim())
                    .filter(Boolean),
                ).size
              }
            </Typography>
          )}
        </Stack>

        {canManage && (
          <Paper
            component="form"
            variant="outlined"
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
                        value={
                          workTypes.some((item) => item.name === workType)
                            ? workType
                            : ""
                        }
                        label="Вид робіт зі словника"
                        onChange={(event) => {
                          if (event.target.value) setWorkType(event.target.value);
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
                  <TextField
                    label="Вид робіт"
                    value={workType}
                    onChange={(event) => setWorkType(event.target.value)}
                    required
                  />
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
                    <>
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
                      {eventType === "remove" && (
                        <Typography color="text.secondary" sx={{ fontSize: 12 }}>
                          Встановлено на БПЛА:{" "}
                          {installedComponents.find(
                            (item) => item.componentId === componentId,
                          )?.quantity ?? 0}
                        </Typography>
                      )}
                    </>
                  )}
                </>
              )}

              {eventType === "firmware" && (
                <>
                  <TextField
                    label="Модуль"
                    value={moduleName}
                    onChange={(event) => setModuleName(event.target.value)}
                    required
                  />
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
                  <TextField
                    label="Версія прошивки"
                    value={firmwareVersion}
                    onChange={(event) => setFirmwareVersion(event.target.value)}
                    required
                  />
                </>
              )}

              <TextField
                label={eventType === "work" ? "Опис робіт" : "Примітка"}
                value={details}
                onChange={(event) => setDetails(event.target.value)}
                multiline
                minRows={2}
                required={eventType === "work"}
              />
              <Button
                type="submit"
                variant="contained"
                disabled={!canManage || !eventFormValid || isSaving}
                sx={{ alignSelf: "flex-start" }}
              >
                {isSaving ? "Збереження…" : "Додати до історії"}
              </Button>
            </Stack>
          </Paper>
        )}

        <Typography sx={{ fontSize: 18, fontWeight: 700 }}>
          Історія обслуговування
        </Typography>
        <TableContainer component={Paper} variant="outlined">
          <Table>
            <TableHead>
              <TableRow>
                <TableCell>Дата</TableCell>
                <TableCell>БПЛА</TableCell>
                <TableCell>Подія</TableCell>
                <TableCell>Деталі</TableCell>
                <TableCell>Виконавець (позивний)</TableCell>
                <TableCell>Облік</TableCell>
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
