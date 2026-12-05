import Link from "next/link";
import { LoginForm } from "./login-form";

export const metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; confirmed?: string; error?: string }> }) {
  const sp = await searchParams;
  return (
    <>
      <h1 className="text-2xl font-bold">Sign in</h1>
      <p className="mt-1 text-sm text-slate-500">Use the email you registered with.</p>
      {sp.confirmed && <p className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">Email confirmed. You can sign in now.</p>}
      {sp.error && <p className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">{sp.error}</p>}
      <LoginForm next={sp.next && sp.next.startsWith("/") && !sp.next.startsWith("//") ? sp.next : "/dashboard"} />
      <p className="mt-6 text-center text-sm text-slate-600">New to URS? <Link className="font-semibold text-emerald-700" href="/register">Create an account</Link></p>
    </>
  );
}
