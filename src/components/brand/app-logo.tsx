import { cn } from "@/lib/utils";

const FULL_LOGO = "/assets/aistudio/University_Ride_Sharing_Logo_ef5c5f14.png";
const COMPACT_MARK = "/icons/icon-192.png";

export type AppLogoProps = {
  /** "full" renders the complete official crest with title & tagline; "mark" renders the emblem-only mark for compact headers & small loaders. */
  variant?: "full" | "mark";
  size?: "xs" | "sm" | "md" | "lg" | "xl";
  className?: string;
  alt?: string;
};

const SIZE_CLASSES: Record<NonNullable<AppLogoProps["size"]>, string> = {
  xs: "size-7",
  sm: "size-9",
  md: "size-11",
  lg: "size-20",
  xl: "size-40 sm:size-48",
};

export function AppLogo({
  variant = "full",
  size = "md",
  className,
  alt = "University Ride Sharing official logo",
}: AppLogoProps) {
  const src = variant === "mark" ? COMPACT_MARK : FULL_LOGO;
  return (
    <img
      src={src}
      alt={alt}
      className={cn(
        "shrink-0 select-none object-contain aspect-square",
        SIZE_CLASSES[size],
        variant === "mark" ? "rounded-lg" : "rounded-2xl",
        className,
      )}
    />
  );
}
