import { cn } from "@/lib/utils";
import { humanize } from "@/lib/format";

const tones = {
  green: "bg-emerald-50 text-emerald-800 ring-emerald-600/20",
  amber: "bg-amber-50 text-amber-800 ring-amber-600/20",
  red: "bg-red-50 text-red-800 ring-red-600/20",
  blue: "bg-sky-50 text-sky-800 ring-sky-600/20",
  slate: "bg-slate-100 text-slate-700 ring-slate-500/20",
  violet: "bg-violet-50 text-violet-800 ring-violet-600/20",
};
export type Tone = keyof typeof tones;

export function Badge({ tone = "slate", className, children }: { tone?: Tone; className?: string; children: React.ReactNode }) {
  return (
    <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset", tones[tone], className)}>
      {children}
    </span>
  );
}

const STATUS_TONE: Record<string, Tone> = {
  verified: "green", approved: "green", active: "green", succeeded: "green", completed: "green", accepted: "green", settled: "green",
  resolved: "green", paid: "green", confirmed: "blue", picked_up: "blue", in_progress: "blue", scheduled: "blue", acknowledged: "blue",
  pending: "amber", pending_verification: "amber", under_review: "amber", payment_pending: "amber", initiated: "amber", outstanding: "amber",
  open: "amber", in_review: "amber", requested: "amber", draft: "slate", unsubmitted: "slate", inactive: "slate", expired: "slate", waived: "slate",
  rejected: "red", failed: "red", cancelled: "red", suspended: "red", suspended_dues: "red", suspended_admin: "red", disputed: "violet",
  refunded: "violet", no_show: "red", dismissed: "slate", upheld: "green", cancelled_by_passenger: "slate", cancelled_by_provider: "red",
};

export function StatusBadge({ status, className }: { status: string | null | undefined; className?: string }) {
  if (!status) return null;
  return <Badge tone={STATUS_TONE[status] ?? "slate"} className={className}>{humanize(status)}</Badge>;
}

export function TestBadge() {
  return <Badge tone="violet">TEST</Badge>;
}
