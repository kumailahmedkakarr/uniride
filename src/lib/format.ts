const TZ = "Asia/Karachi";

export function pkr(value: number | string | null | undefined, opts: { decimals?: boolean } = {}): string {
  const n = Number(value ?? 0);
  return `Rs. ${n.toLocaleString("en-PK", {
    minimumFractionDigits: opts.decimals ? 2 : 0,
    maximumFractionDigits: opts.decimals || !Number.isInteger(n) ? 2 : 0,
  })}`;
}

export function dateTime(value: string | Date | null | undefined): string {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en-PK", { timeZone: TZ, dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

export function dateOnly(value: string | Date | null | undefined): string {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en-PK", { timeZone: TZ, dateStyle: "medium" }).format(new Date(value));
}

export function timeOnly(value: string | Date | null | undefined): string {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en-PK", { timeZone: TZ, timeStyle: "short" }).format(new Date(value));
}

export function humanize(value: string | null | undefined): string {
  if (!value) return "—";
  return value.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
}

/** Local datetime-input value (Asia/Karachi, UTC+5, no DST) → ISO string. */
export function karachiLocalToIso(local: string): string {
  return new Date(`${local}:00+05:00`).toISOString();
}

export function todayKarachi(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());
}

/** Supabase/PostgREST error → user-facing message (DB functions raise readable messages). */
export function errorMessage(error: unknown): string {
  if (!error) return "Something went wrong";
  if (typeof error === "string") return error;
  const e = error as { message?: string; code?: string };
  if (e.code === "23505") return e.message?.includes("plate") ? "This number plate is already registered" : e.message ?? "Duplicate record";
  if (e.code === "42501" && !e.message) return "You do not have permission to do that";
  return e.message ?? "Something went wrong";
}
