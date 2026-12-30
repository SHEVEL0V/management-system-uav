"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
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
import type { InventoryAsset, InventoryState } from "@/features/inventory/types";
import { getDroneAssets } from "@/features/inventory/server/actions";
import BarcodeScanner from "@/features/shared/components/barcode-scanner";

const stateLabels = {
  stock: "На складі",
  issued: "Видано підрозділу",
  installed: "У комплекті",
};

export default function DroneList({ canViewRepairs }: { canViewRepairs: boolean }) {
  const [drones, setDrones] = useState<InventoryAsset[]>([]);
  const [searchSerial, setSearchSerial] = useState("");
  const [modelFilter, setModelFilter] = useState("");
  const [stateFilter, setStateFilter] = useState<"" | InventoryState>("");
  const [unitFilter, setUnitFilter] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    let active = true;

    getDroneAssets()
      .then((result) => {
        if ("error" in result) throw new Error(result.error);
        if (active) {
          setDrones(result.assets);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setErrorMessage(
            error instanceof Error ? error.message : "Не вдалося завантажити БпЛА.",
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

  const modelOptions = useMemo(
    () =>
      Array.from(new Set(drones.map((drone) => drone.itemName).filter(Boolean))).sort(
        (left, right) => left.localeCompare(right, "uk"),
      ),
    [drones],
  );

  const unitOptions = useMemo(
    () =>
      Array.from(
        new Set(
          drones
            .map((drone) => drone.assignedUnitName || drone.assignedUnitId || "")
            .filter(Boolean),
        ),
      ).sort((left, right) => left.localeCompare(right, "uk")),
    [drones],
  );

  const filteredDrones = useMemo(() => {
    const query = searchSerial.trim().toLocaleLowerCase("uk");
    return drones.filter((drone) => {
      if (
        query &&
        !drone.serialNumber.toLocaleLowerCase("uk").includes(query)
      ) {
        return false;
      }
      if (modelFilter && drone.itemName !== modelFilter) return false;
      if (stateFilter && drone.state !== stateFilter) return false;
      if (unitFilter) {
        const unitLabel = drone.assignedUnitName || drone.assignedUnitId || "";
        if (unitLabel !== unitFilter) return false;
      }
      return true;
    });
  }, [drones, searchSerial, modelFilter, stateFilter, unitFilter]);

  const hasFilters = Boolean(
    searchSerial.trim() || modelFilter || stateFilter || unitFilter,
  );

  function resetFilters() {
    setSearchSerial("");
    setModelFilter("");
    setStateFilter("");
    setUnitFilter("");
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
          ПАРК БЕЗПІЛОТНИКІВ
        </Typography>
        <Typography component="h1" sx={{ fontSize: { xs: 26, sm: 34 }, fontWeight: 750 }}>
          БпЛА
        </Typography>
        <Typography color="text.secondary" sx={{ mt: 1, mb: 3 }}>
          Серійні номери, статус обліку, стек і поточне місце зберігання.
        </Typography>
      </Box>
      {errorMessage && <Alert severity="error">{errorMessage}</Alert>}

      <Paper variant="outlined" sx={{ p: { xs: 2, md: 2.5 }, mt: 2 }}>
        <Stack spacing={2}>
          <Stack
            direction={{ xs: "column", md: "row" }}
            spacing={2}
            sx={{ alignItems: { md: "center" } }}
          >
            <TextField
              label="Пошук за серійним номером"
              value={searchSerial}
              onChange={(event) => setSearchSerial(event.target.value)}
              fullWidth
            />
            <BarcodeScanner onDetected={(value) => setSearchSerial(value)} />
          </Stack>
          <Stack direction={{ xs: "column", md: "row" }} spacing={2}>
            <FormControl fullWidth size="small">
              <InputLabel id="drone-model-filter-label">Модель</InputLabel>
              <Select
                labelId="drone-model-filter-label"
                value={modelFilter}
                label="Модель"
                onChange={(event) => setModelFilter(event.target.value)}
              >
                <MenuItem value="">Усі моделі</MenuItem>
                {modelOptions.map((model) => (
                  <MenuItem key={model} value={model}>
                    {model}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            <FormControl fullWidth size="small">
              <InputLabel id="drone-state-filter-label">Статус</InputLabel>
              <Select
                labelId="drone-state-filter-label"
                value={stateFilter}
                label="Статус"
                onChange={(event) =>
                  setStateFilter(event.target.value as "" | InventoryState)
                }
              >
                <MenuItem value="">Усі статуси</MenuItem>
                <MenuItem value="stock">{stateLabels.stock}</MenuItem>
                <MenuItem value="issued">{stateLabels.issued}</MenuItem>
                <MenuItem value="installed">{stateLabels.installed}</MenuItem>
              </Select>
            </FormControl>
            <FormControl fullWidth size="small">
              <InputLabel id="drone-unit-filter-label">Підрозділ</InputLabel>
              <Select
                labelId="drone-unit-filter-label"
                value={unitFilter}
                label="Підрозділ"
                onChange={(event) => setUnitFilter(event.target.value)}
              >
                <MenuItem value="">Усі підрозділи</MenuItem>
                {unitOptions.map((unit) => (
                  <MenuItem key={unit} value={unit}>
                    {unit}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          </Stack>
          <Stack
            direction="row"
            spacing={2}
            sx={{ alignItems: "center", justifyContent: "space-between" }}
          >
            <Typography variant="body2" color="text.secondary">
              Показано {filteredDrones.length} з {drones.length}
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
        sx={{ mt: 2, maxHeight: "65vh" }}
      >
        <Table stickyHeader>
          <TableHead>
            <TableRow>
              <TableCell>Модель</TableCell>
              <TableCell>Серійний номер</TableCell>
              <TableCell>Партія / стек</TableCell>
              <TableCell>Статус</TableCell>
              <TableCell>Підрозділ</TableCell>
              {canViewRepairs && <TableCell>Дії</TableCell>}
            </TableRow>
          </TableHead>
          <TableBody>
            {filteredDrones.map((drone) => (
              <TableRow key={drone.id}>
                <TableCell>{drone.itemName}</TableCell>
                <TableCell>{drone.serialNumber}</TableCell>
                <TableCell>{drone.stackName || "—"}</TableCell>
                <TableCell>{stateLabels[drone.state]}</TableCell>
                <TableCell>
                  {drone.assignedUnitName || drone.assignedUnitId || "—"}
                </TableCell>
                {canViewRepairs && (
                  <TableCell>
                    <Button
                      component={Link}
                      href={`/dashboard/repairs?droneId=${encodeURIComponent(drone.id)}`}
                      size="small"
                    >
                      Історія робіт
                    </Button>
                  </TableCell>
                )}
              </TableRow>
            ))}
            {isLoading && (
              <TableRow>
                <TableCell colSpan={canViewRepairs ? 6 : 5} align="center">
                  Завантаження…
                </TableCell>
              </TableRow>
            )}
            {!isLoading && filteredDrones.length === 0 && (
              <TableRow>
                <TableCell colSpan={canViewRepairs ? 6 : 5} align="center">
                  {hasFilters
                    ? "За вибраними фільтрами БпЛА не знайдено."
                    : "БпЛА ще не зареєстровані."}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </TableContainer>
    </Box>
  );
}
