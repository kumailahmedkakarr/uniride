/** Domain types mirroring supabase/migrations. Regenerate full DB types with `pnpm db:types` once linked. */
export type AppRole = "passenger" | "provider" | "campus_admin" | "super_admin";
export type VerificationStatus = "unsubmitted" | "pending" | "verified" | "rejected";
export type AccountStatus = "active" | "suspended" | "deactivated";
export type ProviderStatus = "inactive" | "active" | "suspended_dues" | "suspended_admin";
export type VehicleStatus = "draft" | "payment_pending" | "under_review" | "approved" | "rejected" | "suspended";
export type RideStatus = "scheduled" | "in_progress" | "completed" | "cancelled";
export type RequestStatus = "pending" | "accepted" | "rejected" | "cancelled_by_passenger" | "cancelled_by_provider" | "expired";
export type TripStatus = "confirmed" | "picked_up" | "completed" | "cancelled" | "no_show";
export type PaymentMethod = "cash" | "digital" | "bank_transfer";
export type PaymentStatus = "initiated" | "pending_verification" | "succeeded" | "failed" | "cancelled" | "refunded";

export interface Profile {
  id: string;
  full_name: string;
  email: string;
  phone: string;
  user_category: "student" | "staff";
  campus_id: string;
  university_id_number: string;
  cnic_masked: string;
  avatar_path: string | null;
  verification_status: VerificationStatus;
  verification_notes: string | null;
  licence_status: VerificationStatus;
  account_status: AccountStatus;
  provider_status: ProviderStatus;
  suspension_reason: string | null;
  duplicate_flag: boolean;
  rating_avg: number;
  rating_count: number;
  preferred_language: string;
  created_at: string;
}

export interface Campus {
  id: string;
  university_name: string;
  name: string;
  code: string;
  city: string;
  address: string | null;
  lat: number | null;
  lng: number | null;
  is_active: boolean;
}

export interface Vehicle {
  id: string;
  owner_id: string;
  category_code: string;
  plate_number: string;
  plate_normalized: string;
  make: string;
  model: string;
  model_year: number;
  color: string;
  passenger_capacity: number;
  mileage_kmpl: number | null;
  ownership_status: "owned" | "authorized";
  status: VehicleStatus;
  photo_path: string | null;
  rejection_reason: string | null;
  created_at: string;
}

export interface Ride {
  id: string;
  provider_id: string;
  vehicle_id: string;
  campus_id: string | null;
  origin_name: string;
  origin_lat: number;
  origin_lng: number;
  destination_name: string;
  destination_lat: number;
  destination_lng: number;
  pickup_point_name: string;
  pickup_lat: number | null;
  pickup_lng: number | null;
  departure_at: string;
  distance_km: number;
  route_distance_km?: number | null;
  distance_source: string;
  route_geometry?: [number, number][] | null;
  estimated_duration_minutes?: number | null;
  service_area_id?: string | null;
  seats_total: number;
  seats_available: number;
  fuel_price_pkr: number;
  mileage_kmpl: number;
  commission_rate: number;
  total_fuel_cost: number;
  per_seat_contribution: number;
  notes: string | null;
  helmet_available: boolean;
  status: RideStatus;
  cancel_reason: string | null;
  is_instant?: boolean;
  started_at: string | null;
  completed_at: string | null;
}

export interface ServiceArea {
  id: string;
  city_name: string;
  province: string;
  country: string;
  center_latitude: number;
  center_longitude: number;
  radius_km: number;
  boundary_geojson?: unknown;
  allowed_vehicle_categories: string[];
  maximum_ride_distance_km: number;
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface SearchRide {
  ride_id: string;
  departure_at: string;
  origin_name: string;
  destination_name: string;
  pickup_point_name: string;
  pickup_lat: number | null;
  pickup_lng: number | null;
  origin_lat: number;
  origin_lng: number;
  destination_lat: number;
  destination_lng: number;
  distance_km: number;
  seats_available: number;
  per_seat_contribution: number;
  commission_rate: number;
  helmet_available: boolean;
  notes: string | null;
  provider_id: string;
  provider_name: string;
  provider_category: "student" | "staff";
  provider_verified: boolean;
  provider_rating: number;
  provider_rating_count: number;
  provider_avatar_path: string | null;
  vehicle_category: string;
  vehicle_make: string;
  vehicle_model: string;
  vehicle_color: string;
  plate_masked: string;
  match_type: "exact" | "intermediate" | "any";
  match_km: number;
  stops: { seq: number; name: string; lat: number; lng: number }[];
}

export interface LatLng {
  lat: number;
  lng: number;
}
export interface NamedPlace extends LatLng {
  name: string;
}
