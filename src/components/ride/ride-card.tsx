import Link from "next/link";
import { Bike, Car, Star, ShieldCheck, Users } from "lucide-react";
import { dateTime, humanize, pkr } from "@/lib/format";
import type { SearchRide } from "@/lib/types";

const MATCH: Record<string, string> = { exact: "On your route", intermediate: "Via a stop on your route", any: "" };

export function RideCard({ r, avatar }: { r: SearchRide; avatar?: string }) {
  const Icon = r.vehicle_category === "bike" ? Bike : Car;
  const extras = [
    MATCH[r.match_type],
    r.vehicle_category === "bike" && r.helmet_available ? "Helmet provided" : "",
  ].filter(Boolean);

  return (
    <Link
      href={`/passenger/rides/${r.ride_id}`}
      className="block rounded-2xl border border-slate-200/90 bg-white p-4 transition-colors duration-150 hover:border-slate-400"
    >
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="font-display text-base font-semibold tracking-tight text-slate-900">
            {r.origin_name} → {r.destination_name}
          </p>
          <p className="mt-0.5 text-sm text-slate-500">
            {dateTime(r.departure_at)} · Pickup at {r.pickup_point_name}
          </p>
          {r.stops?.length > 0 && (
            <p className="mt-0.5 text-xs text-slate-500">Via {r.stops.map((s) => s.name).join(" → ")}</p>
          )}
        </div>
        <div className="shrink-0 text-right">
          <p className="font-mono text-lg font-bold tabular-nums text-emerald-700">
            {pkr(r.per_seat_contribution, { decimals: true })}
          </p>
          <p className="text-xs text-slate-500">per seat</p>
        </div>
      </div>

      <div className="mt-3.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-slate-100 pt-3 text-xs text-slate-600">
        <span className="flex items-center gap-2 font-medium text-slate-800">
          {avatar ? (
            <img src={avatar} alt="" className="size-6 rounded-full object-cover" />
          ) : (
            <span className="size-6 rounded-full bg-slate-200" />
          )}
          <span>{r.provider_name}</span>
          {r.provider_verified && <ShieldCheck className="size-3.5 text-emerald-600" aria-label="Verified" />}
          <span className="font-normal text-slate-400">· {humanize(r.provider_category)}</span>
        </span>
        <span className="flex items-center gap-1 tabular-nums">
          <Star className="size-3.5 fill-amber-400 text-amber-400" />
          {Number(r.provider_rating).toFixed(1)} ({r.provider_rating_count})
        </span>
        <span className="flex items-center gap-1">
          <Icon className="size-3.5 text-slate-500" />
          {r.vehicle_make} {r.vehicle_model} · {r.vehicle_color}
        </span>
        <span className="flex items-center gap-1 tabular-nums">
          <Users className="size-3.5 text-slate-500" />
          {r.seats_available} seat{r.seats_available === 1 ? "" : "s"} left
        </span>
        {extras.length > 0 && (
          <span className="font-medium text-emerald-700">{extras.join(" · ")}</span>
        )}
      </div>
    </Link>
  );
}
