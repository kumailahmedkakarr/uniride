export const metadata = { title: "Offline" };
export const dynamic = "force-static";

export default function Offline() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-slate-50 p-6 text-center">
      <img src="/icons/icon-192.png" alt="" className="size-20 rounded-2xl" />
      <h1 className="text-2xl font-bold">You are offline</h1>
      <p className="max-w-sm text-slate-600">URS needs an internet connection to show live rides, bookings and payments. Check your connection and try again.</p>
      <p className="max-w-sm text-sm text-slate-500">In an emergency, call <a className="font-semibold text-red-600 underline" href="tel:15">15 (Police)</a> or <a className="font-semibold text-red-600 underline" href="tel:1122">1122 (Rescue)</a>.</p>
      <a href="/dashboard" className="rounded-xl bg-emerald-600 px-5 py-2.5 font-semibold text-white">Try again</a>
    </main>
  );
}
