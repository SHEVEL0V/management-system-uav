"use client";

import { useEffect, useMemo, useState } from "react";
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
import BarcodeScanner from "@/features/shared/components/barcode-scanner";
import {
  accountingStatusLabels,
  type AccountingStatus,
} from "@/features/dictionaries/types";
import {
  getOperationsHistory,
  type OperationLogEntry,
  type OperationSource,
} from "@/features/history/server/actions";

const sourceLabels: Record<OperationSource, string> = {
  repair: "Ремонти",
  inventory: "Склад",
};

function formatDateTime(value: string | null): string {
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

export default function HistoryManager() {
  const [entries, setEntries] = useState<OperationLogEntry[]>([]);
  const [search, setSearch] = useState("");
  const [sourceFilter, setSourceFilter] = useState<"" | OperationSource>("");
  const [accountingFilter, setAccountingFilter] = useState<
    "" | AccountingStatus
  >("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    let active = true;
    getOperationsHistory()
      .then((result) => {
        if (!active) return;
        if ("error" in result) throw new Error(result.error);
        setEntries(result.entries);
      })
      .catch((error: unknown) => {
        if (active) {
          setErrorMessage(
            error instanceof Error
              ? error.message
              : "Не вдалося завантажити історію операцій.",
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

  const filteredEntries = useMemo(() => {
    const query = search.trim().toLocaleLowerCase("uk");
    return entries.filter((entry) => {
      if (sourceFilter && entry.source !== sourceFilter) return false;
      if (accountingFilter && entry.accountingStatus !== accountingFilter) {
        return false;
      }
      if (dateFrom && entry.createdAt && entry.createdAt.slice(0, 10) < dateFrom) {
        return false;
      }
      if (dateTo && entry.createdAt && entry.createdAt.slice(0, 10) > dateTo) {
        return false;
      }
      if (query) {
        const haystack = [
          entry.action,
          entry.title,
          entry.details,
          entry.unitName ?? "",
          entry.performedByName,
          ...entry.serialNumbers,
        ]
          .join(" ")
          .toLocaleLowerCase("uk");
        if (!haystack.includes(query)) return false;
      }
      return true;
    });
  }, [entries, search, sourceFilter, accountingFilter, dateFrom, dateTo]);

  const hasFilters = Boolean(
    search.trim() || sourceFilter || accountingFilter || dateFrom || dateTo,
  );

  function resetFilters() {
    setSearch("");
    setSourceFilter("");
    setAccountingFilter("");
    setDateFrom("");
    setDateTo("");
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
      <Box sx={{ display: { xs: "none", md: "block" } }}>
        <Typography
          color="primary.main"
          sx={{ mb: 1, fontSize: 10, fontWeight: 750, letterSpacing: "0.14em" }}
        >
          АУДИТ ТА ЖУРНАЛ
        </Typography>
        <Typography component="h1" sx={{ fontSize: { xs: 26, sm: 34 }, fontWeight: 750 }}>
          Історія операцій
        </Typography>
        <Typography color="text.secondary" sx={{ mt: 1, mb: 3 }}>
          Єдиний журнал ремонтів, прошивок і складських рухів по датах і позивних.
        </Typography>
      </Box>

      {errorMessage && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {errorMessage}
        </Alert>
      )}

      <Paper variant="outlined" sx={{ p: { xs: 2, md: 2.5 }, mb: 2 }}>
        <Stack spacing={2}>
          <Stack
            direction={{ xs: "column", md: "row" }}
            spacing={2}
            sx={{ alignItems: { md: "center" } }}
          >
            <TextField
              label="Пошук (СН, позивний, дія, назва)"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              fullWidth
            />
            <BarcodeScanner onDetected={(value) => setSearch(value)} />
          </Stack>
          <Stack direction={{ xs: "column", md: "row" }} spacing={2}>
            <FormControl fullWidth size="small">
              <InputLabel id="history-source-label">Модуль</InputLabel>
              <Select
                labelId="history-source-label"
                value={sourceFilter}
                label="Модуль"
                onChange={(event) =>
                  setSourceFilter(event.target.value as "" | OperationSource)
                }
              >
                <MenuItem value="">Усі модулі</MenuItem>
                <MenuItem value="repair">{sourceLabels.repair}</MenuItem>
                <MenuItem value="inventory">{sourceLabels.inventory}</MenuItem>
              </Select>
            </FormControl>
            <FormControl fullWidth size="small">
              <InputLabel id="history-accounting-label">Джерело обліку</InputLabel>
              <Select
                labelId="history-accounting-label"
                value={accountingFilter}
                label="Джерело обліку"
                onChange={(event) =>
                  setAccountingFilter(
                    event.target.value as "" | AccountingStatus,
                  )
                }
              >
                <MenuItem value="">Усі джерела</MenuItem>
                <MenuItem value="brigade">
                  {accountingStatusLabels.brigade}
                </MenuItem>
                <MenuItem value="procurement">
                  {accountingStatusLabels.procurement}
                </MenuItem>
                <MenuItem value="volunteers">
                  {accountingStatusLabels.volunteers}
                </MenuItem>
              </Select>
            </FormControl>
            <TextField
              size="small"
              type="date"
              label="Від"
              value={dateFrom}
              onChange={(event) => setDateFrom(event.target.value)}
              slotProps={{ inputLabel: { shrink: true } }}
              fullWidth
            />
            <TextField
              size="small"
              type="date"
              label="До"
              value={dateTo}
              onChange={(event) => setDateTo(event.target.value)}
              slotProps={{ inputLabel: { shrink: true } }}
              fullWidth
            />
          </Stack>
          <Stack
            direction="row"
            spacing={2}
            sx={{ alignItems: "center", justifyContent: "space-between" }}
          >
            <Typography variant="body2" color="text.secondary">
              Показано {filteredEntries.length} з {entries.length}
            </Typography>
            {hasFilters && (
              <Button size="small" onClick={resetFilters}>
                Скинути фільтри
              </Button>
            )}
          </Stack>
        </Stack>
      </Paper>

      <TableContainer
        component={Paper}
        variant="outlined"
        sx={{ maxHeight: "65vh" }}
      >
        <Table size="small" stickyHeader>
          <TableHead>
            <TableRow>
              <TableCell>Дата</TableCell>
              <TableCell>Модуль</TableCell>
              <TableCell>Операція</TableCell>
              <TableCell>Об’єкт</TableCell>
              <TableCell>Підрозділ</TableCell>
              <TableCell>Джерело обліку</TableCell>
              <TableCell>Деталі</TableCell>
              <TableCell>Позивний</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {filteredEntries.map((entry) => (
              <TableRow key={entry.id}>
                <TableCell>{formatDateTime(entry.createdAt)}</TableCell>
                <TableCell>
                  <Chip
                    size="small"
                    variant="outlined"
                    color={entry.source === "repair" ? "primary" : "info"}
                    label={sourceLabels[entry.source]}
                  />
                </TableCell>
                <TableCell>{entry.action}</TableCell>
                <TableCell>{entry.title}</TableCell>
                <TableCell>{entry.unitName || "—"}</TableCell>
                <TableCell>
                  {entry.accountingStatus
                    ? accountingStatusLabels[entry.accountingStatus]
                    : "—"}
                  {entry.requiresQualityAct ? " (акт)" : ""}
                </TableCell>
                <TableCell>{entry.details || "—"}</TableCell>
                <TableCell>{entry.performedByName || "—"}</TableCell>
              </TableRow>
            ))}
            {isLoading && (
              <TableRow>
                <TableCell colSpan={8} align="center">
                  Завантаження…
                </TableCell>
              </TableRow>
            )}
            {!isLoading && filteredEntries.length === 0 && (
              <TableRow>
                <TableCell colSpan={8} align="center">
                  {hasFilters
                    ? "За вибраними фільтрами операцій не знайдено."
                    : "Історія операцій порожня."}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </TableContainer>
    </Box>
  );
}
