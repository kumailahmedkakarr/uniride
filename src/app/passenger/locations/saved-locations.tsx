"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { MapPin, Trash2 } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { errorMessage } from "@/lib/format";
import { LocationPicker } from "@/components/maps/location-picker";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/misc";
import type { NamedPlace } from "@/lib/types";

export function SavedLocations({ userId, items, presets }: { userId: string; items: { id: string; label: string; name: string; lat: number; lng: number }[]; presets: NamedPlace[] }) {
  const router = useRouter();
  const [place, setPlace] = useState<NamedPlace | null>(null);
  const [label, setLabel] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const sb = supabaseBrowser();
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader><CardTitle>Add a place</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <Field label="Label" htmlFor="label"><Input id="label" value={label} onChange={(e) => setLabel(e.target.value)} maxLength={40} placeholder="Home, Hostel, Work…" /></Field>
          <LocationPicker label="Location" value={place} onChange={setPlace} presets={presets} />
          {error && <p className="text-sm text-red-600">{error}</p>}
          <Button disabled={pending || !place || !label.trim()} onClick={() => start(async () => {
            const { error } = await sb.from("saved_locations").insert({ profile_id: userId, label: label.trim(), name: place!.name, lat: place!.lat, lng: place!.lng });
            if (error) return setError(errorMessage(error));
            setPlace(null); setLabel(""); setError(null); router.refresh();
          })}>Save place</Button>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Your places</CardTitle></CardHeader>
        <CardContent>
          {items.length === 0 ? <EmptyState title="No saved places" /> : (
            <ul className="divide-y">{items.map((i) => (
              <li key={i.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                <span className="flex items-center gap-2"><MapPin className="size-4 text-emerald-600" /><span><b>{i.label}</b><span className="block text-slate-500">{i.name}</span></span></span>
                <Button size="icon" variant="ghost" aria-label={`Delete ${i.label}`} disabled={pending} onClick={() => start(async () => {
                  const { error } = await sb.from("saved_locations").delete().eq("id", i.id);
                  if (error) setError(errorMessage(error)); router.refresh();
                })}><Trash2 /></Button>
              </li>))}</ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
