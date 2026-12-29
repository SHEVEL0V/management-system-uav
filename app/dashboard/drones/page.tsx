import { hasPermission } from "@/features/auth/access-control";
import { requirePermission } from "@/features/auth/server/session";
import DroneList from "@/features/drones/components/drone-list";

export default async function DronesPage() {
  const user = await requirePermission("drones.view");
  return <DroneList canViewRepairs={hasPermission(user, "repairs.view")} />;
}
