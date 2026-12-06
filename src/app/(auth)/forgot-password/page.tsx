import Link from "next/link";
import { BrandHeader } from "@/components/brand/brand-header";
import { ForgotForm } from "./forgot-form";

export const metadata = { title: "Reset your password" };

export default function ForgotPasswordPage() {
  return (
    <>
      <BrandHeader subtitle="Password Recovery" className="mb-5" />
      <h1 className="font-display text-2xl font-bold text-[#0B1F46]">Forgot your password?</h1>
      <p className="mt-1 text-sm text-slate-500">Enter the email you registered with. We will send you a link to set a new password.</p>
      <ForgotForm />
      <p className="mt-6 text-center text-sm text-slate-600">Remembered it? <Link className="font-semibold text-[#0B1F46] underline decoration-[#E5AA24] underline-offset-4" href="/login">Back to sign in</Link></p>
    </>
  );
}
