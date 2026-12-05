"use client";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Bike, Car, Loader2, Users } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { errorMessage, pkr } from "@/lib/format";
import { LocationPicker } from "@/components/maps/location-picker";
import { MapView } from "@/components/maps";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Field, Select, Textarea } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/misc";
import type { NamedPlace } from "@/lib/types";

type Quote = { distance_km: number; contribution: number; commission: number; commission_rate: number; provider_share: number; total_fuel_cost: number; mileage_kmpl: number; petrol_price_pkr: number; drivers_nearby: number };
type Live = { id: string; status: string; pickup_name: string; dropoff_name: string; seats: number; quoted_contribution: number; expires_at: string; ride_id: string | null };

export function RideNow({ presets, initial, methods, testMode, timeoutMin }: { presets: NamedPlace[]; initial: Live | null; methods: string[]; testMode: boolean; timeoutMin: number }) {
  const router = useRouter();
  const [pickup, setPickup] = useState<NamedPlace | null>(null);
  const [dest, setDest] = useState<NamedPlace | null>(null);
  const [seats, setSeats] = useState(1);
  const [cat, setCat] = useState("");
  const [method, setMethod] = useState(methods[0] ?? "cash");
  const [route, setRoute] = useState<{ distanceKm: number | null; source: string } | null>(null);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [live, setLive] = useState<Live | null>(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const sb = supabaseBrowser();

  // Server quote (road distance via the authenticated proxy when available).
  useEffect(() => {
    if (!pickup || !dest) { setQuote(null); return; }
    let cancelled = false;
    (async () => {
      const res = await fetch("/api/route", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ points: [pickup, dest].map(({ lat, lng }) => ({ lat, lng })) }) });
      const r = res.ok ? ((await res.json()) as { distanceKm: number | null; source: string }) : { distanceKm: null, source: "estimated" };
      if (cancelled) return;
      setRoute(r);
      const { data, error } = await sb.rpc("quote_instant_ride", { p_seats: seats, p_category: cat || null, olat: pickup.lat, olng: pickup.lng, dlat: dest.lat, dlng: dest.lng, p_distance_km: r.distanceKm });
      if (cancelled) return;
      setError(error ? errorMessage(error) : null);
      setQuote(error ? null : (data as Quote));
    })();
    return () => { cancelled = true; };
  }, [pickup, dest, seats, cat, sb]);

  // Live status of a searching request: realtime + a fallback poll.
  useEffect(() => {
    if (!live) return;
    const check = async () => {
      const { data } = await sb.from("instant_requests").select("id, status, pickup_name, dropoff_name, seats, quoted_contribution, expires_at, ride_id").eq("id", live.id).maybeSingle();
      if (!data) return;
      if (data.status === "accepted" && data.ride_id) router.push(`/passenger/rides/${data.ride_id}`);
      else setLive(data as Live);
    };
    const ch = sb.channel(`instant-${live.id}`).on("postgres_changes", { event: "UPDATE", schema: "public", table: "instant_requests", filter: `id=eq.${live.id}` }, check).subscribe();
    const poll = setInterval(check, 8000);
    return () => { sb.removeChannel(ch); clearInterval(poll); };
  }, [live?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (live) return <Waiting live={live} onCancel={() => start(async () => {
    const { error } = await sb.rpc("cancel_instant_request", { p_request_id: live.id });
    if (error) setError(errorMessage(error)); else setLive(null);
  })} onRetry={() => setLive(null)} pending={pending} error={error} />;

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
      <Card>
        <CardContent className="space-y-4 pt-5">
          <LocationPicker label="Pickup (or use your current location)" value={pickup} onChange={setPickup} presets={presets} />
          <LocationPicker label="Where to?" value={dest} onChange={setDest} presets={presets} color="#dc2626" />
          {pickup && dest && <MapView height={220} markers={[{ ...pickup, label: pickup.name, color: "#059669" }, { ...dest, label: dest.name, color: "#dc2626" }]} />}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Field label="Vehicle" htmlFor="cat"><Select id="cat" value={cat} onChange={(e) => setCat(e.target.value)}><option value="">Any</option><option value="bike">Motorcycle</option><option value="car">Car</option></Select></Field>
            <Field label="Seats" htmlFor="seats"><Select id="seats" value={seats} onChange={(e) => setSeats(Number(e.target.value))}>{[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n}</option>)}</Select></Field>
            <Field label="Payment" htmlFor="method"><Select id="method" value={method} onChange={(e) => setMethod(e.target.value)}>
              {methods.includes("cash") && <option value="cash">Cash</option>}
              {methods.includes("digital") && <option value="digital">Online{testMode ? " (test)" : ""}</option>}
            </Select></Field>
          </div>
          <Field label="Note for the rider (optional)" htmlFor="note"><Textarea id="note" rows={2} maxLength={300} placeholder="e.g. Standing at the main gate, blue jacket" /></Field>
        </CardContent>
      </Card>
      <div className="space-y-3">
        <Card className="lg:sticky lg:top-4">
          <CardHeader><CardTitle>Your petrol share</CardTitle><CardDescription>Calculated by the server. You never pay more than this.</CardDescription></CardHeader>
          <CardContent className="space-y-2 text-sm">
            {!quote ? <p className="text-slate-500">Choose pickup and destination.</p> : (
              <>
                <p className="text-3xl font-bold text-emerald-700">{pkr(quote.contribution, { decimals: true })}</p>
                <p className="text-slate-600">{quote.distance_km} km {route?.source === "mapbox" ? "road route" : "(estimated)"} · {quote.mileage_kmpl} km/L · {pkr(quote.petrol_price_pkr)}/L</p>
                <p className="text-xs text-slate-500">Petrol {pkr(quote.total_fuel_cost, { decimals: true })} shared by the rider and {seats} passenger seat(s). Includes {quote.commission_rate}% URS commission ({pkr(quote.commission, { decimals: true })}).</p>
                <p className={`flex items-center gap-2 font-medium ${quote.drivers_nearby ? "text-emerald-700" : "text-amber-700"}`}>
                  {cat === "car" ? <Car className="size-4" /> : <Bike className="size-4" />}{quote.drivers_nearby ? `${quote.drivers_nearby} rider(s) online nearby` : "No riders online nearby right now"}
                </p>
              </>
            )}
          </CardContent>
        </Card>
        {error && <Alert tone="error">{error}</Alert>}
        <Button size="lg" className="w-full" disabled={pending || !quote || !pickup || !dest} onClick={() => start(async () => {
          const note = (document.getElementById("note") as HTMLTextAreaElement | null)?.value ?? "";
          const { data, error } = await sb.rpc("request_instant_ride", {
            p_pickup_name: pickup!.name, p_pickup_lat: pickup!.lat, p_pickup_lng: pickup!.lng,
            p_dropoff_name: dest!.name, p_dropoff_lat: dest!.lat, p_dropoff_lng: dest!.lng,
            p_seats: seats, p_category: cat || null, p_payment_method: method, p_distance_km: route?.distanceKm ?? null,
            p_distance_source: route?.source === "mapbox" ? "mapbox" : "estimated", p_note: note || null,
          });
          if (error) return setError(errorMessage(error));
          setLive({ id: data as string, status: "searching", pickup_name: pickup!.name, dropoff_name: dest!.name, seats, quoted_contribution: quote!.contribution, expires_at: new Date(Date.now() + timeoutMin * 60_000).toISOString(), ride_id: null });
        })}>{pending && <Loader2 className="animate-spin" />}Request ride</Button>
      </div>
    </div>
  );
}

