import { hasPermission } from "@/features/auth/access-control";
import { requirePermission } from "@/features/auth/server/session";
import InventoryManager from "@/features/inventory/components/inventory-manager";

export default async function InventoryPage() {
  const user = await requirePermission("inventory.view");
  return (
    <InventoryManager
      canManage={hasPermission(user.role, "inventory.manage")}
    />
  );
}
