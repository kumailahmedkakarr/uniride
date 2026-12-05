"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { vehicleSchema } from "@/lib/validation/schemas";
import { errorMessage } from "@/lib/format";
import { Card, CardContent } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

export function VehicleForm({ userId, categories }: { userId: string; categories: { code: string; name: string; max_passengers: number; default_mileage_kmpl: number }[] }) {
  const router = useRouter();
  const [cat, setCat] = useState(categories[0]?.code ?? "bike");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const c = categories.find((x) => x.code === cat);
  return (
    <Card>
      <CardContent className="pt-5">
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => {
          e.preventDefault();
          const parsed = vehicleSchema.safeParse(Object.fromEntries(new FormData(e.currentTarget)));
          if (!parsed.success) {
            const errs: Record<string, string> = {};
            parsed.error.issues.forEach((i) => (errs[String(i.path[0])] ??= i.message));
            return setErrors(errs);
          }
          if (c && parsed.data.passenger_capacity > c.max_passengers) return setErrors({ passenger_capacity: `At most ${c.max_passengers} for this category` });
          setErrors({});
          start(async () => {
            const { data, error } = await supabaseBrowser().from("vehicles").insert({ ...parsed.data, owner_id: userId }).select("id").single();
            if (error) return setError(errorMessage(error));
            router.push(`/rider/vehicles/${data.id}`);
          });
        }}>
          <Field label="Vehicle category" htmlFor="category_code"><Select id="category_code" name="category_code" value={cat} onChange={(e) => setCat(e.target.value)}>{categories.map((x) => <option key={x.code} value={x.code}>{x.name}</option>)}</Select></Field>
          <Field label="Registration number plate" htmlFor="plate_number" error={errors.plate_number} hint="e.g. QA-1234 — each plate can be registered once"><Input id="plate_number" name="plate_number" required /></Field>
          <Field label="Company / make" htmlFor="make" error={errors.make}><Input id="make" name="make" placeholder={cat === "bike" ? "Honda" : "Suzuki"} required /></Field>
          <Field label="Model" htmlFor="model" error={errors.model}><Input id="model" name="model" placeholder={cat === "bike" ? "CD 70" : "Alto"} required /></Field>
          <Field label="Model year" htmlFor="model_year" error={errors.model_year}><Input id="model_year" name="model_year" type="number" min={1980} max={new Date().getFullYear() + 1} required /></Field>
          <Field label="Colour" htmlFor="color" error={errors.color}><Input id="color" name="color" required /></Field>
          <Field label="Passenger seats offered" htmlFor="passenger_capacity" error={errors.passenger_capacity} hint={`Max ${c?.max_passengers ?? 1} (excluding you)`}>
            <Input id="passenger_capacity" name="passenger_capacity" type="number" min={1} max={c?.max_passengers ?? 1} defaultValue={1} required />
          </Field>
          <Field label="Fuel efficiency (km/L, optional)" htmlFor="mileage_kmpl" error={errors.mileage_kmpl} hint={`Leave blank to use the standard ${c?.default_mileage_kmpl ?? ""} km/L`}>
            <Input id="mileage_kmpl" name="mileage_kmpl" type="number" step="0.1" min={3} max={120} />
          </Field>
          <Field label="Ownership" htmlFor="ownership_status" error={errors.ownership_status} className="sm:col-span-2">
            <Select id="ownership_status" name="ownership_status"><option value="owned">I own this vehicle</option><option value="authorized">I am authorised by the owner (authorisation letter required)</option></Select>
          </Field>
          {error && <p className="text-sm text-red-600 sm:col-span-2" role="alert">{error}</p>}
          <Button className="sm:col-span-2" size="lg" disabled={pending}>{pending && <Loader2 className="animate-spin" />}Save and continue to documents</Button>
        </form>
      </CardContent>
    </Card>
  );
}
