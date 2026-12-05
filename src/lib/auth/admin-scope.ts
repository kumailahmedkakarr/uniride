import "server-only";
import type { Session } from "@/lib/auth/session";

/**
 * Resolves which campus an admin page shows. Super admins may pick any campus
 * (or all); campus admins are pinned to their campus. The database enforces
 * the same rule — this only picks a sensible default.
 */
export function resolveCampus(s: Session, requested?: string | null): string | null {
  if (s.isSuperAdmin) return requested && /^[0-9a-f-]{36}$/.test(requested) ? requested : null;
  if (requested && s.adminCampusIds.includes(requested)) return requested;
  return s.adminCampusIds[0] ?? null;
}
