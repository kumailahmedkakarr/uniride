/**
 * Client-side mirror of public.fuel_contribution() for instant previews.
 * NEVER used for money: the database recomputes every amount from its own
 * settings snapshot (see supabase/migrations/...03_functions_rides_finance.sql).
 */
export interface FuelInputs {
  distanceKm: number;
  mileageKmpl: number;
  petrolPrice: number;
  seats: number;
  commissionRate: number;
}

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export function fuelContribution({ distanceKm, mileageKmpl, petrolPrice, seats, commissionRate }: FuelInputs) {
  if (distanceKm <= 0 || mileageKmpl <= 0 || petrolPrice <= 0 || seats < 1 || commissionRate < 0) {
    throw new Error("Invalid fuel contribution inputs");
  }
  const totalFuelCost = r2((distanceKm / mileageKmpl) * petrolPrice);
  const perSeat = r2(totalFuelCost / (seats + 1));
  const commissionPerSeat = r2((perSeat * commissionRate) / 100);
  return { totalFuelCost, perSeat, commissionPerSeat, netPerSeat: r2(perSeat - commissionPerSeat) };
}

export function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371.0088;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
