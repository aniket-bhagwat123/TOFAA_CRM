"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { fillFor, loadPinData, pinsFor, type PinData, type PinFill } from "@/lib/pincode";

/**
 * Wraps a PIN code field. A 6-digit PIN fills the city and state; with a city and no PIN yet,
 * the city's PIN codes are listed under the field to pick from.
 */
export function PinAssist({ pin, city, onFill, children, className }: {
  pin: string; city: string; onFill: (found: PinFill) => void; children: ReactNode; className?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [data, setData] = useState<PinData | null>(null);
  const [focused, setFocused] = useState(false);
  // The list arrives a moment after the keystroke: read the form as it is by then, not as it was.
  const latest = useRef({ city, onFill });
  latest.current = { city, onFill };

  const wanted = focused || city.trim().length >= 3;
  useEffect(() => { if (wanted && !data) void loadPinData().then(setData); }, [wanted, data]);
  const matches = useMemo(() => (data && pin.length < 6 ? pinsFor(data, city, pin) : []), [data, city, pin]);

  const fill = (code: string) => void loadPinData().then((found) => setTimeout(() => {
    const result = found && fillFor(found, code, latest.current.city);
    if (result) latest.current.onFill(result);
  }));

  return <div ref={box} className={`relative ${className ?? ""}`}
    onFocus={() => setFocused(true)}
    onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); }}
    onChange={(event) => { const typed = (event.target as HTMLInputElement).value.trim(); if (/^\d{6}$/.test(typed)) fill(typed); }}>
    {children}
    {!focused && !pin && matches.length > 0 && <button type="button" onClick={() => box.current?.querySelector("input")?.focus()} className="mt-1 text-left text-xs font-medium text-brand hover:underline">
      Choose from {matches.length} PIN {matches.length === 1 ? "code" : "codes"} for {city.trim()}
    </button>}
    {focused && matches.length > 0 && <ul aria-label={`PIN codes for ${city.trim()}`} className="absolute inset-x-0 top-full z-30 mt-1 max-h-52 min-w-[14rem] overflow-y-auto rounded-xl border border-slate-200 bg-white p-1 shadow-lg">
      {matches.map((match) => <li key={match.pin}>
        <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => { fill(match.pin); setFocused(false); }} className="flex min-h-9 w-full items-center justify-between gap-3 rounded-lg px-3 text-left text-sm hover:bg-slate-50">
          <span className="font-semibold tabular-nums text-slate-900">{match.pin}</span><span className="truncate text-xs text-slate-500">{match.area}</span>
        </button>
      </li>)}
    </ul>}
  </div>;
}
