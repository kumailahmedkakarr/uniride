import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "University Ride Sharing",
    short_name: "URS",
    description: "Ride now or plan ahead with verified students and staff — share only the petrol cost.",
    id: "/",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    display_override: ["window-controls-overlay", "standalone"],
    orientation: "any",
    background_color: "#f8fafc",
    theme_color: "#059669",
    categories: ["travel", "education", "navigation"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      { src: "/icons/icon.svg", sizes: "any", type: "image/svg+xml" },
    ],
    shortcuts: [
      { name: "Ride now", short_name: "Ride now", url: "/passenger/request", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Go online (rider)", short_name: "Go online", url: "/rider/online", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "My bookings", short_name: "Bookings", url: "/passenger/bookings", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
