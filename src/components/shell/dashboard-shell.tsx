"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Menu, LogOut, X, ArrowLeftRight } from "lucide-react";
import { AppLogo } from "@/components/brand/app-logo";
import { cn } from "@/lib/utils";
import { NAVS, IMMERSIVE, type Area } from "./nav";
import { NotificationBell } from "./notification-bell";

const AREA_LABEL: Record<Area, string> = {
  admin: "Admin Panel · Campus Management",
  rider: "Rider / Driver Portal",
  passenger: "Passenger Portal",
};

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
                ? "bg-[#0B1F46] text-white shadow-xs"
                : "text-slate-600 hover:bg-[#F5F7FB] hover:text-[#0B1F46]",
            )}
          >
            <item.icon className={cn("size-4 shrink-0", active ? "text-[#E5AA24]" : "text-slate-500")} />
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
    <div className="flex h-dvh flex-col overflow-hidden bg-[#F5F7FB]">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-slate-200/90 bg-white lg:flex">
        <Link href={root} className="flex items-center gap-3 border-b border-[#0B1F46]/15 bg-[#0B1F46] px-4 py-3.5 text-white">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-white p-0.5 shadow-xs">
            <AppLogo variant="mark" size="sm" />
          </span>
          <span className="min-w-0 leading-tight">
            <span className="block truncate font-display text-sm font-bold tracking-tight text-white">
              University Ride Sharing
            </span>
            <span className="mt-0.5 block truncate text-[11px] font-semibold text-[#E5AA24]">
              {AREA_LABEL[area]}
            </span>
          </span>
        </Link>
        <nav className="flex-1 space-y-0.5 overflow-y-auto p-3" aria-label={`${AREA_LABEL[area]} navigation`}>
          {links()}
        </nav>
        <div className="border-t border-slate-200/80 p-3">
          <div className="mb-2 flex items-center gap-3 rounded-xl px-3 py-1.5">
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-[#0B1F46] text-xs font-bold text-white ring-2 ring-[#E5AA24]/40">
              {initials(userName)}
            </span>
            <span className="truncate text-sm font-semibold text-[#0B1F46]">{userName}</span>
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
              className="grid size-9 place-items-center rounded-lg text-[#0B1F46] hover:bg-[#F5F7FB]"
            >
              <Menu className="size-5" />
            </button>
            <Link href={root} className="flex items-center gap-2 whitespace-nowrap">
              <span className="grid size-8 shrink-0 place-items-center rounded-lg border border-[#0B1F46]/15 bg-white p-0.5">
                <AppLogo variant="mark" size="xs" />
              </span>
              <span className="font-display text-sm font-bold text-[#0B1F46]">
                {currentItem?.short ?? currentItem?.label ?? "URS"}
              </span>
            </Link>
          </div>

          <div className="hidden items-center gap-2 text-sm lg:flex">
            <span className="text-slate-400">{AREA_LABEL[area]}</span>
            {currentItem && (
              <>
                <span className="text-slate-300">/</span>
                <span className="font-semibold text-[#0B1F46]">{currentItem.label}</span>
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
                  className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-[#F5F7FB] px-2.5 py-1.5 text-xs font-semibold text-[#0B1F46] transition-colors hover:border-[#0B1F46]/40 hover:bg-white"
                >
                  <ArrowLeftRight className="size-3.5 text-[#E5AA24]" />
                  <span>{s.label}</span>
                </Link>
              ))}
            {area === "passenger" && !immersive && (
              <Link
                href="/passenger/request"
                className="hidden items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#0B1F46] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#132f66] sm:inline-flex"
              >
                Ride now
              </Link>
            )}
            {area === "rider" && !immersive && (
              <Link
                href="/rider/online"
                className="hidden items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#0B1F46] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#132f66] sm:inline-flex"
              >
                Go online
              </Link>
            )}
            <NotificationBell userId={userId} href={notificationsHref} />
            <Link
              href={`/${area}/profile`}
              aria-label="Profile"
              className="grid size-8 place-items-center rounded-full bg-[#0B1F46] text-xs font-bold text-[#E5AA24] ring-1 ring-[#E5AA24]/40 lg:hidden"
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
                    "relative flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition-colors",
                    active ? "text-[#0B1F46]" : "text-slate-400 hover:text-[#0B1F46]",
                  )}
                >
                  {active && <span className="absolute top-0 h-0.5 w-8 rounded-full bg-[#E5AA24]" />}
                  <item.icon className={cn("size-5", active && "text-[#0B1F46]")} />
                  <span className="max-w-[68px] truncate whitespace-nowrap">{item.short ?? item.label.split(" ")[0]}</span>
                </Link>
              );
            })}
          </div>
        </nav>
      </div>

      {moreOpen && (
        <div className="fixed inset-0 z-[1200] lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="absolute inset-0 bg-[#0B1F46]/45" onClick={() => setMoreOpen(false)} />
          <div className="absolute inset-x-0 bottom-0 max-h-[85vh] overflow-y-auto rounded-t-3xl bg-white p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
            <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-slate-200" />
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <span className="grid size-10 place-items-center rounded-full bg-[#0B1F46] text-sm font-bold text-[#E5AA24]">
                  {initials(userName)}
                </span>
                <div className="leading-tight">
                  <p className="font-semibold text-[#0B1F46]">{userName}</p>
                  <p className="text-xs font-medium text-[#E5AA24]">{AREA_LABEL[area]}</p>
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
