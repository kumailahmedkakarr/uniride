import Link from "next/link";
import { ArrowLeft, CarFront, Check } from "lucide-react";
import { MediaFrame } from "@/components/landing/media-frame";
import heroCampusImg from "@/assets/images/hero_campus_commute_1796567118567.jpg";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh bg-slate-50 lg:grid-cols-12">
      {/* Left editorial assurance column (desktop) */}
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-slate-900 p-10 text-white lg:col-span-5 lg:flex">
        <div className="absolute inset-0 opacity-25">
          <MediaFrame src={heroCampusImg.src} alt="" className="h-full w-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-900/80 to-slate-950/90" />
        </div>

        <div className="relative z-10 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5 whitespace-nowrap">
            <span className="grid size-9 place-items-center rounded-xl bg-emerald-600 text-white">
              <CarFront className="size-5" />
            </span>
            <span className="font-display text-base font-bold tracking-tight">University Ride Sharing</span>
          </Link>
        </div>

        <div className="relative z-10 max-w-md space-y-6">
          <div>
            <p className="text-xs font-medium text-emerald-300">BUITEMS Pilot · Verified Mobility</p>
            <h2 className="mt-2 font-display text-3xl font-bold leading-tight tracking-tight text-balance">
              Commute across campus with verified peers.
            </h2>
          </div>

          <ul className="space-y-3 text-sm text-slate-300">
            {[
              "CMS or employee ID and encrypted CNIC verified by campus admins.",
              "Petrol cost divided fairly by distance, mileage, and shared seats.",
              "4-digit pickup and drop-off codes with live GPS and SOS support.",
            ].map((item) => (
              <li key={item} className="flex items-start gap-2.5">
                <Check className="mt-0.5 size-4 shrink-0 text-emerald-400" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        <p className="relative z-10 text-xs text-slate-400">
          Need help? Emergency services: Police 15 · Rescue 1122
        </p>
      </aside>

      {/* Right form surface */}
      <div className="flex flex-col items-center justify-center px-4 py-8 sm:px-8 lg:col-span-7">
        <div className="mb-6 flex w-full max-w-lg items-center justify-between lg:mb-8">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 transition-colors hover:text-slate-900"
          >
            <ArrowLeft className="size-4" />
            Back to home
          </Link>
          <Link href="/" className="flex items-center gap-2 lg:hidden">
            <span className="grid size-8 place-items-center rounded-lg bg-emerald-600 text-white">
              <CarFront className="size-4" />
            </span>
            <span className="font-display text-sm font-bold">URS</span>
          </Link>
        </div>

        <div className="w-full max-w-lg rounded-2xl border border-slate-200/90 bg-white p-6 sm:p-8">
          {children}
        </div>
      </div>
    </div>
  );
}
