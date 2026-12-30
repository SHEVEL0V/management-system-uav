import {
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Grid,
  Stack,
  Typography,
} from "@mui/material";
import ArrowForward from "@mui/icons-material/ArrowForward";
import AssignmentOutlined from "@mui/icons-material/AssignmentOutlined";
import FlightOutlined from "@mui/icons-material/FlightOutlined";
import HandymanOutlined from "@mui/icons-material/HandymanOutlined";
import TrendingUpOutlined from "@mui/icons-material/TrendingUpOutlined";
import AddOutlined from "@mui/icons-material/AddOutlined";
import BrandLogo from "@/features/shared/components/brand-logo";
import { hasPermission } from "@/features/auth/access-control";
import { requirePermission } from "@/features/auth/server/session";
import { getAdminFirestore } from "@/lib/firebase-admin";

const movementActionLabels: Record<string, string> = {
  receive: "Прийом на склад",
  return: "Повернення",
  issue: "Видача підрозділу",
  install: "Встановлення",
  remove: "Зняття",
  reconcile: "Розподіл",
};

const eventTypeLabels: Record<string, string> = {
  work: "Робота",
  install: "Встановлення",
  remove: "Зняття",
  firmware: "Прошивка",
};

function toDate(value: unknown): Date | null {
  if (
    value &&
    typeof value === "object" &&
    "toDate" in value &&
    typeof (value as { toDate?: unknown }).toDate === "function"
  ) {
    return (value as { toDate: () => Date }).toDate();
  }
  return null;
}

