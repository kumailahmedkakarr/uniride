"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Menu, LogOut, CarFront, X, ArrowLeftRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { NAVS, IMMERSIVE, type Area } from "./nav";
import { NotificationBell } from "./notification-bell";

const AREA_LABEL: Record<Area, string> = { admin: "Admin Console", rider: "Ride Provider", passenger: "Passenger" };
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
  const currentItem = nav.find((n) => isActive(path, n.href, root));
  const footerItems = nav.filter((n) => n.mobile).slice(0, 5);

  const links = (onClick?: () => void) =>
    nav.map((item, i) => {
      const active = isActive(path, item.href, root);
      return (
        <div key={item.href}>
          {item.section && (
            <p className={cn("px-3 pb-1.5 text-xs font-medium text-slate-400", i > 0 && "pt-5")}>
              {item.section}
            </p>
          )}
          <Link
            href={item.href}
            onClick={onClick}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex items-center gap-3 whitespace-nowrap rounded-xl px-3 py-2 text-sm font-medium transition-colors duration-150",
              active
                ? "bg-slate-900 text-white"
                : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
            )}
          >
            <item.icon className={cn("size-4 shrink-0", active ? "text-emerald-400" : "text-slate-500")} />
            <span className="truncate">{item.label}</span>
          </Link>
        </div>
      );
    });

  const accountFooter = (onClick?: () => void) => (
    <div className="space-y-1">
      {switchTo.map((s) => (
        <Link
          key={s.href}
          href={s.href}
          onClick={onClick}
          className="flex items-center gap-2.5 whitespace-nowrap rounded-xl px-3 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
        >
          <ArrowLeftRight className="size-4 shrink-0 text-slate-400" />
          <span className="truncate">{s.label}</span>
        </Link>
      ))}
      <form action="/auth/signout" method="post">
        <button className="flex w-full items-center gap-2.5 whitespace-nowrap rounded-xl px-3 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900">
          <LogOut className="size-4 shrink-0 text-slate-400" />
          Sign out
        </button>
      </form>
    </div>
  );

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-slate-50">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-slate-200/90 bg-white lg:flex">
        <Link href={root} className="flex h-14 items-center gap-2.5 border-b border-slate-200/80 px-5">
          <span className={cn("grid size-8 place-items-center rounded-lg text-white", AREA_ACCENT[area])}>
            <CarFront className="size-4" />
          </span>
          <span className="font-display text-sm font-bold tracking-tight text-slate-900 whitespace-nowrap">
            URS · {AREA_LABEL[area]}
          </span>
        </Link>
        <nav className="flex-1 space-y-0.5 overflow-y-auto p-3" aria-label={`${AREA_LABEL[area]} navigation`}>
          {links()}
        </nav>
        <div className="border-t border-slate-200/80 p-3">
          <div className="mb-2 flex items-center gap-3 rounded-xl px-3 py-1.5">
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-slate-900 text-xs font-bold text-white">
              {initials(userName)}
            </span>
            <span className="truncate text-sm font-semibold text-slate-800">{userName}</span>
          </div>
          {accountFooter()}
        </div>
      </aside>

      <div className="flex min-h-0 flex-1 flex-col lg:pl-64">
        <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-slate-200/80 bg-white px-4 sm:px-6 lg:h-14">
          <div className="flex items-center gap-2 lg:hidden">
            <button
              type="button"
              onClick={() => setMoreOpen(true)}
              aria-label="Open full menu"
              className="grid size-9 place-items-center rounded-lg text-slate-600 hover:bg-slate-100"
            >
              <Menu className="size-5" />
            </button>
            <Link href={root} className="flex items-center gap-2 whitespace-nowrap">
              <span className={cn("grid size-7 place-items-center rounded-lg text-white", AREA_ACCENT[area])}>
                <CarFront className="size-4" />
              </span>
              <span className="font-display text-sm font-bold text-slate-900">
                {currentItem?.short ?? currentItem?.label ?? "URS"}
              </span>
            </Link>
          </div>

          <div className="hidden items-center gap-2 text-sm lg:flex">
            <span className="text-slate-400">{AREA_LABEL[area]}</span>
            {currentItem && (
              <>
                <span className="text-slate-300">/</span>
                <span className="font-medium text-slate-900">{currentItem.label}</span>
              </>
            )}
          </div>

          <div className="flex items-center gap-2">
            {switchTo
              .filter((s) => s.href === "/rider" || s.href === "/passenger")
              .slice(0, 1)
              .map((s) => (
                <Link
                  key={s.href}
                  href={s.href}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:border-slate-400 hover:bg-white hover:text-slate-900"
                >
                  <ArrowLeftRight className="size-3.5 text-emerald-600" />
                  <span>{s.label}</span>
                </Link>
              ))}
            {area === "passenger" && !immersive && (
              <Link
                href="/passenger/request"
                className="hidden items-center gap-1.5 whitespace-nowrap rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 sm:inline-flex"
              >
                Ride now
              </Link>
            )}
            {area === "rider" && !immersive && (
              <Link
                href="/rider/online"
                className="hidden items-center gap-1.5 whitespace-nowrap rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 sm:inline-flex"
              >
                Go online
              </Link>
            )}
            <NotificationBell userId={userId} href={notificationsHref} />
            <Link
              href={`/${area}/profile`}
              aria-label="Profile"
              className="grid size-8 place-items-center rounded-full bg-slate-900 text-xs font-bold text-white lg:hidden"
            >
              {initials(userName)}
            </Link>
          </div>
        </header>

        {banner}

        {immersive ? (
          <main className="min-h-0 flex-1 overflow-hidden">
            <div className="relative h-full">{children}</div>
          </main>
        ) : (
          <main className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            <div className="mx-auto max-w-6xl px-4 py-5 sm:px-6">{children}</div>
          </main>
        )}

        {/* Fixed 5-button direct-click footer navigation (mobile & tablet; desktop has sidebar) */}
        <nav
          className="z-[1100] shrink-0 border-t border-slate-200 bg-white/95 backdrop-blur pb-[env(safe-area-inset-bottom)] lg:hidden"
          aria-label="Primary"
        >
          <div className="grid h-15 grid-cols-5">
            {footerItems.map((item) => {
              const active = isActive(path, item.href, root);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition-colors",
                    active ? "text-emerald-700" : "text-slate-400 hover:text-slate-700",
                  )}
                >
                  <item.icon className="size-5" />
                  <span className="max-w-[68px] truncate whitespace-nowrap">{item.short ?? item.label.split(" ")[0]}</span>
                </Link>
              );
            })}
          </div>
        </nav>
      </div>

      {moreOpen && (
        <div className="fixed inset-0 z-[1200] lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="absolute inset-0 bg-slate-900/40" onClick={() => setMoreOpen(false)} />
          <div className="absolute inset-x-0 bottom-0 max-h-[85vh] overflow-y-auto rounded-t-3xl bg-white p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
            <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-slate-200" />
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <span className="grid size-10 place-items-center rounded-full bg-slate-900 text-sm font-bold text-white">
                  {initials(userName)}
                </span>
                <div className="leading-tight">
                  <p className="font-semibold text-slate-900">{userName}</p>
                  <p className="text-xs text-slate-500">{AREA_LABEL[area]}</p>
                </div>
              </div>
              <button onClick={() => setMoreOpen(false)} aria-label="Close menu" className="rounded-full p-2 hover:bg-slate-100">
                <X className="size-5" />
              </button>
            </div>
            <div>{links(() => setMoreOpen(false))}</div>
            <div className="mt-3 border-t border-slate-100 pt-3">{accountFooter(() => setMoreOpen(false))}</div>
          </div>
        </div>
      )}
    </div>
  );
}
