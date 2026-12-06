"use client";
import { useState } from "react";
import { CarFront } from "lucide-react";
import { cn } from "@/lib/utils";

export function MediaFrame({
  src,
  alt,
  className,
  fallbackTitle,
}: {
  src: string;
  alt: string;
  className?: string;
  fallbackTitle?: string;
}) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={cn(
          "flex flex-col items-center justify-center bg-gradient-to-br from-slate-800 via-slate-900 to-emerald-950 p-6 text-center text-white",
          className,
        )}
        role="img"
        aria-label={alt}
      >
        <CarFront className="mb-2 size-8 text-emerald-400" />
        <p className="text-sm font-semibold">{fallbackTitle ?? alt}</p>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={cn("block w-full object-cover", className)}
    />
  );
}
