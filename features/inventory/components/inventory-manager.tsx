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
  reconcileUnassignedBalance,
  recordInventoryMovement,
} from "@/features/inventory/server/actions";
import type {
  InventoryAsset,
  InventoryKind,
  QualityStatRow,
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
  qualityStats: QualityStatRow[];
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

const movementActionLabels: Record<string, string> = {
  receive: "Прийом",
  return: "Повернення",
  issue: "Видача",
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
    qualityStats: [],
  });
  const [items, setItems] = useState<DictionaryRecord[]>([]);
  const [units, setUnits] = useState<DictionaryRecord[]>([]);
  const [kind, setKind] = useState<InventoryKind>("component");
  const [itemId, setItemId] = useState("");
  const [unitId, setUnitId] = useState("");
  const [action, setAction] = useState<"receive" | "issue">("receive");
  const [receiveMode, setReceiveMode] = useState<"new" | "return">("new");
  const [accountingStatus, setAccountingStatus] =
    useState<AccountingStatus>("brigade");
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
                    }}
                  >
                    <MenuItem value="receive">Прийом на склад</MenuItem>
                    <MenuItem value="issue">Видача підрозділу</MenuItem>
                  </Select>
                </FormControl>
              </Stack>

              <Stack direction={{ xs: "column", md: "row" }} spacing={2}>
                <FormControl fullWidth required>
                  <InputLabel id="inventory-unit-label">
                    {action === "issue"
                      ? "Підрозділ-отримувач"
                      : "Підрозділ (за ким рахується)"}
                  </InputLabel>
                  <Select
                    labelId="inventory-unit-label"
                    value={unitId}
                    label={
                      action === "issue"
                        ? "Підрозділ-отримувач"
                        : "Підрозділ (за ким рахується)"
                    }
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
                {action === "receive" && (
                  <FormControl fullWidth>
                    <InputLabel id="receive-mode-label">Тип прийому</InputLabel>
                    <Select
                      labelId="receive-mode-label"
                      value={receiveMode}
                      label="Тип прийому"
                      onChange={(event) =>
                        setReceiveMode(
                          event.target.value as "new" | "return",
                        )
                      }
                    >
                      <MenuItem value="new">Нове надходження</MenuItem>
                      <MenuItem value="return">
                        Повернення з підрозділу
                      </MenuItem>
                    </Select>
                  </FormControl>
                )}
                {(action === "receive" || !isSerialized) && (
                  <FormControl fullWidth>
                    <InputLabel id="accounting-source-label">
                      Джерело / облік
                    </InputLabel>
                    <Select
                      labelId="accounting-source-label"
                      value={accountingStatus}
                      label="Джерело / облік"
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
                    onChange={(event) => setQuantity(Number(event.target.value))}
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
                      : "Прийняти"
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
            Кількісний залишок за підрозділами
          </Typography>
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Комплектуюча</TableCell>
                  <TableCell>Підрозділ</TableCell>
                  <TableCell>На складі</TableCell>
                  <TableCell>Видано</TableCell>
                  <TableCell>Статус обліку</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {visibleUnitBalances.map((balance) => (
                  <TableRow key={balance.id}>
                    <TableCell>{balance.componentName}</TableCell>
                    <TableCell>{balance.unitName}</TableCell>
                    <TableCell>{balance.warehouseQuantity}</TableCell>
                    <TableCell>{balance.quantity}</TableCell>
                    <TableCell>
                      {accountingStatusLabels[balance.accountingStatus]}
                    </TableCell>
                  </TableRow>
                ))}
                {visibleUnitBalances.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={5} align="center">
                      Немає кількісного залишку.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </TableContainer>
        </Paper>

        {visibleBalances.length > 0 && (
          <Paper variant="outlined" sx={{ p: { xs: 2, md: 3 } }}>
            <Typography sx={{ mb: 1, fontSize: 17, fontWeight: 700 }}>
              Нерозподілені залишки
            </Typography>
            <Typography color="text.secondary" sx={{ mb: 2, fontSize: 13 }}>
              Історичні залишки без закріпленого підрозділу. Розподіліть їх вручну.
            </Typography>
            <TableContainer>
              <Table size="small">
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
                                reconcileUnitByComponent[balance.componentId] ??
                                ""
                              }
                              onChange={(event) =>
                                setReconcileUnitByComponent((current) => ({
                                  ...current,
                                  [balance.componentId]: event.target.value,
                                }))
                              }
                            >
                              <MenuItem value="">Оберіть підрозділ</MenuItem>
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
                                reconcileQtyByComponent[balance.componentId] ??
                                balance.quantity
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

        <TableContainer component={Paper} variant="outlined">
          <Table>
            <TableHead>
              <TableRow>
                <TableCell>Номенклатура</TableCell>
                <TableCell>Серійний номер</TableCell>
                <TableCell>Стан</TableCell>
                <TableCell>Облік</TableCell>
                <TableCell>Підрозділ / БПЛА</TableCell>
                <TableCell>Дата надходження</TableCell>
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
                  <TableCell>{formatDate(asset.receivedAt)}</TableCell>
                </TableRow>
              ))}
              {isLoading && (
                <TableRow>
                  <TableCell colSpan={6} align="center">
                    Завантаження…
                  </TableCell>
                </TableRow>
              )}
              {!isLoading && visibleAssets.length === 0 && (
                <TableRow>
                  <TableCell colSpan={6} align="center">
                    Серійного обладнання ще немає.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </TableContainer>

        <Paper variant="outlined" sx={{ p: { xs: 2, md: 3 } }}>
          <Typography sx={{ mb: 1.5, fontSize: 17, fontWeight: 700 }}>
            Статистика встановленого та знятого майна (для актів)
          </Typography>
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Модель БПЛА</TableCell>
                  <TableCell>Облік</TableCell>
                  <TableCell>Встановлено</TableCell>
                  <TableCell>Знято</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {inventory.qualityStats.map((row) => (
                  <TableRow key={`${row.modelName}-${row.accountingStatus}`}>
                    <TableCell>{row.modelName}</TableCell>
                    <TableCell>
                      {accountingStatusLabels[row.accountingStatus]}
                    </TableCell>
                    <TableCell>{row.installedCount}</TableCell>
                    <TableCell>{row.removedCount}</TableCell>
                  </TableRow>
                ))}
                {inventory.qualityStats.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={4} align="center">
                      Подій встановлення або зняття ще немає.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </TableContainer>
        </Paper>

        <Paper variant="outlined" sx={{ p: { xs: 2, md: 3 } }}>
          <Typography sx={{ mb: 1.5, fontSize: 17, fontWeight: 700 }}>
            Останні рухи складу
          </Typography>
          <TableContainer>
            <Table size="small">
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
                {inventory.movements.map((movement) => (
                  <TableRow key={movement.id}>
                    <TableCell>{formatDate(movement.createdAt)}</TableCell>
                    <TableCell>
                      {movementActionLabels[movement.action] ?? movement.action}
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
                {inventory.movements.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={7} align="center">
                      Рухів ще немає.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </TableContainer>
        </Paper>
      </Stack>
    </Box>
  );
}
