import { requireSession } from "@/lib/auth/session";
import { supabaseServer } from "@/lib/supabase/server";
import { signAsUser } from "@/lib/storage-user";
import { passengerPresets } from "@/lib/data/passenger";
import { validateRouteServerSide } from "@/lib/maps/distance-guard";
import { PASSENGER_DISTANCE_LIMIT_ERROR } from "@/lib/maps/quetta";
import { PageHeader, EmptyState, Alert } from "@/components/ui/misc";
import { Card, CardContent } from "@/components/ui/card";
import { RideCard } from "@/components/ride/ride-card";
import { SearchForm } from "../search-form";
import { decodePlace } from "@/lib/place-codec";
import type { SearchRide } from "@/lib/types";

export const metadata = { title: "Find a ride" };

type SP = { pickup?: string; dest?: string; date?: string; from?: string; to?: string; cat?: string; seats?: string; max?: string };

export default async function FindRide({ searchParams }: { searchParams: Promise<SP> }) {
  const s = await requireSession();
  const sp = await searchParams;
  const pickup = decodePlace(sp.pickup);
  const dest = decodePlace(sp.dest);
  const searched = Boolean(pickup || dest || sp.date);
  const presets = await passengerPresets(s.userId);
  let rides: SearchRide[] = [];
  let error: string | null = null;
  let avatars: Record<string, string> = {};

  if (searched) {
    if (pickup && dest) {
      const check = await validateRouteServerSide({
        points: [pickup, dest],
        role: "passenger",
        actionType: "search",
        userId: s.userId,
        logAttempt: true,
      });
      if (!check.withinLimit) {
        error = check.limitMessage ?? PASSENGER_DISTANCE_LIMIT_ERROR;
      }
    }

    if (!error) {
      const supabase = await supabaseServer();
      const time = (v?: string) => (v && /^\d{2}:\d{2}$/.test(v) ? v : null);
      const { data, error: e } = await supabase.rpc("search_rides", {
        p_pickup_lat: pickup?.lat ?? null,
        p_pickup_lng: pickup?.lng ?? null,
        p_dest_lat: dest?.lat ?? null,
        p_dest_lng: dest?.lng ?? null,
        p_date: sp.date && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) ? sp.date : null,
        p_time_from: time(sp.from),
        p_time_to: time(sp.to),
        p_category: sp.cat === "bike" || sp.cat === "car" ? sp.cat : null,
        p_min_seats: Math.max(1, Number(sp.seats) || 1),
        p_max_contribution: sp.max ? Number(sp.max) || null : null,
      });
      if (e) error = e.message;
      rides = (data ?? []) as SearchRide[];
      avatars = await signAsUser(supabase, "profile-photos", rides.map((r) => r.provider_avatar_path).filter(Boolean) as string[]);
    }
  }

  return (
    <>
      <PageHeader
        title="Find a Ride"
        description="Rides within Quetta (maximum ride distance: 30 KM). Matches include verified riders passing within ~3 km of your pickup and destination."
      />
      <Card className="mb-6">
        <CardContent className="pt-5">
          <SearchForm presets={presets} initial={{ pickup, dest, date: sp.date, from: sp.from, to: sp.to, cat: sp.cat, seats: sp.seats, max: sp.max }} />
        </CardContent>
      </Card>
      {error && <Alert tone="error">{error}</Alert>}
      {searched && !error && (
        rides.length === 0 ? (
          <EmptyState
            title="No matching rides"
            description="Try a wider time range, another date, or save this as a recurring commute to be notified of matching rides."
          />
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-slate-500">{rides.length} ride(s) found within 30 KM</p>
            {rides.map((r) => (
              <RideCard key={r.ride_id} r={r} avatar={avatars[r.provider_avatar_path ?? ""]} />
            ))}
          </div>
        )
      )}
    </>
  );
}
