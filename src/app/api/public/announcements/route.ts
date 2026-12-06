import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import {
  cancelBookingById,
  createAnnouncement,
  createBooking,
  deleteAnnouncement,
  renewAnnouncement,
  sweepExpiredEntries,
} from "@/lib/announcements-store";

const placeSchema = z.object({
  name: z.string().min(1).max(160),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

const announceSchema = z.object({
  action: z.literal("announce"),
  riderKey: z.string().min(1).max(80),
  riderName: z.string().min(1).max(80),
  riderPhone: z.string().min(3).max(30),
  vehicleCategory: z.enum(["bike", "car"]),
  vehicleModel: z.string().min(1).max(80),
  vehicleColor: z.string().min(1).max(40),
  plate: z.string().min(2).max(20),
  from: placeSchema,
  to: placeSchema,
  distanceKm: z.number().positive().max(30),
  seatsTotal: z.number().int().min(1).max(4),
  perSeatContribution: z.number().nonnegative().max(10000),
  message: z.string().min(2).max(300),
});

const renewSchema = z.object({
  action: z.literal("renew"),
  id: z.string().min(1),
  fallback: announceSchema.omit({ action: true }).optional(),
});

const deleteSchema = z.object({
  action: z.literal("delete"),
  id: z.string().min(1),
});

const bookSchema = z.object({
  action: z.literal("book"),
  announcementId: z.string().nullable().optional(),
  customerKey: z.string().min(1).max(80),
  customerName: z.string().min(1).max(80),
  riderName: z.string().min(1).max(80),
  riderPhone: z.string().min(3).max(30),
  vehicleCategory: z.enum(["bike", "car"]),
  vehicleModel: z.string().min(1).max(80),
  vehicleColor: z.string().min(1).max(40),
  plate: z.string().min(2).max(20),
  from: placeSchema,
  to: placeSchema,
  distanceKm: z.number().positive().max(30),
  seats: z.number().int().min(1).max(4),
  perSeatContribution: z.number().nonnegative().max(10000),
});

const cancelBookingSchema = z.object({
  action: z.literal("cancel_booking"),
  id: z.string().min(1),
  reason: z.string().max(160).optional(),
});

const bodySchema = z.discriminatedUnion("action", [
  announceSchema,
  renewSchema,
  deleteSchema,
  bookSchema,
  cancelBookingSchema,
]);

export async function GET() {
  const now = Date.now();
  const s = sweepExpiredEntries(now);
  return NextResponse.json({
    now,
    announcements: s.announcements,
    bookings: s.bookings.slice(0, 25),
  });
}

export async function POST(req: NextRequest) {
  const json = await req.json().catch(() => null);
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request payload" }, { status: 400 });
  }

  const data = parsed.data;
  if (data.action === "announce") {
    const announcement = createAnnouncement(data);
    return NextResponse.json({ announcement, ...sweepExpiredEntries() });
  }
  if (data.action === "renew") {
    const announcement = renewAnnouncement(data.id, data.fallback);
    if (!announcement) return NextResponse.json({ error: "Announcement not found" }, { status: 404 });
    return NextResponse.json({ announcement, ...sweepExpiredEntries() });
  }
  if (data.action === "delete") {
    deleteAnnouncement(data.id);
    return NextResponse.json(sweepExpiredEntries());
  }
  if (data.action === "book") {
    const res = createBooking(data);
    if (res.error) return NextResponse.json({ error: res.error }, { status: 400 });
    return NextResponse.json({ booking: res.booking, ...sweepExpiredEntries() });
  }
  if (data.action === "cancel_booking") {
    const booking = cancelBookingById(data.id, data.reason);
    return NextResponse.json({ booking, ...sweepExpiredEntries() });
  }

  return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
}
