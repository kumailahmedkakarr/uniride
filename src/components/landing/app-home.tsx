"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  Bell,
  BellRing,
  Bike,
  Car,
  Check,
  Fuel,
  HardHat,
  Home,
  MapPin,
  MessageSquare,
  PhoneCall,
  PlusCircle,
  Power,
  Repeat,
  ShieldCheck,
  Star,
  UserRound,
  VolumeX,
  Zap,
} from "lucide-react";
import { AppLogo } from "@/components/brand/app-logo";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/input";
import { MediaFrame } from "@/components/landing/media-frame";
import { FareEstimator } from "@/components/landing/fare-estimator";
import { NotificationSettingsPanel } from "@/components/shell/notification-settings";
import {
  playNotificationChime,
  startArrivalRing,
  stopArrivalRing,
  subscribeRinging,
} from "@/lib/notifications/sound";
import { cn } from "@/lib/utils";
import heroCampusImg from "@/assets/images/hero_campus_commute_1796567118567.jpg";
import riderBikeImg from "@/assets/images/campus_rider_bike_1796567119550.jpg";
import carpoolCabinImg from "@/assets/images/campus_carpool_cabin_1796567120374.jpg";

type TabId = "home" | "ride" | "petrol" | "safety" | "account";
type ActiveMode = "passenger" | "rider";

type DualAccountState = {
  hasPassenger: boolean;
  hasRider: boolean;
  activeMode: ActiveMode;
  vehicle: {
    category: "bike" | "car";
    makeModel: string;
    color: string;
    plate: string;
    licence: string;
  };
};

const STORAGE_KEY = "urs.dual.account.v1";

const DEFAULT_ACCOUNT: DualAccountState = {
  hasPassenger: true,
  hasRider: false,
  activeMode: "passenger",
  vehicle: {
    category: "bike",
    makeModel: "Honda CD 70",
    color: "Red",
    plate: "QAB-4821",
    licence: "QTA-24-88120",
  },
};

const TABS: { id: TabId; label: string; icon: typeof Home }[] = [
  { id: "home", label: "Home", icon: Home },
  { id: "ride", label: "Ride", icon: Zap },
  { id: "petrol", label: "Petrol", icon: Fuel },
  { id: "safety", label: "Safety", icon: ShieldCheck },
  { id: "account", label: "Account", icon: UserRound },
];

const PICKUPS = [
  { name: "Sariab Road", kmToCity: 7, kmToTakatu: 18 },
  { name: "Jinnah Town", kmToCity: 4, kmToTakatu: 15 },
  { name: "Airport Road", kmToCity: 8, kmToTakatu: 10 },
  { name: "Brewery Road", kmToCity: 6, kmToTakatu: 17 },
] as const;

const CAMPUSES = [
  { id: "city", name: "BUITEMS City Campus" },
  { id: "takatu", name: "BUITEMS Takatu Campus" },
] as const;

const SAMPLE_RIDERS = {
  bike: {
    name: "Ali Raza",
    role: "Verified BS CS Student",
    rating: "4.9",
    trips: 48,
    phone: "+92 300 8142910",
    tel: "tel:+923008142910",
    vehicleTitle: "Honda CD 70 (2023)",
    color: "Red",
    plate: "QAB-4821",
    extra: "Extra helmet provided",
    otp: "4829",
  },
  car: {
    name: "Usman Tariq",
    role: "Verified Engineering Student",
    rating: "4.8",
    trips: 63,
    phone: "+92 321 8341205",
    tel: "tel:+923218341205",
    vehicleTitle: "Suzuki Alto VXR (2022)",
    color: "Pearl White",
    plate: "QAB-9102",
    extra: "AC · 3 seats available",
    otp: "7314",
  },
} as const;

