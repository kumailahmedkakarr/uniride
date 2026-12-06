"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeftRight,
  ArrowRight,
  Banknote,
  Bell,
  BellRing,
  Bike,
  Car,
  Check,
  Clock,
  Fuel,
  Home,
  Info,
  MapPin,
  Megaphone,
  MessageSquare,
  PhoneCall,
  PlusCircle,
  Power,
  RefreshCw,
  Repeat,
  Settings,
  ShieldCheck,
  Smartphone,
  Trash2,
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
import { DistanceRoutePicker, type RouteSummary } from "@/components/landing/distance-route-picker";
import { NotificationSettingsPanel } from "@/components/shell/notification-settings";
import {
  playNotificationChime,
  startArrivalRing,
  stopArrivalRing,
  subscribeRinging,
} from "@/lib/notifications/sound";
import type { PublicAnnouncement, PublicBooking } from "@/lib/announcements-store";
import type { NamedPlace } from "@/lib/types";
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
  profileKey: string;
  displayName: string;
  phone: string;
  vehicle: {
    category: "bike" | "car";
    makeModel: string;
    color: string;
    plate: string;
    licence: string;
  };
  prefs: {
    defaultVehicle: "bike" | "car";
    defaultPayment: "cash" | "digital";
    gpsMode: "on_demand" | "prompt";
  };
};

const STORAGE_KEY = "urs.dual.account.v1";

const DEFAULT_ACCOUNT: DualAccountState = {
  hasPassenger: true,
  hasRider: false,
  activeMode: "passenger",
  profileKey: "guest-student",
  displayName: "BUITEMS Student",
  phone: "+92 300 8142910",
  vehicle: {
    category: "bike",
    makeModel: "Honda CD 70",
    color: "Red",
    plate: "QAB-4821",
    licence: "QTA-24-88120",
  },
  prefs: {
    defaultVehicle: "bike",
    defaultPayment: "cash",
    gpsMode: "on_demand",
  },
};

const TABS: { id: TabId; label: string; icon: typeof Home }[] = [
  { id: "home", label: "Home", icon: Home },
  { id: "ride", label: "Ride", icon: Zap },
  { id: "petrol", label: "Petrol", icon: Fuel },
  { id: "safety", label: "Safety", icon: ShieldCheck },
  { id: "account", label: "Account", icon: UserRound },
];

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
  },
} as const;

