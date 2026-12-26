import { hasPermission } from "@/features/auth/access-control";
import { requirePermission } from "@/features/auth/server/session";
import RequestsManager from "@/features/requests/components/requests-manager";

export default async function RequestsPage() {
  const user = await requirePermission("requests.view");
  return (
    <RequestsManager
      canManage={hasPermission(user.role, "requests.manage")}
    />
  );
}
