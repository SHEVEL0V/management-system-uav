"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Badge,
  Box,
  Button,
  Card,
  CardContent,
  Checkbox,
  Chip,
  FormControl,
  FormControlLabel,
  IconButton,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import type { SelectChangeEvent } from "@mui/material/Select";
import ChevronLeft from "@mui/icons-material/ChevronLeft";
import ChevronRight from "@mui/icons-material/ChevronRight";
import {
  createUnitRequest,
  getRequestsPageData,
  toggleUnitRequestTask,
  updateUnitRequestStatus,
} from "@/features/requests/server/actions";
import type { DictionaryRecord } from "@/features/dictionaries/types";
import type { RequestStatus, UnitRequest } from "@/features/requests/types";

const statusLabels: Record<RequestStatus, string> = {
  new: "Нова",
  approved: "Погоджена",
  in_progress: "У роботі",
  completed: "Завершена",
  rejected: "Відхилена",
};

const statusColors: Record<
  RequestStatus,
  "default" | "primary" | "info" | "success" | "error"
> = {
  new: "primary",
  approved: "info",
  in_progress: "info",
  completed: "success",
  rejected: "error",
};

const nextStatuses: Partial<Record<RequestStatus, RequestStatus[]>> = {
  new: ["approved", "rejected"],
  approved: ["in_progress", "rejected"],
  in_progress: ["completed", "rejected"],
};

const weekdays = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Нд"];

function dateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function monthLabel(date: Date): string {
  return new Intl.DateTimeFormat("uk-UA", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

function shortDate(value: string): string {
  const [year, month, day] = value.split("-").map(Number);
  return new Intl.DateTimeFormat("uk-UA", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, day)));
}

type RequestsLoad = {
  requests: UnitRequest[];
  units: DictionaryRecord[];
  models: DictionaryRecord[];
  stacks: DictionaryRecord[];
};