function formatCountdown(expiresAt: number, now: number): string {
  const sec = Math.max(0, Math.floor((expiresAt - now) / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function AppHome() {
  const [tab, setTab] = useState<TabId>("home");
  const [rideMode, setRideMode] = useState<"bike" | "car">("bike");
  const [riderModalOpen, setRiderModalOpen] = useState(false);
  const [ringing, setRinging] = useState(false);
  const [quickReply, setQuickReply] = useState<string | null>(null);

  // Customer distance-to-distance route state (no preset places shown by default)
  const [custFrom, setCustFrom] = useState<NamedPlace | null>(null);
  const [custTo, setCustTo] = useState<NamedPlace | null>(null);
  const [custRoute, setCustRoute] = useState<RouteSummary | null>(null);
  const [custSeats, setCustSeats] = useState(1);

  // Rider "I am going" announcement route state
  const [riderFrom, setRiderFrom] = useState<NamedPlace | null>(null);
  const [riderTo, setRiderTo] = useState<NamedPlace | null>(null);
  const [riderRoute, setRiderRoute] = useState<RouteSummary | null>(null);
  const [riderSeats, setRiderSeats] = useState(1);
  const [announceMsg, setAnnounceMsg] = useState("");
  const [lastAnnouncedDraft, setLastAnnouncedDraft] = useState<{
    from: NamedPlace;
    to: NamedPlace;
    distanceKm: number;
    seatsTotal: number;
    perSeatContribution: number;
    message: string;
    expiredId: string;
  } | null>(null);

  // Live synced announcements & 1-hour bookings
  const [announcements, setAnnouncements] = useState<PublicAnnouncement[]>([]);
  const [bookings, setBookings] = useState<PublicBooking[]>([]);
  const [now, setNow] = useState<number>(() => Date.now());
  const [busyAction, setBusyAction] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const [acct, setAcct] = useState<DualAccountState>(DEFAULT_ACCOUNT);
  const [riderOnline, setRiderOnline] = useState(true);

  // Bike registration modal fields
  const [vCat, setVCat] = useState<"bike" | "car">("bike");
  const [vModel, setVModel] = useState("Honda CD 70");
  const [vColor, setVColor] = useState("Red");
  const [vPlate, setVPlate] = useState("QAB-4821");
  const [vLicence, setVLicence] = useState("QTA-24-88120");

  const syncFeed = useCallback(async () => {
    try {
      const res = await fetch("/api/public/announcements", { cache: "no-store" });
      if (!res.ok) return;
      const json = (await res.json()) as {
        now: number;
        announcements: PublicAnnouncement[];
        bookings: PublicBooking[];
      };
      setAnnouncements(json.announcements ?? []);
      setBookings(json.bookings ?? []);
    } catch {
      // ignore transient network errors
    }
  }, []);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<DualAccountState>;
        const mergedPrefs = { ...DEFAULT_ACCOUNT.prefs, ...(parsed.prefs ?? {}) };
        setAcct((prev) => ({
          ...prev,
          ...parsed,
          profileKey: parsed.profileKey || prev.profileKey || `student-${Math.random().toString(36).slice(2, 8)}`,
          vehicle: { ...prev.vehicle, ...(parsed.vehicle ?? {}) },
          prefs: mergedPrefs,
        }));
        setRideMode(mergedPrefs.defaultVehicle);
      } else {
        const key = `student-${Math.random().toString(36).slice(2, 8)}`;
        const init = { ...DEFAULT_ACCOUNT, profileKey: key };
        setAcct(init);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(init));
      }
    } catch {
      // ignore storage errors
    }
    syncFeed();
    const unsub = subscribeRinging(setRinging);
    return () => unsub();
  }, [syncFeed]);

  // Live 1-second clock + periodic server sweep so expired announcements & 1-hr bookings clear automatically
  useEffect(() => {
    const tick = setInterval(() => {
      setNow(Date.now());
    }, 1000);
    const poll = setInterval(syncFeed, 10_000);
    return () => {
      clearInterval(tick);
      clearInterval(poll);
    };
  }, [syncFeed]);

  // Auto-trigger server sweep right when any item's 1-hour expiry crosses zero
  useEffect(() => {
    const hasExpiredAnn = announcements.some((a) => a.expiresAt <= now);
    const hasExpiredBooking = bookings.some((b) => b.status === "confirmed" && b.expiresAt <= now);
    if (hasExpiredAnn || hasExpiredBooking) {
      syncFeed();
    }
  }, [now, announcements, bookings, syncFeed]);

  // Keep announcement message prefilled when rider chooses From -> To
  useEffect(() => {
    if (riderFrom && riderTo && !announceMsg) {
      setAnnounceMsg(`I am going from ${riderFrom.name} to ${riderTo.name}. Any passenger available?`);
    }
  }, [riderFrom, riderTo, announceMsg]);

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

  const distanceKm = custRoute?.distanceKm ?? 0;
  const mileage = rideMode === "bike" ? 40 : 14;
  const splitBy = rideMode === "bike" ? 2 : 1 + custSeats;
  const perSeat = distanceKm > 0 ? Math.round(((distanceKm / mileage) * 280) / splitBy) : 0;
  const assigned = SAMPLE_RIDERS[rideMode];
  const hasBoth = acct.hasPassenger && acct.hasRider;

  // Rider mileage / contribution calculation for announcement
  const riderMileage = acct.vehicle.category === "bike" ? 40 : 14;
  const riderSplit = acct.vehicle.category === "bike" ? 2 : 1 + riderSeats;
  const riderPerSeat =
    riderRoute?.distanceKm && riderRoute.distanceKm > 0
      ? Math.round(((riderRoute.distanceKm / riderMileage) * 280) / riderSplit)
      : 0;

  // Visible active announcements (automatically hidden/deleted after 1 hour)
  const visibleAnnouncements = announcements.filter((a) => a.expiresAt > now);
  const myActiveAnnouncements = visibleAnnouncements.filter((a) => a.riderKey === acct.profileKey);

  // Active & recently auto-cancelled bookings (1-hour validity)
  const myBookings = bookings.filter((b) => b.customerKey === acct.profileKey);
  const activeBooking = myBookings.find((b) => b.status === "confirmed" && b.expiresAt > now) ?? null;
  const recentAutoCancelled = myBookings.find((b) => b.status === "auto_cancelled") ?? null;
  const riderActiveBookings = bookings.filter(
    (b) => b.status === "confirmed" && b.expiresAt > now && (b.riderPhone === acct.phone || b.plate === acct.vehicle.plate),
  );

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

  const postAnnouncement = async () => {
    if (!riderFrom || !riderTo || !riderRoute || !riderRoute.withinLimit) return;
    setActionError(null);
    setBusyAction(true);
    try {
      const msg = announceMsg.trim() || `I am going from ${riderFrom.name} to ${riderTo.name}. Any passenger available?`;
      const payload = {
        action: "announce" as const,
        riderKey: acct.profileKey,
        riderName: acct.displayName,
        riderPhone: acct.phone,
        vehicleCategory: acct.vehicle.category,
        vehicleModel: acct.vehicle.makeModel,
        vehicleColor: acct.vehicle.color,
        plate: acct.vehicle.plate,
        from: riderFrom,
        to: riderTo,
        distanceKm: riderRoute.distanceKm,
        seatsTotal: acct.vehicle.category === "bike" ? 1 : riderSeats,
        perSeatContribution: riderPerSeat,
        message: msg,
      };
      const res = await fetch("/api/public/announcements", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as {
        announcement?: PublicAnnouncement;
        announcements?: PublicAnnouncement[];
        bookings?: PublicBooking[];
        error?: string;
      };
      if (!res.ok) {
        setActionError(json.error ?? "Could not announce ride");
        return;
      }
      if (json.announcements) setAnnouncements(json.announcements);
      if (json.bookings) setBookings(json.bookings);
      if (json.announcement) {
        setLastAnnouncedDraft({
          from: riderFrom,
          to: riderTo,
          distanceKm: riderRoute.distanceKm,
          seatsTotal: payload.seatsTotal,
          perSeatContribution: riderPerSeat,
          message: msg,
          expiredId: json.announcement.id,
        });
      }
      playNotificationChime();
    } finally {
      setBusyAction(false);
    }
  };

  const renewMyAnnouncement = async (id: string) => {
    setActionError(null);
    setBusyAction(true);
    try {
      const fallback = lastAnnouncedDraft
        ? {
            riderKey: acct.profileKey,
            riderName: acct.displayName,
            riderPhone: acct.phone,
            vehicleCategory: acct.vehicle.category,
            vehicleModel: acct.vehicle.makeModel,
            vehicleColor: acct.vehicle.color,
            plate: acct.vehicle.plate,
            from: lastAnnouncedDraft.from,
            to: lastAnnouncedDraft.to,
            distanceKm: lastAnnouncedDraft.distanceKm,
            seatsTotal: lastAnnouncedDraft.seatsTotal,
            perSeatContribution: lastAnnouncedDraft.perSeatContribution,
            message: lastAnnouncedDraft.message,
          }
        : undefined;
      const res = await fetch("/api/public/announcements", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "renew", id, fallback }),
      });
      const json = (await res.json()) as {
        announcement?: PublicAnnouncement;
        announcements?: PublicAnnouncement[];
        bookings?: PublicBooking[];
        error?: string;
      };
      if (!res.ok) {
        setActionError(json.error ?? "Could not renew announcement");
        return;
      }
      if (json.announcements) setAnnouncements(json.announcements);
      if (json.bookings) setBookings(json.bookings);
      if (json.announcement && lastAnnouncedDraft) {
        setLastAnnouncedDraft({ ...lastAnnouncedDraft, expiredId: json.announcement.id });
      }
      playNotificationChime();
    } finally {
      setBusyAction(false);
    }
  };

  const deleteMyAnnouncement = async (id: string) => {
    setBusyAction(true);
    try {
      const res = await fetch("/api/public/announcements", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "delete", id }),
      });
      const json = (await res.json()) as { announcements?: PublicAnnouncement[]; bookings?: PublicBooking[] };
      if (json.announcements) setAnnouncements(json.announcements);
      if (json.bookings) setBookings(json.bookings);
    } finally {
      setBusyAction(false);
    }
  };

  const bookRouteOrAnnouncement = async (opts: {
    announcement?: PublicAnnouncement;
    seats: number;
  }) => {
    setActionError(null);
    setBusyAction(true);
    try {
      const ann = opts.announcement;
      const payload = ann
        ? {
            action: "book" as const,
            announcementId: ann.id,
            customerKey: acct.profileKey,
            customerName: acct.displayName,
            riderName: ann.riderName,
            riderPhone: ann.riderPhone,
            vehicleCategory: ann.vehicleCategory,
            vehicleModel: ann.vehicleModel,
            vehicleColor: ann.vehicleColor,
            plate: ann.plate,
            from: ann.from,
            to: ann.to,
            distanceKm: ann.distanceKm,
            seats: opts.seats,
            perSeatContribution: ann.perSeatContribution,
          }
        : custFrom && custTo && custRoute
          ? {
              action: "book" as const,
              announcementId: null,
              customerKey: acct.profileKey,
              customerName: acct.displayName,
              riderName: assigned.name,
              riderPhone: assigned.phone,
              vehicleCategory: rideMode,
              vehicleModel: assigned.vehicleTitle,
              vehicleColor: assigned.color,
              plate: assigned.plate,
              from: custFrom,
              to: custTo,
              distanceKm: custRoute.distanceKm,
              seats: rideMode === "bike" ? 1 : custSeats,
              perSeatContribution: perSeat,
            }
          : null;

      if (!payload) return;
      const res = await fetch("/api/public/announcements", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as {
        announcements?: PublicAnnouncement[];
        bookings?: PublicBooking[];
        error?: string;
      };
      if (!res.ok) {
        setActionError(json.error ?? "Booking failed");
        return;
      }
      if (json.announcements) setAnnouncements(json.announcements);
      if (json.bookings) setBookings(json.bookings);
      setQuickReply(null);
      playNotificationChime();
    } finally {
      setBusyAction(false);
    }
  };

  const cancelBooking = async (id: string) => {
    setBusyAction(true);
    try {
      stopArrivalRing();
      const res = await fetch("/api/public/announcements", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "cancel_booking", id, reason: "Cancelled by user" }),
      });
      const json = (await res.json()) as { announcements?: PublicAnnouncement[]; bookings?: PublicBooking[] };
      if (json.announcements) setAnnouncements(json.announcements);
      if (json.bookings) setBookings(json.bookings);
    } finally {
      setBusyAction(false);
    }
  };

  const handleAcknowledgeArrival = () => {
    stopArrivalRing();
    setQuickReply("On my way out to pickup!");
  };

  return (
    <div className="flex h-dvh w-full max-w-full flex-col overflow-hidden bg-[#F5F7FB] text-[#0B1F46]">
      {/* Compact Top App Bar */}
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
            onClick={() => setTab("account")}
            aria-label="Open Account and Notification Settings"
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

      {/* Scroll-safe Viewport: starts at top on mobile and prevents horizontal sideways drift */}
      <main className="relative min-h-0 w-full flex-1 overflow-x-hidden overflow-y-auto overscroll-contain">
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
                  {activeBooking ? `${activeBooking.riderName} · ${activeBooking.vehicleModel} (${activeBooking.plate})` : `${assigned.name} · ${assigned.vehicleTitle}`}
                </p>
              </div>
            </div>
            <Button type="button" size="sm" variant="warning" onClick={handleAcknowledgeArrival}>
              Stop ring
            </Button>
          </div>
        )}

        <div className="mx-auto flex min-h-full w-full min-w-0 max-w-6xl flex-col justify-start px-4 py-4 pb-6 sm:px-6 sm:py-5 lg:justify-center">
          {tab === "home" && (
            <div className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-12 lg:gap-6">
              <div className="flex min-w-0 flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-5 sm:p-7 lg:col-span-6">
                <div>
                  <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0B1F46]">
                    <span className="size-2 shrink-0 rounded-full bg-[#E5AA24]" />
                    <span>
                      BUITEMS Pilot · {hasBoth ? `Active: ${acct.activeMode === "rider" ? "Rider Mode" : "Booking Mode"}` : "Share Your Route. Split Your Fuel."}
                    </span>
                  </p>
                  <h1 className="mt-2 font-display text-2xl font-bold leading-tight tracking-tight text-[#0B1F46] text-balance sm:text-4xl">
                    Share the seat. Split only the petrol.
                  </h1>
                  <p className="mt-2.5 text-sm leading-relaxed text-slate-600">
                    Students can join as a Customer to book rides, as a Bike/Car Rider, or both — and switch modes anytime from one verified account.
                  </p>
                  <div className="mt-4 flex flex-wrap items-center gap-2.5">
                    <Button type="button" variant="brand" size="default" onClick={() => setTab("ride")}>
                      {acct.activeMode === "rider" ? "Open Rider console" : "Plan route & book"}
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
                    <dt className="text-[11px] text-slate-500">Live announcements</dt>
                    <dd className="mt-0.5 font-display text-sm font-bold tabular-nums text-[#0B1F46] sm:text-base">
                      {visibleAnnouncements.length} active
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-slate-500">Booking hold</dt>
                    <dd className="mt-0.5 font-display text-sm font-bold text-[#0B1F46] sm:text-base">
                      1 hr max
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="relative hidden overflow-hidden rounded-2xl border border-[#0B1F46]/15 bg-[#0B1F46] lg:col-span-6 lg:block lg:min-h-[380px]">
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
                    <p className="font-display text-lg font-bold">Distance-to-distance campus sharing</p>
                    <p className="font-mono text-base font-semibold tabular-nums text-[#E5AA24]">Max 30 KM</p>
                  </div>
                  <p className="mt-1 text-xs text-white/80">
                    Riders can announce &ldquo;I am going&rdquo; for 1 hour (renewable anytime), and bookings stay valid up to 1 hour before auto-cancelling.
                  </p>
                </div>
              </div>

              {/* Mobile compact commute shortcuts (all settings & About live cleanly in Account) */}
              <div className="grid grid-cols-2 gap-2.5 lg:hidden">
                <button
                  type="button"
                  onClick={() => setTab("petrol")}
                  className="flex items-center gap-2.5 rounded-2xl border border-slate-200 bg-white p-3.5 text-left transition-colors hover:border-slate-400"
                >
                  <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-amber-50 text-[#0B1F46]">
                    <Fuel className="size-4 text-[#E5AA24]" />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-xs font-semibold text-slate-900">Petrol Split</span>
                    <span className="block truncate text-[11px] text-slate-500">Fuel cost calculator</span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setTab("safety")}
                  className="flex items-center gap-2.5 rounded-2xl border border-slate-200 bg-white p-3.5 text-left transition-colors hover:border-slate-400"
                >
                  <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-700">
                    <ShieldCheck className="size-4" />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-xs font-semibold text-slate-900">Safety &amp; SOS</span>
                    <span className="block truncate text-[11px] text-slate-500">OTPs &amp; helplines</span>
                  </span>
                </button>
              </div>
            </div>
          )}

          {/* RIDER MODE */}
          {tab === "ride" && acct.activeMode === "rider" && (
            <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12 lg:gap-6">
              <div className="min-w-0 space-y-4 rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-6 lg:col-span-7">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-emerald-700">Rider Mode · Announce &amp; Manage Ride</p>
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
                        Customer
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

                {/* Announce "I am going" (visible to registered customers for 1 hour, auto-deletes after 1 hour, renewable) */}
                <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 sm:p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Megaphone className="size-4 text-[#E5AA24]" />
                      <h3 className="font-display text-sm font-bold text-[#0B1F46]">
                        Announce Ride (&ldquo;I am going&rdquo;)
                      </h3>
                    </div>
                    <span className="rounded-md bg-[#0B1F46] px-2 py-0.5 text-[10px] font-semibold text-[#E5AA24]">
                      Visible 1 hr · Auto-deletes
                    </span>
                  </div>
                  <p className="text-xs text-slate-600">
                    Share your route so registered customers can book for up to 1 hour. Expires automatically after 1 hour unless renewed.
                  </p>

                  <DistanceRoutePicker
                    from={riderFrom}
                    to={riderTo}
                    onFromChange={setRiderFrom}
                    onToChange={setRiderTo}
                    role="provider"
                    onRouteChange={setRiderRoute}
                    compact
                  />

                  {acct.vehicle.category === "car" && (
                    <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs">
                      <span className="font-medium text-slate-700">Available seats</span>
                      <div className="inline-flex gap-1">
                        {[1, 2, 3].map((n) => (
                          <button
                            key={n}
                            type="button"
                            onClick={() => setRiderSeats(n)}
                            className={cn(
                              "rounded-md px-2.5 py-1 font-semibold",
                              riderSeats === n ? "bg-[#0B1F46] text-white" : "bg-slate-100 text-slate-700",
                            )}
                          >
                            {n}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div>
                    <label htmlFor="rider-announce-msg" className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      Announcement message for customers
                    </label>
                    <Input
                      id="rider-announce-msg"
                      value={announceMsg}
                      onChange={(e) => setAnnounceMsg(e.target.value)}
                      placeholder="I am going from ... to ..., if anyone is available"
                      maxLength={240}
                      className="h-10 text-xs sm:text-sm"
                    />
                  </div>

                  {actionError && (
                    <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700" role="alert">
                      {actionError}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="text-xs text-slate-600">
                      {riderRoute?.withinLimit && riderPerSeat > 0 ? (
                        <span>
                          Estimated share: <strong className="text-[#0B1F46]">Rs. {riderPerSeat} / seat</strong>
                        </span>
                      ) : (
                        <span>Set From &amp; To to announce</span>
                      )}
                    </div>
                    <Button
                      type="button"
                      variant="brand"
                      size="sm"
                      disabled={busyAction || !riderFrom || !riderTo || !riderRoute?.withinLimit}
                      onClick={postAnnouncement}
                    >
                      <Megaphone className="size-3.5 text-[#E5AA24]" />
                      Announce for 1 hour
                    </Button>
                  </div>
                </div>

                {/* Rider's Active Announcements + Renew */}
                {myActiveAnnouncements.length > 0 ? (
                  <div className="space-y-2">
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Your active announcements ({myActiveAnnouncements.length})
                    </p>
                    {myActiveAnnouncements.map((ann) => (
                      <div key={ann.id} className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <p className="font-semibold text-slate-900">
                              {ann.from.name} → {ann.to.name} ({ann.distanceKm} km)
                            </p>
                            <p className="mt-0.5 text-slate-700">&ldquo;{ann.message}&rdquo;</p>
                            <p className="mt-1 flex items-center gap-1.5 font-mono text-[11px] font-semibold text-emerald-800">
                              <Clock className="size-3" />
                              Deletes automatically in {formatCountdown(ann.expiresAt, now)} · {ann.seatsAvailable}/{ann.seatsTotal} seat(s) open
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={busyAction}
                              onClick={() => renewMyAnnouncement(ann.id)}
                            >
                              <RefreshCw className="size-3" />
                              Renew (1 hr)
                            </Button>
                            <button
                              type="button"
                              aria-label="Delete announcement"
                              onClick={() => deleteMyAnnouncement(ann.id)}
                              className="rounded-lg border border-slate-200 bg-white p-2 text-slate-500 hover:border-red-300 hover:text-red-600"
                            >
                              <Trash2 className="size-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  lastAnnouncedDraft && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs">
                      <div>
                        <p className="font-semibold text-amber-950">Announcement expired &amp; deleted after 1 hour</p>
                        <p className="text-amber-800">
                          {lastAnnouncedDraft.from.name} → {lastAnnouncedDraft.to.name}
                        </p>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="warning"
                        disabled={busyAction}
                        onClick={() => renewMyAnnouncement(lastAnnouncedDraft.expiredId)}
                      >
                        <RefreshCw className="size-3.5" />
                        Renew again (1 hr)
                      </Button>
                    </div>
                  )
                )}

                {/* Active customer bookings (auto-cancel after 1 hr) */}
                {riderActiveBookings.length > 0 && (
                  <div className="space-y-2 rounded-xl border border-slate-200 bg-[#0B1F46] p-3.5 text-white">
                    <p className="text-xs font-semibold text-[#E5AA24]">Confirmed Customer Bookings (1 hr validity)</p>
                    {riderActiveBookings.map((b) => (
                      <div key={b.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white/10 p-2.5 text-xs">
                        <div>
                          <p className="font-semibold">
                            {b.customerName} · {b.from.name} → {b.to.name}
                          </p>
                          <p className="text-white/80">
                            {b.seats} seat(s) · Rs. {b.totalContribution} · OTP <span className="font-mono font-bold text-[#E5AA24]">{b.otp}</span> · Auto-cancels in{" "}
                            <span className="font-mono font-bold">{formatCountdown(b.expiresAt, now)}</span>
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <Button type="button" size="sm" variant="warning" onClick={() => startArrivalRing()}>
                            <BellRing className="size-3" />
                            Ring
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="border-white/20 bg-white/10 text-white hover:bg-white/20 hover:text-white"
                            onClick={() => cancelBooking(b.id)}
                          >
                            Cancel
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="min-w-0 space-y-4 lg:col-span-5">
                <div className="relative hidden overflow-hidden rounded-2xl border border-[#0B1F46]/15 bg-[#0B1F46] lg:block lg:h-[260px]">
                  <MediaFrame
                    src={acct.vehicle.category === "bike" ? riderBikeImg.src : carpoolCabinImg.src}
                    alt="Registered student ride provider vehicle"
                    fallbackTitle="Rider Mode Active"
                    className="h-full w-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#0B1F46]/90 via-[#0B1F46]/30 to-transparent" />
                  <div className="absolute inset-x-0 bottom-0 space-y-1 p-5 text-white">
                    <p className="text-xs font-semibold text-[#E5AA24]">Active Rider Profile</p>
                    <p className="font-display text-lg font-bold">
                      {acct.vehicle.makeModel} · {acct.vehicle.plate}
                    </p>
                    <p className="text-xs text-white/80">
                      Announcements stay visible to registered customers for 1 hour and can be renewed anytime.
                    </p>
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-4 text-xs">
                  <p className="font-display text-sm font-bold text-[#0B1F46]">Rider Rules &amp; Full Console</p>
                  <ul className="mt-2 space-y-1.5 text-slate-600">
                    <li>• Announcements are visible to registered customers for 1 hour, then auto-deleted.</li>
                    <li>• Use &ldquo;Renew (1 hr)&rdquo; anytime to keep your route live.</li>
                    <li>• Accepted bookings remain valid for 1 hour before auto-cancelling.</li>
                  </ul>
                  <Button asChild size="sm" variant="brand" className="mt-3 w-full">
                    <Link href="/rider">Open full Rider workspace</Link>
                  </Button>
                </div>
              </div>
            </div>
          )}

          {/* CUSTOMER / PASSENGER RIDE TAB */}
          {tab === "ride" && acct.activeMode === "passenger" && (
            <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12 lg:gap-6">
              <div className="min-w-0 space-y-4 rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-6 lg:col-span-7">
                {activeBooking ? (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800">
                        <Check className="size-3.5" />
                        Booking confirmed · Valid up to 1 hr
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-lg bg-[#0B1F46] px-2.5 py-1 font-mono text-xs font-bold text-[#E5AA24]">
                        <Clock className="size-3.5" />
                        Auto-cancels in {formatCountdown(activeBooking.expiresAt, now)}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-slate-900 text-white">
                          {activeBooking.vehicleCategory === "bike" ? <Bike className="size-5" /> : <Car className="size-5" />}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate font-display text-base font-bold text-slate-900">{activeBooking.riderName}</p>
                          <p className="truncate text-xs text-slate-600">
                            {activeBooking.vehicleModel} · {activeBooking.plate} ({activeBooking.vehicleColor})
                          </p>
                        </div>
                      </div>
                      <a
                        href={`tel:${activeBooking.riderPhone.replace(/\s+/g, "")}`}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-700"
                      >
                        <PhoneCall className="size-3.5" />
                        Call {activeBooking.riderPhone}
                      </a>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-3">
                      <div className="rounded-xl border border-slate-200 p-2.5">
                        <p className="text-[11px] text-slate-500">Route ({activeBooking.distanceKm} km)</p>
                        <p className="mt-0.5 truncate font-semibold text-slate-900">
                          {activeBooking.from.name} → {activeBooking.to.name}
                        </p>
                      </div>
                      <div className="rounded-xl border border-slate-200 p-2.5">
                        <p className="text-[11px] text-slate-500">Petrol Share</p>
                        <p className="mt-0.5 font-mono font-bold text-slate-900">
                          Rs. {activeBooking.totalContribution} ({activeBooking.seats} seat)
                        </p>
                      </div>
                      <div className="col-span-2 rounded-xl border border-emerald-200 bg-emerald-50 p-2.5 sm:col-span-1">
                        <p className="text-[11px] text-emerald-700">Pickup OTP</p>
                        <p className="mt-0.5 font-mono text-base font-bold tracking-widest text-emerald-950">{activeBooking.otp}</p>
                      </div>
                    </div>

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
                      {quickReply && <span className="text-xs font-semibold text-emerald-700">Sent: &ldquo;{quickReply}&rdquo;</span>}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl bg-[#0B1F46] p-3.5 text-white">
                      <div className="min-w-0 text-xs">
                        <p className="font-semibold text-[#E5AA24]">1-Hour Booking Window</p>
                        <p className="truncate text-white/80">Booking cancels automatically after 1 hour if the trip hasn&apos;t started.</p>
                      </div>
                      <div className="flex items-center gap-2">
                        {ringing ? (
                          <Button type="button" size="sm" variant="destructive" onClick={handleAcknowledgeArrival}>
                            <VolumeX className="size-3.5" />
                            Stop ring
                          </Button>
                        ) : (
                          <Button type="button" size="sm" variant="warning" onClick={() => startArrivalRing()}>
                            <BellRing className="size-3.5" />
                            Test ring
                          </Button>
                        )}
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={busyAction}
                          className="border-white/20 bg-white/10 text-white hover:bg-white/20 hover:text-white"
                          onClick={() => cancelBooking(activeBooking.id)}
                        >
                          Cancel booking
                        </Button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3.5">
                    {recentAutoCancelled && (
                      <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                        <strong>Previous booking auto-cancelled:</strong> Your booking ({recentAutoCancelled.from.name} →{" "}
                        {recentAutoCancelled.to.name}) expired after the 1-hour limit. You can book a new ride below.
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="font-display text-xl font-bold tracking-tight text-slate-900">Plan your route</h2>
                          <span className="rounded-md bg-[#F5F7FB] px-2 py-0.5 text-[11px] font-semibold text-[#0B1F46]">
                            Quetta · Max 30 KM
                          </span>
                        </div>
                        <p className="text-xs text-slate-500">
                          Enter your distance-to-distance route or tap Live GPS only when you want to share your location.
                        </p>
                      </div>
                      <div className="inline-flex rounded-xl bg-slate-100 p-1" role="group" aria-label="Vehicle">
                        <button
                          type="button"
                          onClick={() => {
                            setRideMode("bike");
                            setCustSeats(1);
                          }}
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

                    {/* Clean Distance-to-Distance Picker (no multiple place list shown by default) */}
                    <DistanceRoutePicker
                      from={custFrom}
                      to={custTo}
                      onFromChange={setCustFrom}
                      onToChange={setCustTo}
                      role="passenger"
                      onRouteChange={setCustRoute}
                    />

                    {rideMode === "car" && (
                      <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
                        <span className="font-medium text-slate-700">Seats needed</span>
                        <div className="inline-flex gap-1">
                          {[1, 2, 3].map((n) => (
                            <button
                              key={n}
                              type="button"
                              onClick={() => setCustSeats(n)}
                              className={cn(
                                "rounded-md px-2.5 py-1 font-semibold",
                                custSeats === n ? "bg-[#0B1F46] text-white" : "bg-white text-slate-700",
                              )}
                            >
                              {n}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {actionError && (
                      <p className="rounded-xl bg-red-50 px-3 py-2 text-xs text-red-700" role="alert">
                        {actionError}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#0B1F46] p-3.5 text-white sm:p-4">
                      <div>
                        <p className="text-xs text-[#E5AA24]">
                          {custFrom && custTo && custRoute
                            ? `${custRoute.distanceKm} km · Valid for 1 hr after booking`
                            : "Choose From & To to calculate petrol share"}
                        </p>
                        <p className="mt-0.5 font-display text-xl font-bold tabular-nums sm:text-2xl">
                          {perSeat > 0 ? `Rs. ${perSeat} / seat` : "Rs. —"}
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="warning"
                        size="default"
                        disabled={busyAction || !custFrom || !custTo || !custRoute?.withinLimit || perSeat <= 0}
                        onClick={() => bookRouteOrAnnouncement({ seats: rideMode === "bike" ? 1 : custSeats })}
                      >
                        Book ride (1 hr hold)
                      </Button>
                    </div>
                  </div>
                )}
              </div>

              {/* Right Column: Live Rider "I am going" Announcements (1-hour auto-expiry) */}
              <div className="min-w-0 space-y-3 lg:col-span-5">
                <div className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Megaphone className="size-4 text-[#E5AA24]" />
                      <h3 className="font-display text-base font-bold text-[#0B1F46]">
                        Rider Announcements
                      </h3>
                    </div>
                    <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                      {visibleAnnouncements.length} live
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    Riders going your way post here for registered customers. Each announcement stays visible for 1 hour and deletes automatically.
                  </p>

                  {visibleAnnouncements.length === 0 ? (
                    <div className="mt-3 rounded-xl border border-dashed border-slate-200 bg-slate-50 p-4 text-center text-xs text-slate-500">
                      <p className="font-medium text-slate-700">No live announcements right now.</p>
                      <p className="mt-1">
                        Riders can announce &ldquo;I am going&rdquo; from Rider Mode.
                      </p>
                    </div>
                  ) : (
                    <ul className="mt-3 space-y-2.5">
                      {visibleAnnouncements.map((ann) => (
                        <li key={ann.id} className="rounded-xl border border-slate-200 bg-slate-50/80 p-3 text-xs">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="font-semibold text-slate-900">
                                {ann.riderName} · {ann.vehicleModel} ({ann.plate})
                              </p>
                              <p className="mt-0.5 text-slate-700">&ldquo;{ann.message}&rdquo;</p>
                            </div>
                            <span className="shrink-0 font-mono text-sm font-bold text-emerald-700">
                              Rs. {ann.perSeatContribution}
                            </span>
                          </div>
                          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 pt-2">
                            <span className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-600">
                              <Clock className="size-3 text-[#E5AA24]" />
                              {formatCountdown(ann.expiresAt, now)} left · {ann.seatsAvailable} seat(s)
                            </span>
                            <Button
                              type="button"
                              size="sm"
                              variant="brand"
                              disabled={busyAction || ann.seatsAvailable < 1 || Boolean(activeBooking)}
                              onClick={() => bookRouteOrAnnouncement({ announcement: ann, seats: 1 })}
                            >
                              {ann.seatsAvailable < 1 ? "Full" : "Book (1 hr)"}
                            </Button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="rounded-2xl border border-[#0B1F46]/15 bg-[#0B1F46] p-4 text-xs text-white">
                  <p className="font-semibold text-[#E5AA24]">Need full verified dispatch?</p>
                  <p className="mt-1 text-white/80">
                    Sign in with your verified BUITEMS account to access live Ride Now dispatch and scheduled campus rides.
                  </p>
                  <div className="mt-3 flex gap-2">
                    <Button asChild size="sm" variant="warning">
                      <Link href="/passenger/request">Open live dispatch</Link>
                    </Button>
                    <Button asChild size="sm" variant="outline" className="border-white/20 bg-white/10 text-white hover:bg-white/20 hover:text-white">
                      <Link href="/passenger/rides">All rides</Link>
                    </Button>
                  </div>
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
            <div className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-12 lg:gap-6">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:col-span-8">
                {[
                  ["01.", "Verified Campus IDs", "Every student and staff account is checked against a CMS or employee ID and encrypted CNIC."],
                  ["02.", "4-Digit Trip OTPs", "Passengers hold private pickup and drop-off codes so trips start and settle only in person."],
                  ["03.", "1-Hour Auto-Expiry", "Rider announcements auto-delete after 1 hour (renewable), and confirmed bookings auto-cancel after 1 hour."],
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
            <div className="mx-auto w-full min-w-0 max-w-5xl space-y-4">
              {/* Row 1: Student Roles & Profile + Workspaces & About URS */}
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <div className="flex min-w-0 flex-col justify-between overflow-hidden rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-6">
                  <div className="min-w-0 space-y-3.5">
                    <div>
                      <h2 className="font-display text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
                        Your Student Account &amp; Roles
                      </h2>
                      <p className="mt-1 text-xs text-slate-600 sm:text-sm">
                        Manage your student identity, switch between Customer and Rider anytime, and customize your profile details.
                      </p>
                    </div>

                    {/* Profile Display Name & Phone */}
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <div className="min-w-0">
                        <label htmlFor="acct-name" className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                          Display Name
                        </label>
                        <Input
                          id="acct-name"
                          value={acct.displayName}
                          onChange={(e) => updateAcct((prev) => ({ ...prev, displayName: e.target.value }))}
                          placeholder="Your name"
                          maxLength={60}
                          className="h-9 text-xs sm:text-sm"
                        />
                      </div>
                      <div className="min-w-0">
                        <label htmlFor="acct-phone" className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                          Phone Number
                        </label>
                        <Input
                          id="acct-phone"
                          value={acct.phone}
                          onChange={(e) => updateAcct((prev) => ({ ...prev, phone: e.target.value }))}
                          placeholder="+92 300 ..."
                          maxLength={24}
                          className="h-9 text-xs sm:text-sm"
                        />
                      </div>
                    </div>

                    {/* Role Choice Selector */}
                    <div className="grid grid-cols-3 gap-2">
                      {(
                        [
                          { id: "passenger", label: "Customer", sub: "Book rides", icon: UserRound, active: acct.hasPassenger && !acct.hasRider },
                          { id: "rider", label: "Rider", sub: "Bike / Car", icon: Bike, active: !acct.hasPassenger && acct.hasRider },
                          { id: "both", label: "Both", sub: "Switch mode", icon: Repeat, active: hasBoth },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => chooseRolePreset(opt.id)}
                          className={cn(
                            "flex min-w-0 flex-col items-start rounded-xl border p-2.5 text-left transition-colors",
                            opt.active
                              ? "border-emerald-600 bg-emerald-50 text-emerald-950"
                              : "border-slate-200 bg-white text-slate-700 hover:border-slate-400",
                          )}
                        >
                          <opt.icon className={cn("size-4 shrink-0", opt.active ? "text-emerald-700" : "text-slate-500")} />
                          <span className="mt-1 w-full truncate text-xs font-semibold">{opt.label}</span>
                          <span className="w-full truncate text-[11px] text-slate-500">{opt.sub}</span>
                        </button>
                      ))}
                    </div>

                    {/* Register Bike / Switch Rider card under Account */}
                    {!acct.hasRider ? (
                      <button
                        type="button"
                        onClick={() => setRiderModalOpen(true)}
                        className="flex w-full min-w-0 items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-left transition-colors hover:border-emerald-400"
                      >
                        <span className="flex min-w-0 flex-1 items-center gap-2.5">
                          <PlusCircle className="size-4 shrink-0 text-emerald-700" />
                          <span className="min-w-0">
                            <span className="block text-xs font-bold text-emerald-950">Got a bike or car? Register as Rider</span>
                            <span className="block text-[11px] text-emerald-800">Add vehicle under your existing booking account</span>
                          </span>
                        </span>
                        <ArrowRight className="size-4 shrink-0 text-emerald-700" />
                      </button>
                    ) : (
                      <div className="flex min-w-0 items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs">
                        <div className="min-w-0 flex-1">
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
                          className="shrink-0"
                          onClick={() => switchMode(acct.activeMode === "rider" ? "passenger" : "rider")}
                        >
                          <ArrowLeftRight className="size-3.5 text-emerald-600" />
                          Switch
                        </Button>
                      </div>
                    )}
                  </div>

                  <div className="mt-4 grid grid-cols-2 gap-2.5">
                    <Button asChild variant="brand" size="default" className="min-w-0">
                      <Link href="/register">Create account</Link>
                    </Button>
                    <Button asChild variant="outline" size="default" className="min-w-0">
                      <Link href="/login">Sign in</Link>
                    </Button>
                  </div>
                </div>

                {/* Direct Workspaces & Professional About URS Card */}
                <div className="flex min-w-0 flex-col justify-between overflow-hidden rounded-2xl border border-[#0B1F46]/15 bg-[#0B1F46] p-4 text-white sm:p-6">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#E5AA24]">Direct workspace links</p>
                    <h3 className="mt-1 font-display text-xl font-bold">Open your dashboard</h3>
                    <p className="mt-1 text-xs leading-relaxed text-white/80 sm:text-sm">
                      Signed-in students can jump straight to Passenger booking, Rider bike registration, or switch anytime.
                    </p>
                    <div className="mt-3.5 space-y-2">
                      {[
                        { href: "/passenger", label: "Passenger (Customer) workspace", desc: "Ride now, search & bookings" },
                        { href: "/rider/vehicles/new", label: "Register Bike / Car as Rider", desc: "Add vehicle under your existing account" },
                        { href: "/rider", label: "Ride provider workspace", desc: "Go online, announce & offer rides" },
                      ].map((item) => (
                        <Link
                          key={item.href}
                          href={item.href}
                          className="flex min-w-0 items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/5 px-3.5 py-2 text-sm transition-colors hover:border-[#E5AA24]/40 hover:bg-white/10"
                        >
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-semibold text-white">{item.label}</span>
                            <span className="block truncate text-xs text-white/65">{item.desc}</span>
                          </span>
                          <ArrowRight className="size-4 shrink-0 text-[#E5AA24]" />
                        </Link>
                      ))}
                    </div>
                  </div>

                  {/* Professional About University Ride Sharing Section inside Account */}
                  <Link
                    href="/about"
                    className="mt-4 flex min-w-0 items-center justify-between gap-3 rounded-xl border border-[#E5AA24]/30 bg-white/10 p-3.5 transition-colors hover:border-[#E5AA24] hover:bg-white/15"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-white p-1">
                        <AppLogo variant="mark" size="xs" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="flex items-center gap-1.5 text-xs font-bold text-[#E5AA24]">
                          <Info className="size-3.5 shrink-0" />
                          <span className="truncate">About University Ride Sharing</span>
                        </p>
                        <p className="mt-0.5 text-xs leading-snug text-white/80">
                          Official BUITEMS pilot, mission, fuel-sharing rules &amp; Quetta 30 KM standards
                        </p>
                      </div>
                    </div>
                    <ArrowRight className="size-4 shrink-0 text-[#E5AA24]" />
                  </Link>
                </div>
              </div>

              {/* Row 2: All Settings Consolidated inside Account */}
              <div id="account-settings" className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                {/* Notification & Arrival Ring Settings directly inline in Account */}
                <NotificationSettingsPanel compact />

                {/* Ride, GPS Privacy & App Preferences */}
                <div className="min-w-0 overflow-hidden rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                    <div className="min-w-0">
                      <h3 className="flex items-center gap-2 font-display text-base font-bold text-slate-900">
                        <Settings className="size-4 shrink-0 text-[#E5AA24]" />
                        <span className="truncate">Ride, Location &amp; App Settings</span>
                      </h3>
                      <p className="text-xs text-slate-500">
                        Configure default transport, payment method, and GPS privacy.
                      </p>
                    </div>
                  </div>

                  <div className="mt-3.5 divide-y divide-slate-100 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-3 pb-3">
                      <div className="flex min-w-0 flex-1 items-start gap-2.5">
                        <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-700">
                          <Bike className="size-4" />
                        </span>
                        <div className="min-w-0">
                          <p className="font-medium text-slate-900">Default vehicle</p>
                          <p className="text-xs text-slate-500">Used when opening Ride planner</p>
                        </div>
                      </div>
                      <div className="inline-flex shrink-0 rounded-xl bg-slate-100 p-1">
                        {(["bike", "car"] as const).map((mode) => (
                          <button
                            key={mode}
                            type="button"
                            onClick={() => {
                              setRideMode(mode);
                              updateAcct((prev) => ({ ...prev, prefs: { ...prev.prefs, defaultVehicle: mode } }));
                            }}
                            className={cn(
                              "rounded-lg px-3 py-1 text-xs font-semibold capitalize transition-colors",
                              acct.prefs.defaultVehicle === mode ? "bg-white text-slate-900 shadow-xs" : "text-slate-600",
                            )}
                          >
                            {mode}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 py-3">
                      <div className="flex min-w-0 flex-1 items-start gap-2.5">
                        <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-700">
                          <Banknote className="size-4" />
                        </span>
                        <div className="min-w-0">
                          <p className="font-medium text-slate-900">Default payment</p>
                          <p className="text-xs text-slate-500">Preferred petrol contribution method</p>
                        </div>
                      </div>
                      <div className="inline-flex shrink-0 rounded-xl bg-slate-100 p-1">
                        {(
                          [
                            { id: "cash", label: "Cash" },
                            { id: "digital", label: "Easypaisa" },
                          ] as const
                        ).map((pm) => (
                          <button
                            key={pm.id}
                            type="button"
                            onClick={() =>
                              updateAcct((prev) => ({ ...prev, prefs: { ...prev.prefs, defaultPayment: pm.id } }))
                            }
                            className={cn(
                              "rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors",
                              acct.prefs.defaultPayment === pm.id ? "bg-white text-slate-900 shadow-xs" : "text-slate-600",
                            )}
                          >
                            {pm.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 py-3">
                      <div className="flex min-w-0 flex-1 items-start gap-2.5">
                        <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-700">
                          <MapPin className="size-4" />
                        </span>
                        <div className="min-w-0">
                          <p className="font-medium text-slate-900">Live GPS sharing</p>
                          <p className="text-xs text-slate-500">
                            Only activates when you tap Live GPS or Live track
                          </p>
                        </div>
                      </div>
                      <span className="shrink-0 rounded-md bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
                        On-demand
                      </span>
                    </div>

                    <div className="flex items-start gap-2.5 pt-3">
                      <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-700">
                        <Smartphone className="size-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="font-medium text-slate-900">1-Hour auto-expiry &amp; distance limit</p>
                        <p className="text-xs leading-relaxed text-slate-500">
                          Announcements delete after 1 hr · Bookings auto-cancel after 1 hr · Max 30 KM
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </main>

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
