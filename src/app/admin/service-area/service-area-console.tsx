"use client";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle2, MapPin, Navigation, Plus, Radio, RefreshCw, Route, ShieldCheck } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { dateTime, errorMessage, humanize } from "@/lib/format";
import { QUETTA_CENTER, estimateLiveArrival } from "@/lib/maps/quetta";
import { MapView, type MapMarker, type MapRouteLine } from "@/components/maps";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/misc";
import type { ServiceArea } from "@/lib/types";

export interface AdminActiveRide {
  id: string;
  status: string;
  is_instant: boolean;
  origin_name: string;
  origin_lat: number;
  origin_lng: number;
  pickup_point_name: string;
  pickup_lat: number;
  pickup_lng: number;
  destination_name: string;
  destination_lat: number;
  destination_lng: number;
  distance_km: number;
  distance_source: string;
  estimated_duration_minutes?: number | null;
  route_geometry?: [number, number][] | null;
  departure_at: string;
  provider_name: string;
  provider_phone?: string | null;
  vehicle_category: string;
  vehicle_label: string;
  latest_location?: {
    lat: number;
    lng: number;
    recorded_at: string;
    heading?: number | null;
    speed_mps?: number | null;
  } | null;
}

export interface AdminOnlineDriver {
  provider_id: string;
  provider_name: string;
  vehicle_category: string;
  vehicle_label: string;
  lat: number;
  lng: number;
  updated_at: string;
}

export interface RejectionLog {
  id: string;
  action_type: string;
  distance_km: number;
  max_allowed_km: number;
  reason?: string | null;
  created_at: string;
}

export interface LiveLocationOverview {
  configured_max_distance_km: number;
  service_areas: ServiceArea[];
  active_rides: AdminActiveRide[];
  online_drivers: AdminOnlineDriver[];
  stats: {
    rides_within_limit_total: number;
    rides_within_limit_30d: number;
    rejected_over_limit_total: number;
    rejected_over_limit_30d: number;
    active_in_progress: number;
    avg_distance_km: number;
    max_recorded_km: number;
    total_distance_km: number;
  };
  recent_rejections: RejectionLog[];
}

