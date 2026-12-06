import Link from "next/link";
import { Bike, Building2, CalendarClock, ChevronRight, MapPin, Navigation, Repeat, Search, ShieldCheck, Star, Zap } from "lucide-react";
import { requireSession } from "@/lib/auth/session";
import { supabaseServer } from "@/lib/supabase/server";
import { passengerPresets } from "@/lib/data/passenger";
import { encodePlace } from "@/lib/place-codec";
import { dateTime, pkr } from "@/lib/format";
import { StatusBadge } from "@/components/ui/badge";

export const metadata = { title: "Passenger" };

type Booking = { request_id: string; request_status: string; ride_id: string; ride_status: string; departure_at: string; origin_name: string; destination_name: string; provider_name: string; quoted_contribution: number; trip_status: string | null };
type Sugg = { ride_id: string; departure_at: string; destination_name: string; provider_name: string; per_seat_contribution: number; seats_available: number };

function greeting() {
  const h = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: "Asia/Karachi" }).format(new Date()));
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

export default async function PassengerHome() {
  const s = await requireSession();
  const supabase = await supabaseServer();
  const [presets, { data: bookings }, { data: suggestions }] = await Promise.all([
    passengerPresets(s.userId),
    supabase.rpc("get_my_bookings"),
    supabase.rpc("commute_suggestions", { p_days_ahead: 3 }),
  ]);
  const all = (bookings ?? []) as Booking[];
  const active = all.find((b) => b.ride_status === "in_progress" && (b.trip_status === "confirmed" || b.trip_status === "picked_up"));
  const upcoming = all.filter((b) => b.ride_status === "scheduled" && ["pending", "accepted"].includes(b.request_status)).sort((a, b) => a.departure_at.localeCompare(b.departure_at)).slice(0, 3);
  const sugg = [...new Map(((suggestions ?? []) as Sugg[]).map((x) => [x.ride_id, x])).values()].slice(0, 2);
  const quick = presets.slice(0, 4);

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <section className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5">
        <p className="text-xs font-medium text-slate-500">{greeting()}, {s.profile.full_name.split(" ")[0]}</p>
        <h1 className="mt-0.5 font-display text-2xl font-bold tracking-tight text-slate-900">Where are you heading?</h1>
        <Link
          href="/passenger/request"
          className="mt-3 flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 transition-colors duration-150 hover:border-slate-400 hover:bg-white"
        >
          <Search className="size-4 shrink-0 text-slate-500" />
          <span className="flex-1 truncate text-sm font-medium text-slate-500">Enter pickup or campus destination…</span>
          <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white">
            <Zap className="size-3.5" />Ride now
          </span>
        </Link>
        {quick.length > 0 && (
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            {quick.map((p, i) => {
              const saved = p.name.includes(":");
              const Icon = saved ? Star : /campus/i.test(p.name) ? Building2 : MapPin;
              return (
                <Link
                  key={`${p.name}-${i}`}
                  href={`/passenger/request?to=${encodeURIComponent(encodePlace(p))}`}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:border-slate-400 hover:text-slate-900"
                >
                  <Icon className="size-3 text-slate-400" />
                  {p.name.replace(/^[^:]+:\s*/, "").replace(/^BUITEMS\s+/, "")}
                </Link>
              );
            })}
          </div>
        )}
      </section>

      {active && (
        <Link href={`/passenger/rides/${active.ride_id}`} className="flex items-center gap-3 rounded-2xl bg-slate-900 p-4 text-white transition-colors hover:bg-slate-800">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-emerald-600">
            <Navigation className="size-4" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-xs font-semibold text-emerald-300">Trip in progress</span>
            <span className="block truncate font-display text-sm font-bold">{active.destination_name} · with {active.provider_name}</span>
          </span>
          <ChevronRight className="size-4 shrink-0 text-slate-400" />
        </Link>
      )}

      <section aria-label="Services" className="grid grid-cols-4 gap-2 sm:gap-3">
        <Service href="/passenger/request" icon={Zap} title="Ride now" tone="bg-emerald-50 text-emerald-700" />
        <Service href="/passenger/find" icon={CalendarClock} title="Scheduled" tone="bg-sky-50 text-sky-700" />
        <Service href="/passenger/commute" icon={Repeat} title="Commute" tone="bg-violet-50 text-violet-700" />
        <Service href="/passenger/locations" icon={Star} title="Places" tone="bg-amber-50 text-amber-700" />
      </section>

      <section>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="font-display text-base font-bold tracking-tight text-slate-900">Upcoming trips</h2>
          <Link href="/passenger/bookings" className="text-xs font-semibold text-emerald-700 hover:underline underline-offset-4">See all</Link>
        </div>
        {upcoming.length === 0 ? (
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-dashed border-slate-300 bg-white p-4">
            <div className="text-sm">
              <p className="font-semibold text-slate-900">No upcoming trips</p>
              <p className="text-xs text-slate-500">Book a seat on a ride going your way.</p>
            </div>
            <Link href="/passenger/find" className="whitespace-nowrap rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white">
              Find a ride
            </Link>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200/90 bg-white">
            {upcoming.map((b) => (
              <li key={b.request_id}>
                <Link href={`/passenger/rides/${b.ride_id}`} className="flex items-center justify-between gap-3 p-3.5 transition-colors hover:bg-slate-50">
                  <div className="min-w-0 flex-1 text-sm">
                    <p className="truncate font-semibold text-slate-900">{b.destination_name}</p>
                    <p className="truncate tabular-nums text-xs text-slate-500">
                      {dateTime(b.departure_at)} · {b.provider_name} · {pkr(b.quoted_contribution, { decimals: true })}
                    </p>
                  </div>
                  <StatusBadge status={b.request_status} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {sugg.length > 0 && (
        <section>
          <h2 className="mb-2 font-display text-base font-bold tracking-tight text-slate-900">Going your way</h2>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {sugg.map((x) => (
              <Link
                key={x.ride_id}
                href={`/passenger/rides/${x.ride_id}`}
                className="flex items-center justify-between rounded-2xl border border-slate-200/90 bg-white p-3.5 transition-colors hover:border-slate-400"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-900">{x.destination_name}</p>
                  <p className="truncate text-xs text-slate-500">{dateTime(x.departure_at)} · {x.seats_available} seat(s)</p>
                </div>
                <span className="shrink-0 font-mono text-sm font-bold tabular-nums text-emerald-700">{pkr(x.per_seat_contribution, { decimals: true })}</span>
              </Link>
            ))}
          </div>
        </section>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <Link href="/passenger/emergency-contacts" className="flex items-center gap-3 rounded-2xl border border-slate-200/90 bg-white p-3.5 transition-colors hover:border-slate-400">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-red-50">
            <ShieldCheck className="size-4 text-red-600" />
          </span>
          <span className="min-w-0 flex-1 text-xs">
            <span className="block font-semibold text-slate-900">Safety &amp; emergency contacts</span>
            <span className="block truncate text-slate-500">Verified riders · 4-digit trip codes · SOS support</span>
          </span>
          <ChevronRight className="size-4 shrink-0 text-slate-400" />
        </Link>
        <Link href="/rider" className="flex items-center gap-3 rounded-2xl border border-slate-200/90 bg-white p-3.5 transition-colors hover:border-slate-400">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-emerald-50">
            <Bike className="size-4 text-emerald-700" />
          </span>
          <span className="min-w-0 flex-1 text-xs">
            <span className="block font-semibold text-slate-900">Got a bike or car? Switch to Rider</span>
            <span className="block truncate text-slate-500">Register your vehicle under this account &amp; switch anytime</span>
          </span>
          <ChevronRight className="size-4 shrink-0 text-slate-400" />
        </Link>
      </div>
    </div>
  );
}

function Service({ href, icon: Icon, title, tone }: { href: string; icon: typeof Zap; title: string; tone: string }) {
  return (
    <Link href={href} className="flex flex-col items-center justify-center rounded-2xl border border-slate-200/90 bg-white p-3 text-center transition-colors duration-150 hover:border-slate-400">
      <span className={`grid size-9 place-items-center rounded-xl ${tone}`}><Icon className="size-4" /></span>
      <span className="mt-2 block whitespace-nowrap font-display text-xs font-semibold text-slate-900">{title}</span>
    </Link>
  );
}
