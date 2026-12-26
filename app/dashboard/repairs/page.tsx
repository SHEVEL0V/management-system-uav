import { hasPermission } from "@/features/auth/access-control";
import { requirePermission } from "@/features/auth/server/session";
import RepairsManager from "@/features/repairs/components/repairs-manager";

export default async function RepairsPage({
  searchParams,
}: {
  searchParams: Promise<{ droneId?: string }>;
}) {
  const [user, params] = await Promise.all([
    requirePermission("repairs.view"),
    searchParams,
  ]);
  return (
    <RepairsManager
      canManage={hasPermission(user.role, "repairs.manage")}
      initialDroneId={params.droneId ?? ""}
    />
  );
}
