import { hasPermission } from "@/features/auth/access-control";
import { requirePermission } from "@/features/auth/server/session";
import DictionaryManager from "@/features/dictionaries/components/dictionary-manager";

export default async function DictionariesPage() {
  const user = await requirePermission("dictionaries.view");
  return (
    <DictionaryManager
      canManage={hasPermission(user, "dictionaries.manage")}
    />
  );
}
