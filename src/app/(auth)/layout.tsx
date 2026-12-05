import Link from "next/link";
import { CarFront } from "lucide-react";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col items-center bg-slate-50 px-4 py-10">
      <Link href="/" className="mb-8 flex items-center gap-2">
        <span className="grid size-9 place-items-center rounded-xl bg-emerald-600 text-white"><CarFront className="size-5" /></span>
        <span className="font-bold">University Ride Sharing</span>
      </Link>
      <div className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">{children}</div>
    </div>
  );
}
