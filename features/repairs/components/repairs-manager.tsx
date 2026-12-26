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

export default function RepairsManager({
  canManage,
  initialDroneId,
}: {
  canManage: boolean;
  initialDroneId: string;
}) {
  const [drones, setDrones] = useState<InventoryAsset[]>([]);
  const [components, setComponents] = useState<DictionaryRecord[]>([]);
  const [events, setEvents] = useState<MaintenanceEvent[]>([]);
  const [installedComponents, setInstalledComponents] = useState<
    InstalledComponent[]
  >([]);
  const [droneId, setDroneId] = useState(initialDroneId);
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

  const selectedDrone = drones.find((drone) => drone.id === droneId);
  const selectedComponent = components.find(
    (component) => component.id === componentId,
  );
  const isSerialized = selectedComponent?.trackingMode === "serialized";
  const [allAssets, setAllAssets] = useState<InventoryAsset[]>([]);
  const availableComponentAssets = allAssets.filter((asset) => {
    if (asset.kind !== "component" || asset.itemId !== componentId) return false;
    if (eventType === "install") {
      return (
        asset.state === "stock" ||
        (asset.state === "issued" &&
          asset.assignedUnitId === selectedDrone?.assignedUnitId)
      );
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
        setEvents(result.events);
        setInstalledComponents(result.installedComponents);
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

  async function reloadHistory() {
    if (!droneId) return;
    const result = await getRepairPageData(droneId);
    if ("error" in result) throw new Error(result.error);
    setEvents(result.events);
    setInstalledComponents(result.installedComponents);
    setAllAssets(result.assets);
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
    };
    if (eventType === "work") payload.workType = workType;
    if (eventType === "firmware") {
      payload.moduleName = moduleName;
      payload.firmwareVersion = firmwareVersion;
      if (componentAssetId) payload.componentAssetId = componentAssetId;
    }
    if (eventType === "install" || eventType === "remove") {
      payload.componentId = componentId;
      if (isSerialized) payload.componentAssetId = componentAssetId;
      else payload.quantity = quantity;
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
    !!droneId &&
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
        <FormControl fullWidth>
          <InputLabel id="repair-drone-label">БПЛА</InputLabel>
          <Select
            labelId="repair-drone-label"
            value={droneId}
            label="БПЛА"
            onChange={(event) => {
              setDroneId(event.target.value);
              resetComponentSelection();
            }}
          >
            {drones.map((drone) => (
              <MenuItem key={drone.id} value={drone.id}>
                {drone.itemName} — {drone.serialNumber}
              </MenuItem>
            ))}
          </Select>
        </FormControl>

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
                <TextField
                  label="Вид робіт"
                  value={workType}
                  onChange={(event) => setWorkType(event.target.value)}
                  required
                />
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
                        {availableComponentAssets.map((asset) => (
                          <MenuItem key={asset.id} value={asset.id}>
                            {asset.serialNumber} ({asset.itemName})
                          </MenuItem>
                        ))}
                      </Select>
                    </FormControl>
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
                <TableCell>Виконавець</TableCell>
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
                  <TableCell>{event.droneSerial}</TableCell>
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
                    {event.requiresQualityAct ? "Потребує акта" : "—"}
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
