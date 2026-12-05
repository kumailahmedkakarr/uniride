import { Alert, Linking } from "react-native";
import { Btn } from "./ui";
import { supabase, errorText } from "@/lib/supabase";
import { currentPlace } from "@/lib/location";

/** Raises a real SOS in the database (alerts the URS safety team) with the device's actual location if available. */
export function SosButton({ rideId }: { rideId?: string }) {
  return (
    <Btn title="SOS" variant="danger" onPress={() => Alert.alert("Emergency SOS", "Alert the URS safety team with your location?", [
      { text: "Call 15 (Police)", onPress: () => Linking.openURL("tel:15") },
      { text: "Cancel", style: "cancel" },
      { text: "Send SOS", style: "destructive", onPress: async () => {
        const here = await currentPlace().catch(() => null);
        const { error } = await supabase.rpc("raise_sos", { p_ride_id: rideId ?? null, p_lat: here?.lat ?? null, p_lng: here?.lng ?? null, p_message: "SOS from mobile app" });
        Alert.alert(error ? "SOS failed" : "SOS sent", error ? errorText(error) : "The URS safety team has been alerted. If you are in danger, also call 15 or 1122.");
      } },
    ])} />
  );
}
