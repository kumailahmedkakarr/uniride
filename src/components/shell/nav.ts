import {
  LayoutDashboard, Users, GraduationCap, BriefcaseBusiness, Car, Receipt, Route, CalendarCheck, Percent, AlertCircle, CreditCard,
  Wallet, Building2, MapPinned, MessageSquareWarning, Siren, BarChart3, Bell, Settings, ShieldCheck, ScrollText, PlusCircle, Bike,
  Inbox, Navigation, TrendingUp, History, Star, LifeBuoy, UserRound, Search, ListChecks, BookmarkCheck, Repeat, PhoneCall, Home, Zap, Power, Radar,
} from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  mobile?: boolean; // shown as a direct button in the 5-button bottom bar
  section?: string; // starts a new labelled group in the sidebar
  short?: string; // bottom-bar label
}

/** Full-screen, map-first pages: the shell drops its padding and page width. */
export const IMMERSIVE = ["/passenger/request", "/rider/online"];

export const ADMIN_NAV: NavItem[] = [
  { section: "Operations", href: "/admin", label: "Overview", short: "Home", icon: LayoutDashboard, mobile: true },
  { href: "/admin/users", label: "Users Management", short: "Users", icon: Users, mobile: true },
  { section: "Verification", href: "/admin/verification/students", label: "Student Verification", icon: GraduationCap },
  { href: "/admin/verification/staff", label: "Staff Verification", icon: BriefcaseBusiness },
  { href: "/admin/vehicles", label: "Vehicle Management", short: "Vehicles", icon: Car, mobile: true },
  { href: "/admin/registration-payments", label: "Vehicle Registration Payments", icon: Receipt },
  { section: "Rides", href: "/admin/rides", label: "Ride Management", icon: Route },
  { href: "/admin/bookings", label: "Booking Management", icon: CalendarCheck },
  { section: "Finance", href: "/admin/commission", label: "Commission Management", icon: Percent },
  { href: "/admin/dues", label: "Driver Outstanding Dues", icon: AlertCircle },
  { href: "/admin/payments", label: "Payment Transactions", icon: CreditCard },
  { href: "/admin/wallets", label: "Wallet Management", icon: Wallet },
  { section: "Safety & setup", href: "/admin/service-area", label: "Live Location & Service Area", icon: Radar },
  { href: "/admin/campuses", label: "Campuses Management", icon: Building2 },
  { href: "/admin/routes", label: "Route Management", icon: MapPinned },
  { href: "/admin/complaints", label: "Complaints and Disputes", icon: MessageSquareWarning },
  { href: "/admin/emergency", label: "Emergency Monitoring", short: "SOS", icon: Siren, mobile: true },
  { href: "/admin/reports", label: "Reports and Analytics", icon: BarChart3 },
  { href: "/admin/notifications", label: "Notifications", icon: Bell },
  { href: "/admin/settings", label: "System Settings", short: "Settings", icon: Settings, mobile: true },
  { href: "/admin/roles", label: "Admin Roles and Permissions", icon: ShieldCheck },
  { href: "/admin/audit", label: "Audit Logs", icon: ScrollText },
];

export const RIDER_NAV: NavItem[] = [
  { section: "Drive", href: "/rider", label: "Dashboard", short: "Home", icon: LayoutDashboard, mobile: true },
  { href: "/rider/online", label: "Go Online", short: "Drive", icon: Power, mobile: true },
  { href: "/rider/active", label: "Active Ride", short: "Active", icon: Car, mobile: true },
  { href: "/rider/requests", label: "Booking Requests", short: "Requests", icon: Inbox, mobile: true },
  { href: "/rider/offer", label: "Offer a Ride", icon: Navigation },
  { href: "/rider/rides", label: "My Rides", icon: Route },
  { section: "Vehicles", href: "/rider/vehicles", label: "My Vehicles", icon: Bike },
  { href: "/rider/vehicles/new", label: "Register Vehicle", icon: PlusCircle },
  { section: "Money", href: "/rider/earnings", label: "Earnings", icon: TrendingUp },
  { href: "/rider/commission", label: "Commission & Dues", icon: Percent },
  { href: "/rider/wallet", label: "Wallet", icon: Wallet },
  { href: "/rider/transactions", label: "Transactions", icon: CreditCard },
  { section: "Account", href: "/rider/history", label: "Ride History", icon: History },
  { href: "/rider/ratings", label: "Ratings", icon: Star },
  { href: "/rider/notifications", label: "Notifications", icon: Bell },
  { href: "/rider/safety", label: "Safety Center", icon: ShieldCheck },
  { href: "/rider/profile", label: "Profile", short: "Profile", icon: UserRound, mobile: true },
  { href: "/rider/support", label: "Support", icon: LifeBuoy },
];

export const PASSENGER_NAV: NavItem[] = [
  { section: "Travel", href: "/passenger", label: "Home", short: "Home", icon: Home, mobile: true },
  { href: "/passenger/request", label: "Ride Now", short: "Ride", icon: Zap, mobile: true },
  { href: "/passenger/find", label: "Find a Ride", short: "Find", icon: Search, mobile: true },
  { href: "/passenger/rides", label: "Available Rides", icon: ListChecks },
  { href: "/passenger/bookings", label: "My Bookings", short: "Trips", icon: BookmarkCheck, mobile: true },
  { href: "/passenger/active", label: "Active Ride", icon: Navigation },
  { section: "Places & money", href: "/passenger/payments", label: "Payment History", icon: CreditCard },
  { href: "/passenger/locations", label: "Saved Locations", icon: MapPinned },
  { href: "/passenger/commute", label: "Regular Commute", icon: Repeat },
  { section: "Account", href: "/passenger/ratings", label: "Ratings", icon: Star },
  { href: "/passenger/notifications", label: "Notifications", icon: Bell },
  { href: "/passenger/emergency-contacts", label: "Emergency Contacts", icon: PhoneCall },
  { href: "/passenger/safety", label: "Safety Center", icon: ShieldCheck },
  { href: "/passenger/profile", label: "Profile", short: "Profile", icon: UserRound, mobile: true },
  { href: "/passenger/support", label: "Support", icon: LifeBuoy },
];

export const NAVS = { admin: ADMIN_NAV, rider: RIDER_NAV, passenger: PASSENGER_NAV } as const;
export type Area = keyof typeof NAVS;