function Waiting({ live, onCancel, onRetry, pending, error }: { live: Live; onCancel: () => void; onRetry: () => void; pending: boolean; error: string | null }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const left = Math.max(0, Math.round((new Date(live.expires_at).getTime() - now) / 1000));
  const over = live.status !== "searching" || left === 0;
  return (
    <Card className="mx-auto max-w-lg text-center">
      <CardContent className="space-y-4 py-10">
        {!over ? <div className="mx-auto flex size-20 items-center justify-center rounded-full bg-emerald-50"><Loader2 className="size-10 animate-spin text-emerald-600" /></div> : <Users className="mx-auto size-12 text-slate-400" />}
        <div>
          <p className="text-lg font-semibold">{over ? (live.status === "cancelled" ? "Request cancelled" : "No rider accepted in time") : "Finding a rider nearby…"}</p>
          <p className="text-sm text-slate-500">{live.pickup_name} → {live.dropoff_name} · {live.seats} seat(s) · {pkr(live.quoted_contribution, { decimals: true })}</p>
          {!over && <p className="mt-1 font-mono text-sm">{Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}</p>}
        </div>
        {error && <Alert tone="error">{error}</Alert>}
        {over ? <Button onClick={onRetry}>Try again</Button> : <Button variant="outline" disabled={pending} onClick={onCancel}>Cancel request</Button>}
        <p className="text-xs text-slate-500">Nothing is charged until your trip is completed.</p>
      </CardContent>
    </Card>
  );
}
