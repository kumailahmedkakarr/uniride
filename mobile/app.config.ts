import type { ExpoConfig } from "expo/config";

// Public values only. The Supabase anon key is public by design (RLS protects data);
// NEVER put the service-role key or any server secret in the mobile app.
const config: ExpoConfig = {
  name: "University Ride Sharing",
  slug: "urs-ride-sharing",
  scheme: "urs",
  version: "1.0.0",
  orientation: "portrait",
  icon: "./assets/icon.png",
  splash: {
    image: "./assets/icon.png",
    resizeMode: "contain",
    backgroundColor: "#0B1F46",
  },
  userInterfaceStyle: "light",
  ios: {
    supportsTablet: true,
    bundleIdentifier: "pk.edu.urs.app",
    infoPlist: {
      NSLocationWhenInUseUsageDescription: "URS uses your location to set your pickup point, match you with nearby riders, and share live trip location with your ride partner while a trip is active.",
    },
  },
  android: {
    package: "pk.edu.urs.app",
    adaptiveIcon: { backgroundColor: "#0B1F46", foregroundImage: "./assets/android-icon-foreground.png" },
    permissions: ["ACCESS_COARSE_LOCATION", "ACCESS_FINE_LOCATION"],
  },
  plugins: [
    "expo-router",
    "expo-secure-store",
    ["expo-location", { locationWhenInUsePermission: "URS uses your location to set your pickup point, match you with nearby riders, and share live trip location while a trip is active." }],
    ["react-native-maps", { androidGoogleMapsApiKey: process.env.GOOGLE_MAPS_ANDROID_API_KEY ?? "" }],
  ],
  extra: {
    supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL,
    webUrl: process.env.EXPO_PUBLIC_WEB_URL,
  },
};

export default config;
