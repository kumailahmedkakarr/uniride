import * as Location from "expo-location";

export type Place = { name: string; lat: number; lng: number };

/** Real device location only — never simulated. Returns null if permission is refused. */
export async function currentPlace(): Promise<Place | null> {
  const perm = await Location.requestForegroundPermissionsAsync();
  if (perm.status !== "granted") return null;
  const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
  const { latitude: lat, longitude: lng } = pos.coords;
  let name = `My location (${lat.toFixed(4)}, ${lng.toFixed(4)})`;
  try {
    const [a] = await Location.reverseGeocodeAsync({ latitude: lat, longitude: lng });
    const label = [a?.name, a?.street, a?.district ?? a?.city].filter(Boolean).join(", ");
    if (label) name = label;
  } catch { /* keep coordinate label */ }
  return { name: name.slice(0, 150), lat, lng };
}

export function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371.0088, r = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
