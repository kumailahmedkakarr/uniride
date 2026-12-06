import { BrandHeader } from "@/components/brand/brand-header";

export default function Incomplete() {
  return (
    <>
      <BrandHeader subtitle="Email & Profile Setup" className="mb-5" />
      <h1 className="font-display text-xl font-bold text-[#0B1F46]">Registration incomplete</h1>
      <p className="mt-2 text-sm text-slate-600">
        Your sign-in exists but your URS profile was not created (for example, the identity check failed). Please contact the
        URS office, or sign out and register again.
      </p>
      <form action="/auth/signout" method="post" className="mt-4"><button className="text-sm font-semibold text-[#0B1F46] underline decoration-[#E5AA24] underline-offset-4">Sign out</button></form>
    </>
  );
}
