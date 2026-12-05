"use client";
import { useState, useTransition } from "react";
import { Siren } from "lucide-react";
import { raiseSos } from "@/lib/actions/safety";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/input";
import { Alert } from "@/components/ui/misc";

export function SosButton({ rideId, size = "default" }: { rideId?: string; size?: "default" | "lg" }) {
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState("");
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  function send() {
    start(async () => {
      const coords = await new Promise<GeolocationCoordinates | null>((resolve) => {
        if (!navigator.geolocation) return resolve(null);
        navigator.geolocation.getCurrentPosition((p) => resolve(p.coords), () => resolve(null), { enableHighAccuracy: true, timeout: 8000 });
      });
      const r = await raiseSos({ rideId, lat: coords?.latitude, lng: coords?.longitude, message: msg });
      setResult(r.error ? { ok: false, text: r.error } : { ok: true, text: r.summary! });
    });
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) setResult(null); }}>
      <DialogTrigger asChild>
        <Button variant="destructive" size={size}><Siren />SOS</Button>
      </DialogTrigger>
      <DialogContent title="Emergency SOS" description="Alerts the university safety team with your location and notifies your emergency contacts.">
        {result ? (
          <div className="space-y-3">
            <Alert tone={result.ok ? "success" : "error"}>{result.text}</Alert>
            <p className="text-sm">If you are in immediate danger call <a className="font-bold underline" href="tel:15">Police 15</a> or <a className="font-bold underline" href="tel:1122">Rescue 1122</a>.</p>
          </div>
        ) : (
          <div className="space-y-3">
            <Textarea value={msg} onChange={(e) => setMsg(e.target.value)} placeholder="What is happening? (optional)" maxLength={500} />
            <Button variant="destructive" size="lg" className="w-full" onClick={send} disabled={pending}>{pending ? "Sending…" : "Send SOS now"}</Button>
            <p className="text-center text-sm">Immediate danger? Call <a className="font-bold underline" href="tel:15">15</a> / <a className="font-bold underline" href="tel:1122">1122</a></p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
