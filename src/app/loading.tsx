import { BrandedLoader } from "@/components/brand/branded-loader";

export default function Loading() {
  return (
    <div className="flex min-h-[50dvh] items-center justify-center bg-[#F5F7FB] px-4">
      <BrandedLoader label="Loading University Ride Sharing…" />
    </div>
  );
}
