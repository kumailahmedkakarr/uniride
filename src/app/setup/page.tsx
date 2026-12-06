import Link from "next/link";
import { ArrowLeft, CarFront, CheckCircle2, Settings } from "lucide-react";
import { REQUIRED_ENV, supabaseConfigured } from "@/lib/config";
import { Button } from "@/components/ui/button";

export const metadata = { title: "Setup required" };

/** Shown instead of a crash when the deployment has no Supabase settings yet. */
export default function SetupPage() {
  return (
    <div className="min-h-dvh bg-slate-50 px-4 py-10">
      <div className="mx-auto max-w-2xl">
        <div className="mb-8 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="grid size-9 place-items-center rounded-xl bg-emerald-600 text-white">
              <CarFront className="size-5" />
            </span>
            <span className="font-display font-bold text-slate-900">University Ride Sharing</span>
          </Link>
          <Link href="/" className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900">
            <ArrowLeft className="size-4" />
            Home
          </Link>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
          <div className="flex items-center gap-3">
            <span className={`grid size-10 place-items-center rounded-xl ${supabaseConfigured ? "bg-emerald-50 text-emerald-600" : "bg-amber-50 text-amber-600"}`}>
              {supabaseConfigured ? <CheckCircle2 className="size-5" /> : <Settings className="size-5" />}
            </span>
            <div>
              <h1 className="font-display text-xl font-bold text-slate-900">
                {supabaseConfigured ? "Database connection ready" : "Environment configuration required"}
              </h1>
              <p className="text-sm text-slate-500">
                {supabaseConfigured ? "Supabase settings are active." : "Sign-in and registration pause until Supabase keys are connected."}
              </p>
            </div>
          </div>

          {supabaseConfigured ? (
            <div className="mt-6">
              <Button asChild variant="brand">
                <Link href="/login">Go to sign in</Link>
              </Button>
            </div>
          ) : (
            <>
              <p className="mt-5 text-sm leading-relaxed text-slate-600">
                Add these environment variables to your deployment environment (and restart or redeploy the app) to activate authentication, rides, verification, and payments:
              </p>
              <ul className="mt-4 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-slate-50/50 text-sm">
                {REQUIRED_ENV.map(([name, where]) => (
                  <li key={name} className="flex flex-col gap-0.5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                    <code className="font-mono text-xs font-semibold text-slate-900">{name}</code>
                    <span className="text-xs text-slate-500">{where}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-4 text-xs text-slate-500">
                Database migrations and RLS policies are located in <code className="font-mono text-slate-700">supabase/migrations/</code>. Full setup guide: <code className="font-mono text-slate-700">docs/DEPLOYMENT.md</code>.
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
