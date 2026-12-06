import Link from "next/link";
import { Building2, CalendarClock, ChevronRight, MapPin, Navigation, Repeat, Search, ShieldCheck, Star, Zap } from "lucide-react";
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
  const [presets, { data: bookings }, { data: suggestions }, { data: popular }] = await Promise.all([
    passengerPresets(s.userId),
    supabase.rpc("get_my_bookings"),
    supabase.rpc("commute_suggestions", { p_days_ahead: 3 }),
    supabase.rpc("popular_destinations", { p_campus_id: s.profile.campus_id, p_limit: 6 }),
  ]);
  const pop = (popular ?? []) as { destination_name: string; rides: number; avg_contribution: number }[];
  const all = (bookings ?? []) as Booking[];
  const active = all.find((b) => b.ride_status === "in_progress" && (b.trip_status === "confirmed" || b.trip_status === "picked_up"));
  const upcoming = all.filter((b) => b.ride_status === "scheduled" && ["pending", "accepted"].includes(b.request_status)).sort((a, b) => a.departure_at.localeCompare(b.departure_at)).slice(0, 4);
  const sugg = [...new Map(((suggestions ?? []) as Sugg[]).map((x) => [x.ride_id, x])).values()].slice(0, 4);
  const quick = presets.slice(0, 6);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <section>
        <p className="text-sm font-medium text-slate-500">{greeting()}, {s.profile.full_name.split(" ")[0]}</p>
        <h1 className="mt-0.5 text-3xl font-bold tracking-tight">Where are you going?</h1>
        <Link href="/passenger/request" className="mt-4 flex items-center gap-3 rounded-2xl bg-slate-100 px-4 py-4 transition-colors hover:bg-slate-200">
          <Search className="size-5 text-slate-900" />
          <span className="flex-1 text-lg font-semibold text-slate-500">Where to?</span>
          <span className="flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-sm font-semibold shadow-sm"><Zap className="size-4 text-emerald-600" />Now</span>
        </Link>
        {quick.length > 0 && (
          <div className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
            {quick.map((p, i) => {
              const saved = p.name.includes(":");
              const Icon = saved ? Star : /campus/i.test(p.name) ? Building2 : MapPin;
              return (
                <Link key={`${p.name}-${i}`} href={`/passenger/request?to=${encodeURIComponent(encodePlace(p))}`}
                  className="flex shrink-0 items-center gap-2 rounded-full border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium hover:border-slate-900">
                  <Icon className="size-4 text-slate-600" />{p.name.replace(/^[^:]+:\s*/, "").replace(/^BUITEMS\s+/, "")}
                </Link>
              );
            })}
          </div>
        )}
      </section>

      {active && (
        <Link href={`/passenger/rides/${active.ride_id}`} className="flex items-center gap-4 rounded-2xl bg-slate-900 p-4 text-white shadow-lg">
          <span className="relative grid size-12 shrink-0 place-items-center rounded-full bg-emerald-500">
            <span className="absolute inset-0 animate-ping-slow rounded-full bg-emerald-400" /><Navigation className="relative size-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-xs font-medium uppercase tracking-wide text-emerald-300">Trip in progress</span>
            <span className="block truncate font-semibold">{active.destination_name}</span>
            <span className="block truncate text-sm text-slate-300">with {active.provider_name} · live map & trip codes</span>
          </span>
          <ChevronRight className="size-5 text-slate-400" />
        </Link>
      )}

      <section aria-label="Services" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Service href="/passenger/request" icon={Zap} title="Ride now" text="Pickup in minutes" tone="bg-emerald-50 text-emerald-700" />
        <Service href="/passenger/find" icon={CalendarClock} title="Scheduled" text="Book a seat ahead" tone="bg-sky-50 text-sky-700" />
        <Service href="/passenger/commute" icon={Repeat} title="Commute" text="Daily campus trips" tone="bg-violet-50 text-violet-700" />
        <Service href="/passenger/locations" icon={Star} title="Saved places" text="Home, hostel…" tone="bg-amber-50 text-amber-700" />
      </section>

      <section>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-lg font-bold">Upcoming trips</h2>
          <Link href="/passenger/bookings" className="text-sm font-semibold text-slate-600 hover:text-slate-900">See all</Link>
        </div>
        {upcoming.length === 0 ? (
          <div className="flex items-center gap-4 rounded-2xl border border-dashed border-slate-300 p-4">
            <CalendarClock className="size-8 shrink-0 text-slate-400" />
            <div className="flex-1 text-sm"><p className="font-semibold">No trips booked</p><p className="text-slate-500">Book a seat on a ride that&apos;s already going your way.</p></div>
            <Link href="/passenger/find" className="rounded-full bg-slate-900 px-4 py-2 text-sm font-semibold text-white">Find</Link>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
            {upcoming.map((b) => (
              <li key={b.request_id}>
                <Link href={`/passenger/rides/${b.ride_id}`} className="flex items-center gap-3 p-4 hover:bg-slate-50">
                  <span className="grid size-10 shrink-0 place-items-center rounded-full bg-slate-100"><CalendarClock className="size-5 text-slate-700" /></span>
                  <span className="min-w-0 flex-1 text-sm">
                    <span className="block truncate font-semibold">{b.destination_name}</span>
                    <span className="block truncate text-slate-500">{dateTime(b.departure_at)} · {b.provider_name} · {pkr(b.quoted_contribution, { decimals: true })}</span>
                  </span>
                  <StatusBadge status={b.request_status} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {sugg.length > 0 && (
        <section>
          <h2 className="mb-2 text-lg font-bold">Going your way</h2>
          <div className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
            {sugg.map((x) => (
              <Link key={x.ride_id} href={`/passenger/rides/${x.ride_id}`} className="w-60 shrink-0 rounded-2xl border border-slate-200 bg-white p-4 hover:border-slate-900">
                <p className="truncate font-semibold">{x.destination_name}</p>
                <p className="mt-0.5 text-sm text-slate-500">{dateTime(x.departure_at)}</p>
                <p className="mt-3 flex items-center justify-between text-sm"><span className="text-slate-600">{x.seats_available} seat(s) · {x.provider_name.split(" ")[0]}</span><span className="font-bold">{pkr(x.per_seat_contribution, { decimals: true })}</span></p>
              </Link>
            ))}
          </div>
        </section>
      )}

      {pop.length > 0 && (
        <section>
          <h2 className="mb-2 text-lg font-bold">Popular destinations</h2>
          <ul className="grid gap-2 sm:grid-cols-2">
            {pop.map((p) => (
              <li key={p.destination_name}>
                <Link href="/passenger/find" className="flex items-center gap-3 rounded-2xl bg-white p-3 ring-1 ring-slate-200 hover:ring-slate-900">
                  <span className="grid size-9 shrink-0 place-items-center rounded-full bg-slate-100"><MapPin className="size-4 text-slate-700" /></span>
                  <span className="min-w-0 flex-1 text-sm"><span className="block truncate font-semibold">{p.destination_name}</span><span className="text-slate-500">{p.rides} rides in 90 days · avg {pkr(p.avg_contribution)}</span></span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Link href="/passenger/emergency-contacts" className="flex items-center gap-3 rounded-2xl bg-white p-4 ring-1 ring-slate-200 hover:ring-slate-900">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-red-50"><ShieldCheck className="size-5 text-red-600" /></span>
        <span className="flex-1 text-sm"><span className="block font-semibold">Ride safely</span><span className="text-slate-500">Verified riders only · trip codes · SOS and live location for your emergency contacts</span></span>
        <ChevronRight className="size-5 text-slate-400" />
      </Link>
    </div>
  );
}

function Service({ href, icon: Icon, title, text, tone }: { href: string; icon: typeof Zap; title: string; text: string; tone: string }) {
  return (
    <Link href={href} className="rounded-2xl bg-white p-4 ring-1 ring-slate-200 transition-shadow hover:shadow-md hover:ring-slate-300">
      <span className={`grid size-10 place-items-center rounded-xl ${tone}`}><Icon className="size-5" /></span>
      <span className="mt-3 block font-semibold">{title}</span>
      <span className="block text-xs text-slate-500">{text}</span>
    </Link>
  );
}
