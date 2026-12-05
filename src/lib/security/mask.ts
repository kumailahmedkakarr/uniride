/** Pure helpers — safe on client and server. */
export function normalizeCnic(value: string): string {
  return value.replace(/\D/g, "");
}

export function isValidCnic(value: string): boolean {
  return /^\d{13}$/.test(normalizeCnic(value));
}

/** 5440012345673 → 54400-*******-3 */
export function maskCnic(value: string): string {
  const d = normalizeCnic(value);
  if (d.length !== 13) return "*****-*******-*";
  return `${d.slice(0, 5)}-*******-${d.slice(12)}`;
}

export function normalizeUniversityId(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function normalizePlate(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function maskLicence(value: string): string {
  const v = value.replace(/\s/g, "");
  return v.length <= 4 ? "****" : `${"*".repeat(v.length - 4)}${v.slice(-4)}`;
}

/** Pakistani mobile numbers → +92XXXXXXXXXX */
export function normalizePhone(value: string): string {
  const d = value.replace(/[^\d+]/g, "");
  if (/^03\d{9}$/.test(d)) return `+92${d.slice(1)}`;
  if (/^923\d{9}$/.test(d)) return `+${d}`;
  return d;
}
