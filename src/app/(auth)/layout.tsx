import Link from "next/link";
import { ArrowLeft, Check } from "lucide-react";
import { MediaFrame } from "@/components/landing/media-frame";
import { AppLogo } from "@/components/brand/app-logo";
import heroCampusImg from "@/assets/images/hero_campus_commute_1796567118567.jpg";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh bg-[#F5F7FB] lg:grid-cols-12">
      {/* Left editorial assurance column (desktop) */}
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-[#0B1F46] p-10 text-white lg:col-span-5 lg:flex">
        <div className="absolute inset-0 opacity-20">
          <MediaFrame src={heroCampusImg.src} alt="" className="h-full w-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0B1F46] via-[#0B1F46]/85 to-[#0B1F46]/95" />
        </div>

        <div className="relative z-10 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-3 whitespace-nowrap">
            <span className="rounded-2xl border border-[#E5AA24]/40 bg-white p-1.5 shadow-sm">
              <AppLogo variant="mark" size="sm" />
            </span>
            <div>
              <span className="block font-display text-base font-bold tracking-tight text-white">
                University Ride Sharing
              </span>
              <span className="block text-xs font-medium text-[#E5AA24]">
                Share Your Route. Split Your Fuel.
              </span>
            </div>
          </Link>
        </div>

        <div className="relative z-10 max-w-md space-y-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#E5AA24]">BUITEMS Pilot · Verified Mobility</p>
            <h2 className="mt-2 font-display text-3xl font-bold leading-tight tracking-tight text-balance">
              Commute across campus with verified peers.
            </h2>
          </div>

          <ul className="space-y-3 text-sm text-slate-200">
            {[
              "CMS or employee ID and encrypted CNIC verified by campus admins.",
              "Petrol cost divided fairly by distance, mileage, and shared seats.",
              "4-digit pickup and drop-off codes with live GPS and SOS support.",
            ].map((item) => (
              <li key={item} className="flex items-start gap-2.5">
                <Check className="mt-0.5 size-4 shrink-0 text-[#E5AA24]" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="relative z-10 flex items-center justify-between text-xs text-slate-300">
          <span>Emergency: Police 15 · Rescue 1122</span>
          <Link href="/about" className="font-semibold text-[#E5AA24] hover:underline">
            About URS
          </Link>
        </div>
      </aside>

      {/* Right form surface */}
      <div className="flex flex-col items-center justify-center px-4 py-8 sm:px-8 lg:col-span-7">
        <div className="mb-6 flex w-full max-w-lg items-center justify-between lg:mb-8">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[#0B1F46]/80 transition-colors hover:text-[#0B1F46]"
          >
            <ArrowLeft className="size-4" />
            Back to home
          </Link>
          <Link href="/" className="flex items-center gap-2 lg:hidden">
            <span className="rounded-xl border border-[#0B1F46]/15 bg-white p-1 shadow-xs">
              <AppLogo variant="mark" size="xs" />
            </span>
            <span className="font-display text-sm font-bold text-[#0B1F46]">URS</span>
          </Link>
        </div>

        <div className="w-full max-w-lg rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs sm:p-8">
          {children}
        </div>
      </div>
    </div>
  );
}
