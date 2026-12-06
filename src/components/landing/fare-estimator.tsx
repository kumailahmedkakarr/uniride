"use client";
import { useState } from "react";
import { Bike, Car } from "lucide-react";
import { cn } from "@/lib/utils";

const VEHICLES = {
  bike: { label: "Motorcycle", mileage: 40, maxSeats: 1, icon: Bike },
  car: { label: "Car", mileage: 14, maxSeats: 3, icon: Car },
} as const;

export function FareEstimator() {
  const [vehicle, setVehicle] = useState<"bike" | "car">("bike");
  const [distanceKm, setDistanceKm] = useState(18);
  const [seats, setSeats] = useState(1);
  const petrolPrice = 280;
  const commissionRate = 0.1;

  const spec = VEHICLES[vehicle];
  const activeSeats = vehicle === "bike" ? 1 : seats;
  const totalFuel = (distanceKm / spec.mileage) * petrolPrice;
  const perSeat = totalFuel / (1 + activeSeats);
  const commission = perSeat * commissionRate;
  const riderReceives = perSeat - commission;

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
        <div>
          <h3 className="font-display text-base font-bold tracking-tight text-slate-900 sm:text-lg">Contribution Estimator</h3>
          <p className="text-xs text-slate-500 sm:text-sm">Adjust distance and seats using the reference petrol rate.</p>
        </div>
        <div className="inline-flex rounded-xl bg-slate-100 p-1" role="group" aria-label="Vehicle type">
          {(["bike", "car"] as const).map((key) => {
            const Icon = VEHICLES[key].icon;
            const active = vehicle === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setVehicle(key);
                  if (key === "bike") setSeats(1);
                }}
                className={cn(
                  "flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition-all duration-150",
                  active ? "bg-white text-slate-900 shadow-xs" : "text-slate-600 hover:text-slate-900",
                )}
              >
                <Icon className="size-4" />
                {VEHICLES[key].label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-4 grid gap-4 lg:mt-5 lg:grid-cols-12 lg:items-center lg:gap-6">
        <div className="space-y-4 lg:col-span-7">
          <div>
            <div className="mb-1.5 flex items-baseline justify-between">
              <label htmlFor="estimator-distance" className="text-xs font-medium text-slate-700 sm:text-sm">
                Trip distance (Max 30 KM)
              </label>
              <span className="font-mono text-sm font-semibold tabular-nums text-slate-900">{distanceKm} km</span>
            </div>
            <input
              id="estimator-distance"
              type="range"
              min={4}
              max={30}
              step={1}
              value={Math.min(distanceKm, 30)}
              onChange={(e) => setDistanceKm(Number(e.target.value))}
              className="h-2 w-full cursor-pointer appearance-none rounded-lg bg-slate-200 accent-emerald-600"
            />
            <div className="mt-1 flex justify-between font-mono text-[11px] tabular-nums text-slate-400">
              <span>4 km</span>
              <span>15 km</span>
              <span>30 km (Max)</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3.5">
            <div>
              <p className="text-xs font-medium text-slate-700 sm:text-sm">Shared seats</p>
              <p className="text-[11px] text-slate-500">
                {vehicle === "bike" ? "1 passenger + rider" : `Split across ${1 + activeSeats} people`}
              </p>
            </div>
            <div className="inline-flex rounded-xl bg-slate-100 p-1" role="group" aria-label="Passenger seats">
              {[1, 2, 3].map((n) => {
                const disabled = vehicle === "bike" && n > 1;
                const active = activeSeats === n;
                return (
                  <button
                    key={n}
                    type="button"
                    disabled={disabled}
                    onClick={() => setSeats(n)}
                    className={cn(
                      "min-w-9 rounded-lg px-2.5 py-1 font-mono text-xs font-semibold tabular-nums transition-all duration-150 disabled:cursor-not-allowed disabled:opacity-40",
                      active ? "bg-white text-slate-900 shadow-xs" : "text-slate-600 hover:text-slate-900",
                    )}
                  >
                    {n}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="hidden flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 sm:flex">
            <span>Petrol: <strong className="font-mono font-medium text-slate-700">Rs. {petrolPrice}/L</strong></span>
            <span aria-hidden="true">·</span>
            <span>Mileage: <strong className="font-mono font-medium text-slate-700">{spec.mileage} km/L</strong></span>
            <span aria-hidden="true">·</span>
            <span>Fee: <strong className="font-mono font-medium text-slate-700">10%</strong></span>
          </div>
        </div>

        <div className="rounded-xl bg-slate-900 p-4 text-white lg:col-span-5 lg:p-5">
          <div className="flex items-baseline justify-between gap-2 lg:block">
            <p className="text-xs font-medium text-slate-400">Contribution per seat</p>
            <p className="font-display text-2xl font-bold tracking-tight tabular-nums text-white sm:text-3xl lg:mt-1">
              Rs. {Math.round(perSeat)}
            </p>
          </div>
          <dl className="mt-3 space-y-1.5 border-t border-slate-800 pt-3 text-xs">
            <div className="flex justify-between text-slate-300">
              <dt>Total petrol cost</dt>
              <dd className="font-mono tabular-nums text-white">Rs. {totalFuel.toFixed(0)}</dd>
            </div>
            <div className="flex justify-between text-slate-300">
              <dt>Divided by</dt>
              <dd className="font-mono tabular-nums text-white">rider + {activeSeats} seat{activeSeats > 1 ? "s" : ""}</dd>
            </div>
            <div className="flex justify-between text-slate-300">
              <dt>Platform commission (10%)</dt>
              <dd className="font-mono tabular-nums text-slate-200">Rs. {commission.toFixed(1)}</dd>
            </div>
            <div className="flex justify-between border-t border-slate-800 pt-1.5 text-emerald-300">
              <dt className="font-medium">Rider receives / seat</dt>
              <dd className="font-mono font-semibold tabular-nums">Rs. {riderReceives.toFixed(1)}</dd>
            </div>
          </dl>
        </div>
      </div>
    </div>
  );
}
