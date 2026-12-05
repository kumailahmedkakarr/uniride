import type { Metadata, Viewport } from "next";
import { PwaSupport } from "@/components/pwa/pwa";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "University Ride Sharing (URS)", template: "%s · URS" },
  description: "Verified university ride sharing — ride now or plan ahead, sharing only the petrol cost. BUITEMS pilot.",
  applicationName: "URS",
  appleWebApp: { capable: true, title: "URS", statusBarStyle: "default" },
  icons: { icon: [{ url: "/icons/icon.svg", type: "image/svg+xml" }, { url: "/icons/icon-192.png", sizes: "192x192" }], apple: "/icons/apple-touch-icon.png" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = { themeColor: "#059669", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        {children}
        <PwaSupport />
      </body>
    </html>
  );
}