export function AppHome() {
  const [tab, setTab] = useState<TabId>("home");
  const [pickupIdx, setPickupIdx] = useState(0);
  const [campusId, setCampusId] = useState<"city" | "takatu">("takatu");
  const [rideMode, setRideMode] = useState<"bike" | "car">("bike");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [riderModalOpen, setRiderModalOpen] = useState(false);
  const [ringing, setRinging] = useState(false);
  const [rideStage, setRideStage] = useState<"plan" | "enroute" | "arrived">("plan");
  const [quickReply, setQuickReply] = useState<string | null>(null);

  const [acct, setAcct] = useState<DualAccountState>(DEFAULT_ACCOUNT);
  const [riderOnline, setRiderOnline] = useState(true);
  const [riderJobStage, setRiderJobStage] = useState<"incoming" | "accepted" | "waiting">("incoming");

  // Bike registration modal fields
  const [vCat, setVCat] = useState<"bike" | "car">("bike");
  const [vModel, setVModel] = useState("Honda CD 70");
  const [vColor, setVColor] = useState("Red");
  const [vPlate, setVPlate] = useState("QAB-4821");
  const [vLicence, setVLicence] = useState("QTA-24-88120");

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<DualAccountState>;
        setAcct((prev) => ({
          ...prev,
          ...parsed,
          vehicle: { ...prev.vehicle, ...(parsed.vehicle ?? {}) },
        }));
      }
    } catch {
      // ignore storage errors
    }
    return subscribeRinging(setRinging);
  }, []);

  const updateAcct = (updater: (prev: DualAccountState) => DualAccountState) => {
    setAcct((prev) => {
      const next = updater(prev);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const pickup = PICKUPS[pickupIdx];
  const distanceKm = campusId === "city" ? pickup.kmToCity : pickup.kmToTakatu;
  const mileage = rideMode === "bike" ? 40 : 14;
  const splitBy = rideMode === "bike" ? 2 : 3;
  const perSeat = Math.round(((distanceKm / mileage) * 280) / splitBy);
  const assigned = SAMPLE_RIDERS[rideMode];
  const hasBoth = acct.hasPassenger && acct.hasRider;

  const switchMode = (nextMode: ActiveMode) => {
    stopArrivalRing();
    if (nextMode === "rider" && !acct.hasRider) {
      setRiderModalOpen(true);
      return;
    }
    updateAcct((prev) => ({ ...prev, activeMode: nextMode }));
    playNotificationChime();
  };

  const chooseRolePreset = (choice: "passenger" | "rider" | "both") => {
    if (choice === "passenger") {
      updateAcct((prev) => ({ ...prev, hasPassenger: true, hasRider: false, activeMode: "passenger" }));
    } else if (choice === "rider") {
      if (!acct.hasRider) {
        setRiderModalOpen(true);
        return;
      }
      updateAcct((prev) => ({ ...prev, hasPassenger: false, hasRider: true, activeMode: "rider" }));
    } else {
      if (!acct.hasRider) {
        setRiderModalOpen(true);
        return;
      }
      updateAcct((prev) => ({ ...prev, hasPassenger: true, hasRider: true }));
    }
    playNotificationChime();
  };

  const submitBikeRegistration = (e: React.FormEvent) => {
    e.preventDefault();
    updateAcct((prev) => ({
      ...prev,
      hasPassenger: true,
      hasRider: true,
      activeMode: "rider",
      vehicle: {
        category: vCat,
        makeModel: vModel.trim() || "Honda CD 70",
        color: vColor.trim() || "Red",
        plate: (vPlate.trim() || "QAB-4821").toUpperCase(),
        licence: vLicence.trim() || "QTA-24-88120",
      },
    }));
    setRiderModalOpen(false);
    setTab("ride");
    playNotificationChime();
  };

  const handleBookPreview = () => {
    setRideStage("enroute");
    setQuickReply(null);
    playNotificationChime();
  };

  const handleTriggerArrival = () => {
    setRideStage("arrived");
    startArrivalRing();
  };

  const handleAcknowledgeArrival = () => {
    stopArrivalRing();
    setQuickReply("On my way out to pickup!");
  };

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-[#F5F7FB] text-[#0B1F46]">
      {/* Compact Top App Bar (<= 48px mobile) */}
      <header className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-slate-200/80 bg-white px-3 sm:h-14 sm:px-6">
        <button
          type="button"
          onClick={() => setTab("home")}
          className="flex min-w-0 items-center gap-2 whitespace-nowrap text-left"
        >
          <span className="grid size-8 shrink-0 place-items-center rounded-lg border border-[#0B1F46]/15 bg-white p-0.5 shadow-2xs">
            <AppLogo variant="mark" size="xs" />
          </span>
          <span className="truncate font-display text-sm font-bold tracking-tight text-[#0B1F46] sm:text-base">
            <span className="sm:hidden">URS</span>
            <span className="hidden sm:inline">University Ride Sharing</span>
          </span>
        </button>

        <div className="flex items-center gap-1.5 sm:gap-2.5">
          {/* Direct 1-tap Role Switcher when student has both Customer & Rider accounts */}
          {hasBoth ? (
            <div className="inline-flex rounded-lg bg-[#F5F7FB] p-0.5" role="group" aria-label="Switch account mode">
              <button
                type="button"
                onClick={() => switchMode("passenger")}
                className={cn(
                  "rounded-md px-2 py-1 text-[11px] font-semibold whitespace-nowrap transition-colors sm:px-2.5 sm:text-xs",
                  acct.activeMode === "passenger" ? "bg-white text-[#0B1F46] shadow-xs" : "text-slate-600",
                )}
              >
                Book
              </button>
              <button
                type="button"
                onClick={() => switchMode("rider")}
                className={cn(
                  "rounded-md px-2 py-1 text-[11px] font-semibold whitespace-nowrap transition-colors sm:px-2.5 sm:text-xs",
                  acct.activeMode === "rider" ? "bg-[#0B1F46] text-[#E5AA24] shadow-xs" : "text-slate-600",
                )}
              >
                Rider
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setRiderModalOpen(true)}
              className="hidden items-center gap-1 whitespace-nowrap rounded-lg border border-slate-200 bg-[#F5F7FB] px-2.5 py-1.5 text-xs font-semibold text-[#0B1F46] transition-colors hover:border-[#0B1F46]/40 sm:inline-flex"
            >
              <Bike className="size-3.5 text-[#E5AA24]" />
              Add Bike / Rider
            </button>
          )}

          {ringing && (
            <button
              type="button"
              onClick={stopArrivalRing}
              className="flex animate-pulse items-center gap-1 rounded-lg bg-[#E5AA24] px-2 py-1.5 text-xs font-bold text-[#0B1F46] hover:bg-[#d69b18]"
            >
              <VolumeX className="size-3.5" />
              <span className="hidden whitespace-nowrap sm:inline">Stop ring</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            aria-label="Notification and arrival ring settings"
            className="relative grid size-8 place-items-center rounded-lg text-[#0B1F46] transition-colors hover:bg-[#F5F7FB] sm:size-9"
          >
            {ringing ? <BellRing className="size-4 text-[#E5AA24]" /> : <Bell className="size-4" />}
            {ringing && <span className="absolute right-1.5 top-1.5 size-2 rounded-full bg-[#E5AA24]" />}
          </button>

          <Link
            href="/login"
            className="hidden whitespace-nowrap text-xs font-semibold text-[#0B1F46]/80 transition-colors hover:text-[#0B1F46] sm:inline sm:text-sm"
          >
            Sign in
          </Link>
          <Button asChild variant="brand" size="sm">
            <Link href="/register">Join URS</Link>
          </Button>
        </div>
      </header>

      {/* Non-scrolling App Viewport */}
      <main className="relative min-h-0 flex-1 overflow-hidden">
        {ringing && (
          <div
            role="alert"
            className="fixed inset-x-3 top-14 z-40 mx-auto flex max-w-md items-center justify-between gap-3 rounded-2xl border border-[#E5AA24] bg-[#0B1F46] px-4 py-3 text-white shadow-xl sm:top-16"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-[#E5AA24] text-[#0B1F46]">
                <BellRing className="size-4 animate-bounce" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-xs font-bold text-[#E5AA24]">
                  {rideMode === "bike" ? "Bike arrived & waiting" : "Car arrived & waiting"}
                </p>
                <p className="truncate text-xs text-white/85">
                  {assigned.name} · {assigned.vehicleTitle} ({assigned.plate})
                </p>
              </div>
            </div>
            <Button type="button" size="sm" variant="warning" onClick={handleAcknowledgeArrival}>
              Stop ring
            </Button>
          </div>
        )}

        <div className="mx-auto flex h-full max-w-6xl flex-col justify-center px-4 py-3 sm:px-6 sm:py-5">
          {tab === "home" && (
            <div className="grid h-full max-h-[680px] items-stretch gap-4 lg:grid-cols-12 lg:gap-6">
              <div className="flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-5 sm:p-7 lg:col-span-6">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-[#0B1F46]">
                      <span className="mr-1.5 inline-block size-2 rounded-full bg-[#E5AA24]" />
                      BUITEMS Pilot · {hasBoth ? `Active: ${acct.activeMode === "rider" ? "Rider Mode" : "Booking Mode"}` : "Share Your Route. Split Your Fuel."}
                    </p>
                    <Link href="/about" className="text-xs font-semibold text-[#0B1F46]/70 underline-offset-4 hover:text-[#0B1F46] hover:underline">
                      About URS
                    </Link>
                  </div>
                  <h1 className="mt-2 font-display text-2xl font-bold leading-tight tracking-tight text-[#0B1F46] text-balance sm:text-4xl">
                    Share the seat. Split only the petrol.
                  </h1>
                  <p className="mt-2.5 text-sm leading-relaxed text-slate-600">
                    Students can join as a Customer to book rides, as a Bike/Car Rider, or both — and switch modes anytime from one verified account.
                  </p>
                  <div className="mt-4 flex flex-wrap items-center gap-2.5">
                    <Button type="button" variant="brand" size="default" onClick={() => setTab("ride")}>
                      {acct.activeMode === "rider" ? "Open Rider console" : "Quick route & rider"}
                      <ArrowRight className="size-4 text-[#E5AA24]" />
                    </Button>
                    {!acct.hasRider ? (
                      <Button type="button" variant="outline" size="default" onClick={() => setRiderModalOpen(true)}>
                        <Bike className="size-4 text-[#E5AA24]" />
                        Got a bike? Add Rider
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        variant="outline"
                        size="default"
                        onClick={() => switchMode(acct.activeMode === "rider" ? "passenger" : "rider")}
                      >
                        <ArrowLeftRight className="size-4 text-[#E5AA24]" />
                        Switch to {acct.activeMode === "rider" ? "Customer" : "Rider"}
                      </Button>
                    )}
                  </div>
                </div>

                <dl className="mt-4 grid grid-cols-3 gap-3 border-t border-slate-100 pt-4">
                  <div>
                    <dt className="text-[11px] text-slate-500">Account mode</dt>
                    <dd className="mt-0.5 font-display text-sm font-bold text-[#0B1F46] sm:text-base">
                      {hasBoth ? "Customer + Rider" : acct.hasRider ? "Rider Only" : "Customer"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-slate-500">18 km bike share</dt>
                    <dd className="mt-0.5 font-display text-sm font-bold tabular-nums text-[#0B1F46] sm:text-base">
                      Rs. 63 / seat
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-slate-500">Pickup alert</dt>
                    <dd className="mt-0.5 font-display text-sm font-bold text-[#0B1F46] sm:text-base">
                      Arrival Ring
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="relative hidden overflow-hidden rounded-2xl border border-[#0B1F46]/15 bg-[#0B1F46] lg:col-span-6 lg:block">
                <MediaFrame
                  src={heroCampusImg.src}
                  alt="University students arriving at campus alongside commuter bikes and cars"
                  fallbackTitle="Verified Campus Commutes"
                  className="h-full w-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0B1F46]/90 via-[#0B1F46]/25 to-transparent" />
                <div className="absolute inset-x-0 bottom-0 p-6 text-white">
                  <p className="text-xs font-semibold text-[#E5AA24]">Dual-role student profile</p>
                  <div className="mt-1 flex items-baseline justify-between gap-2">
                    <p className="font-display text-lg font-bold">City Campus → Takatu Campus</p>
                    <p className="font-mono text-base font-semibold tabular-nums text-[#E5AA24]">Rs. 63 / seat</p>
                  </div>
                  <p className="mt-1 text-xs text-white/80">
                    Book rides today, add your bike under Account anytime, and switch between Customer &amp; Rider in one tap.
                  </p>
                </div>
              </div>

              {/* Mobile compact quick actions */}
              <div className="grid grid-cols-2 gap-2.5 lg:hidden">
                <button
                  type="button"
                  onClick={() => (acct.hasRider ? switchMode(acct.activeMode === "rider" ? "passenger" : "rider") : setRiderModalOpen(true))}
                  className="flex items-center gap-2.5 rounded-2xl border border-slate-200 bg-white p-3.5 text-left transition-colors hover:border-slate-400"
                >
                  <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-700">
                    {acct.hasRider ? <ArrowLeftRight className="size-4" /> : <Bike className="size-4" />}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-xs font-semibold text-slate-900">
                      {acct.hasRider ? `Switch to ${acct.activeMode === "rider" ? "Book" : "Rider"}` : "Add Bike"}
                    </span>
                    <span className="block truncate text-[11px] text-slate-500">
                      {acct.hasRider ? "Dual account" : "Become a rider"}
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setSettingsOpen(true)}
                  className="flex items-center gap-2.5 rounded-2xl border border-slate-200 bg-white p-3.5 text-left transition-colors hover:border-slate-400"
                >
                  <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-sky-50 text-sky-700">
                    <BellRing className="size-4" />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-xs font-semibold text-slate-900">Ring Settings</span>
                    <span className="block truncate text-[11px] text-slate-500">Arrival alerts</span>
                  </span>
                </button>
              </div>
            </div>
          )}

          {tab === "ride" && acct.activeMode === "rider" && (
            <div className="grid h-full max-h-[640px] items-stretch gap-4 lg:grid-cols-12 lg:gap-6">
              <div className="flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-6 lg:col-span-7">
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold text-emerald-700">Rider Mode · Offering Seats</p>
                      <h2 className="font-display text-xl font-bold tracking-tight text-slate-900">
                        {acct.vehicle.makeModel} ({acct.vehicle.plate})
                      </h2>
                    </div>
                    <div className="flex items-center gap-2">
                      {acct.hasPassenger && (
                        <button
                          type="button"
                          onClick={() => switchMode("passenger")}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:border-slate-400"
                        >
                          <ArrowLeftRight className="size-3.5 text-emerald-600" />
                          Switch to Customer
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setRiderOnline((v) => !v)}
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors",
                          riderOnline ? "bg-emerald-600 text-white" : "bg-slate-200 text-slate-700",
                        )}
                      >
                        <Power className="size-3.5" />
                        {riderOnline ? "Online" : "Offline"}
                      </button>
                    </div>
                  </div>

                  {/* Registered Vehicle & Licence Strip */}
                  <div className="grid grid-cols-3 gap-2 text-xs">
                    <div className="rounded-xl border border-slate-200 p-2.5">
                      <p className="text-[11px] text-slate-500">Vehicle</p>
                      <p className="mt-0.5 truncate font-semibold text-slate-900">
                        {acct.vehicle.category === "bike" ? "Bike" : "Car"} · {acct.vehicle.color}
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200 p-2.5">
                      <p className="text-[11px] text-slate-500">Plate</p>
                      <p className="mt-0.5 truncate font-mono font-semibold text-slate-900">{acct.vehicle.plate}</p>
                    </div>
                    <div className="rounded-xl border border-slate-200 p-2.5">
                      <p className="text-[11px] text-slate-500">Licence</p>
                      <p className="mt-0.5 truncate font-mono font-semibold text-emerald-700">{acct.vehicle.licence}</p>
                    </div>
                  </div>

                  {/* Incoming Passenger Request Card */}
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold text-slate-500">
                          {riderJobStage === "incoming"
                            ? "Nearby passenger request"
                            : riderJobStage === "accepted"
                              ? "Heading to pickup"
                              : "Waiting at pickup — Passenger phone ringing"}
                        </p>
                        <p className="mt-0.5 font-display text-base font-bold text-slate-900">
                          Zainab Khan · Sariab Road → Takatu Campus
                        </p>
                        <p className="text-xs text-slate-600">1 seat · 18 km · Rs. 63 petrol share</p>
                      </div>
                      <a
                        href="tel:+923339120411"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:border-slate-400"
                      >
                        <PhoneCall className="size-3.5 text-emerald-600" />
                        +92 333 9120411
                      </a>
                    </div>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#0B1F46] p-3.5 text-white">
                  <div className="text-xs">
                    <p className="font-semibold text-[#E5AA24]">Rider Dispatch Actions</p>
                    <p className="text-white/80">Ring the passenger&apos;s phone when you arrive &amp; wait at pickup.</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {riderJobStage === "incoming" && (
                      <Button
                        type="button"
                        size="sm"
                        variant="warning"
                        onClick={() => {
                          setRiderJobStage("accepted");
                          playNotificationChime();
                        }}
                      >
                        Accept request
                      </Button>
                    )}
                    {riderJobStage === "accepted" && (
                      <Button
                        type="button"
                        size="sm"
                        variant="warning"
                        onClick={() => {
                          setRiderJobStage("waiting");
                          startArrivalRing();
                        }}
                      >
                        <BellRing className="size-3.5" />
                        Arrived &amp; Waiting (Ring)
                      </Button>
                    )}
                    {riderJobStage === "waiting" && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="border-white/20 bg-white/10 text-white hover:bg-white/20 hover:text-white"
                        onClick={() => {
                          stopArrivalRing();
                          setRiderJobStage("incoming");
                        }}
                      >
                        Reset demo trip
                      </Button>
                    )}
                    <Button
                      asChild
                      size="sm"
                      variant="outline"
                      className="border-white/20 bg-white/10 text-white hover:bg-white/20 hover:text-white"
                    >
                      <Link href="/rider">Full Rider console</Link>
                    </Button>
                  </div>
                </div>
              </div>

              <div className="relative hidden overflow-hidden rounded-2xl border border-[#0B1F46]/15 bg-[#0B1F46] lg:col-span-5 lg:block">
                <MediaFrame
                  src={acct.vehicle.category === "bike" ? riderBikeImg.src : carpoolCabinImg.src}
                  alt="Registered student ride provider vehicle"
                  fallbackTitle="Rider Mode Active"
                  className="h-full w-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0B1F46]/90 via-[#0B1F46]/30 to-transparent" />
                <div className="absolute inset-x-0 bottom-0 space-y-2 p-6 text-white">
                  <p className="text-xs font-semibold text-[#E5AA24]">Active Rider Profile</p>
                  <p className="font-display text-lg font-bold">
                    {acct.vehicle.makeModel} · {acct.vehicle.plate}
                  </p>
                  <p className="text-xs text-white/80">
                    Accept nearby Ride Now requests or post scheduled trips, and switch back to Booking mode anytime.
                  </p>
                </div>
              </div>
            </div>
          )}

          {tab === "ride" && acct.activeMode === "passenger" && (
            <div className="grid h-full max-h-[640px] items-stretch gap-4 lg:grid-cols-12 lg:gap-6">
              {rideStage === "plan" ? (
                <div className="flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-5 sm:p-6 lg:col-span-7">
                  <div className="space-y-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="font-display text-xl font-bold tracking-tight text-slate-900">Plan a campus trip</h2>
                          <span className="rounded-md bg-[#F5F7FB] px-2 py-0.5 text-[11px] font-semibold text-[#0B1F46]">
                            Quetta · Max 30 KM
                          </span>
                        </div>
                        <p className="text-xs text-slate-500">Pick pickup, campus, and vehicle to view rider &amp; bike details.</p>
                      </div>
                      <div className="inline-flex rounded-xl bg-slate-100 p-1" role="group" aria-label="Vehicle">
                        <button
                          type="button"
                          onClick={() => setRideMode("bike")}
                          className={cn(
                            "flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors",
                            rideMode === "bike" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600",
                          )}
                        >
                          <Bike className="size-3.5" />Bike
                        </button>
                        <button
                          type="button"
                          onClick={() => setRideMode("car")}
                          className={cn(
                            "flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors",
                            rideMode === "car" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600",
                          )}
                        >
                          <Car className="size-3.5" />Car
                        </button>
                      </div>
                    </div>

                    <div>
                      <p className="mb-1.5 text-xs font-medium text-slate-500">Pickup neighbourhood</p>
                      <div className="grid grid-cols-2 gap-2">
                        {PICKUPS.map((p, i) => (
                          <button
                            key={p.name}
                            type="button"
                            onClick={() => setPickupIdx(i)}
                            className={cn(
                              "flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs font-medium transition-colors sm:text-sm",
                              pickupIdx === i
                                ? "border-slate-900 bg-slate-900 text-white"
                                : "border-slate-200 bg-white text-slate-700 hover:border-slate-400",
                            )}
                          >
                            <MapPin className="size-3.5 shrink-0" />
                            <span className="truncate">{p.name}</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <p className="mb-1.5 text-xs font-medium text-slate-500">Campus destination</p>
                      <div className="grid grid-cols-2 gap-2">
                        {CAMPUSES.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => setCampusId(c.id)}
                            className={cn(
                              "rounded-xl border px-3 py-2 text-left text-xs font-semibold transition-colors sm:text-sm",
                              campusId === c.id
                                ? "border-emerald-600 bg-emerald-50 text-emerald-900"
                                : "border-slate-200 bg-white text-slate-700 hover:border-slate-400",
                            )}
                          >
                            {c.name}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Compact Nearby Rider & Vehicle Preview */}
                    <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs">
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-slate-900">
                          {assigned.name} · {assigned.vehicleTitle} ({assigned.plate})
                        </p>
                        <p className="truncate text-slate-500">
                          {assigned.color} · {assigned.extra} · {assigned.phone}
                        </p>
                      </div>
                      <span className="shrink-0 font-semibold text-emerald-700">★ {assigned.rating}</span>
                    </div>
                  </div>

                  <div className="mt-3 flex items-center justify-between gap-3 rounded-xl bg-[#0B1F46] p-3.5 text-white sm:p-4">
                    <div>
                      <p className="text-xs text-[#E5AA24]">
                        {pickup.name} → {campusId === "city" ? "City Campus" : "Takatu Campus"} · {distanceKm} km (within 30 KM limit)
                      </p>
                      <p className="mt-0.5 font-display text-xl font-bold tabular-nums sm:text-2xl">Rs. {perSeat} / seat</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button type="button" variant="warning" size="default" disabled={distanceKm > 30} onClick={handleBookPreview}>
                        View rider &amp; ring
                      </Button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-6 lg:col-span-7">
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          stopArrivalRing();
                          setRideStage("plan");
                        }}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900"
                      >
                        <ArrowLeft className="size-3.5" />
                        Change route
                      </button>
                      <span
                        className={cn(
                          "rounded-lg px-2.5 py-1 text-xs font-semibold",
                          rideStage === "arrived" ? "bg-emerald-50 text-emerald-800" : "bg-sky-50 text-sky-800",
                        )}
                      >
                        {rideStage === "arrived" ? "Arrived & waiting at pickup" : "On the way · 3 min"}
                      </span>
                    </div>

                    {/* Rider & Contact Header */}
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-slate-900 text-white">
                          {rideMode === "bike" ? <Bike className="size-5" /> : <Car className="size-5" />}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate font-display text-base font-bold text-slate-900">{assigned.name}</p>
                          <p className="flex items-center gap-1 truncate text-xs text-slate-600">
                            <span>{assigned.role}</span>
                            <span>·</span>
                            <Star className="inline size-3 fill-amber-400 text-amber-400" />
                            <span className="font-semibold text-slate-800">{assigned.rating}</span>
                            <span>({assigned.trips})</span>
                          </p>
                        </div>
                      </div>
                      <a
                        href={assigned.tel}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-700"
                      >
                        <PhoneCall className="size-3.5" />
                        Call {assigned.phone}
                      </a>
                    </div>

                    {/* Bike / Vehicle Details + OTP */}
                    <div className="grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-4">
                      <div className="rounded-xl border border-slate-200 p-2.5">
                        <p className="text-[11px] text-slate-500">{rideMode === "bike" ? "Bike" : "Car"}</p>
                        <p className="mt-0.5 truncate font-semibold text-slate-900">{assigned.vehicleTitle}</p>
                      </div>
                      <div className="rounded-xl border border-slate-200 p-2.5">
                        <p className="text-[11px] text-slate-500">Plate &amp; Colour</p>
                        <p className="mt-0.5 truncate font-mono font-semibold text-slate-900">
                          {assigned.plate} · {assigned.color}
                        </p>
                      </div>
                      <div className="rounded-xl border border-slate-200 p-2.5">
                        <p className="text-[11px] text-slate-500">{rideMode === "bike" ? "Helmet" : "Cabin"}</p>
                        <p className="mt-0.5 flex items-center gap-1 truncate font-semibold text-emerald-700">
                          {rideMode === "bike" && <HardHat className="size-3.5 shrink-0" />}
                          {assigned.extra}
                        </p>
                      </div>
                      <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-2.5">
                        <p className="text-[11px] text-emerald-700">Pickup OTP</p>
                        <p className="mt-0.5 font-mono text-base font-bold tracking-widest text-emerald-950">{assigned.otp}</p>
                      </div>
                    </div>

                    {/* Quick contact messages */}
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="flex items-center gap-1 text-xs font-medium text-slate-500">
                        <MessageSquare className="size-3.5" />
                        Quick ping:
                      </span>
                      {["At main gate", "Coming in 1 min"].map((msg) => (
                        <button
                          key={msg}
                          type="button"
                          onClick={() => {
                            setQuickReply(msg);
                            playNotificationChime();
                          }}
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-slate-400"
                        >
                          {msg}
                        </button>
                      ))}
                      {quickReply && (
                        <span className="text-xs font-semibold text-emerald-700">Sent: &ldquo;{quickReply}&rdquo;</span>
                      )}
                    </div>
                  </div>

                  {/* Arrival Ring Action Bar */}
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5 rounded-xl bg-[#0B1F46] p-3.5 text-white">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#E5AA24]">
                        {rideStage === "arrived" ? "Arrival alert active" : "Pickup notification"}
                      </p>
                      <p className="truncate text-xs text-white/80">
                        {rideStage === "arrived"
                          ? `${assigned.name} is waiting at ${pickup.name}.`
                          : "Test how your phone rings when the bike arrives & waits."}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {ringing ? (
                        <Button type="button" size="sm" variant="destructive" onClick={handleAcknowledgeArrival}>
                          <VolumeX className="size-3.5" />
                          Stop ring
                        </Button>
                      ) : (
                        <Button type="button" size="sm" variant="warning" onClick={handleTriggerArrival}>
                          <BellRing className="size-3.5" />
                          Bike arrived (Ring)
                        </Button>
                      )}
                      <Button type="button" size="sm" variant="outline" className="border-white/20 bg-white/10 text-white hover:bg-white/20 hover:text-white" onClick={() => setSettingsOpen(true)}>
                        Settings
                      </Button>
                      <Button asChild size="sm" variant="outline" className="hidden border-white/20 bg-white/10 text-white hover:bg-white/20 hover:text-white sm:inline-flex">
                        <Link href="/passenger/request">Live dispatch</Link>
                      </Button>
                    </div>
                  </div>
                </div>
              )}

              <div className="relative hidden overflow-hidden rounded-2xl border border-[#0B1F46]/15 bg-[#0B1F46] lg:col-span-5 lg:block">
                <MediaFrame
                  src={rideMode === "bike" ? riderBikeImg.src : carpoolCabinImg.src}
                  alt={rideMode === "bike" ? "Verified student rider with bike and helmet" : "Inside a campus carpool"}
                  fallbackTitle="Verified Vehicle & Arrival Alerts"
                  className="h-full w-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0B1F46]/90 via-[#0B1F46]/30 to-transparent" />
                <div className="absolute inset-x-0 bottom-0 space-y-2 p-6 text-white">
                  <p className="text-xs font-semibold text-[#E5AA24]">
                    {rideMode === "bike" ? "Verified Student Bike" : "Verified Campus Car"}
                  </p>
                  <p className="font-display text-lg font-bold">
                    {assigned.vehicleTitle} · {assigned.plate}
                  </p>
                  <p className="text-xs text-white/80">
                    Contact {assigned.name} directly on {assigned.phone}. Your device rings automatically when the rider marks Arrived &amp; Waiting.
                  </p>
                </div>
              </div>
            </div>
          )}

          {tab === "petrol" && (
            <div className="mx-auto w-full max-w-4xl">
              <FareEstimator />
            </div>
          )}

          {tab === "safety" && (
            <div className="grid h-full max-h-[620px] items-stretch gap-4 lg:grid-cols-12 lg:gap-6">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:col-span-8">
                {[
                  ["01.", "Verified Campus IDs", "Every student and staff account is checked against a CMS or employee ID and encrypted CNIC."],
                  ["02.", "4-Digit Trip OTPs", "Passengers hold private pickup and drop-off codes so trips start and settle only in person."],
                  ["03.", "Arrival Ring & Contact", "Your phone rings when your bike arrives at pickup, with direct rider phone and plate details."],
                  ["04.", "Dual-Role Flexibility", "Use one verified profile to book rides as a passenger or offer seats when you get a bike."],
                ].map(([num, title, body]) => (
                  <div key={title} className="flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5">
                    <div>
                      <p className="font-mono text-xs font-semibold text-emerald-700">{num}</p>
                      <h3 className="mt-1.5 font-display text-base font-bold text-slate-900">{title}</h3>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600 sm:text-sm">{body}</p>
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex flex-col justify-between overflow-hidden rounded-2xl border border-slate-200 bg-white lg:col-span-4">
                <div className="hidden h-44 lg:block">
                  <MediaFrame
                    src={riderBikeImg.src}
                    alt="Verified student rider with helmet"
                    fallbackTitle="Helmet & Seatbelt Policy"
                    className="h-full w-full object-cover"
                  />
                </div>
                <div className="flex flex-1 flex-col justify-between p-4 sm:p-5">
                  <div>
                    <p className="text-xs font-semibold text-red-600">Emergency support</p>
                    <p className="mt-1 text-sm font-semibold text-slate-900">Pakistan Emergency Helplines</p>
                    <p className="mt-1 text-xs text-slate-500">Available anytime from the Safety Center or active trip screen.</p>
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <a
                      href="tel:15"
                      className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 py-2.5 text-xs font-semibold text-slate-900 hover:border-slate-400"
                    >
                      <PhoneCall className="size-3.5 text-red-600" />Police 15
                    </a>
                    <a
                      href="tel:1122"
                      className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 py-2.5 text-xs font-semibold text-slate-900 hover:border-slate-400"
                    >
                      <PhoneCall className="size-3.5 text-red-600" />Rescue 1122
                    </a>
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === "account" && (
            <div className="mx-auto grid w-full max-w-4xl gap-4 lg:grid-cols-2">
              <div className="flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-6">
                <div className="space-y-3">
                  <div>
                    <h2 className="font-display text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
                      Your Student Roles
                    </h2>
                    <p className="mt-1 text-xs text-slate-600 sm:text-sm">
                      Choose Customer, Rider, or both under one profile. Got a bike later? Register it below and switch anytime.
                    </p>
                  </div>

                  {/* Role Choice Selector */}
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: "passenger", label: "Customer", sub: "Book rides", icon: UserRound, active: acct.hasPassenger && !acct.hasRider },
                        { id: "rider", label: "Rider", sub: "Bike / Car", icon: Bike, active: !acct.hasPassenger && acct.hasRider },
                        { id: "both", label: "Both", sub: "Switch anytime", icon: Repeat, active: hasBoth },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => chooseRolePreset(opt.id)}
                        className={cn(
                          "flex flex-col items-start rounded-xl border p-2.5 text-left transition-colors",
                          opt.active
                            ? "border-emerald-600 bg-emerald-50 text-emerald-950"
                            : "border-slate-200 bg-white text-slate-700 hover:border-slate-400",
                        )}
                      >
                        <opt.icon className={cn("size-4", opt.active ? "text-emerald-700" : "text-slate-500")} />
                        <span className="mt-1 text-xs font-semibold">{opt.label}</span>
                        <span className="text-[11px] text-slate-500">{opt.sub}</span>
                      </button>
                    ))}
                  </div>

                  {/* Register Bike / Switch Rider card under Account */}
                  {!acct.hasRider ? (
                    <button
                      type="button"
                      onClick={() => setRiderModalOpen(true)}
                      className="flex w-full items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-left transition-colors hover:border-emerald-400"
                    >
                      <span className="flex items-center gap-2.5">
                        <PlusCircle className="size-4 shrink-0 text-emerald-700" />
                        <span>
                          <span className="block text-xs font-bold text-emerald-950">Got a bike or car? Register as Rider</span>
                          <span className="block text-[11px] text-emerald-800">Add vehicle under your existing booking account</span>
                        </span>
                      </span>
                      <ArrowRight className="size-4 text-emerald-700" />
                    </button>
                  ) : (
                    <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs">
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-slate-900">
                          Registered: {acct.vehicle.makeModel} ({acct.vehicle.plate})
                        </p>
                        <p className="truncate text-slate-500">
                          Currently in <b className="text-slate-800">{acct.activeMode === "rider" ? "Rider" : "Customer"}</b> mode
                        </p>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => switchMode(acct.activeMode === "rider" ? "passenger" : "rider")}
                      >
                        <ArrowLeftRight className="size-3.5 text-emerald-600" />
                        Switch
                      </Button>
                    </div>
                  )}
                </div>

                <div className="mt-4 space-y-2">
                  <button
                    type="button"
                    onClick={() => setSettingsOpen(true)}
                    className="flex w-full items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-left text-xs font-semibold text-slate-900 transition-colors hover:border-slate-400 sm:text-sm"
                  >
                    <span className="flex items-center gap-2">
                      <BellRing className="size-4 text-emerald-600" />
                      Notification &amp; Arrival Ring Settings
                    </span>
                    <ArrowRight className="size-4 text-slate-400" />
                  </button>
                  <div className="grid grid-cols-2 gap-2.5">
                    <Button asChild variant="brand" size="default">
                      <Link href="/register">Create account</Link>
                    </Button>
                    <Button asChild variant="outline" size="default">
                      <Link href="/login">Sign in</Link>
                    </Button>
                  </div>
                </div>
              </div>

              <div className="flex flex-col justify-between rounded-2xl border border-[#0B1F46]/15 bg-[#0B1F46] p-4 text-white sm:p-6">
                <div>
                  <p className="text-xs font-semibold text-[#E5AA24]">Direct workspace links</p>
                  <h3 className="mt-1 font-display text-xl font-bold">Open your dashboard</h3>
                  <p className="mt-1.5 text-xs text-white/80 sm:text-sm">
                    Signed-in students can jump straight to Passenger booking, Rider bike registration, or switch anytime.
                  </p>
                </div>
                <div className="mt-4 space-y-2">
                  {[
                    { href: "/passenger", label: "Passenger (Customer) workspace", desc: "Ride now, search & bookings" },
                    { href: "/rider/vehicles/new", label: "Register Bike / Car as Rider", desc: "Add vehicle under your existing account" },
                    { href: "/rider", label: "Ride provider workspace", desc: "Go online, offer rides & wallet" },
                    { href: "/about", label: "About University Ride Sharing", desc: "Official branding, mission & campus pilot" },
                  ].map((item) => (
                    <Link
                      key={item.href}
                      href={item.href}
                      className="flex items-center justify-between rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-sm transition-colors hover:border-[#E5AA24]/40 hover:bg-white/10"
                    >
                      <span>
                        <span className="block font-semibold text-white">{item.label}</span>
                        <span className="block text-xs text-white/65">{item.desc}</span>
                      </span>
                      <ArrowRight className="size-4 text-[#E5AA24]" />
                    </Link>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </main>

      {/* Notification & Ring Settings Modal */}
      <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
        <DialogContent
          title="Notification & Ring Settings"
          description="Control how your device rings and vibrates when your bike or car arrives at pickup."
        >
          <NotificationSettingsPanel compact />
        </DialogContent>
      </Dialog>

      {/* Register Bike / Activate Rider Modal */}
      <Dialog open={riderModalOpen} onOpenChange={setRiderModalOpen}>
        <DialogContent
          title="Register as a Rider (Same Account)"
          description="Add your bike or car below. You will keep your booking account and can switch between Customer and Rider anytime."
        >
          <form onSubmit={submitBikeRegistration} className="grid gap-3 sm:grid-cols-2">
            <Field label="Vehicle type" htmlFor="demo-cat">
              <Select id="demo-cat" value={vCat} onChange={(e) => setVCat(e.target.value as "bike" | "car")}>
                <option value="bike">Motorbike</option>
                <option value="car">Car</option>
              </Select>
            </Field>
            <Field label="Make & model" htmlFor="demo-model">
              <Input id="demo-model" value={vModel} onChange={(e) => setVModel(e.target.value)} placeholder="Honda CD 70" required />
            </Field>
            <Field label="Number plate" htmlFor="demo-plate">
              <Input id="demo-plate" value={vPlate} onChange={(e) => setVPlate(e.target.value)} placeholder="QAB-4821" required />
            </Field>
            <Field label="Colour" htmlFor="demo-color">
              <Input id="demo-color" value={vColor} onChange={(e) => setVColor(e.target.value)} placeholder="Red" required />
            </Field>
            <Field label="Driving licence number" htmlFor="demo-lic" className="sm:col-span-2">
              <Input id="demo-lic" value={vLicence} onChange={(e) => setVLicence(e.target.value)} placeholder="QTA-24-88120" required />
            </Field>
            <div className="flex justify-end gap-2 pt-1 sm:col-span-2">
              <Button type="button" variant="outline" onClick={() => setRiderModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="brand">
                <Check className="size-4" />
                Activate Rider &amp; Switch
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Fixed 5-Button Direct Footer Menu */}
      <nav
        aria-label="App menu"
        className="shrink-0 border-t border-slate-200 bg-white/95 backdrop-blur pb-[env(safe-area-inset-bottom)]"
      >
        <div className="mx-auto grid h-16 max-w-3xl grid-cols-5">
          {TABS.map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative flex min-h-[44px] flex-col items-center justify-center gap-1 transition-colors duration-150",
                  active ? "text-[#0B1F46]" : "text-slate-500 hover:text-[#0B1F46]",
                )}
              >
                {active && <span className="absolute top-0 h-0.5 w-8 rounded-full bg-[#E5AA24]" />}
                <t.icon className={cn("size-5", active && "stroke-[2.25] text-[#0B1F46]")} />
                <span className="whitespace-nowrap text-[11px] font-semibold tracking-tight">{t.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
