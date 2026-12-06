import Link from "next/link";
import { AlertTriangle, Info, CheckCircle2 } from "lucide-react";
import { AppLogo } from "@/components/brand/app-logo";
import { cn } from "@/lib/utils";

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-3 border-b border-slate-200/80 pb-5 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="font-display text-2xl font-bold tracking-tight text-[#0B1F46] text-balance">{title}</h1>
        {description && <p className="mt-1 max-w-2xl text-sm text-slate-600">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function EmptyState({ title, description, action }: { title: string; description?: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#0B1F46]/20 bg-white px-6 py-12 text-center">
      <span className="mb-3 rounded-xl border border-[#0B1F46]/10 bg-[#F5F7FB] p-1.5 shadow-2xs">
        <AppLogo variant="mark" size="sm" className="opacity-95" />
      </span>
      <p className="font-display font-semibold text-[#0B1F46]">{title}</p>
      {description && <p className="mt-1 max-w-md text-sm text-slate-500">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Alert({ tone = "info", title, children, className }: { tone?: "info" | "warning" | "error" | "success"; title?: string; children?: React.ReactNode; className?: string }) {
  const styles = {
    info: "border-sky-200 bg-sky-50/70 text-sky-950",
    warning: "border-amber-200 bg-amber-50/70 text-amber-950",
    error: "border-red-200 bg-red-50/70 text-red-950",
    success: "border-emerald-200 bg-emerald-50/70 text-emerald-950",
  }[tone];
  const iconColor = {
    info: "text-sky-600",
    warning: "text-amber-600",
    error: "text-red-600",
    success: "text-emerald-600",
  }[tone];
  const Icon = tone === "success" ? CheckCircle2 : tone === "info" ? Info : AlertTriangle;
  return (
    <div className={cn("flex gap-3 rounded-xl border p-4 text-sm", styles, className)} role={tone === "error" ? "alert" : "status"}>
      <Icon className={cn("mt-0.5 size-4 shrink-0", iconColor)} />
      <div className="space-y-1">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className="opacity-90">{children}</div>}
      </div>
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-xl bg-slate-200/70", className)} />;
}

export function StatCard({ label, value, hint, href, tone = "default" }: { label: string; value: React.ReactNode; hint?: string; href?: string; tone?: "default" | "warn" | "bad" | "good" }) {
  const border = {
    default: "border-slate-200/90",
    warn: "border-amber-300 bg-amber-50/30",
    bad: "border-red-300 bg-red-50/30",
    good: "border-emerald-300 bg-emerald-50/30",
  }[tone];
  const body = (
    <div className={cn("h-full rounded-2xl border bg-white p-4 transition-colors duration-150", border, href && "hover:border-slate-400")}>
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className="mt-2 font-display text-2xl font-bold tracking-tight tabular-nums text-slate-900">{value}</p>
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </div>
  );
  return href ? <Link href={href} className="block h-full">{body}</Link> : body;
}

export function KeyValue({ items }: { items: [string, React.ReactNode][] }) {
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
      {items.map(([k, v]) => (
        <div key={k} className="border-b border-slate-100 pb-2 last:border-b-0 sm:border-b-0 sm:pb-0">
          <dt className="text-xs font-medium text-slate-500">{k}</dt>
          <dd className="mt-0.5 text-sm font-medium tabular-nums text-slate-900">{v ?? "—"}</dd>
        </div>
      ))}
    </dl>
  );
}
