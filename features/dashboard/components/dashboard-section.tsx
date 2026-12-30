import { Box, Card, CardContent, Chip, Typography } from "@mui/material";
import { notFound } from "next/navigation";
import type { Permission } from "@/features/auth/access-control";
import { requirePermission } from "@/features/auth/server/session";

const sections: Partial<
  Record<string, { title: string; permission: Permission }>
> = {
  drones: { title: "БпЛА", permission: "drones.view" },
  repairs: { title: "Ремонти", permission: "repairs.view" },
  requests: { title: "Заявки", permission: "requests.view" },
  settings: { title: "Налаштування", permission: "settings.manage" },
};

export default async function DashboardSection({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  const { section } = await params;
  const sectionConfig = sections[section as keyof typeof sections];
  if (!sectionConfig) notFound();

  await requirePermission(sectionConfig.permission);
  const { title } = sectionConfig;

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
          РОБОЧИЙ ПРОСТІР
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
          {title}
        </Typography>
        <Typography color="text.secondary" sx={{ mt: 1, fontSize: 14 }}>
          Керуйте даними системи в одному робочому просторі.
        </Typography>
      </Box>

      <Card
        variant="outlined"
        sx={{
          mt: 3.5,
          maxWidth: 760,
          borderColor: "divider",
          borderRadius: 3,
        }}
      >
        <CardContent sx={{ p: { xs: 2.5, md: 3.5 } }}>
          <Chip
            label="Модуль у розробці"
            color="primary"
            variant="outlined"
            sx={{ mb: 2 }}
          />
          <Typography sx={{ fontSize: 17, fontWeight: 700 }}>
            Розділ готується до запуску
          </Typography>
          <Typography color="text.secondary" sx={{ mt: 1, fontSize: 13, lineHeight: 1.7 }}>
            Тут з’являться інструменти та дані для розділу «{title}». Структура
            підготовлена для подальшого підключення Firestore.
          </Typography>
        </CardContent>
      </Card>
    </Box>
  );
}
