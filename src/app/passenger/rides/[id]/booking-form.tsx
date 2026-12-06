"use client";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";
import { errorMessage, pkr } from "@/lib/format";
import { evaluateDistanceLimit, PASSENGER_DISTANCE_LIMIT_ERROR } from "@/lib/maps/quetta";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Field, Select, Textarea } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/misc";
import type { NamedPlace } from "@/lib/types";

type Quote = { contribution: number; commission: number; commission_rate: number; provider_share: number; segment_km: number; segment_fraction: number; per_seat_contribution: number };

export function BookingForm({ ride, points, maxSeats, methods, verified, testMode }: {
  ride: { id: string; seats_available: number }; points: NamedPlace[]; maxSeats: number; methods: string[]; verified: boolean; testMode: boolean;
}) {
  const router = useRouter();
  const [seats, setSeats] = useState(1);
  const [from, setFrom] = useState(0);
  const [to, setTo] = useState(points.length - 1);
  const [method, setMethod] = useState(methods[0] ?? "cash");
  const [quote, setQuote] = useState<Quote | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const limit = Math.min(maxSeats, ride.seats_available);

  useEffect(() => {
    if (to <= from) return setQuote(null);
    supabaseBrowser().rpc("quote_booking", { p_ride_id: ride.id, p_seats: seats, p_pickup_lat: points[from].lat, p_pickup_lng: points[from].lng, p_dropoff_lat: points[to].lat, p_dropoff_lng: points[to].lng })
      .then(({ data, error }) => {
        if (error) {
          setQuote(null);
          setError(errorMessage(error));
          return;
        }
        const q = data as Quote;
        const limitCheck = evaluateDistanceLimit(q.segment_km, "passenger");
        if (!limitCheck.allowed) {
          setQuote(q);
          setError(limitCheck.message ?? PASSENGER_DISTANCE_LIMIT_ERROR);
        } else {
          setError(null);
          setQuote(q);
        }
      });
  }, [ride.id, seats, from, to, points]);

  if (!verified) return <Alert tone="warning" title="Verification required">Only verified students and staff can book rides. Complete identity verification to continue.</Alert>;

  const withinDistanceLimit = quote ? evaluateDistanceLimit(quote.segment_km, "passenger").allowed : false;

  return (
    <Card>
      <CardHeader className="flex-row flex-wrap items-start justify-between gap-2">
        <div>
          <CardTitle>Request a seat</CardTitle>
          <CardDescription>The rider confirms requests. You are not charged until the trip is completed.</CardDescription>
        </div>
        <span className="rounded-md bg-[#F5F7FB] px-2 py-0.5 text-xs font-semibold text-[#0B1F46]">
          Maximum ride distance: 30 KM
        </span>
      </CardHeader>
      <CardContent>
        <form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => {
          e.preventDefault();
          if (!quote || !withinDistanceLimit) return setError(PASSENGER_DISTANCE_LIMIT_ERROR);
          const msg = String(new FormData(e.currentTarget).get("message") ?? "");
          start(async () => {
            setError(null);
            const vRes = await fetch("/api/rides/validate", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({
                points: [points[from], points[to]].map(({ lat, lng }) => ({ lat, lng })),
                role: "passenger",
                actionType: "booking",
                claimedDistanceKm: quote.segment_km,
              }),
            });
            const vJson = (await vRes.json().catch(() => null)) as { allowed?: boolean; error?: string } | null;
            if (!vRes.ok || !vJson?.allowed) {
              return setError(vJson?.error ?? PASSENGER_DISTANCE_LIMIT_ERROR);
            }
            const { error } = await supabaseBrowser().rpc("request_booking", {
              p_ride_id: ride.id, p_seats: seats, p_pickup_name: points[from].name, p_dropoff_name: points[to].name,
              p_pickup_lat: points[from].lat, p_pickup_lng: points[from].lng, p_dropoff_lat: points[to].lat, p_dropoff_lng: points[to].lng,
              p_payment_method: method, p_message: msg || null,
            });
            if (error) return setError(errorMessage(error));
            router.refresh();
          });
        }}>
          <Field label="Get on at" htmlFor="from"><Select id="from" value={from} onChange={(e) => setFrom(Number(e.target.value))}>{points.slice(0, -1).map((p, i) => <option key={i} value={i}>{p.name}</option>)}</Select></Field>
          <Field label="Get off at" htmlFor="to"><Select id="to" value={to} onChange={(e) => setTo(Number(e.target.value))}>{points.map((p, i) => i > from && <option key={i} value={i}>{p.name}</option>)}</Select></Field>
          <Field label="Seats" htmlFor="seats"><Select id="seats" value={seats} onChange={(e) => setSeats(Number(e.target.value))}>{Array.from({ length: limit }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}</Select></Field>
          <Field label="Payment" htmlFor="method"><Select id="method" value={method} onChange={(e) => setMethod(e.target.value)}>
            {methods.includes("cash") && <option value="cash">Cash to the rider</option>}
            {methods.includes("digital") && <option value="digital">Online after the trip{testMode ? " (test mode)" : ""}</option>}
          </Select></Field>
          <Field label="Message to rider (optional)" htmlFor="message" className="sm:col-span-2"><Textarea id="message" name="message" rows={2} maxLength={300} /></Field>
          {quote && (
            <div className="rounded-xl bg-slate-50 p-3 text-sm sm:col-span-2">
              <div className="flex justify-between"><span>Your contribution ({seats} seat{seats > 1 ? "s" : ""}, {quote.segment_km} km)</span><b className="text-emerald-700">{pkr(quote.contribution, { decimals: true })}</b></div>
              <p className="mt-1 text-xs text-slate-500">Includes the {quote.commission_rate}% URS platform commission ({pkr(quote.commission, { decimals: true })}); the rider receives {pkr(quote.provider_share, { decimals: true })}.{quote.segment_fraction < 1 ? ` Partial route: ${Math.round(quote.segment_fraction * 100)}% of the full-route share.` : ""}</p>
            </div>
          )}
          {error && <p className="text-sm text-red-600 sm:col-span-2" role="alert">{error}</p>}
          <Button className="sm:col-span-2" size="lg" disabled={pending || !quote || !withinDistanceLimit}>Send booking request</Button>
        </form>
      </CardContent>
    </Card>
  );
}
