const nf = new Intl.NumberFormat("en-PK", { maximumFractionDigits: 2, minimumFractionDigits: 0 });
export const pkr = (v: number | string | null | undefined) => `Rs. ${nf.format(Number(v ?? 0))}`;
export function dateTime(v: string | null | undefined): string {
  if (!v) return "—";
  return new Date(v).toLocaleString("en-PK", { timeZone: "Asia/Karachi", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}
export const humanize = (v: string | null | undefined) => (v ?? "").replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
