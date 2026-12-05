"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Menu, LogOut, CarFront, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { NAVS, type Area } from "./nav";
import { NotificationBell } from "./notification-bell";

const AREA_LABEL: Record<Area, string> = { admin: "Admin Control Center", rider: "Ride Provider", passenger: "Passenger" };
const AREA_ACCENT: Record<Area, string> = { admin: "bg-slate-900", rider: "bg-emerald-600", passenger: "bg-sky-600" };

function isActive(path: string, href: string, root: string) {
  return href === root ? path === root : path === href || path.startsWith(href + "/");
}

export function DashboardShell({ area, userName, switchTo, notificationsHref, userId, children, banner }: {
  area: Area;
  userName: string;
  userId: string;
  switchTo: { href: string; label: string }[];
  notificationsHref: string;
  banner?: React.ReactNode;
  children: React.ReactNode;
}) {
  const path = usePathname();
  const nav = NAVS[area];
  const root = `/${area}`;
  const [moreOpen, setMoreOpen] = useState(false);

  const links = (onClick?: () => void) =>
    nav.map((item) => {
      const active = isActive(path, item.href, root);
      return (
        <Link key={item.href} href={item.href} onClick={onClick} aria-current={active ? "page" : undefined}
          className={cn("flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors",
            active ? "bg-emerald-50 text-emerald-800" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900")}>
          <item.icon className="size-4 shrink-0" />
          <span className="truncate">{item.label}</span>
        </Link>
      );
    });

  return (
    <div className="min-h-dvh bg-slate-50">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-slate-200 bg-white lg:flex">
        <div className="flex h-16 items-center gap-2 border-b border-slate-200 px-5">
          <span className={cn("grid size-8 place-items-center rounded-lg text-white", AREA_ACCENT[area])}><CarFront className="size-4" /></span>
          <div className="leading-tight">
            <p className="text-sm font-bold text-slate-900">URS</p>
            <p className="text-[11px] text-slate-500">{AREA_LABEL[area]}</p>
          </div>
        </div>
        <nav className="flex-1 space-y-0.5 overflow-y-auto p-3" aria-label={`${AREA_LABEL[area]} navigation`}>{links()}</nav>
        <div className="space-y-1 border-t border-slate-200 p-3">
          {switchTo.map((s) => (
            <Link key={s.href} href={s.href} className="block rounded-xl px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100">↔ {s.label}</Link>
          ))}
          <form action="/auth/signout" method="post">
            <button className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100"><LogOut className="size-4" />Sign out</button>
          </form>
        </div>
      </aside>

      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-slate-200 bg-white/90 px-4 backdrop-blur sm:px-6">
          <div className="flex items-center gap-2 lg:hidden">
            <span className={cn("grid size-8 place-items-center rounded-lg text-white", AREA_ACCENT[area])}><CarFront className="size-4" /></span>
            <span className="text-sm font-bold">URS · {AREA_LABEL[area]}</span>
          </div>
          <div className="hidden text-sm text-slate-500 lg:block">Signed in as <span className="font-medium text-slate-800">{userName}</span></div>
          <div className="flex items-center gap-1">
            <NotificationBell userId={userId} href={notificationsHref} />
          </div>
        </header>
        {banner}
        <main className="mx-auto max-w-7xl px-4 py-6 pb-28 sm:px-6 lg:pb-10">{children}</main>
      </div>

      {/* Mobile bottom navigation */}
      <nav className="fixed inset-x-0 bottom-0 z-30 flex border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] lg:hidden" aria-label="Primary">
        {nav.filter((n) => n.mobile).map((item) => {
          const active = isActive(path, item.href, root);
          return (
            <Link key={item.href} href={item.href} className={cn("flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] font-medium", active ? "text-emerald-700" : "text-slate-500")}>
              <item.icon className="size-5" />
              <span className="max-w-[72px] truncate">{item.label.split(" ")[0]}</span>
            </Link>
          );
        })}
        <button onClick={() => setMoreOpen(true)} className="flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] font-medium text-slate-500">
          <Menu className="size-5" />More
        </button>
      </nav>

      {moreOpen && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="absolute inset-0 bg-slate-900/40" onClick={() => setMoreOpen(false)} />
          <div className="absolute inset-x-0 bottom-0 max-h-[80vh] overflow-y-auto rounded-t-3xl bg-white p-4">
            <div className="mb-2 flex items-center justify-between">
              <p className="font-semibold">Menu</p>
              <button onClick={() => setMoreOpen(false)} aria-label="Close menu" className="p-1"><X className="size-5" /></button>
            </div>
            <div className="grid gap-0.5">{links(() => setMoreOpen(false))}</div>
            <div className="mt-3 border-t pt-3">
              {switchTo.map((s) => (
                <Link key={s.href} href={s.href} className="block rounded-xl px-3 py-2 text-sm font-medium text-slate-700">↔ {s.label}</Link>
              ))}
              <form action="/auth/signout" method="post"><button className="w-full rounded-xl px-3 py-2 text-left text-sm font-medium text-slate-700">Sign out</button></form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
