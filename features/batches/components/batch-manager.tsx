"use client";

import { useEffect, useMemo, useState } from "react";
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
  createBatch,
  getBatchPageData,
} from "@/features/batches/server/actions";
import type { ProductionBatch } from "@/features/batches/types";
import type { DictionaryRecord } from "@/features/dictionaries/types";

export default function BatchManager({
  canManage,
}: {
  canManage: boolean;
}) {
  const [models, setModels] = useState<DictionaryRecord[]>([]);
  const [stacks, setStacks] = useState<DictionaryRecord[]>([]);
  const [components, setComponents] = useState<DictionaryRecord[]>([]);
  const [batches, setBatches] = useState<ProductionBatch[]>([]);
  const [name, setName] = useState("");
  const [modelId, setModelId] = useState("");
  const [stackId, setStackId] = useState("");
  const [serialInput, setSerialInput] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  const availableStacks = useMemo(
    () =>
      stacks.filter(
        (stack) =>
          stack.modelId === modelId && stack.active !== false,
      ),
    [modelId, stacks],
  );

  useEffect(() => {
    let active = true;

    getBatchPageData()
      .then((result) => {
        if (!active) return;
        if ("error" in result) throw new Error(result.error);
        setModels(result.models);
        setStacks(result.stacks);
        setComponents(result.components);
        setBatches(result.batches);
      })
      .catch((error: unknown) => {
        if (active) {
          setErrorMessage(
            error instanceof Error
              ? error.message
              : "Не вдалося завантажити партії.",
          );
        }
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  async function reloadBatches() {
    const result = await getBatchPageData();
    if ("error" in result) {
      throw new Error(result.error || "Не вдалося оновити партії.");
    }
    setModels(result.models);
    setStacks(result.stacks);
    setBatches(result.batches);
  }

  function appendScannedSerial(serial: string) {
    setSerialInput((current) =>
      current.trim() ? `${current.trim()}\n${serial}` : serial,
    );
  }

  async function submitBatch(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage("");
    setSuccessMessage("");
    setIsSaving(true);

    try {
      const result = await createBatch({
        name,
        modelId,
        stackId,
        serialNumbers: serialInput
          .split(/\r?\n/)
          .map((serial) => serial.trim())
          .filter(Boolean),
      });
      if (result.error) throw new Error(result.error);

      await reloadBatches();
      setName("");
      setSerialInput("");
      setSuccessMessage("Партію та серійні номери БПЛА зареєстровано.");
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Не вдалося створити партію.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  function selectModel(event: SelectChangeEvent<string>) {
    setModelId(event.target.value);
    setStackId("");
  }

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
        КОМПЛЕКТАЦІЯ БПЛА
      </Typography>
      <Typography component="h1" sx={{ fontSize: 34, fontWeight: 750 }}>
        Партії та стеки
      </Typography>
      <Typography color="text.secondary" sx={{ mt: 1, mb: 3 }}>
        Один тип БПЛА може мати кілька профілів стеку з різними комплектуючими.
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
            onSubmit={submitBatch}
            sx={{ p: { xs: 2, md: 3 } }}
          >
            <Stack spacing={2}>
              <Typography sx={{ fontSize: 18, fontWeight: 700 }}>
                Нова партія БПЛА
              </Typography>
              <TextField
                label="Назва партії"
                value={name}
                onChange={(event) => setName(event.target.value)}
                required
              />
              <Stack direction={{ xs: "column", md: "row" }} spacing={2}>
                <FormControl fullWidth required>
                  <InputLabel id="batch-model-label">Модель БПЛА</InputLabel>
                  <Select
                    labelId="batch-model-label"
                    value={modelId}
                    label="Модель БПЛА"
                    onChange={selectModel}
                  >
                    {models.map((model) => (
                      <MenuItem key={model.id} value={model.id}>
                        {model.name}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
                <FormControl fullWidth required>
                  <InputLabel id="batch-stack-label">Профіль стеку</InputLabel>
                  <Select
                    labelId="batch-stack-label"
                    value={stackId}
                    label="Профіль стеку"
                    onChange={(event) => setStackId(event.target.value)}
                    disabled={!modelId}
                  >
                    {availableStacks.map((stack) => (
                      <MenuItem key={stack.id} value={stack.id}>
                        {stack.name}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              </Stack>
              {stackId && (
                <Typography color="text.secondary" variant="body2">
                  Склад стеку:{" "}
                  {availableStacks
                    .find((stack) => stack.id === stackId)
                    ?.components?.map((component) => {
                      const record = components.find(
                        (item) => item.id === component.componentId,
                      );
                      const source =
                        component.source === "additional"
                          ? "додаткове обліковуване"
                          : "з заводу";
                      const firmware = component.firmwareVersion
                        ? `, прошивка ${component.firmwareVersion}`
                        : "";
                      return `${record?.name || "Комплектуюча"} × ${component.quantity} (${source}${firmware})`;
                    })
                    .join(", ") || "комплектуючі не задані"}
                </Typography>
              )}
              <TextField
                label="Серійні номери БПЛА — по одному в рядку"
                value={serialInput}
                onChange={(event) => setSerialInput(event.target.value)}
                multiline
                minRows={3}
                required
              />
              <BarcodeScanner onDetected={appendScannedSerial} />
              <Button
                type="submit"
                variant="contained"
                disabled={isSaving || !name.trim() || !modelId || !stackId}
                sx={{ alignSelf: "flex-start" }}
              >
                {isSaving ? "Створення…" : "Створити партію"}
              </Button>
            </Stack>
          </Paper>
        )}

        <TableContainer component={Paper} variant="outlined">
          <Table>
            <TableHead>
              <TableRow>
                <TableCell>Партія</TableCell>
                <TableCell>Модель</TableCell>
                <TableCell>Стек</TableCell>
                <TableCell>Кількість</TableCell>
                <TableCell>Серійні номери</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {batches.map((batch) => (
                <TableRow key={batch.id}>
                  <TableCell>{batch.name}</TableCell>
                  <TableCell>{batch.modelName}</TableCell>
                  <TableCell>{batch.stackName}</TableCell>
                  <TableCell>{batch.serialNumbers.length}</TableCell>
                  <TableCell>{batch.serialNumbers.join(", ")}</TableCell>
                </TableRow>
              ))}
              {isLoading && (
                <TableRow>
                  <TableCell colSpan={5} align="center">
                    Завантаження…
                  </TableCell>
                </TableRow>
              )}
              {!isLoading && batches.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5} align="center">
                    Партій ще немає.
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
