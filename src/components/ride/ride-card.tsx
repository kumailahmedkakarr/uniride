import Link from "next/link";
import { Bike, Car, Star, ShieldCheck, Users } from "lucide-react";
import { dateTime, humanize, pkr } from "@/lib/format";
import type { SearchRide } from "@/lib/types";

const MATCH: Record<string, string> = { exact: "On your route", intermediate: "Via a stop on your route", any: "" };

export function RideCard({ r, avatar }: { r: SearchRide; avatar?: string }) {
  const Icon = r.vehicle_category === "bike" ? Bike : Car;
  return (
    <Link href={`/passenger/rides/${r.ride_id}`} className="block rounded-2xl bg-white p-4 ring-1 ring-slate-200 transition-shadow hover:shadow-md">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold">{r.origin_name} → {r.destination_name}</p>
          <p className="text-sm text-slate-500">{dateTime(r.departure_at)} · pickup {r.pickup_point_name}</p>
          {r.stops?.length > 0 && <p className="text-xs text-slate-500">Via {r.stops.map((s) => s.name).join(", ")}</p>}
        </div>
        <div className="text-right">
          <p className="text-lg font-bold text-emerald-700">{pkr(r.per_seat_contribution, { decimals: true })}</p>
          <p className="text-xs text-slate-500">petrol share / seat</p>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
        <span className="flex items-center gap-2">
          {avatar ? <img src={avatar} alt="" className="size-7 rounded-full object-cover" /> : <span className="size-7 rounded-full bg-slate-200" />}
          {r.provider_name}{r.provider_verified && <ShieldCheck className="size-4 text-emerald-600" aria-label="Verified" />}
          <span className="text-xs text-slate-500">{humanize(r.provider_category)}</span>
        </span>
        <span className="flex items-center gap-1 text-slate-600"><Star className="size-4 fill-amber-400 text-amber-400" />{Number(r.provider_rating).toFixed(1)} ({r.provider_rating_count})</span>
        <span className="flex items-center gap-1 text-slate-600"><Icon className="size-4" />{r.vehicle_make} {r.vehicle_model} · {r.vehicle_color}</span>
        <span className="flex items-center gap-1 text-slate-600"><Users className="size-4" />{r.seats_available} seat(s) left</span>
        {MATCH[r.match_type] && <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-800">{MATCH[r.match_type]}</span>}
        {r.vehicle_category === "bike" && r.helmet_available && <span className="rounded-full bg-sky-50 px-2 py-0.5 text-xs text-sky-800">Helmet provided</span>}
      </div>
    </Link>
  );
}
