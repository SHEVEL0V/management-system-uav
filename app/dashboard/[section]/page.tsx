import { Box, Card, CardContent, Chip, Typography } from "@mui/material";

const titles: Record<string, string> = {
  drones: "БПЛА",
  repairs: "Ремонти",
  requests: "Заявки",
  users: "Користувачі",
  settings: "Налаштування",
};

export default async function DashboardSection({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  const { section } = await params;
  const title = titles[section] ?? "Розділ";

  return (
    <Box component="section" sx={{ p: { xs: 2.5, md: 4 } }}>
      <Typography variant="h4" sx={{ fontWeight: 750, letterSpacing: "-0.03em" }}>
        {title}
      </Typography>
      <Card variant="outlined" sx={{ mt: 3 }}>
        <CardContent sx={{ p: { xs: 2.5, md: 3 } }}>
          <Chip label="Модуль у розробці" variant="outlined" sx={{ mb: 2 }} />
          <Typography color="text.secondary">
            Структура розділу підготовлена для підключення даних Firestore.
          </Typography>
        </CardContent>
      </Card>
    </Box>
  );
}
