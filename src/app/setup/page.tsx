import Link from "next/link";
import { CarFront, Settings } from "lucide-react";
import { REQUIRED_ENV, supabaseConfigured } from "@/lib/config";

export const metadata = { title: "Setup required" };

/** Shown instead of a crash when the deployment has no Supabase settings yet. */
export default function SetupPage() {
  return (
    <div className="flex min-h-dvh flex-col items-center bg-slate-50 px-4 py-10">
      <Link href="/" className="mb-8 flex items-center gap-2">
        <span className="grid size-9 place-items-center rounded-xl bg-emerald-600 text-white"><CarFront className="size-5" /></span>
        <span className="font-bold">University Ride Sharing</span>
      </Link>
      <div className="w-full max-w-2xl rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="flex items-center gap-2"><Settings className="size-5 text-amber-600" /><h1 className="text-xl font-bold">{supabaseConfigured ? "Setup looks complete" : "Setup required"}</h1></div>
        {supabaseConfigured ? (
          <p className="mt-2 text-sm text-slate-600">The database connection is configured. <Link className="font-semibold text-emerald-700" href="/login">Go to sign in</Link>.</p>
        ) : (
          <>
            <p className="mt-2 text-sm text-slate-600">
              This deployment is not connected to its database yet, so sign-in and registration are switched off. The site owner needs to add
              these environment variables (Vercel → Project → Settings → Environment Variables) and then <b>redeploy</b>:
            </p>
            <ul className="mt-4 divide-y divide-slate-100 rounded-xl border border-slate-200 text-sm">
              {REQUIRED_ENV.map(([name, where]) => (
                <li key={name} className="flex flex-col gap-0.5 px-3 py-2 sm:flex-row sm:items-center sm:justify-between">
                  <code className="font-mono text-xs font-semibold text-slate-900">{name}</code>
                  <span className="text-xs text-slate-500">{where}</span>
                </li>
              ))}
            </ul>
            <p className="mt-4 text-xs text-slate-500">Full guide: docs/DEPLOYMENT.md in the repository.</p>
          </>
        )}
      </div>
    </div>
  );
}
