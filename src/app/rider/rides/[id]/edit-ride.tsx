"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";
import { errorMessage, karachiLocalToIso } from "@/lib/format";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/input";

export function EditRide({ ride, hasBookings }: { ride: { id: string; departure_at: string; pickup_point_name: string; notes: string | null; seats_total: number }; hasBookings: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const local = new Date(new Date(ride.departure_at).getTime() + 5 * 3600_000).toISOString().slice(0, 16);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button variant="outline" className="w-full">Edit ride</Button></DialogTrigger>
      <DialogContent title="Edit ride">
        <form className="space-y-3" onSubmit={(e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          start(async () => {
            const dep = String(fd.get("departure"));
            const { error } = await supabaseBrowser().rpc("update_ride", {
              p_ride_id: ride.id,
              p_departure_at: dep && dep !== local ? karachiLocalToIso(dep) : null,
              p_pickup_name: String(fd.get("pickup")) || null,
              p_notes: String(fd.get("notes")),
              p_seats: Number(fd.get("seats")) !== ride.seats_total ? Number(fd.get("seats")) : null,
            });
            if (error) return setError(errorMessage(error));
            setOpen(false); router.refresh();
          });
        }}>
          <Field label="Departure (Pakistan time)" htmlFor="departure" hint={hasBookings ? "Departure and pickup are locked once passengers have requested or booked." : undefined}><Input id="departure" name="departure" type="datetime-local" defaultValue={local} /></Field>
          <Field label="Pickup point" htmlFor="pickup"><Input id="pickup" name="pickup" defaultValue={ride.pickup_point_name} /></Field>
          <Field label="Seats offered" htmlFor="seats" hint="Cannot go below seats already booked; the contribution is recalculated"><Input id="seats" name="seats" type="number" min={1} max={8} defaultValue={ride.seats_total} /></Field>
          <Field label="Notes" htmlFor="notes"><Textarea id="notes" name="notes" defaultValue={ride.notes ?? ""} maxLength={500} /></Field>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <Button className="w-full" disabled={pending}>Save changes</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
