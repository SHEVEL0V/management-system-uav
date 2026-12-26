import { requirePermission } from "@/features/auth/server/session";
import UsersManager from "@/features/users/components/users-manager";

export default async function UsersPage() {
  const user = await requirePermission("users.manage");
  return <UsersManager currentUid={user.uid} />;
}
