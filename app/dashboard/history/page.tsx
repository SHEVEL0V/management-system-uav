import { requirePermission } from "@/features/auth/server/session";
import HistoryManager from "@/features/history/components/history-manager";

export default async function HistoryPage() {
  await requirePermission("history.view");
  return <HistoryManager />;
}
