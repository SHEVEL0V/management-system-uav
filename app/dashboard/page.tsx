import {
  Box,
  Card,
  CardContent,
  Chip,
  Grid,
  Typography,
} from "@mui/material";
import FlightOutlined from "@mui/icons-material/FlightOutlined";
import HandymanOutlined from "@mui/icons-material/HandymanOutlined";
import AssignmentOutlined from "@mui/icons-material/AssignmentOutlined";
import TrendingUpOutlined from "@mui/icons-material/TrendingUpOutlined";

const metrics = [
  {
    label: "БПЛА в парку",
    value: "—",
    detail: "Додайте перший борт",
    icon: FlightOutlined,
  },
  {
    label: "Активні ремонти",
    value: "—",
    detail: "Поточних ремонтів немає",
    icon: HandymanOutlined,
  },
  {
    label: "Відкриті заявки",
    value: "—",
    detail: "Нових заявок немає",
    icon: AssignmentOutlined,
  },
  {
    label: "Рівень готовності",
    value: "—",
    detail: "Очікується звітність",
    icon: TrendingUpOutlined,
  },
];

export default function DashboardPage() {
  return (
    <Box component="section" sx={{ p: { xs: 2.5, md: 4 } }}>
      <Box
        sx={{
          display: "flex",
          flexDirection: { xs: "column", sm: "row" },
          justifyContent: "space-between",
          alignItems: { xs: "flex-start", sm: "center" },
          gap: 2,
          mb: 3,
        }}
      >
        <Box>
          <Typography variant="h4" sx={{ fontWeight: 750, letterSpacing: "-0.03em" }}>
            Огляд системи
          </Typography>
          <Typography color="text.secondary" sx={{ mt: 0.75 }}>
            Ключові показники парку та технічного стану
          </Typography>
        </Box>
        <Chip label="Система активна" color="primary" variant="outlined" />
      </Box>

      <Grid container spacing={2}>
        {metrics.map((metric) => {
          const Icon = metric.icon;
          return (
            <Grid size={{ xs: 12, sm: 6, xl: 3 }} key={metric.label}>
              <Card variant="outlined" sx={{ height: "100%" }}>
                <CardContent sx={{ p: 2.5 }}>
                  <Box
                    sx={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "flex-start",
                    }}
                  >
                    <Box>
                      <Typography color="text.secondary" sx={{ fontSize: 13 }}>
                        {metric.label}
                      </Typography>
                      <Typography variant="h4" sx={{ mt: 1, fontWeight: 750 }}>
                        {metric.value}
                      </Typography>
                    </Box>
                    <Box
                      sx={{
                        width: 42,
                        height: 42,
                        display: "grid",
                        placeItems: "center",
                        borderRadius: 2,
                        bgcolor: "action.hover",
                        color: "primary.main",
                      }}
                    >
                      <Icon />
                    </Box>
                  </Box>
                  <Typography color="text.secondary" sx={{ mt: 2, fontSize: 12 }}>
                    {metric.detail}
                  </Typography>
                </CardContent>
              </Card>
            </Grid>
          );
        })}
      </Grid>

      <Card variant="outlined" sx={{ mt: 2 }}>
        <CardContent sx={{ p: { xs: 2.5, md: 3 } }}>
          <Typography sx={{ fontWeight: 700 }}>Останні події</Typography>
          <Typography color="text.secondary" sx={{ mt: 1, fontSize: 14 }}>
            Історія польотів, ремонтів і змін стану з’явиться після підключення даних.
          </Typography>
        </CardContent>
      </Card>
    </Box>
  );
}