function formatShortDate(date: Date | null): string {
  if (!date || Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("uk-UA", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

type RecentEvent = {
  id: string;
  source: string;
  title: string;
  meta: string;
  createdAt: Date | null;
};

async function loadDashboardData() {
  const firestore = getAdminFirestore();
  const [
    assetsSnapshot,
    unitBalancesSnapshot,
    maintenanceSnapshot,
    requestsSnapshot,
    movementsSnapshot,
    brigadeCountSnapshot,
  ] = await Promise.all([
    firestore.collection("inventoryAssets").get(),
    firestore.collection("unitStockBalances").get(),
    firestore
      .collection("maintenanceEvents")
      .orderBy("createdAt", "desc")
      .limit(10)
      .get(),
    firestore.collection("requests").get(),
    firestore
      .collection("stockMovements")
      .orderBy("createdAt", "desc")
      .limit(10)
      .get(),
    firestore.collection("brigadeRegistry").count().get(),
  ]);

  let uavTotal = 0;
  let uavStock = 0;
  let uavIssued = 0;
  let componentsStock = 0;

  for (const doc of assetsSnapshot.docs) {
    const data = doc.data();
    if (data.kind === "uav") {
      uavTotal += 1;
      if (data.state === "stock") uavStock += 1;
      if (data.state === "issued") uavIssued += 1;
    } else if (data.state === "stock") {
      componentsStock += 1;
    }
  }

  let qtyWarehouseTotal = 0;
  for (const doc of unitBalancesSnapshot.docs) {
    const wq = Number(doc.data().warehouseQuantity ?? 0);
    if (Number.isFinite(wq) && wq > 0) qtyWarehouseTotal += wq;
  }

  const maintenanceCountSnap = await firestore
    .collection("maintenanceEvents")
    .count()
    .get();
  const maintenanceTotal = maintenanceCountSnap.data().count;

  let openRequests = 0;
  let inProgressRequests = 0;
  for (const doc of requestsSnapshot.docs) {
    const status = String(doc.data().status ?? "");
    if (status !== "completed" && status !== "rejected") {
      openRequests += 1;
      if (status === "in_progress") inProgressRequests += 1;
    }
  }

  const brigadeCount = brigadeCountSnapshot.data().count;

  const recentEvents: RecentEvent[] = [];
  for (const doc of movementsSnapshot.docs) {
    const data = doc.data();
    const action = String(data.action ?? "");
    const itemName = String(data.itemName ?? "—");
    const qty = Number(data.quantity ?? 1);
    const unitName = String(data.unitName ?? "");
    const actor = String(data.performedByName ?? "");
    recentEvents.push({
      id: `mov-${doc.id}`,
      source: "Склад",
      title: `${movementActionLabels[action] ?? action}: ${itemName} (×${qty})`,
      meta: [unitName, actor].filter(Boolean).join(" · ") || "—",
      createdAt: toDate(data.createdAt),
    });
  }

  for (const doc of maintenanceSnapshot.docs) {
    const data = doc.data();
    const eventType = String(data.eventType ?? "");
    const serial = String(data.droneSerial ?? "");
    const model = String(data.droneModelName ?? "");
    const workType = String(data.workType ?? "");
    const actor = String(data.performedByName ?? "");
    recentEvents.push({
      id: `mnt-${doc.id}`,
      source: "Ремонт",
      title: `${eventTypeLabels[eventType] ?? eventType}${workType ? ` · ${workType}` : ""}: ${model || serial || "БпЛА"}`,
      meta: [serial, actor].filter(Boolean).join(" · ") || "—",
      createdAt: toDate(data.createdAt),
    });
  }

  recentEvents.sort(
    (a, b) => (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0),
  );

  return {
    uavTotal,
    uavStock,
    uavIssued,
    componentsStock,
    qtyWarehouseTotal,
    maintenanceTotal,
    openRequests,
    inProgressRequests,
    brigadeCount,
    readinessPct:
      uavTotal > 0 ? `${Math.round((uavStock / uavTotal) * 100)}%` : "—",
    recentEvents: recentEvents.slice(0, 6),
  };
}

export default async function DashboardPage() {
  const user = await requirePermission("dashboard.view");
  const stats = await loadDashboardData();

  const metrics = [
    {
      label: "БпЛА у системі",
      value: String(stats.uavTotal),
      hint: `На складі: ${stats.uavStock} · Видано: ${stats.uavIssued}`,
      icon: FlightOutlined,
      tone: "#6078e8",
    },
    {
      label: "Комплектуючі / ремонти",
      value: String(stats.maintenanceTotal),
      hint: `На складі: ${stats.componentsStock} сер. · ${stats.qtyWarehouseTotal} кільк.`,
      icon: HandymanOutlined,
      tone: "#c27a44",
    },
    {
      label: "Відкриті заявки",
      value: String(stats.openRequests),
      hint:
        stats.openRequests > 0
          ? `У роботі: ${stats.inProgressRequests}`
          : "Активних заявок немає",
      icon: AssignmentOutlined,
      tone: "#8a69c9",
    },
    {
      label: "База бригади / готовність",
      value: stats.readinessPct,
      hint: `Записів у базі бригади: ${stats.brigadeCount}`,
      icon: TrendingUpOutlined,
      tone: "#389b7b",
    },
  ];

  return (
    <Box
      component="section"
      sx={{
        width: "100%",
        maxWidth: 1600,
        mx: "auto",
        px: { xs: 2, sm: 3, md: 4, xl: 5 },
        py: { xs: 2.5, sm: 3, md: 4 },
      }}
    >
      <Box
        sx={{
          display: "flex",
          flexDirection: { xs: "column", sm: "row" },
          justifyContent: "space-between",
          alignItems: { xs: "flex-start", sm: "flex-end" },
          gap: 2,
          mb: { xs: 2.5, md: 3 },
        }}
      >
        <Box sx={{ display: { xs: "none", md: "block" } }}>
          <Typography
            color="primary.main"
            sx={{ mb: 1, fontSize: 10, fontWeight: 750, letterSpacing: "0.14em" }}
          >
            MANAGEMENT SYSTEM
          </Typography>
          <Typography
            component="h1"
            sx={{
              fontSize: { xs: 30, md: 36 },
              fontWeight: 750,
              letterSpacing: "-0.045em",
              lineHeight: 1.15,
            }}
          >
            Операційний огляд
          </Typography>
          <Typography color="text.secondary" sx={{ mt: 1, fontSize: 14 }}>
            Стан БпЛА, технічне обслуговування та робочі заявки.
          </Typography>
        </Box>
        <Chip
          icon={<span aria-hidden="true" />}
          label="Робочий простір активний"
          variant="outlined"
          sx={{
            height: 34,
            bgcolor: "background.paper",
            borderColor: "divider",
            "& .MuiChip-icon": {
              display: "block",
              width: 7,
              height: 7,
              borderRadius: "50%",
              bgcolor: "success.main",
            },
            "& .MuiChip-label": { px: 1.25, fontSize: 11, fontWeight: 600 },
          }}
        />
      </Box>

      <Card
        elevation={0}
        sx={{
          position: "relative",
          overflow: "hidden",
          mb: { xs: 2, md: 2.5 },
          border: 1,
          borderColor: "divider",
          background:
            "linear-gradient(112deg, color-mix(in srgb, var(--mui-palette-primary-main) 15%, var(--mui-palette-background-paper)) 0%, var(--mui-palette-background-paper) 72%)",
        }}
      >
        <Box
          sx={{
            position: "absolute",
            right: { xs: -44, md: 45 },
            top: "50%",
            width: { xs: 180, md: 230 },
            height: { xs: 180, md: 230 },
            display: "grid",
            placeItems: "center",
            color: "primary.main",
            opacity: 0.18,
            transform: "translateY(-50%)",
          }}
          aria-hidden="true"
        >
          <BrandLogo width="55%" height="55%" />
        </Box>
        <CardContent
          sx={{
            position: "relative",
            p: { xs: 2.75, md: 4 },
            "&:last-child": { pb: { xs: 2.75, md: 4 } },
          }}
        >
          <Typography
            color="text.secondary"
            sx={{ mb: 1, fontSize: 11, fontWeight: 650, letterSpacing: "0.08em" }}
          >
            КЕРУВАННЯ ПАРКОМ
          </Typography>
          <Typography
            sx={{
              maxWidth: 620,
              fontSize: { xs: 23, md: 29 },
              fontWeight: 700,
              letterSpacing: "-0.035em",
              lineHeight: 1.25,
            }}
          >
            Уся готовність БпЛА — в одному робочому просторі.
          </Typography>
          <Typography
            color="text.secondary"
            sx={{ maxWidth: 530, mt: 1, fontSize: 13, lineHeight: 1.7 }}
          >
            Додавайте борти, плануйте обслуговування та відстежуйте кожну зміну технічного стану.
          </Typography>
          {hasPermission(user, "drones.view") && (
            <Button
              href="/dashboard/drones"
              variant="contained"
              endIcon={<ArrowForward />}
              sx={{ mt: 2.5, minHeight: 42, px: 2 }}
            >
              Відкрити робочий простір
            </Button>
          )}
        </CardContent>
      </Card>

      <Grid container spacing={{ xs: 1.5, md: 2 }}>
        {metrics.map((metric, index) => {
          const Icon = metric.icon;
          return (
            <Grid size={{ xs: 12, sm: 6, xl: 3 }} key={metric.label}>
              <Card
                variant="outlined"
                sx={{
                  height: "100%",
                  borderColor: "divider",
                  transition: "transform 160ms ease, box-shadow 160ms ease",
                  "&:hover": {
                    transform: "translateY(-2px)",
                    boxShadow: 3,
                  },
                }}
              >
                <CardContent sx={{ p: 2.5, "&:last-child": { pb: 2.5 } }}>
                  <Box
                    sx={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      mb: 2.5,
                    }}
                  >
                    <Typography color="text.secondary" sx={{ fontSize: 12, fontWeight: 550 }}>
                      {metric.label}
                    </Typography>
                    <Box
                      sx={{
                        width: 36,
                        height: 36,
                        display: "grid",
                        placeItems: "center",
                        borderRadius: 2,
                        color: metric.tone,
                        bgcolor: `color-mix(in srgb, ${metric.tone} 12%, transparent)`,
                      }}
                    >
                      <Icon sx={{ fontSize: 19 }} />
                    </Box>
                  </Box>
                  <Typography
                    sx={{
                      fontSize: { xs: 28, sm: 34 },
                      fontWeight: 750,
                      letterSpacing: "-0.04em",
                      lineHeight: 1,
                    }}
                  >
                    {metric.value}
                  </Typography>
                  <Typography color="text.secondary" sx={{ mt: 1.25, fontSize: 11 }}>
                    {metric.hint}
                  </Typography>
                  <Typography
                    color="text.disabled"
                    sx={{ mt: 2.25, fontSize: 9, fontWeight: 700, letterSpacing: "0.1em" }}
                  >
                    ПОКАЗНИК 0{index + 1}
                  </Typography>
                </CardContent>
              </Card>
            </Grid>
          );
        })}
      </Grid>

      <Grid container spacing={{ xs: 1.5, md: 2 }} sx={{ mt: { xs: 0.5, md: 1 } }}>
        <Grid size={{ xs: 12, lg: 7 }}>
          <Card variant="outlined" sx={{ height: "100%", borderColor: "divider" }}>
            <CardContent sx={{ p: { xs: 2.5, md: 3 } }}>
              <Box
                sx={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  mb: 2.5,
                }}
              >
                <Box>
                  <Typography sx={{ fontSize: 15, fontWeight: 700 }}>Останні події</Typography>
                  <Typography color="text.secondary" sx={{ mt: 0.5, fontSize: 11 }}>
                    Історія змін у системі
                  </Typography>
                </Box>
                <Chip label="Журнал" size="small" variant="outlined" />
              </Box>
              {stats.recentEvents.length > 0 ? (
                <Stack spacing={1.25}>
                  {stats.recentEvents.map((ev) => (
                    <Box
                      key={ev.id}
                      sx={{
                        display: "flex",
                        flexDirection: { xs: "column", sm: "row" },
                        justifyContent: "space-between",
                        alignItems: { xs: "flex-start", sm: "center" },
                        gap: 0.75,
                        px: 1.5,
                        py: 1.25,
                        borderRadius: 2,
                        bgcolor: "action.hover",
                      }}
                    >
                      <Box sx={{ minWidth: 0, flex: 1 }}>
                        <Stack
                          direction="row"
                          spacing={1}
                          sx={{ alignItems: "center", mb: 0.25 }}
                        >
                          <Chip
                            label={ev.source}
                            size="small"
                            variant="outlined"
                            sx={{ height: 20, fontSize: 10 }}
                          />
                          <Typography
                            variant="body2"
                            sx={{ fontWeight: 650, wordBreak: "break-word" }}
                          >
                            {ev.title}
                          </Typography>
                        </Stack>
                        <Typography
                          variant="caption"
                          color="text.secondary"
                          sx={{ display: "block" }}
                        >
                          {ev.meta}
                        </Typography>
                      </Box>
                      <Typography
                        variant="caption"
                        color="text.secondary"
                        sx={{ flexShrink: 0, whiteSpace: "nowrap" }}
                      >
                        {formatShortDate(ev.createdAt)}
                      </Typography>
                    </Box>
                  ))}
                </Stack>
              ) : (
                <Box
                  sx={{
                    minHeight: 165,
                    display: "grid",
                    placeItems: "center",
                    borderRadius: 2.5,
                    bgcolor: "action.hover",
                    px: 2,
                    textAlign: "center",
                  }}
                >
                  <Box>
                    <AssignmentOutlined
                      sx={{ color: "text.disabled", fontSize: 28, mb: 1 }}
                    />
                    <Typography sx={{ fontSize: 13, fontWeight: 650 }}>
                      Поки що тихо
                    </Typography>
                    <Typography
                      color="text.secondary"
                      sx={{ mt: 0.5, fontSize: 11 }}
                    >
                      Події з’являться після першої реєстрації або ремонту.
                    </Typography>
                  </Box>
                </Box>
              )}
            </CardContent>
          </Card>
        </Grid>

        <Grid size={{ xs: 12, lg: 5 }}>
          <Card variant="outlined" sx={{ height: "100%", borderColor: "divider" }}>
            <CardContent sx={{ p: { xs: 2.5, md: 3 } }}>
              <Typography sx={{ fontSize: 15, fontWeight: 700 }}>Швидкий старт</Typography>
              <Typography color="text.secondary" sx={{ mt: 0.5, mb: 2, fontSize: 11 }}>
                Почніть із базового обліку парку.
              </Typography>
              {hasPermission(user, "drones.view") && (
                <Button
                  href="/dashboard/drones"
                  fullWidth
                  variant="outlined"
                  startIcon={<AddOutlined />}
                  sx={{ justifyContent: "flex-start", minHeight: 48, mb: 1 }}
                >
                  Перейти до реєстру БпЛА
                </Button>
              )}
              {hasPermission(user, "repairs.view") && (
                <Button
                  href="/dashboard/repairs"
                  fullWidth
                  variant="outlined"
                  startIcon={<HandymanOutlined />}
                  sx={{ justifyContent: "flex-start", minHeight: 48 }}
                >
                  Переглянути ремонти
                </Button>
              )}
              <Typography color="text.secondary" sx={{ mt: 2.5, fontSize: 10, lineHeight: 1.6 }}>
                Дані панелі оновлюватимуться автоматично, щойно будуть додані записи до системи.
              </Typography>
            </CardContent>
          </Card>
        </Grid>
      </Grid>
    </Box>
  );
}
