"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Menu, LogOut, CarFront, X, ArrowLeftRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { NAVS, IMMERSIVE, type Area } from "./nav";
import { NotificationBell } from "./notification-bell";

const AREA_LABEL: Record<Area, string> = { admin: "Admin", rider: "Rider", passenger: "Passenger" };
const AREA_ACCENT: Record<Area, string> = { admin: "bg-slate-900", rider: "bg-emerald-600", passenger: "bg-emerald-600" };

function isActive(path: string, href: string, root: string) {
  return href === root ? path === root : path === href || path.startsWith(href + "/");
}

function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");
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
  const immersive = IMMERSIVE.includes(path);

  const links = (onClick?: () => void) =>
    nav.map((item, i) => {
      const active = isActive(path, item.href, root);
      return (
        <div key={item.href}>
          {item.section && <p className={cn("px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400", i > 0 && "pt-4")}>{item.section}</p>}
          <Link href={item.href} onClick={onClick} aria-current={active ? "page" : undefined}
            className={cn("flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors",
              active ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900")}>
            <item.icon className="size-4 shrink-0" />
            <span className="truncate">{item.label}</span>
          </Link>
        </div>
      );
    });

  const accountFooter = (onClick?: () => void) => (
    <>
      {switchTo.map((s) => (
        <Link key={s.href} href={s.href} onClick={onClick} className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100">
          <ArrowLeftRight className="size-4" />{s.label}
        </Link>
      ))}
      <form action="/auth/signout" method="post">
        <button className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100"><LogOut className="size-4" />Sign out</button>
      </form>
    </>
  );

  return (
    <div className={cn("bg-slate-50", immersive ? "h-dvh overflow-hidden" : "min-h-dvh")}>
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-slate-200 bg-white lg:flex">
        <Link href={root} className="flex h-16 items-center gap-2.5 border-b border-slate-200 px-5">
          <span className={cn("grid size-9 place-items-center rounded-xl text-white", AREA_ACCENT[area])}><CarFront className="size-5" /></span>
          <div className="leading-tight">
            <p className="text-sm font-bold text-slate-900">URS</p>
            <p className="text-[11px] font-medium text-slate-500">{AREA_LABEL[area]}</p>
          </div>
        </Link>
        <nav className="flex-1 overflow-y-auto p-3" aria-label={`${AREA_LABEL[area]} navigation`}>{links()}</nav>
        <div className="border-t border-slate-200 p-3">
          <div className="mb-2 flex items-center gap-3 px-3 py-1">
            <span className="grid size-8 place-items-center rounded-full bg-slate-200 text-xs font-bold text-slate-700">{initials(userName)}</span>
            <span className="truncate text-sm font-medium text-slate-800">{userName}</span>
          </div>
          {accountFooter()}
        </div>
      </aside>

      <div className={cn("lg:pl-64", immersive && "flex h-full flex-col")}>
        <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-white/90 px-4 backdrop-blur sm:px-6 lg:h-16">
          <Link href={root} className="flex items-center gap-2 lg:hidden">
            <span className={cn("grid size-8 place-items-center rounded-lg text-white", AREA_ACCENT[area])}><CarFront className="size-4" /></span>
            <span className="text-sm font-bold">URS <span className="font-medium text-slate-500">· {AREA_LABEL[area]}</span></span>
          </Link>
          <div className="hidden text-sm text-slate-500 lg:block">{nav.find((n) => isActive(path, n.href, root))?.label ?? ""}</div>
          <div className="flex items-center gap-1">
            <NotificationBell userId={userId} href={notificationsHref} />
            <span className="ml-1 grid size-8 place-items-center rounded-full bg-slate-900 text-xs font-bold text-white lg:hidden" aria-hidden>{initials(userName)}</span>
          </div>
        </header>
        {banner}
        {immersive ? (
          <main className="min-h-0 flex-1 pb-[calc(4rem+env(safe-area-inset-bottom))] lg:pb-0"><div className="relative h-full">{children}</div></main>
        ) : (
          <main className="mx-auto max-w-6xl px-4 py-6 pb-28 sm:px-6 lg:pb-10">{children}</main>
        )}
      </div>

      {/* Mobile bottom navigation */}
      <nav className="fixed inset-x-0 bottom-0 z-[1100] flex h-16 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] lg:hidden" aria-label="Primary">
        {nav.filter((n) => n.mobile).map((item) => {
          const active = isActive(path, item.href, root);
          return (
            <Link key={item.href} href={item.href} aria-current={active ? "page" : undefined}
              className={cn("flex flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold", active ? "text-slate-900" : "text-slate-400")}>
              <span className={cn("grid h-7 w-12 place-items-center rounded-full transition-colors", active && "bg-slate-100")}><item.icon className="size-5" /></span>
              <span className="max-w-[72px] truncate">{item.short ?? item.label.split(" ")[0]}</span>
            </Link>
          );
        })}
        <button onClick={() => setMoreOpen(true)} className="flex flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold text-slate-400">
          <span className="grid h-7 w-12 place-items-center"><Menu className="size-5" /></span>More
        </button>
      </nav>

      {moreOpen && (
        <div className="fixed inset-0 z-[1200] lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="absolute inset-0 bg-slate-900/40" onClick={() => setMoreOpen(false)} />
          <div className="absolute inset-x-0 bottom-0 max-h-[85vh] overflow-y-auto rounded-t-3xl bg-white p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
            <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-slate-200" />
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <span className="grid size-10 place-items-center rounded-full bg-slate-900 text-sm font-bold text-white">{initials(userName)}</span>
                <div className="leading-tight"><p className="font-semibold">{userName}</p><p className="text-xs text-slate-500">{AREA_LABEL[area]}</p></div>
              </div>
              <button onClick={() => setMoreOpen(false)} aria-label="Close menu" className="rounded-full p-2 hover:bg-slate-100"><X className="size-5" /></button>
            </div>
            <div>{links(() => setMoreOpen(false))}</div>
            <div className="mt-3 border-t pt-3">{accountFooter(() => setMoreOpen(false))}</div>
          </div>
        </div>
      )}
    </div>
  );
}