export function ServiceAreaConsole({
  initial,
  isSuperAdmin,
}: {
  initial: LiveLocationOverview;
  isSuperAdmin: boolean;
}) {
  const router = useRouter();
  const [data, setData] = useState<LiveLocationOverview>(initial);
  const [selectedAreaId, setSelectedAreaId] = useState<string>(initial.service_areas[0]?.id ?? "");
  const [maxInput, setMaxInput] = useState<string>(String(initial.service_areas[0]?.maximum_ride_distance_km ?? initial.configured_max_distance_km ?? 30));
  const [showAddArea, setShowAddArea] = useState(false);
  const [cityName, setCityName] = useState("");
  const [province, setProvince] = useState("Balochistan");
  const [centerLat, setCenterLat] = useState(String(QUETTA_CENTER.lat));
  const [centerLng, setCenterLng] = useState(String(QUETTA_CENTER.lng));
  const [radiusKm, setRadiusKm] = useState("30");
  const [areaMaxKm, setAreaMaxKm] = useState("30");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  const reload = () =>
    start(async () => {
      const sb = supabaseBrowser();
      const { data: fresh, error } = await sb.rpc("admin_live_location_overview");
      if (error) {
        setMsg({ ok: false, text: errorMessage(error) });
        return;
      }
      if (fresh) {
        const parsed = fresh as LiveLocationOverview;
        setData(parsed);
        const sel = parsed.service_areas.find((a) => a.id === selectedAreaId) ?? parsed.service_areas[0];
        if (sel) {
          setSelectedAreaId(sel.id);
          setMaxInput(String(sel.maximum_ride_distance_km));
        }
      }
    });

  // Live Realtime updates whenever active rides or provider GPS pings change
  useEffect(() => {
    const sb = supabaseBrowser();
    const ch = sb
      .channel("admin-live-location")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "ride_locations" }, () => reload())
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "rides" }, () => reload())
      .subscribe();
    const poll = setInterval(() => reload(), 25_000);
    return () => {
      sb.removeChannel(ch);
      clearInterval(poll);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const primaryArea =
    data.service_areas.find((a) => a.id === selectedAreaId) ??
    data.service_areas[0] ?? {
      id: "quetta-default",
      city_name: "Quetta",
      province: "Balochistan",
      country: "Pakistan",
      center_latitude: QUETTA_CENTER.lat,
      center_longitude: QUETTA_CENTER.lng,
      radius_km: 30,
      maximum_ride_distance_km: 30,
      allowed_vehicle_categories: ["bike", "car"],
      is_active: true,
    };

  const markers: MapMarker[] = [];
  const extraPaths: MapRouteLine[] = [];

  for (const ride of data.active_rides) {
    markers.push({
      lat: ride.pickup_lat,
      lng: ride.pickup_lng,
      label: `Pickup (${ride.provider_name}): ${ride.pickup_point_name}`,
      kind: "pickup",
    });
    markers.push({
      lat: ride.destination_lat,
      lng: ride.destination_lng,
      label: `Destination: ${ride.destination_name} (${ride.distance_km} km)`,
      kind: "dropoff",
    });
    if (ride.latest_location) {
      markers.push({
        lat: ride.latest_location.lat,
        lng: ride.latest_location.lng,
        label: `${ride.provider_name} · ${ride.vehicle_label} (Live GPS)`,
        kind: "vehicle",
      });
    }
    if (ride.route_geometry && ride.route_geometry.length > 1) {
      extraPaths.push({
        positions: ride.route_geometry,
        color: ride.status === "in_progress" ? "#059669" : "#0B1F46",
        weight: ride.status === "in_progress" ? 4 : 2.5,
      });
    } else {
      extraPaths.push({
        positions: [
          [ride.pickup_lat, ride.pickup_lng],
          [ride.destination_lat, ride.destination_lng],
        ],
        color: ride.status === "in_progress" ? "#059669" : "#64748b",
        dashed: true,
        weight: 2.5,
      });
    }
  }

  for (const driver of data.online_drivers) {
    markers.push({
      lat: driver.lat,
      lng: driver.lng,
      label: `Online: ${driver.provider_name} (${driver.vehicle_label})`,
      kind: "vehicle",
    });
  }

  const updateMaxDistance = (e: React.FormEvent) => {
    e.preventDefault();
    const numeric = Number(maxInput);
    if (!Number.isFinite(numeric) || numeric < 1 || numeric > 150) {
      setMsg({ ok: false, text: "Enter a valid maximum ride distance between 1 and 150 KM." });
      return;
    }
    start(async () => {
      setMsg(null);
      const { error } = await supabaseBrowser().rpc("admin_update_max_ride_distance", {
        p_area_id: primaryArea.id,
        p_max_km: numeric,
      });
      if (error) {
        setMsg({ ok: false, text: errorMessage(error) });
        return;
      }
      setMsg({ ok: true, text: `Updated ${primaryArea.city_name} maximum ride distance to ${numeric} KM.` });
      router.refresh();
      reload();
    });
  };

  const toggleAreaActive = (area: ServiceArea) => {
    start(async () => {
      setMsg(null);
      const { error } = await supabaseBrowser().rpc("admin_upsert_service_area", {
        p_id: area.id,
        p_city_name: area.city_name,
        p_province: area.province,
        p_country: area.country,
        p_center_latitude: area.center_latitude,
        p_center_longitude: area.center_longitude,
        p_radius_km: area.radius_km,
        p_maximum_ride_distance_km: area.maximum_ride_distance_km,
        p_allowed_vehicle_categories: area.allowed_vehicle_categories,
        p_is_active: !area.is_active,
      });
      if (error) {
        setMsg({ ok: false, text: errorMessage(error) });
        return;
      }
      setMsg({ ok: true, text: `${area.city_name} service area ${!area.is_active ? "enabled" : "paused"}.` });
      reload();
    });
  };

  const createArea = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      setMsg(null);
      const { error } = await supabaseBrowser().rpc("admin_upsert_service_area", {
        p_id: null,
        p_city_name: cityName,
        p_province: province,
        p_country: "Pakistan",
        p_center_latitude: Number(centerLat),
        p_center_longitude: Number(centerLng),
        p_radius_km: Number(radiusKm),
        p_maximum_ride_distance_km: Number(areaMaxKm),
        p_allowed_vehicle_categories: ["bike", "car"],
        p_is_active: true,
      });
      if (error) {
        setMsg({ ok: false, text: errorMessage(error) });
        return;
      }
      setCityName("");
      setShowAddArea(false);
      setMsg({ ok: true, text: "New service area added." });
      reload();
    });
  };

  return (
    <div className="space-y-4">
      {!isSuperAdmin && (
        <Alert tone="info">
          Read-only service area configuration: only super admins can modify city boundaries or maximum ride distance limits.
        </Alert>
      )}
      {msg && (
        <Alert tone={msg.ok ? "success" : "error"}>
          {msg.text}
        </Alert>
      )}

      {/* Summary Analytics Cards */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="pt-5">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Rides Within {data.configured_max_distance_km} KM</span>
              <CheckCircle2 className="size-4 text-emerald-600" />
            </div>
            <p className="mt-2 font-display text-2xl font-bold text-[#0B1F46]">{data.stats.rides_within_limit_total}</p>
            <p className="mt-0.5 text-xs text-slate-500">{data.stats.rides_within_limit_30d} in the last 30 days</p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="pt-5">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Rejected Over {data.configured_max_distance_km} KM</span>
              <AlertTriangle className="size-4 text-amber-600" />
            </div>
            <p className="mt-2 font-display text-2xl font-bold text-[#0B1F46]">{data.stats.rejected_over_limit_total}</p>
            <p className="mt-0.5 text-xs text-slate-500">{data.stats.rejected_over_limit_30d} blocked in last 30 days</p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="pt-5">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Live GPS Trips Active</span>
              <Radio className="size-4 text-emerald-600" />
            </div>
            <p className="mt-2 font-display text-2xl font-bold text-[#0B1F46]">{data.stats.active_in_progress}</p>
            <p className="mt-0.5 text-xs text-slate-500">{data.online_drivers.length} driver(s) online right now</p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="pt-5">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Distance Analytics (30d)</span>
              <Route className="size-4 text-[#0B1F46]" />
            </div>
            <p className="mt-2 font-display text-2xl font-bold text-[#0B1F46]">{data.stats.avg_distance_km} km avg</p>
            <p className="mt-0.5 text-xs text-slate-500">
              Max {data.stats.max_recorded_km} km · Total {data.stats.total_distance_km} km
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Live Quetta Map & Service Radius */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="flex-row flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2">
                <MapPin className="size-4 text-[#E5AA24]" />
                {primaryArea.city_name} Live Location &amp; {primaryArea.maximum_ride_distance_km} KM Boundary
              </CardTitle>
              <CardDescription>
                Shows active ride vehicles, pickup/destination routes, online riders, and the dashed {primaryArea.radius_km} KM service radius.
              </CardDescription>
            </div>
            <Button size="sm" variant="outline" onClick={reload} disabled={pending}>
              <RefreshCw className={pending ? "size-3.5 animate-spin" : "size-3.5"} />
              Refresh live
            </Button>
          </CardHeader>
          <CardContent>
            <MapView
              height={420}
              center={{ lat: primaryArea.center_latitude, lng: primaryArea.center_longitude }}
              circle={{
                lat: primaryArea.center_latitude,
                lng: primaryArea.center_longitude,
                radiusMeters: Number(primaryArea.radius_km) * 1000,
                color: "#0B1F46",
              }}
              extraPaths={extraPaths}
              markers={markers}
              showLocate
            />
            <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2.5 rounded-full bg-emerald-600" /> Pickup point
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2.5 border border-[#E5AA24] bg-[#0B1F46]" /> Destination
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2.5 rounded-full border border-[#E5AA24] bg-[#0B1F46]" /> Active Vehicle / Online Driver
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block w-4 border-t-2 border-dashed border-[#0B1F46]" /> {primaryArea.radius_km} KM Service Radius
              </span>
            </div>
          </CardContent>
        </Card>

        {/* Distance Limit Configuration & Service Areas */}
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ShieldCheck className="size-4 text-[#E5AA24]" />
                Maximum Ride Distance Rule
              </CardTitle>
              <CardDescription>
                Enforced on every bike ride, car ride, Ride Now quote, passenger search, booking, and recurring commute.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <form onSubmit={updateMaxDistance} className="space-y-3">
                <Field label={`Selected area (${primaryArea.city_name}) max KM`} htmlFor="max-km-input">
                  <Input
                    id="max-km-input"
                    type="number"
                    min={1}
                    max={150}
                    step={0.5}
                    value={maxInput}
                    onChange={(e) => setMaxInput(e.target.value)}
                    disabled={!isSuperAdmin || pending}
                  />
                </Field>
                <Button type="submit" size="sm" className="w-full" disabled={!isSuperAdmin || pending}>
                  Save Maximum Ride Distance
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex-row items-center justify-between gap-2">
              <div>
                <CardTitle>Service Areas ({data.service_areas.length})</CardTitle>
                <CardDescription>Active cities and allowed vehicles.</CardDescription>
              </div>
              {isSuperAdmin && (
                <Button size="sm" variant="outline" onClick={() => setShowAddArea((s) => !s)}>
                  <Plus className="size-3.5" />
                  Add city
                </Button>
              )}
            </CardHeader>
            <CardContent className="space-y-2">
              {data.service_areas.map((area) => {
                const selected = area.id === primaryArea.id;
                return (
                  <div
                    key={area.id}
                    className={`rounded-xl border p-3 text-xs ${selected ? "border-[#0B1F46] bg-[#F5F7FB]" : "border-slate-200 bg-white"}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedAreaId(area.id);
                          setMaxInput(String(area.maximum_ride_distance_km));
                        }}
                        className="text-left font-semibold text-[#0B1F46] hover:underline"
                      >
                        {area.city_name}, {area.province}
                      </button>
                      <StatusBadge status={area.is_active ? "active" : "suspended"} />
                    </div>
                    <p className="mt-1 text-slate-600">
                      Max: <b>{area.maximum_ride_distance_km} KM</b> · Radius: {area.radius_km} KM ·{" "}
                      {area.allowed_vehicle_categories.map(humanize).join(", ")}
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] text-slate-400">
                      Center: {area.center_latitude.toFixed(4)}, {area.center_longitude.toFixed(4)}
                    </p>
                    {isSuperAdmin && (
                      <div className="mt-2">
                        <Button size="sm" variant="outline" disabled={pending} onClick={() => toggleAreaActive(area)}>
                          {area.is_active ? "Pause area" : "Activate area"}
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })}

              {showAddArea && isSuperAdmin && (
                <form onSubmit={createArea} className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <Field label="City name" htmlFor="new-city">
                    <Input id="new-city" value={cityName} onChange={(e) => setCityName(e.target.value)} placeholder="e.g. Quetta" required />
                  </Field>
                  <Field label="Province" htmlFor="new-prov">
                    <Input id="new-prov" value={province} onChange={(e) => setProvince(e.target.value)} required />
                  </Field>
                  <div className="grid grid-cols-2 gap-2">
                    <Field label="Center lat" htmlFor="new-lat">
                      <Input id="new-lat" type="number" step="0.0001" value={centerLat} onChange={(e) => setCenterLat(e.target.value)} required />
                    </Field>
                    <Field label="Center lng" htmlFor="new-lng">
                      <Input id="new-lng" type="number" step="0.0001" value={centerLng} onChange={(e) => setCenterLng(e.target.value)} required />
                    </Field>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <Field label="Radius (KM)" htmlFor="new-radius">
                      <Input id="new-radius" type="number" min={1} max={150} value={radiusKm} onChange={(e) => setRadiusKm(e.target.value)} required />
                    </Field>
                    <Field label="Max Ride (KM)" htmlFor="new-max">
                      <Input id="new-max" type="number" min={1} max={150} value={areaMaxKm} onChange={(e) => setAreaMaxKm(e.target.value)} required />
                    </Field>
                  </div>
                  <Button type="submit" size="sm" className="w-full" disabled={pending}>
                    Create Service Area
                  </Button>
                </form>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Active Rides & Recent Rejected Attempts */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Navigation className="size-4 text-emerald-600" />
              Active &amp; Scheduled Rides ({data.active_rides.length})
            </CardTitle>
            <CardDescription>Live route distance, vehicle GPS freshness, and estimated remaining travel.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5 text-sm">
            {data.active_rides.length === 0 ? (
              <p className="text-slate-500">No rides currently in progress or scheduled within the active window.</p>
            ) : (
              data.active_rides.map((r) => {
                const eta = r.latest_location
                  ? estimateLiveArrival(
                      { lat: r.latest_location.lat, lng: r.latest_location.lng },
                      { lat: r.destination_lat, lng: r.destination_lng },
                      r.latest_location.speed_mps,
                    )
                  : null;
                return (
                  <div key={r.id} className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-semibold text-[#0B1F46]">
                        {r.origin_name} → {r.destination_name}
                      </p>
                      <StatusBadge status={r.status} />
                    </div>
                    <p className="mt-1 text-xs text-slate-600">
                      {r.provider_name} · {r.vehicle_label} · <b>{r.distance_km} km</b> ({r.distance_source})
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {r.latest_location
                        ? `Live GPS: ${dateTime(r.latest_location.recorded_at)} · ${eta ? `${eta.remainingKm} km remaining (~${eta.etaMinutes} min)` : ""}`
                        : `Departs ${dateTime(r.departure_at)}`}
                    </p>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <AlertTriangle className="size-4 text-amber-600" />
              Recent Blocked &gt; {data.configured_max_distance_km} KM Attempts
            </CardTitle>
            <CardDescription>Audit log of routes exceeding the maximum supported ride distance.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {data.recent_rejections.length === 0 ? (
              <p className="text-sm text-slate-500">No rejected long-distance attempts recorded yet.</p>
            ) : (
              data.recent_rejections.map((l) => (
                <div key={l.id} className="rounded-xl border border-amber-200 bg-amber-50/50 p-3">
                  <div className="flex items-center justify-between gap-2 font-semibold text-amber-950">
                    <span>
                      {humanize(l.action_type)} · {l.distance_km} KM (Limit: {l.max_allowed_km} KM)
                    </span>
                    <span className="font-normal text-slate-500">{dateTime(l.created_at)}</span>
                  </div>
                  {l.reason && <p className="mt-1 text-amber-900">{l.reason}</p>}
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
