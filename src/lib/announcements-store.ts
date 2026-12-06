import type { NamedPlace } from "@/lib/types";

export const ONE_HOUR_MS = 60 * 60 * 1000;

export interface PublicAnnouncement {
  id: string;
  riderKey: string;
  riderName: string;
  riderPhone: string;
  vehicleCategory: "bike" | "car";
  vehicleModel: string;
  vehicleColor: string;
  plate: string;
  from: NamedPlace;
  to: NamedPlace;
  distanceKm: number;
  seatsTotal: number;
  seatsAvailable: number;
  perSeatContribution: number;
  message: string;
  createdAt: number;
  expiresAt: number;
  renewedCount: number;
}

export interface PublicBooking {
  id: string;
  announcementId: string | null;
  customerKey: string;
  customerName: string;
  riderName: string;
  riderPhone: string;
  vehicleCategory: "bike" | "car";
  vehicleModel: string;
  vehicleColor: string;
  plate: string;
  from: NamedPlace;
  to: NamedPlace;
  distanceKm: number;
  seats: number;
  perSeatContribution: number;
  totalContribution: number;
  otp: string;
  status: "confirmed" | "cancelled" | "auto_cancelled";
  cancelReason: string | null;
  bookedAt: number;
  expiresAt: number;
}

interface StoreState {
  announcements: PublicAnnouncement[];
  bookings: PublicBooking[];
}

declare global {
  var __ursPublicStore: StoreState | undefined;
}

function store(): StoreState {
  if (!globalThis.__ursPublicStore) {
    globalThis.__ursPublicStore = { announcements: [], bookings: [] };
  }
  return globalThis.__ursPublicStore;
}

/**
 * Deletes announcements older than 1 hour and automatically cancels bookings
 * that have exceeded their 1-hour availability window.
 */
export function sweepExpiredEntries(now = Date.now()): StoreState {
  const s = store();
  // 1. Delete expired announcements automatically after 1 hour
  s.announcements = s.announcements.filter((a) => a.expiresAt > now);

  // 2. Auto-cancel bookings after 1 hour
  for (const b of s.bookings) {
    if (b.status === "confirmed" && b.expiresAt <= now) {
      b.status = "auto_cancelled";
      b.cancelReason = "Automatically cancelled after 1 hour validity window";
      if (b.announcementId) {
        const ann = s.announcements.find((a) => a.id === b.announcementId);
        if (ann) {
          ann.seatsAvailable = Math.min(ann.seatsTotal, ann.seatsAvailable + b.seats);
        }
      }
    }
  }
  return s;
}

export function createAnnouncement(input: {
  riderKey: string;
  riderName: string;
  riderPhone: string;
  vehicleCategory: "bike" | "car";
  vehicleModel: string;
  vehicleColor: string;
  plate: string;
  from: NamedPlace;
  to: NamedPlace;
  distanceKm: number;
  seatsTotal: number;
  perSeatContribution: number;
  message: string;
}): PublicAnnouncement {
  const now = Date.now();
  const s = sweepExpiredEntries(now);
  const ann: PublicAnnouncement = {
    id: crypto.randomUUID(),
    riderKey: input.riderKey,
    riderName: input.riderName,
    riderPhone: input.riderPhone,
    vehicleCategory: input.vehicleCategory,
    vehicleModel: input.vehicleModel,
    vehicleColor: input.vehicleColor,
    plate: input.plate,
    from: input.from,
    to: input.to,
    distanceKm: input.distanceKm,
    seatsTotal: input.seatsTotal,
    seatsAvailable: input.seatsTotal,
    perSeatContribution: input.perSeatContribution,
    message: input.message,
    createdAt: now,
    expiresAt: now + ONE_HOUR_MS,
    renewedCount: 0,
  };
  s.announcements.unshift(ann);
  return ann;
}

export function renewAnnouncement(id: string, fallback?: Parameters<typeof createAnnouncement>[0]): PublicAnnouncement | null {
  const now = Date.now();
  const s = sweepExpiredEntries(now);
  const existing = s.announcements.find((a) => a.id === id);
  if (existing) {
    existing.expiresAt = now + ONE_HOUR_MS;
    existing.renewedCount += 1;
    return existing;
  }
  // If it already expired & was auto-deleted after 1 hour, rider can renew it again as a fresh 1-hour announcement
  if (fallback) {
    const recreated = createAnnouncement(fallback);
    recreated.renewedCount = 1;
    return recreated;
  }
  return null;
}

export function deleteAnnouncement(id: string): void {
  const s = sweepExpiredEntries();
  s.announcements = s.announcements.filter((a) => a.id !== id);
}

export function createBooking(input: {
  announcementId?: string | null;
  customerKey: string;
  customerName: string;
  riderName: string;
  riderPhone: string;
  vehicleCategory: "bike" | "car";
  vehicleModel: string;
  vehicleColor: string;
  plate: string;
  from: NamedPlace;
  to: NamedPlace;
  distanceKm: number;
  seats: number;
  perSeatContribution: number;
}): { booking?: PublicBooking; error?: string } {
  const now = Date.now();
  const s = sweepExpiredEntries(now);

  if (input.announcementId) {
    const ann = s.announcements.find((a) => a.id === input.announcementId);
    if (!ann) {
      return { error: "This ride announcement has expired or been removed." };
    }
    if (ann.seatsAvailable < input.seats) {
      return { error: `Only ${ann.seatsAvailable} seat(s) left on this ride.` };
    }
    ann.seatsAvailable -= input.seats;
  }

  const otp = String(Math.floor(1000 + Math.random() * 9000));
  const booking: PublicBooking = {
    id: crypto.randomUUID(),
    announcementId: input.announcementId ?? null,
    customerKey: input.customerKey,
    customerName: input.customerName,
    riderName: input.riderName,
    riderPhone: input.riderPhone,
    vehicleCategory: input.vehicleCategory,
    vehicleModel: input.vehicleModel,
    vehicleColor: input.vehicleColor,
    plate: input.plate,
    from: input.from,
    to: input.to,
    distanceKm: input.distanceKm,
    seats: input.seats,
    perSeatContribution: input.perSeatContribution,
    totalContribution: Math.round(input.perSeatContribution * input.seats),
    otp,
    status: "confirmed",
    cancelReason: null,
    bookedAt: now,
    expiresAt: now + ONE_HOUR_MS,
  };
  s.bookings.unshift(booking);
  return { booking };
}

export function cancelBookingById(id: string, reason = "Cancelled by user"): PublicBooking | null {
  const now = Date.now();
  const s = sweepExpiredEntries(now);
  const b = s.bookings.find((x) => x.id === id);
  if (!b) return null;
  if (b.status === "confirmed") {
    b.status = "cancelled";
    b.cancelReason = reason;
    if (b.announcementId) {
      const ann = s.announcements.find((a) => a.id === b.announcementId);
      if (ann) ann.seatsAvailable = Math.min(ann.seatsTotal, ann.seatsAvailable + b.seats);
    }
  }
  return b;
}
