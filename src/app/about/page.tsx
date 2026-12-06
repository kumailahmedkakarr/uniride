import Link from "next/link";
import { ArrowLeft, Bike, CheckCircle2, Fuel, ShieldCheck } from "lucide-react";
import { AppLogo } from "@/components/brand/app-logo";
import { Button } from "@/components/ui/button";

export const metadata = {
  title: "About University Ride Sharing",
  description: "Official campus carpooling and bike cost-sharing platform for BUITEMS students and staff.",
};

export default function AboutPage() {
  return (
    <div className="min-h-dvh bg-[#F5F7FB] text-slate-900">
      <header className="border-b border-slate-200 bg-[#0B1F46] text-white">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <AppLogo variant="mark" size="xs" className="bg-white p-0.5" />
            <span className="font-display text-sm font-bold tracking-tight">University Ride Sharing</span>
          </Link>
          <Button asChild size="sm" variant="outline" className="border-white/20 bg-white/10 text-white hover:bg-white/20 hover:text-white">
            <Link href="/">
              <ArrowLeft className="size-3.5" />
              Back to app
            </Link>
          </Button>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6 sm:py-10">
        <section className="flex flex-col items-center gap-6 rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-xs sm:flex-row sm:p-8 sm:text-left">
          <div className="shrink-0 rounded-3xl border border-[#0B1F46]/15 bg-[#F5F7FB] p-3">
            <AppLogo variant="full" size="xl" />
          </div>
          <div className="space-y-3">
            <p className="text-xs font-bold uppercase tracking-wider text-[#E5AA24]">Official Campus Mobility · BUITEMS Pilot</p>
            <h1 className="font-display text-2xl font-bold tracking-tight text-[#0B1F46] sm:text-3xl">
              University Ride Sharing
            </h1>
            <p className="font-display text-sm font-semibold text-slate-700 sm:text-base">
              Share Your Route. Split Your Fuel.
            </p>
            <p className="max-w-2xl text-sm leading-relaxed text-slate-600">
              University Ride Sharing connects verified students and university staff travelling the same daily campus routes so spare seats on bikes and cars are shared fairly at real petrol cost.
            </p>
            <div className="flex flex-wrap justify-center gap-2.5 pt-1 sm:justify-start">
              <Button asChild variant="brand">
                <Link href="/register">Create account</Link>
              </Button>
              <Button asChild variant="outline">
                <Link href="/login">Sign in</Link>
              </Button>
            </div>
          </div>
        </section>

        <section className="grid gap-4 sm:grid-cols-3">
          {[
            {
              icon: Fuel,
              title: "Pure Petrol Cost-Sharing",
              desc: "Contributions are calculated transparently from route distance, vehicle mileage, petrol rate, and shared seats.",
            },
            {
              icon: ShieldCheck,
              title: "Verified University Identity",
              desc: "Every rider and passenger is verified with a university CMS or Employee ID, CNIC, and 4-digit trip OTPs.",
            },
            {
              icon: Bike,
              title: "Dual-Role Flexibility",
              desc: "Use one verified account to book rides as a passenger or register a bike or car to offer seats anytime.",
            },
          ].map((item) => (
            <div key={item.title} className="rounded-2xl border border-slate-200 bg-white p-5">
              <span className="grid size-10 place-items-center rounded-xl bg-[#0B1F46] text-[#E5AA24]">
                <item.icon className="size-5" />
              </span>
              <h2 className="mt-3 font-display text-base font-bold text-[#0B1F46]">{item.title}</h2>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{item.desc}</p>
            </div>
          ))}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-[#0B1F46] p-6 text-white">
          <h2 className="font-display text-lg font-bold">Core Safety &amp; Campus Standards</h2>
          <ul className="mt-3 grid gap-2.5 text-sm text-slate-200 sm:grid-cols-2">
            {[
              "Helmet policy enforced on all student & staff motorbike trips",
              "Instant arrival ring alerts & direct rider contact details",
              "In-trip live GPS sharing and one-tap SOS emergency helplines",
              "Masked CNIC & plate privacy until booking confirmation",
            ].map((point) => (
              <li key={point} className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-[#E5AA24]" />
                <span>{point}</span>
              </li>
            ))}
          </ul>
        </section>
      </main>
    </div>
  );
}