export default function RequestsManager({
  canManage,
}: {
  canManage: boolean;
}) {
  const today = dateKey(new Date());
  const [requestedDate, setRequestedDate] = useState(today);
  const [unitId, setUnitId] = useState("");
  const [modelId, setModelId] = useState("");
  const [stackId, setStackId] = useState("");
  const [droneSerial, setDroneSerial] = useState("");
  const [note, setNote] = useState("");
  const [tasksInput, setTasksInput] = useState("");
  const [units, setUnits] = useState<DictionaryRecord[]>([]);
  const [models, setModels] = useState<DictionaryRecord[]>([]);
  const [stacks, setStacks] = useState<DictionaryRecord[]>([]);
  const [requests, setRequests] = useState<UnitRequest[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  const selectedDate = new Date(`${requestedDate}T00:00:00Z`);
  const visibleMonth = new Date(
    Date.UTC(selectedDate.getUTCFullYear(), selectedDate.getUTCMonth(), 1),
  );
  const monthPrefix = requestedDate.slice(0, 7);
  const monthRequests = requests.filter((request) =>
    request.requestedDate.startsWith(monthPrefix),
  );
  const requestsByDate = new Map<string, UnitRequest[]>();
  for (const request of monthRequests) {
    const current = requestsByDate.get(request.requestedDate) ?? [];
    current.push(request);
    requestsByDate.set(request.requestedDate, current);
  }
  const selectedDateRequests = requestsByDate.get(requestedDate) ?? [];
  const availableStacks = stacks.filter(
    (stack) => stack.modelId === modelId && stack.active !== false,
  );

  const loadData = useCallback(async () => {
    const result = await getRequestsPageData();
    if ("error" in result) throw new Error(result.error);
    return result;
  }, []);

  function applyData(data: RequestsLoad) {
    setRequests(data.requests);
    setUnits(data.units);
    setModels(data.models);
    setStacks(data.stacks);
  }

  useEffect(() => {
    let active = true;
    void loadData()
      .then((data) => {
        if (active) applyData(data);
      })
      .catch((error: unknown) => {
        if (active) {
          setErrorMessage(
            error instanceof Error
              ? error.message
              : "Не вдалося завантажити заявки.",
          );
        }
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [loadData]);

  function changeMonth(offset: number) {
    const nextMonth = new Date(
      Date.UTC(
        visibleMonth.getUTCFullYear(),
        visibleMonth.getUTCMonth() + offset,
        1,
      ),
    );
    setRequestedDate(dateKey(nextMonth));
  }

  async function submitRequest(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage("");
    setSuccessMessage("");
    setIsSaving(true);
    try {
      const result = await createUnitRequest({
        unitId,
        modelId,
        stackId: stackId || undefined,
        requestedDate,
        droneSerial: droneSerial.trim() || undefined,
        note,
        tasks: tasksInput
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter(Boolean),
      });
      if (result.error) throw new Error(result.error);
      applyData(await loadData());
      setDroneSerial("");
      setNote("");
      setTasksInput("");
      setSuccessMessage("Заявку створено.");
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Не вдалося створити заявку.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  async function toggleTask(id: string, taskId: string, done: boolean) {
    setErrorMessage("");
    try {
      const result = await toggleUnitRequestTask({ id, taskId, done });
      if (result.error) throw new Error(result.error);
      applyData(await loadData());
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Не вдалося оновити дію заявки.",
      );
    }
  }

  async function updateStatus(id: string, status: RequestStatus) {
    setErrorMessage("");
    setSuccessMessage("");
    try {
      const result = await updateUnitRequestStatus({ id, status });
      if (result.error) throw new Error(result.error);
      applyData(await loadData());
      setSuccessMessage("Статус заявки оновлено.");
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Не вдалося змінити статус заявки.",
      );
    }
  }

  const calendarStart = new Date(
    Date.UTC(
      visibleMonth.getUTCFullYear(),
      visibleMonth.getUTCMonth(),
      1 - ((visibleMonth.getUTCDay() + 6) % 7),
    ),
  );
  const calendarDates = Array.from({ length: 42 }, (_, index) => {
    const date = new Date(calendarStart);
    date.setUTCDate(calendarStart.getUTCDate() + index);
    return date;
  });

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
        ПЛАНУВАННЯ ПІДРОЗДІЛІВ
      </Typography>
      <Typography component="h1" sx={{ fontSize: 34, fontWeight: 750 }}>
        Заявки на переобладнання
      </Typography>
      <Typography color="text.secondary" sx={{ mt: 1, mb: 3 }}>
        Плануйте переобладнання БПЛА за підрозділом, стеком і датою.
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
            onSubmit={submitRequest}
            sx={{ p: { xs: 2, md: 3 } }}
          >
            <Stack spacing={2}>
              <Typography sx={{ fontSize: 18, fontWeight: 700 }}>
                Нова заявка
              </Typography>
              <Box
                sx={{
                  display: "grid",
                  gridTemplateColumns: { xs: "1fr", md: "repeat(3, 1fr)" },
                  gap: 2,
                }}
              >
                <FormControl fullWidth required>
                  <InputLabel id="request-unit-label">Підрозділ</InputLabel>
                  <Select
                    labelId="request-unit-label"
                    value={unitId}
                    label="Підрозділ"
                    onChange={(event) => setUnitId(event.target.value)}
                  >
                    {units.map((unit) => (
                      <MenuItem key={unit.id} value={unit.id}>
                        {unit.name}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
                <FormControl fullWidth required>
                  <InputLabel id="request-model-label">Модель БПЛА</InputLabel>
                  <Select
                    labelId="request-model-label"
                    value={modelId}
                    label="Модель БПЛА"
                    onChange={(event: SelectChangeEvent) => {
                      setModelId(event.target.value);
                      setStackId("");
                    }}
                  >
                    {models.map((model) => (
                      <MenuItem key={model.id} value={model.id}>
                        {model.name}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
                <FormControl fullWidth disabled={!modelId}>
                  <InputLabel id="request-stack-label">
                    Цільовий стек (необов’язково)
                  </InputLabel>
                  <Select
                    labelId="request-stack-label"
                    value={stackId}
                    label="Цільовий стек (необов’язково)"
                    onChange={(event) => setStackId(event.target.value)}
                  >
                    <MenuItem value="">Без стеку (за коментарем)</MenuItem>
                    {availableStacks.map((stack) => (
                      <MenuItem key={stack.id} value={stack.id}>
                        {stack.name}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              </Box>
              <Box
                sx={{
                  display: "grid",
                  gridTemplateColumns: { xs: "1fr", sm: "1fr 2fr" },
                  gap: 2,
                }}
              >
                <TextField
                  label="Дата переобладнання"
                  type="date"
                  value={requestedDate}
                  onChange={(event) => {
                    if (event.target.value) setRequestedDate(event.target.value);
                  }}
                  slotProps={{ inputLabel: { shrink: true } }}
                  required
                />
                <TextField
                  label="Серійний номер БПЛА (необов’язково)"
                  value={droneSerial}
                  onChange={(event) => setDroneSerial(event.target.value)}
                  slotProps={{ htmlInput: { maxLength: 128 } }}
                />
              </Box>
              <TextField
                label="Примітка"
                value={note}
                onChange={(event) => setNote(event.target.value)}
                multiline
                minRows={2}
                slotProps={{ htmlInput: { maxLength: 1000 } }}
              />
              <TextField
                label="Дії для майстерні (необов’язково, по одній у рядку)"
                value={tasksInput}
                onChange={(event) => setTasksInput(event.target.value)}
                multiline
                minRows={2}
                placeholder="Наприклад: прошити VTX, замінити приймач"
              />
              <Button
                type="submit"
                variant="contained"
                disabled={isSaving || !unitId || !modelId || !requestedDate}
                sx={{ alignSelf: "flex-start" }}
              >
                {isSaving ? "Створення…" : "Створити заявку"}
              </Button>
            </Stack>
          </Paper>
        )}

        <Paper variant="outlined" sx={{ p: { xs: 1.5, sm: 2.5, md: 3 } }}>
          <Stack
            direction="row"
            sx={{ mb: 2, alignItems: "center", justifyContent: "space-between" }}
          >
            <IconButton
              aria-label="Попередній місяць"
              onClick={() => changeMonth(-1)}
            >
              <ChevronLeft />
            </IconButton>
            <Typography sx={{ fontSize: 18, fontWeight: 700, textTransform: "capitalize" }}>
              {monthLabel(visibleMonth)}
            </Typography>
            <IconButton
              aria-label="Наступний місяць"
              onClick={() => changeMonth(1)}
            >
              <ChevronRight />
            </IconButton>
          </Stack>
          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: "repeat(7, minmax(0, 1fr))",
              gap: { xs: 0.5, sm: 1 },
            }}
          >
            {weekdays.map((weekday) => (
              <Typography
                key={weekday}
                align="center"
                color="text.secondary"
                sx={{ py: 0.75, fontSize: 11, fontWeight: 700 }}
              >
                {weekday}
              </Typography>
            ))}
            {calendarDates.map((date) => {
              const key = dateKey(date);
              const count = requestsByDate.get(key)?.length ?? 0;
              const inMonth = key.startsWith(monthPrefix);
              return (
                <Button
                  key={key}
                  aria-pressed={key === requestedDate}
                  onClick={() => setRequestedDate(key)}
                  variant={key === requestedDate ? "contained" : "text"}
                  color={inMonth ? "primary" : "inherit"}
                  sx={{
                    minWidth: 0,
                    minHeight: { xs: 48, sm: 58 },
                    px: 0.25,
                    flexDirection: "column",
                    opacity: inMonth ? 1 : 0.45,
                    fontSize: 13,
                  }}
                >
                  <Badge
                    badgeContent={count || undefined}
                    color="error"
                    sx={{
                      "& .MuiBadge-badge": {
                        fontSize: 9,
                        minWidth: 15,
                        height: 15,
                      },
                    }}
                  >
                    {date.getUTCDate()}
                  </Badge>
                </Button>
              );
            })}
          </Box>
          <Stack spacing={1.5} sx={{ mt: 3 }}>
            <Typography sx={{ fontSize: 16, fontWeight: 700 }}>
              {shortDate(requestedDate)}
              {selectedDateRequests.length > 0 &&
                ` · заявок: ${selectedDateRequests.length}`}
            </Typography>
            {selectedDateRequests.map((request) => (
              <Card key={request.id} variant="outlined">
                <CardContent
                  sx={{
                    "&:last-child": { pb: 2 },
                    display: "flex",
                    flexDirection: { xs: "column", md: "row" },
                    alignItems: { md: "center" },
                    justifyContent: "space-between",
                    gap: 1.5,
                    p: 2,
                  }}
                >
                  <Box>
                    <Stack
                      direction="row"
                      spacing={1}
                      sx={{ alignItems: "center" }}
                    >
                      <Typography sx={{ fontWeight: 700 }}>
                        {request.unitName}
                      </Typography>
                      <Chip
                        size="small"
                        label={statusLabels[request.status]}
                        color={statusColors[request.status]}
                      />
                    </Stack>
                    <Typography color="text.secondary" sx={{ mt: 0.5, fontSize: 13 }}>
                      {request.modelName}
                      {request.stackName ? ` · ${request.stackName}` : ""}
                      {request.droneSerial ? ` · БПЛА ${request.droneSerial}` : ""}
                    </Typography>
                    {request.note && (
                      <Typography sx={{ mt: 0.75, fontSize: 13 }}>
                        {request.note}
                      </Typography>
                    )}
                    {request.tasks.length > 0 && (
                      <Stack sx={{ mt: 1 }}>
                        {request.tasks.map((task) => (
                          <FormControlLabel
                            key={task.id}
                            control={
                              <Checkbox
                                size="small"
                                checked={task.done}
                                disabled={!canManage}
                                onChange={(event) =>
                                  void toggleTask(
                                    request.id,
                                    task.id,
                                    event.target.checked,
                                  )
                                }
                              />
                            }
                            label={
                              <Typography
                                sx={{
                                  fontSize: 13,
                                  textDecoration: task.done
                                    ? "line-through"
                                    : "none",
                                }}
                              >
                                {task.label}
                                {task.completedByName
                                  ? ` — ${task.completedByName}`
                                  : ""}
                              </Typography>
                            }
                          />
                        ))}
                      </Stack>
                    )}
                    <Typography color="text.secondary" sx={{ mt: 0.75, fontSize: 11 }}>
                      Створив: {request.createdByName || "—"}
                    </Typography>
                  </Box>
                  {canManage &&
                    (nextStatuses[request.status] ?? []).length > 0 && (
                      <Stack
                        direction="row"
                        spacing={1}
                        sx={{ flexWrap: "wrap" }}
                      >
                        {(nextStatuses[request.status] ?? []).map((status) => (
                          <Button
                            key={status}
                            size="small"
                            variant={status === "rejected" ? "outlined" : "contained"}
                            color={status === "rejected" ? "error" : "primary"}
                            onClick={() =>
                              void updateStatus(request.id, status)
                            }
                          >
                            {status === "approved"
                              ? "Погодити"
                              : status === "in_progress"
                                ? "Почати"
                                : status === "completed"
                                  ? "Завершити"
                                  : "Відхилити"}
                          </Button>
                        ))}
                      </Stack>
                    )}
                </CardContent>
              </Card>
            ))}
            {isLoading && (
              <Typography color="text.secondary" align="center" sx={{ py: 2 }}>
                Завантаження заявок…
              </Typography>
            )}
            {!isLoading && selectedDateRequests.length === 0 && (
              <Typography color="text.secondary" align="center" sx={{ py: 2 }}>
                На цю дату заявок немає.
              </Typography>
            )}
          </Stack>
        </Paper>
      </Stack>
    </Box>
  );
}
