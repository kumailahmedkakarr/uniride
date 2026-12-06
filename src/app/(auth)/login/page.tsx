import Link from "next/link";
import { BrandHeader } from "@/components/brand/brand-header";
import { LoginForm } from "./login-form";

export const metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; confirmed?: string; error?: string }> }) {
  const sp = await searchParams;
  return (
    <>
      <BrandHeader subtitle="Campus Member Sign In" className="mb-5" />
      <h1 className="font-display text-2xl font-bold text-[#0B1F46]">Sign in</h1>
      <p className="mt-1 text-sm text-slate-500">Use the email you registered with.</p>
      {sp.confirmed && <p className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">Email confirmed. You can sign in now.</p>}
      {sp.error && <p className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">{sp.error}</p>}
      <LoginForm next={sp.next && sp.next.startsWith("/") && !sp.next.startsWith("//") ? sp.next : "/dashboard"} />
      <p className="mt-6 text-center text-sm text-slate-600">New to URS? <Link className="font-semibold text-[#0B1F46] underline decoration-[#E5AA24] underline-offset-4" href="/register">Create an account</Link></p>
    </>
  );
}
