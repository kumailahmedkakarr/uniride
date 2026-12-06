import { requireAdmin } from "@/lib/auth/session";
import { supabaseServer } from "@/lib/supabase/server";
import { QUETTA_CENTER, DEFAULT_MAX_RIDE_DISTANCE_KM } from "@/lib/maps/quetta";
import { PageHeader } from "@/components/ui/misc";
import { ServiceAreaConsole, type LiveLocationOverview } from "./service-area-console";

export const metadata = { title: "Live Location & Service Area" };

const FALLBACK_OVERVIEW: LiveLocationOverview = {
  configured_max_distance_km: DEFAULT_MAX_RIDE_DISTANCE_KM,
  service_areas: [
    {
      id: "quetta-default",
      city_name: "Quetta",
      province: "Balochistan",
      country: "Pakistan",
      center_latitude: QUETTA_CENTER.lat,
      center_longitude: QUETTA_CENTER.lng,
      radius_km: 30,
      maximum_ride_distance_km: DEFAULT_MAX_RIDE_DISTANCE_KM,
      allowed_vehicle_categories: ["bike", "car"],
      is_active: true,
    },
  ],
  active_rides: [],
  online_drivers: [],
  stats: {
    rides_within_limit_total: 0,
    rides_within_limit_30d: 0,
    rejected_over_limit_total: 0,
    rejected_over_limit_30d: 0,
    active_in_progress: 0,
    avg_distance_km: 0,
    max_recorded_km: 0,
    total_distance_km: 0,
  },
  recent_rejections: [],
};

export default async function ServiceAreaAdminPage() {
  const s = await requireAdmin();
  const supabase = await supabaseServer();
  const { data } = await supabase.rpc("admin_live_location_overview");
  const overview = (data as LiveLocationOverview | null) ?? FALLBACK_OVERVIEW;

  return (
    <>
      <PageHeader
        title="Live Location & Service Area"
        description="Real-time Quetta vehicle tracking, 30 KM service boundary enforcement, and ride-distance analytics."
      />
      <ServiceAreaConsole initial={overview} isSuperAdmin={s.isSuperAdmin} />
    </>
  );
}
