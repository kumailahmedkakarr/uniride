import Link from "next/link";
import { ForgotForm } from "./forgot-form";

export const metadata = { title: "Reset your password" };

export default function ForgotPasswordPage() {
  return (
    <>
      <h1 className="text-2xl font-bold">Forgot your password?</h1>
      <p className="mt-1 text-sm text-slate-500">Enter the email you registered with. We will send you a link to set a new password.</p>
      <ForgotForm />
      <p className="mt-6 text-center text-sm text-slate-600">Remembered it? <Link className="font-semibold text-emerald-700" href="/login">Back to sign in</Link></p>
    </>
  );
}
