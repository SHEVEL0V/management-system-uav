"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Box,
  Button,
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
import BarcodeScanner from "@/features/shared/components/barcode-scanner";
import {
  getInventoryPageData,
  recordInventoryMovement,
} from "@/features/inventory/server/actions";
import type {
  InventoryAsset,
  InventoryKind,
  StockBalance,
  UnitStockBalance,
} from "@/features/inventory/types";
import type { DictionaryRecord } from "@/features/dictionaries/types";

type StockData = {
  assets: InventoryAsset[];
  balances: StockBalance[];
  unitBalances: UnitStockBalance[];
};

type InventoryLoad = {
  stock: StockData;
  items: DictionaryRecord[];
  units: DictionaryRecord[];
};

const stateLabels = {
  stock: "На складі",
  issued: "Видано",
  installed: "Встановлено",
};

const accountingStatusLabels = {
  brigade: "Бригада",
  procurement: "Закупівля",
  volunteers: "Волонтери",
};

export default function InventoryManager({
  canManage,
}: {
  canManage: boolean;
}) {
  const [inventory, setInventory] = useState<StockData>({
    assets: [],
    balances: [],
    unitBalances: [],
  });
  const [items, setItems] = useState<DictionaryRecord[]>([]);
  const [units, setUnits] = useState<DictionaryRecord[]>([]);
  const [kind, setKind] = useState<InventoryKind>("component");
  const [itemId, setItemId] = useState("");
  const [unitId, setUnitId] = useState("");
  const [action, setAction] = useState<"receive" | "issue">("receive");
  const [serialInput, setSerialInput] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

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

  function appendScannedSerial(serial: string) {
    setSerialInput((current) =>
      current.trim() ? `${current.trim()}\n${serial}` : serial,
    );
  }

  async function submitMovement(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage("");
    setSuccessMessage("");
    setIsSaving(true);

    const serialNumbers = serialInput
      .split(/\r?\n/)
      .map((serial) => serial.trim())
      .filter(Boolean);

    try {
      const result = await recordInventoryMovement({
        action,
        kind,
        itemId,
        unitId: unitId || undefined,
        ...(isSerialized ? { serialNumbers } : { quantity }),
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
        `${action === "receive" ? "Прийнято" : "Видано"}: ${result.quantity ?? 0}.`,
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

  const visibleAssets = inventory.assets.filter(
    (asset) => asset.kind === kind,
  );
  const visibleBalances = kind === "component" ? inventory.balances : [];
  const visibleUnitBalances =
    kind === "component" ? inventory.unitBalances : [];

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
        ОБЛІК МАЙНА
      </Typography>
      <Typography component="h1" sx={{ fontSize: 34, fontWeight: 750 }}>
        Склад
      </Typography>
      <Typography color="text.secondary" sx={{ mt: 1, mb: 3 }}>
        Приймайте та видавайте серійне обладнання або кількісні комплектуючі.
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
                  <InputLabel id="inventory-kind-label">Тип майна</InputLabel>
                  <Select
                    labelId="inventory-kind-label"
                    value={kind}
                    label="Тип майна"
                    onChange={changeKind}
                  >
                    <MenuItem value="component">Комплектуюча</MenuItem>
                    <MenuItem value="uav">БПЛА</MenuItem>
                  </Select>
                </FormControl>
                <FormControl fullWidth required>
                  <InputLabel id="inventory-item-label">Номенклатура</InputLabel>
                  <Select
                    labelId="inventory-item-label"
                    value={itemId}
                    label="Номенклатура"
                    onChange={(event) => setItemId(event.target.value)}
                  >
                    {items.map((item) => (
                      <MenuItem key={item.id} value={item.id}>
                        {item.name} ({item.nomenclatureCode || "без коду"})
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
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
                      if (nextAction === "receive") setUnitId("");
                    }}
                  >
                    <MenuItem value="receive">Прийом на склад</MenuItem>
                    <MenuItem value="issue">Видача підрозділу</MenuItem>
                  </Select>
                </FormControl>
              </Stack>

              {(action === "issue" || action === "receive") && (
                <FormControl fullWidth>
                  <InputLabel id="inventory-unit-label">
                    {action === "issue"
                      ? "Підрозділ-отримувач"
                      : "Повернення з підрозділу (необов’язково)"}
                  </InputLabel>
                  <Select
                    labelId="inventory-unit-label"
                    value={unitId}
                    label={
                      action === "issue"
                        ? "Підрозділ-отримувач"
                        : "Повернення з підрозділу (необов’язково)"
                    }
                    onChange={(event) => setUnitId(event.target.value)}
                    required={action === "issue"}
                  >
                    {action === "receive" && (
                      <MenuItem value="">Нове надходження</MenuItem>
                    )}
                    {units.map((unit) => (
                      <MenuItem key={unit.id} value={unit.id}>
                        {unit.name}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              )}

              {isSerialized ? (
                <Stack spacing={1}>
                  <TextField
                    label="Серійні номери — по одному в рядку"
                    value={serialInput}
                    onChange={(event) => setSerialInput(event.target.value)}
                    multiline
                    minRows={3}
                    required
                  />
                  <BarcodeScanner onDetected={appendScannedSerial} />
                </Stack>
              ) : (
                <TextField
                  label="Кількість"
                  type="number"
                  value={quantity}
                  onChange={(event) => setQuantity(Number(event.target.value))}
                  slotProps={{ htmlInput: { min: 1, max: 100000 } }}
                  required
                />
              )}

              <Button
                type="submit"
                variant="contained"
                disabled={
                  isSaving ||
                  !itemId ||
                  (action === "issue" && !unitId) ||
                  (isSerialized && serialInput.trim().length === 0)
                }
                sx={{ alignSelf: "flex-start" }}
              >
                {isSaving
                  ? "Проведення…"
                  : action === "receive"
                    ? "Прийняти"
                    : "Видати"}
              </Button>
            </Stack>
          </Paper>
        )}

        <Paper variant="outlined" sx={{ p: { xs: 2, md: 3 } }}>
          <Stack direction="row" spacing={1} sx={{ mb: 2 }}>
            <Button
              variant={kind === "uav" ? "contained" : "outlined"}
              onClick={() => selectKind("uav")}
            >
              БПЛА
            </Button>
            <Button
              variant={kind === "component" ? "contained" : "outlined"}
              onClick={() => selectKind("component")}
            >
              Комплектуючі
            </Button>
          </Stack>

          <Typography sx={{ mb: 1.5, fontSize: 17, fontWeight: 700 }}>
            Кількісний залишок
          </Typography>
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Комплектуюча</TableCell>
                  <TableCell>Залишок</TableCell>
                  <TableCell>Статус обліку</TableCell>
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
                  </TableRow>
                ))}
                {visibleUnitBalances.map((balance) => (
                  <TableRow key={balance.id}>
                    <TableCell>
                      {balance.componentName} — {balance.unitName}
                    </TableCell>
                    <TableCell>{balance.quantity}</TableCell>
                    <TableCell>
                      {accountingStatusLabels[balance.accountingStatus]}
                    </TableCell>
                  </TableRow>
                ))}
                {visibleBalances.length + visibleUnitBalances.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={3} align="center">
                      Немає кількісного залишку.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </TableContainer>
        </Paper>

        <TableContainer component={Paper} variant="outlined">
          <Table>
            <TableHead>
              <TableRow>
                <TableCell>Номенклатура</TableCell>
                <TableCell>Серійний номер</TableCell>
                <TableCell>Стан</TableCell>
                <TableCell>Облік</TableCell>
                <TableCell>Підрозділ / БПЛА</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {visibleAssets.map((asset) => (
                <TableRow key={asset.id}>
                  <TableCell>{asset.itemName}</TableCell>
                  <TableCell>{asset.serialNumber}</TableCell>
                  <TableCell>{stateLabels[asset.state]}</TableCell>
                  <TableCell>
                    {accountingStatusLabels[asset.accountingStatus]}
                  </TableCell>
                  <TableCell>
                    {asset.assignedUnitName ||
                      asset.assignedUnitId ||
                      asset.assignedDroneId ||
                      "—"}
                  </TableCell>
                </TableRow>
              ))}
              {isLoading && (
                <TableRow>
                  <TableCell colSpan={5} align="center">
                    Завантаження…
                  </TableCell>
                </TableRow>
              )}
              {!isLoading && visibleAssets.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5} align="center">
                    Серійного обладнання ще немає.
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
