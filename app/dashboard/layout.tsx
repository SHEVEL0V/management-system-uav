import { Suspense, type ReactNode } from "react";
import { Box, CircularProgress } from "@mui/material";
import { requireUser } from "@/features/auth/server/session";
import DashboardShell from "@/features/dashboard/components/dashboard-shell";

export const instant = false;

export default function DashboardLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  return (
    <Suspense
      fallback={
        <Box
          sx={{
            minHeight: "100svh",
            display: "grid",
            placeItems: "center",
          }}
        >
          <CircularProgress size={26} />
        </Box>
      }
    >
      <ProtectedDashboard>{children}</ProtectedDashboard>
    </Suspense>
  );
}

async function ProtectedDashboard({
  children,
}: Readonly<{ children: ReactNode }>) {
  const user = await requireUser();
  return (
    <DashboardShell user={user}>
      {children}
    </DashboardShell>
  );
}
