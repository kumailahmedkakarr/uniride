import { AppLogo } from "./app-logo";
import { cn } from "@/lib/utils";

export function BrandedLoader({
  label = "Loading…",
  compact = false,
  className,
}: {
  label?: string;
  compact?: boolean;
  className?: string;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "flex items-center justify-center gap-3 text-sm font-medium text-[#0B1F46]",
        compact ? "py-4" : "min-h-[220px] py-10",
        className,
      )}
    >
      <span className="relative grid size-10 shrink-0 place-items-center">
        <span className="absolute inset-0 animate-spin rounded-full border-2 border-[#0B1F46]/15 border-t-[#E5AA24]" />
        <AppLogo variant="mark" size="xs" className="rounded-full" alt="" />
      </span>
      <span className="text-xs font-semibold tracking-tight text-[#0B1F46] sm:text-sm">{label}</span>
    </div>
  );
}
