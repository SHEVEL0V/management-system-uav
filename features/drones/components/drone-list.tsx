"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Alert,
  Box,
  Button,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import type { InventoryAsset } from "@/features/inventory/types";
import { getDroneAssets } from "@/features/inventory/server/actions";

const stateLabels = {
  stock: "На складі",
  issued: "Видано підрозділу",
  installed: "У комплекті",
};

export default function DroneList({ canViewRepairs }: { canViewRepairs: boolean }) {
  const [drones, setDrones] = useState<InventoryAsset[]>([]);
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
            error instanceof Error ? error.message : "Не вдалося завантажити БПЛА.",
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
        ПАРК БЕЗПІЛОТНИКІВ
      </Typography>
      <Typography component="h1" sx={{ fontSize: 34, fontWeight: 750 }}>
        БПЛА
      </Typography>
      <Typography color="text.secondary" sx={{ mt: 1, mb: 3 }}>
        Серійні номери, статус обліку, стек і поточне місце зберігання.
      </Typography>
      {errorMessage && <Alert severity="error">{errorMessage}</Alert>}
      <TableContainer component={Paper} variant="outlined" sx={{ mt: 2 }}>
        <Table>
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
            {drones.map((drone) => (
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
            {!isLoading && drones.length === 0 && (
              <TableRow>
                <TableCell colSpan={canViewRepairs ? 6 : 5} align="center">
                  БПЛА ще не зареєстровані.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </TableContainer>
    </Box>
  );
}
