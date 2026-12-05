import Link from "next/link";
import { supabaseServer } from "@/lib/supabase/server";
import { RegisterForm } from "./register-form";

export const metadata = { title: "Create account" };

export default async function RegisterPage() {
  const supabase = await supabaseServer();
  const { data: campuses } = await supabase.from("campuses").select("id, university_name, name").eq("is_active", true).order("name");
  return (
    <>
      <h1 className="text-2xl font-bold">Create your URS account</h1>
      <p className="mt-1 text-sm text-slate-500">One account per person. You can be a passenger and a ride provider with the same account.</p>
      <RegisterForm campuses={campuses ?? []} />
      <p className="mt-6 text-center text-sm text-slate-600">Already registered? <Link className="font-semibold text-emerald-700" href="/login">Sign in</Link></p>
    </>
  );
}
