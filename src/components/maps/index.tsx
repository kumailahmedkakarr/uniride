"use client";
import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/misc";

/** Leaflet touches `window`, so the map renders client-side only. */
export const MapView = dynamic(() => import("./map-view"), { ssr: false, loading: () => <Skeleton className="h-64 w-full" /> });
export type { MapMarker, MapCircle, MapRouteLine } from "./map-view";
