"use client";
import { useCallback, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Bike, Car, Clock, Loader2, Megaphone, RefreshCw, Star, Trash2 } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { errorMessage, pkr } from "@/lib/format";
import { DistanceRoutePicker, type RouteSummary } from "@/components/landing/distance-route-picker";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import type { NamedPlace } from "@/lib/types";

export interface AnnouncementRow {
  id: string;
  rider_id: string;
  rider_name: string;
  rider_rating: number;
  rider_rating_count: number;
  vehicle_category: string;
  vehicle_make: string;
  vehicle_model: string;
  vehicle_color: string;
  plate_masked: string;
  origin_name: string;
  origin_lat: number;
  origin_lng: number;
  destination_name: string;
  destination_lat: number;
  destination_lng: number;
  distance_km: number;
  seats_total: number;
  seats_available: number;
  per_seat_contribution: number;
  message: string;
  expires_at: string;
  renewed_count: number;
  created_at: string;
}

type ApprovedVehicle = {
  id: string;
  make: string;
  model: string;
  plate_number: string;
  category_code: string;
  passenger_capacity: number;
};

function countdownText(expiresAtIso: string, now: number): string {
  const sec = Math.max(0, Math.floor((new Date(expiresAtIso).getTime() - now) / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function PassengerAnnouncementsFeed({ currentUserId }: { currentUserId: string }) {
  const router = useRouter();
  const sb = supabaseBrowser();
  const [items, setItems] = useState<AnnouncementRow[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const load = useCallback(async () => {
    const { data } = await sb.rpc("get_active_ride_announcements");
    if (Array.isArray(data)) {
      setItems(data as AnnouncementRow[]);
    }
  }, [sb]);

  useEffect(() => {
    load();
    const tick = setInterval(() => setNow(Date.now()), 1000);
    const ch = sb
      .channel("ride-announcements-feed")
      .on("postgres_changes", { event: "*", schema: "public", table: "ride_announcements" }, load)
      .subscribe();
    return () => {
      clearInterval(tick);
      sb.removeChannel(ch);
    };
  }, [load, sb]);

  const activeItems = items.filter((a) => new Date(a.expires_at).getTime() > now);
  if (activeItems.length === 0 && !error) return null;

  return (
    <Card className="mb-4 border-[#E5AA24]/40 bg-amber-50/40">
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <Megaphone className="size-4 text-[#E5AA24]" />
            Live Rider Announcements (&ldquo;I am going&rdquo;)
          </CardTitle>
          <span className="rounded-md bg-[#0B1F46] px-2 py-0.5 text-[11px] font-semibold text-[#E5AA24]">
            Visible 1 hr · Auto-deletes
          </span>
        </div>
      </CardHeader>
      <CardContent className="space-y-2.5">
        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}
        {activeItems.map((a) => {
          const isMine = a.rider_id === currentUserId;
          const VIcon = a.vehicle_category === "car" ? Car : Bike;
          return (
            <div key={a.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 text-sm">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 font-semibold text-slate-900">
                    <VIcon className="size-4 text-[#0B1F46]" />
                    {a.rider_name}
                  </span>
                  <span className="inline-flex items-center gap-0.5 text-xs text-slate-500">
                    <Star className="size-3 fill-amber-400 text-amber-400" />
                    {Number(a.rider_rating).toFixed(1)}
                  </span>
                  <span className="text-xs text-slate-500">
                    {a.vehicle_make} {a.vehicle_model} ({a.plate_masked})
                  </span>
                </div>
                <p className="mt-1 font-medium text-[#0B1F46]">
                  {a.origin_name} → {a.destination_name} · {a.distance_km} km
                </p>
                <p className="mt-0.5 text-xs text-slate-700">&ldquo;{a.message}&rdquo;</p>
                <p className="mt-1 flex items-center gap-2 font-mono text-xs text-emerald-700">
                  <Clock className="size-3" />
                  Expires in {countdownText(a.expires_at, now)} · {a.seats_available}/{a.seats_total} seat(s) left
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-3">
                <div className="text-right">
                  <p className="font-mono text-base font-bold text-[#0B1F46]">{pkr(a.per_seat_contribution)}</p>
                  <p className="text-[11px] text-slate-500">per seat</p>
                </div>
                {!isMine && (
                  <Button
                    size="sm"
                    variant="brand"
                    disabled={pending || a.seats_available < 1}
                    onClick={() =>
                      start(async () => {
                        setError(null);
                        const { data: rideId, error: bookErr } = await sb.rpc("book_ride_announcement", {
                          p_announcement_id: a.id,
                          p_seats: 1,
                          p_payment_method: "cash",
                        });
                        if (bookErr) return setError(errorMessage(bookErr));
                        if (rideId) router.push(`/passenger/rides/${rideId}`);
                      })
                    }
                  >
                    {pending && <Loader2 className="size-3.5 animate-spin" />}
                    {a.seats_available < 1 ? "Full" : "Book (1 hr hold)"}
                  </Button>
                )}
              </div>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}

export function RiderAnnouncementsPanel({
  userId,
  vehicles,
}: {
  userId: string;
  vehicles: ApprovedVehicle[];
}) {
  const sb = supabaseBrowser();
  const [vehicleId, setVehicleId] = useState(vehicles[0]?.id ?? "");
  const [from, setFrom] = useState<NamedPlace | null>(null);
  const [to, setTo] = useState<NamedPlace | null>(null);
  const [route, setRoute] = useState<RouteSummary | null>(null);
  const [seats, setSeats] = useState(1);
  const [message, setMessage] = useState("");
  const [items, setItems] = useState<AnnouncementRow[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const load = useCallback(async () => {
    const { data } = await sb.rpc("get_active_ride_announcements");
    if (Array.isArray(data)) {
      setItems((data as AnnouncementRow[]).filter((x) => x.rider_id === userId));
    }
  }, [sb, userId]);

  useEffect(() => {
    load();
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tick);
  }, [load]);

  useEffect(() => {
    if (from && to && !message) {
      setMessage(`I am going from ${from.name} to ${to.name}. Any passenger available?`);
    }
  }, [from, to, message]);

  if (vehicles.length === 0) return null;

  const selectedVehicle = vehicles.find((v) => v.id === vehicleId) ?? vehicles[0];
  const myActive = items.filter((a) => new Date(a.expires_at).getTime() > now);

  return (
    <Card className="mt-4">
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <Megaphone className="size-4 text-[#E5AA24]" />
            Announce Ride (&ldquo;I am going&rdquo;)
          </CardTitle>
          <span className="rounded-md bg-[#0B1F46] px-2 py-0.5 text-[11px] font-semibold text-[#E5AA24]">
            1 hr visibility · Auto-deletes
          </span>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-xs text-slate-600">
          Announce your immediate route to all registered customers. Announcements automatically delete after 1 hour and can be renewed anytime.
        </p>

        <DistanceRoutePicker
          from={from}
          to={to}
          onFromChange={setFrom}
          onToChange={setTo}
          role="provider"
          onRouteChange={setRoute}
          compact
        />

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="ann-vehicle" className="mb-1 block text-xs font-medium text-slate-600">
              Vehicle
            </label>
            <Select id="ann-vehicle" value={selectedVehicle.id} onChange={(e) => setVehicleId(e.target.value)}>
              {vehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.make} {v.model} ({v.plate_number})
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label htmlFor="ann-seats" className="mb-1 block text-xs font-medium text-slate-600">
              Seats offered
            </label>
            <Input
              id="ann-seats"
              type="number"
              min={1}
              max={selectedVehicle.passenger_capacity}
              value={seats}
              onChange={(e) => setSeats(Math.max(1, Math.min(selectedVehicle.passenger_capacity, Number(e.target.value) || 1)))}
            />
          </div>
        </div>

        <div>
          <label htmlFor="ann-msg" className="mb-1 block text-xs font-medium text-slate-600">
            Message for registered customers
          </label>
          <Input
            id="ann-msg"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            maxLength={240}
            placeholder="I am going from ... to ..., if anyone is available"
          />
        </div>

        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}

        <Button
          type="button"
          variant="brand"
          disabled={pending || !from || !to || !route?.withinLimit}
          onClick={() =>
            start(async () => {
              if (!from || !to || !route?.withinLimit) return;
              setError(null);
              const { error: err } = await sb.rpc("announce_ride", {
                p_vehicle_id: selectedVehicle.id,
                p_origin_name: from.name,
                p_origin_lat: from.lat,
                p_origin_lng: from.lng,
                p_destination_name: to.name,
                p_destination_lat: to.lat,
                p_destination_lng: to.lng,
                p_seats: seats,
                p_distance_km: route.distanceKm,
                p_message: message.trim() || null,
              });
              if (err) return setError(errorMessage(err));
              await load();
            })
          }
        >
          {pending && <Loader2 className="size-4 animate-spin" />}
          <Megaphone className="size-4 text-[#E5AA24]" />
          Announce for 1 hour
        </Button>

        {myActive.length > 0 && (
          <div className="space-y-2 border-t border-slate-100 pt-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Your active announcements</p>
            {myActive.map((a) => (
              <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-slate-900">
                    {a.origin_name} → {a.destination_name} ({a.distance_km} km)
                  </p>
                  <p className="mt-0.5 text-slate-700">&ldquo;{a.message}&rdquo;</p>
                  <p className="mt-1 flex items-center gap-1 font-mono font-semibold text-emerald-800">
                    <Clock className="size-3" />
                    Deletes in {countdownText(a.expires_at, now)} · {a.seats_available}/{a.seats_total} seats open
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={pending}
                    onClick={() =>
                      start(async () => {
                        setError(null);
                        const { error: err } = await sb.rpc("renew_ride_announcement", { p_announcement_id: a.id });
                        if (err) setError(errorMessage(err));
                        await load();
                      })
                    }
                  >
                    <RefreshCw className="size-3" />
                    Renew (1 hr)
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={pending}
                    aria-label="Delete announcement"
                    onClick={() =>
                      start(async () => {
                        await sb.rpc("delete_ride_announcement", { p_announcement_id: a.id });
                        await load();
                      })
                    }
                  >
                    <Trash2 className="size-3.5 text-red-600" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
