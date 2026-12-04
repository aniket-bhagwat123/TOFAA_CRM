"use client";
/** "Occasion or event": works like the recipient box. Type to search; a name that is not there can be added. */
import { Check, ChevronDown, Plus } from "lucide-react";
import { useState, type KeyboardEvent } from "react";
import { DidYouMean } from "@/components/ui/did-you-mean";
import { InputField } from "@/components/ui/input-field";
import { cn } from "@/lib/utils";

export type OccasionChoice = { value: string; label: string; name: string };

export function OccasionPicker({ companyId, value, choices, loading, onSelect, onAdd, error }: {
  companyId: string; value: string; choices: OccasionChoice[]; loading: boolean;
  onSelect: (value: string) => void; onAdd?: (name: string) => void; error?: string;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [at, setAt] = useState(0); // the row the keyboard is on
  const selected = choices.find((c) => c.value === value);
  const term = search.trim().toLowerCase();
  const found = term ? choices.filter((c) => c.label.toLowerCase().includes(term)) : choices;
  const show = () => { if (!open) { setSearch(""); setAt(0); setOpen(true); } };
  const close = () => { setOpen(false); setSearch(""); };
  const pick = (c: OccasionChoice) => { onSelect(c.value); close(); };
  const add = () => { const name = search.trim(); close(); onAdd?.(name); };

  function onKeyDown(e: KeyboardEvent) {
    if (e.key === "Enter") {
      e.preventDefault(); // never submits the request
      if (!open) show(); else if (found[at]) pick(found[at]); else if (!loading && term && onAdd) add(); // nothing by that name
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) return show();
      const next = Math.max(0, Math.min(found.length - 1, at + (e.key === "ArrowDown" ? 1 : -1)));
      setAt(next);
      document.getElementById(`occasion-option-${next}`)?.scrollIntoView({ block: "nearest" });
    } else if (e.key === "Escape" && open) { e.stopPropagation(); close(); }
  }

  return (
    <div className="relative" onBlur={(e) => { if (open && !e.currentTarget.contains(e.relatedTarget)) close(); }}>
      <InputField label="Occasion or event" required error={error} disabled={!companyId} autoComplete="off" className="pr-10"
        role="combobox" aria-expanded={open} aria-controls="occasion-options" aria-autocomplete="list" aria-activedescendant={open && found[at] ? `occasion-option-${at}` : undefined}
        placeholder={!companyId ? "Choose the client first" : open && selected ? selected.label : "Search or select an occasion or event"}
        value={open ? search : selected?.label ?? ""}
        onClick={show} onKeyDown={onKeyDown} onChange={(e) => { setSearch(e.target.value); setAt(0); setOpen(true); }} />
      <ChevronDown className="pointer-events-none absolute right-3.5 top-[2.35rem] h-4 w-4 text-slate-400" aria-hidden="true" />
      {open && (
        // preventDefault keeps the focus in the box while an option is clicked
        <div onMouseDown={(e) => e.preventDefault()} className="absolute inset-x-0 top-full z-20 mt-1 rounded-xl border border-slate-200 bg-white py-1 shadow-float">
          <ul id="occasion-options" role="listbox" aria-label="Occasions and events" className="max-h-56 overflow-auto">
            {found.map((c, i) => (
              <li key={c.value} id={`occasion-option-${i}`} role="option" aria-selected={c.value === value} onMouseEnter={() => setAt(i)} onClick={(e) => { e.preventDefault(); pick(c); }}
                className={cn("flex min-h-9 cursor-pointer items-center justify-between gap-3 px-3.5 py-1.5 text-sm text-slate-800", i === at && "bg-slate-50", c.value === value && "bg-brand-soft font-medium text-brand")}>
                <span className="truncate">{c.label}</span>
                {c.value === value && <Check className="h-4 w-4 shrink-0" aria-hidden="true" />}
              </li>
            ))}
          </ul>
          {!found.length && (
            <p role="status" className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3.5 py-2 text-sm text-slate-500">
              {loading ? "Loading…" : !term ? "No occasions yet." : <>
                <span className="min-w-0 break-words">“{search.trim()}” is not in your occasions.</span>
                {onAdd && <button type="button" onClick={(e) => { e.preventDefault(); add(); }} className="inline-flex items-center gap-1 font-semibold text-brand hover:underline"><Plus className="h-4 w-4" aria-hidden="true" />Add occasion</button>}
              </>}
            </p>
          )}
          {!found.length && !loading && <DidYouMean inline term={search} names={choices.map((c) => c.name)} onPick={setSearch} />}
        </div>
      )}
    </div>
  );
}
