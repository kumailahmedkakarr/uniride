import Link from "next/link";
import { supabaseServer } from "@/lib/supabase/server";
import { BrandHeader } from "@/components/brand/brand-header";
import { RegisterForm } from "./register-form";

export const metadata = { title: "Create account" };

export default async function RegisterPage() {
  const supabase = await supabaseServer();
  const { data: campuses } = await supabase.from("campuses").select("id, university_name, name").eq("is_active", true).order("name");
  return (
    <>
      <BrandHeader subtitle="Student & Staff Registration" className="mb-5" />
      <h1 className="font-display text-2xl font-bold text-[#0B1F46]">Create your URS account</h1>
      <p className="mt-1 text-sm text-slate-500">One account per person. You can be a passenger and a ride provider with the same account.</p>
      <RegisterForm campuses={campuses ?? []} />
      <p className="mt-6 text-center text-sm text-slate-600">Already registered? <Link className="font-semibold text-[#0B1F46] underline decoration-[#E5AA24] underline-offset-4" href="/login">Sign in</Link></p>
    </>
  );
}
