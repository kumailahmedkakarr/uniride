import { AppLogo } from "./app-logo";
import { cn } from "@/lib/utils";

export function BrandHeader({
  title = "University Ride Sharing",
  subtitle,
  compact = false,
  align = "center",
  className,
}: {
  title?: string;
  subtitle?: string;
  compact?: boolean;
  align?: "left" | "center";
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex gap-3",
        align === "center" ? "flex-col items-center text-center" : "items-center text-left",
        className,
      )}
    >
      <div
        className={cn(
          "shrink-0 rounded-2xl border border-[#0B1F46]/15 bg-white shadow-xs",
          compact ? "p-1" : "p-1.5",
        )}
      >
        <AppLogo variant={compact ? "mark" : "full"} size={compact ? "sm" : "lg"} />
      </div>
      <div className="min-w-0">
        <p className="font-display text-sm font-bold tracking-tight text-[#0B1F46]">{title}</p>
        {subtitle && <p className="text-xs font-medium text-[#E5AA24]">{subtitle}</p>}
      </div>
    </div>
  );
}
