"use client";
import { AE, AU, GB, IN, SG, US } from "country-flag-icons/react/3x2";
import { Check, ChevronDown, Globe } from "lucide-react";
import { useId, useRef, useState } from "react";
import { Popover } from "@/components/ui/popover";
import { RequiredMark } from "@/components/ui/required-mark";
import { joinPhone, PHONE_COUNTRIES, type PhoneCountry, splitPhone } from "@/lib/phone";
import { cn } from "@/lib/utils";

const FLAGS = { IN, US, GB, AE, SG, AU };

function Flag({ country }: { country: PhoneCountry | null }) {
  if (!country) return <Globe className="h-4 w-4 text-slate-400" aria-hidden="true" />;
  const Svg = FLAGS[country.iso];
  return <Svg aria-hidden="true" className="h-3.5 w-5 shrink-0 rounded-sm ring-1 ring-black/10" />;
}

type Props = {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  invalid?: boolean;
  /** For records the server only accepts as 10-digit Indian mobiles. */
  indiaOnly?: boolean;
  /** Keep an Indian number as its 10 digits, without +91. */
  bare?: boolean;
  maxLength?: never;
};

/** Country (flag and code) and the number, in one box. */
export function PhoneInput({ id, value, onChange, invalid, indiaOnly, bare = indiaOnly }: Props) {
  const anchor = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const parsed = splitPhone(value);
  const [picked, setPicked] = useState<PhoneCountry>(PHONE_COUNTRIES[0]); // remembered while the box is empty
  const country = indiaOnly ? PHONE_COUNTRIES[0] : value ? parsed.country : picked;
  const number = !value ? "" : indiaOnly && parsed.country !== PHONE_COUNTRIES[0] ? value : parsed.number;
  const options = indiaOnly ? PHONE_COUNTRIES.slice(0, 1) : PHONE_COUNTRIES;

  const choose = (next: PhoneCountry) => {
    setPicked(next);
    setOpen(false);
    onChange(joinPhone(next, number.replace(/^\+/, ""), bare));
  };

  return (
    <div className={cn("flex overflow-hidden rounded-xl border bg-white transition-shadow focus-within:border-brand focus-within:ring-4 focus-within:ring-brand/15", invalid ? "border-red-400 ring-4 ring-red-100" : "border-slate-300/80")}>
      <button ref={anchor} type="button" aria-haspopup="listbox" aria-expanded={open} aria-label={`Country code: ${country ? `${country.name} ${country.code}` : "other"}`}
        onClick={() => setOpen((v) => !v)} className="flex shrink-0 items-center gap-1.5 border-r border-slate-200 px-2.5 text-sm text-slate-800 outline-none hover:bg-slate-50 focus-visible:bg-slate-100">
        <Flag country={country} />
        <span>{country?.code ?? "Other"}</span>
        <ChevronDown className={cn("h-3.5 w-3.5 text-slate-400 transition-transform", open && "rotate-180")} aria-hidden="true" />
      </button>
      <input id={id} type="tel" inputMode="numeric" placeholder="Enter mobile number" value={number} aria-invalid={invalid || undefined}
        onChange={(e) => onChange(joinPhone(country, e.target.value, bare))}
        className="min-w-0 flex-1 bg-transparent px-3 py-2.5 text-base outline-none placeholder:text-slate-400 sm:text-sm" />
      <Popover anchor={anchor} open={open} onClose={() => setOpen(false)} width={280} label="Country code">
        <div role="listbox" aria-label="Country code" className="max-h-64 overflow-y-auto">
          {options.map((c) => (
            <button key={c.iso} type="button" role="option" aria-selected={c === country} onClick={() => choose(c)}
              className={cn("flex min-h-9 w-full items-center gap-3 rounded-lg px-3 py-1.5 text-left text-sm text-slate-800 hover:bg-slate-50", c === country && "bg-brand-soft font-medium text-brand")}>
              <Flag country={c} />
              <span className="min-w-0 flex-1 truncate">{c.name}</span>
              <span className="text-slate-500">{c.code}</span>
              {c === country && <Check className="h-4 w-4 shrink-0 text-brand" aria-hidden="true" />}
            </button>
          ))}
        </div>
      </Popover>
    </div>
  );
}

/** PhoneInput with its label and error, for forms. */
export function PhoneField({ label, required, error, ...rest }: Omit<Props, "id" | "invalid"> & { label: string; required?: boolean; error?: string }) {
  const id = useId();
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-sm font-medium text-slate-700">{label}{required && <RequiredMark />}</label>
      <PhoneInput id={id} invalid={!!error} {...rest} />
      {error && <span role="alert" className="block text-xs font-medium text-red-600">{error}</span>}
    </div>
  );
}
