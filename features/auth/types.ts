import type { AccessProfile } from "@/features/auth/access-control";

export type SessionUser = AccessProfile & {
  uid: string;
  email: string | null;
  displayName: string | null;
  callsign: string | null;
};

export function getActorLabel(user: SessionUser): string {
  return user.callsign || user.displayName || user.email || user.uid;
}
