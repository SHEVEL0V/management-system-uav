import { requirePermission } from "@/features/auth/server/session";
import DroneList from "@/features/drones/components/drone-list";

export default async function DronesPage() {
  await requirePermission("drones.view");
  return <DroneList />;
}
