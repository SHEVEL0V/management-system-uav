import { hasPermission } from "@/features/auth/access-control";
import { requirePermission } from "@/features/auth/server/session";
import BatchManager from "@/features/batches/components/batch-manager";

export default async function BatchesPage() {
  const user = await requirePermission("batches.view");
  return (
    <BatchManager canManage={hasPermission(user.role, "batches.manage")} />
  );
}
