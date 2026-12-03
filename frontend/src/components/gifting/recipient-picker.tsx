"use client";
/** "Who is it for?": one box to search the client's recipients and pick one. The search itself runs on the server. */
import { Check, ChevronDown, UserPlus } from "lucide-react";
import { useState, type KeyboardEvent } from "react";
import { DidYouMean, listNames } from "@/components/ui/did-you-mean";
import { InputField } from "@/components/ui/input-field";
import { cn } from "@/lib/utils";
import type { Person } from "@/types/people";

const text = (p: Person) => `${p.name}${p.city ? ` · ${p.city}` : ""}`;

export function RecipientPicker({ companyId, selected, people, loading, search, onSearch, onSelect, onAdd, error }: {
  companyId: string; selected: Person | null; people: Person[]; loading: boolean;
  search: string; onSearch: (term: string) => void; onSelect: (person: Person) => void; onAdd: (name: string) => void; error?: string;
}) {
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0); // the row the keyboard is on
  const show = () => { if (!open) { onSearch(""); setAt(0); setOpen(true); } };
  const close = () => { setOpen(false); onSearch(""); };
  const pick = (p: Person) => { onSelect(p); close(); };
  const add = () => { const name = search.trim(); close(); onAdd(name); };

  function onKeyDown(e: KeyboardEvent) {
    if (e.key === "Enter") {
      e.preventDefault(); // never submits the request
      if (!open) show(); else if (people[at]) pick(people[at]); else if (!loading && search.trim()) add(); // nobody by that name
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) return show();
      const next = Math.max(0, Math.min(people.length - 1, at + (e.key === "ArrowDown" ? 1 : -1)));
      setAt(next);
      document.getElementById(`recipient-option-${next}`)?.scrollIntoView({ block: "nearest" });
    } else if (e.key === "Escape" && open) { e.stopPropagation(); close(); }
  }

  return (
    <div className="relative" onBlur={(e) => { if (open && !e.currentTarget.contains(e.relatedTarget)) close(); }}>
      <InputField label="Who is it for?" required error={error} disabled={!companyId} autoComplete="off" className="pr-10"
        role="combobox" aria-expanded={open} aria-controls="recipient-options" aria-autocomplete="list" aria-activedescendant={open && people[at] ? `recipient-option-${at}` : undefined}
        placeholder={!companyId ? "Choose the client first" : open && selected ? text(selected) : "Search or select a recipient"}
        value={open ? search : selected ? text(selected) : ""}
        onClick={show} onKeyDown={onKeyDown} onChange={(e) => { onSearch(e.target.value); setAt(0); setOpen(true); }} />
      <ChevronDown className="pointer-events-none absolute right-3.5 top-[2.35rem] h-4 w-4 text-slate-400" aria-hidden="true" />
      {open && (
        // preventDefault keeps the focus in the box while an option is clicked
        <div onMouseDown={(e) => e.preventDefault()} className="absolute inset-x-0 top-full z-20 mt-1 rounded-xl border border-slate-200 bg-white py-1 shadow-float">
          <ul id="recipient-options" role="listbox" aria-label="Recipients" className="max-h-56 overflow-auto">
            {people.map((p, i) => (
              <li key={p.id} id={`recipient-option-${i}`} role="option" aria-selected={p.id === selected?.id} onMouseEnter={() => setAt(i)} onClick={(e) => { e.preventDefault(); pick(p); }}
                className={cn("flex min-h-9 cursor-pointer items-center justify-between gap-3 px-3.5 py-1.5 text-sm text-slate-800", i === at && "bg-slate-50", p.id === selected?.id && "bg-brand-soft font-medium text-brand")}>
                <span className="truncate">{text(p)}</span>
                {p.id === selected?.id && <Check className="h-4 w-4 shrink-0" aria-hidden="true" />}
              </li>
            ))}
          </ul>
          {!people.length && (
            <p role="status" className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3.5 py-2 text-sm text-slate-500">
              {loading ? "Searching…" : !search.trim() ? "No recipients yet." : <>
                <span className="min-w-0 break-words">“{search.trim()}” is not in your recipients.</span>
                <button type="button" onClick={(e) => { e.preventDefault(); add(); }} className="inline-flex items-center gap-1 font-semibold text-brand hover:underline"><UserPlus className="h-4 w-4" aria-hidden="true" />Add recipient</button>
              </>}
            </p>
          )}
          {!people.length && !loading && <DidYouMean inline term={search} watch={companyId} load={() => listNames<Person>("/people", { companyId }, (p) => p.name)} onPick={onSearch} />}
        </div>
      )}
    </div>
  );
}
