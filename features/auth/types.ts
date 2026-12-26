import type { AccessRole } from "@/features/auth/access-control";

export type SessionUser = {
  uid: string;
  email: string | null;
  displayName: string | null;
  role: AccessRole;
};
