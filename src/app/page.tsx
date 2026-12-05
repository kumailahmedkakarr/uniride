import Link from "next/link";
import { CarFront, ShieldCheck, Fuel, Users, Bike, MapPinned } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function Landing() {
  return (
    <div className="min-h-dvh bg-white">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5">
        <div className="flex items-center gap-2">
          <span className="grid size-9 place-items-center rounded-xl bg-emerald-600 text-white"><CarFront className="size-5" /></span>
          <span className="font-bold">University Ride Sharing</span>
        </div>
        <div className="flex gap-2">
          <Button asChild variant="ghost"><Link href="/login">Sign in</Link></Button>
          <Button asChild><Link href="/register">Join URS</Link></Button>
        </div>
      </header>
      <section className="mx-auto grid max-w-6xl gap-10 px-5 pb-16 pt-10 lg:grid-cols-2 lg:items-center">
        <div>
          <p className="mb-3 inline-block rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">BUITEMS pilot · City & Takatu campuses</p>
          <h1 className="text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl">Share the ride. Share the petrol. Only with verified university people.</h1>
          <p className="mt-4 text-lg text-slate-600">
            Students and staff with a bike or car offer seats on journeys they are already making. Passengers contribute a fair,
            transparent share of the fuel — never a taxi fare.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button asChild size="lg"><Link href="/register">Create your account</Link></Button>
            <Button asChild size="lg" variant="outline"><Link href="/login">I already have an account</Link></Button>
          </div>
        </div>
        <div className="rounded-3xl border border-slate-200 bg-slate-50 p-6">
          <p className="text-sm font-semibold text-slate-500">How a contribution is calculated</p>
          <div className="mt-4 space-y-2 font-mono text-sm text-slate-800">
            <p>Fuel = Distance ÷ Mileage × Petrol price</p>
            <p className="text-slate-500">20 km ÷ 40 km/L × Rs. 280 = Rs. 140</p>
            <p>Shared by rider + 1 passenger → <b>Rs. 70</b> each</p>
            <p className="text-slate-500">Platform commission 10% → Rs. 7 · Rider keeps Rs. 63</p>
          </div>
          <p className="mt-4 text-xs text-slate-500">Petrol price, mileage and commission are set by the university admin and shown before every booking.</p>
        </div>
      </section>
      <section className="border-t border-slate-100 bg-slate-50">
        <div className="mx-auto grid max-w-6xl gap-6 px-5 py-14 sm:grid-cols-2 lg:grid-cols-3">
          {[
            [ShieldCheck, "Verified identities", "CMS / employee ID and CNIC checks, one account per person, masked personal data."],
            [Fuel, "Fuel sharing, not fares", "Contributions come from distance, mileage and the reference petrol price."],
            [Bike, "Bikes and cars", "Every vehicle is registered, documented and approved before it can carry passengers."],
            [MapPinned, "Route matching", "Find rides to your exact destination or ones that pass along your way."],
            [Users, "Safety built in", "Start and finish OTPs, live trip sharing, SOS, ratings and complaint handling."],
            [CarFront, "Three dashboards", "Separate experiences for passengers, ride providers and university admins."],
          ].map(([Icon, title, body]) => {
            const I = Icon as typeof ShieldCheck;
            return (
              <div key={title as string} className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
                <I className="size-5 text-emerald-600" />
                <p className="mt-3 font-semibold">{title as string}</p>
                <p className="mt-1 text-sm text-slate-600">{body as string}</p>
              </div>
            );
          })}
        </div>
      </section>
      <footer className="py-8 text-center text-xs text-slate-500">© {new Date().getFullYear()} University Ride Sharing · Cost-sharing platform for university commuters</footer>
    </div>
  );
}
