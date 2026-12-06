import { z } from "zod";
import { isValidCnic } from "@/lib/security/mask";

const phone = z
  .string()
  .trim()
  .regex(/^(\+92|0)?3\d{9}$/, "Enter a valid Pakistani mobile number, e.g. 03001234567");

/** One password rule everywhere: registration, reset and change. */
export const passwordSchema = z
  .string()
  .min(10, "Use at least 10 characters")
  .max(72, "Use at most 72 characters")
  .regex(/[A-Za-z]/, "Include a letter")
  .regex(/\d/, "Include a number");

export const registerSchema = z.object({
  fullName: z.string().trim().min(3, "Enter your full legal name").max(120),
  email: z.string().trim().toLowerCase().email("Enter a valid email"),
  phone,
  password: passwordSchema,
  universityId: z.string().trim().min(3, "Enter your CMS / employee ID").max(30).regex(/^[A-Za-z0-9-\/]+$/, "Letters, numbers, - and / only"),
  cnic: z.string().trim().refine(isValidCnic, "CNIC must have 13 digits, e.g. 54400-1234567-1"),
  campusId: z.string().uuid("Choose your campus"),
  category: z.enum(["student", "staff"]),
  accountIntent: z.enum(["passenger", "rider", "both"]).default("passenger"),
  acceptTerms: z.literal("on", { message: "You must accept the terms and safety policy" }),
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email"),
  password: z.string().min(1, "Enter your password"),
});

export const vehicleSchema = z.object({
  category_code: z.string().min(2),
  plate_number: z
    .string()
    .trim()
    .min(3)
    .max(15)
    .regex(/^[A-Za-z0-9 -]+$/, "Letters, numbers, spaces and hyphens only"),
  make: z.string().trim().min(2).max(40),
  model: z.string().trim().min(1).max(40),
  model_year: z.coerce.number().int().min(1980).max(new Date().getFullYear() + 1),
  color: z.string().trim().min(3).max(30),
  passenger_capacity: z.coerce.number().int().min(1).max(8),
  mileage_kmpl: z.preprocess((v) => (v === "" || v == null ? null : Number(v)), z.number().min(3).max(120).nullable()),
  ownership_status: z.enum(["owned", "authorized"]),
});

export const placeSchema = z.object({ name: z.string().trim().min(2).max(120), lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) });

export const offerRideSchema = z.object({
  vehicleId: z.string().uuid("Choose an approved vehicle"),
  origin: placeSchema,
  destination: placeSchema,
  pickupName: z.string().trim().min(2, "Describe the pickup point").max(120),
  departureLocal: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Choose a departure date and time"),
  seats: z.coerce.number().int().min(1).max(8),
  notes: z.string().trim().max(500).optional(),
  helmetAvailable: z.boolean().default(false),
  stops: z.array(placeSchema).max(5).default([]),
});

export const licenceSchema = z.object({
  licenceNumber: z.string().trim().min(5, "Enter the licence number").max(30).regex(/^[A-Za-z0-9 -\/]+$/),
  expiresOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter the expiry date"),
});

export const complaintSchema = z.object({
  category: z.enum(["safety", "harassment", "payment", "no_show", "vehicle", "conduct", "app", "other"]),
  description: z.string().trim().min(10, "Please describe the issue (at least 10 characters)").max(2000),
  rideId: z.string().uuid().optional().or(z.literal("")),
});

export const emergencyContactSchema = z.object({
  name: z.string().trim().min(2).max(80),
  phone,
  relationship: z.string().trim().min(2).max(40),
});

export const commuteSchema = z.object({
  direction: z.enum(["to_campus", "from_campus"]),
  days: z.array(z.number().int().min(1).max(7)).min(1, "Choose at least one day"),
  pickup: placeSchema,
  destination: placeSchema,
  preferredTime: z.string().regex(/^\d{2}:\d{2}$/),
  flexMinutes: z.coerce.number().int().min(0).max(180),
  vehicleCategory: z.string().optional(),
});
