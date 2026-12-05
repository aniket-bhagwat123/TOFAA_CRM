"use client";
import { ChevronDown, X } from "lucide-react";
import { useCallback, useRef, useState } from "react";
import { DidYouMean } from "@/components/ui/did-you-mean";
import { Popover } from "@/components/ui/popover";
import { SearchInput } from "@/components/ui/search-input";
import { Skeleton } from "@/components/ui/skeleton";
import { useApi } from "@/hooks/use-api";
import { cn } from "@/lib/utils";
import type { Banner } from "@/types/people";
import { until } from "./taken-clients";

type Client = { id: string; name: string };
type Props = {
  allowEveryone: boolean; everyone: boolean; onEveryone: (value: boolean) => void;
  chosen: string[]; onChosen: (ids: string[]) => void; known?: Client[]; error?: string;
  taken: Map<string, Banner>; // clients another banner already covers: not offered again
};

const ROW = "flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-2 text-sm text-slate-800 hover:bg-slate-50";
const CHECK = "h-4 w-4 shrink-0 rounded border-slate-300 accent-brand";

/**
 * Which clients see a banner, in one dropdown of checkboxes. For an admin the first box is "All clients" (every client,
 * including ones added later); for a KAM it ticks all of their own. Only clients set up in Gifting OS that do not have a
 * banner yet are offered; the others are listed below with how long theirs lasts.
 */
export function BannerClients({ allowEveryone, everyone, onEveryone, chosen, onChosen, known = [], error, taken }: Props) {
  const accounts = useApi<Client[]>("/gifting-planning/accounts");
  const [open, setOpen] = useState(false);
  const [width, setWidth] = useState(300);
  const [search, setSearch] = useState("");
  const trigger = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => setOpen(false), []);
  // A client already on the banner stays listed (and can be removed) even if it is no longer linked.
  const every = [...(accounts.data ?? []), ...known.filter((k) => accounts.data && !accounts.data.some((a) => a.id === k.id))];
  const all = every.filter((c) => !taken.has(c.id) || chosen.includes(c.id));
  const busy = every.filter((c) => taken.has(c.id) && !chosen.includes(c.id));
  // "All clients" would also cover those who have a banner, so it is offered only while nobody does.
  const allowAll = allowEveryone && (everyone || taken.size === 0);
  const shown = all.filter((c) => c.name.toLowerCase().includes(search.trim().toLowerCase()));
  const picked = everyone ? [] : all.filter((c) => chosen.includes(c.id));
  const allTicked = allowAll ? everyone : all.length > 0 && all.every((c) => chosen.includes(c.id));
  const count = chosen.length;
  const summary = everyone ? "All clients" : count ? `${count} client${count === 1 ? "" : "s"} selected` : "Select clients";

  function toggleAll() {
    if (!allowAll) return onChosen(allTicked ? [] : all.map((c) => c.id));
    onEveryone(!everyone);
    onChosen([]);
  }
  /** Unticking one client while "All clients" is on keeps all the others. */
  function toggle(id: string) {
    if (everyone) {
      onEveryone(false);
      return onChosen(all.filter((c) => c.id !== id).map((c) => c.id));
    }
    onChosen(chosen.includes(id) ? chosen.filter((c) => c !== id) : [...chosen, id]);
  }

  return (
    <div className="space-y-2">
      <span className="block text-sm font-medium text-slate-700">Show to<span className="ml-0.5 font-semibold text-red-600" aria-hidden="true">*</span></span>
      <button ref={trigger} type="button" aria-haspopup="dialog" aria-expanded={open} aria-label={`Show to: ${summary}`}
        onClick={() => { setWidth(trigger.current?.offsetWidth ?? 300); setSearch(""); setOpen((value) => !value); }}
        className={cn("flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border bg-white px-3.5 text-left text-sm hover:border-brand/50", error ? "border-red-400" : "border-slate-300")}>
        <span className={cn("truncate", everyone || count ? "font-medium text-slate-900" : "text-slate-400")}>{summary}</span>
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-slate-500 transition-transform", open && "rotate-180")} aria-hidden="true" />
      </button>

      <Popover anchor={trigger} open={open} onClose={close} width={width} label="Choose clients">
        <div className="space-y-2">
          <SearchInput className="sm:w-full" value={search} onChange={setSearch} placeholder="Search clients" />
          {accounts.error && !accounts.data ? <p role="alert" className="text-sm text-red-600">{accounts.error}</p>
            : !accounts.data ? <div className="space-y-2"><Skeleton className="h-5 w-2/3" /><Skeleton className="h-5 w-1/2" /></div>
              : (
                <>
                  {!search.trim() && (allowAll || all.length > 0) && (
                    <label className={cn(ROW, "border-b border-slate-100 font-semibold")}>
                      <input type="checkbox" checked={allTicked} onChange={toggleAll} className={CHECK} />{allowAll ? "All clients" : busy.length ? "Select all pending clients" : "Select all my clients"}
                    </label>
                  )}
                  {shown.length ? (
                    <ul className="max-h-56 overflow-y-auto">
                      {shown.map((c) => (
                        <li key={c.id}>
                          <label className={ROW}>
                            <input type="checkbox" checked={everyone || chosen.includes(c.id)} onChange={() => toggle(c.id)} className={CHECK} />{c.name}
                          </label>
                        </li>
                      ))}
                    </ul>
                  ) : <><p className="px-2 py-2 text-sm text-slate-500">{all.length ? "No client matches." : busy.length ? "Every client already has a banner." : "No client of yours is set up in Gifting OS yet."}</p><DidYouMean term={search} onPick={setSearch} names={all.map((c) => c.name)} /></>}
                </>
              )}
        </div>
      </Popover>

      {picked.length > 0 && (
        <ul className="flex max-h-28 flex-wrap gap-2 overflow-y-auto">
          {picked.map((c) => (
            <li key={c.id} className="inline-flex items-center gap-1.5 rounded-full bg-brand-soft py-1 pl-3 pr-1.5 text-xs font-semibold text-brand">
              {c.name}
              <button type="button" aria-label={`Remove ${c.name}`} onClick={() => toggle(c.id)} className="rounded-full p-0.5 hover:bg-white"><X className="h-3.5 w-3.5" /></button>
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-slate-500">{everyone ? "Every client sees this banner, including clients added later." : "Only the ticked clients see this banner."}</p>
      {error && <p role="alert" className="text-xs font-medium text-red-600">{error}</p>}
      {busy.length > 0 && (
        <details className="rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
          <summary className="cursor-pointer font-semibold">{busy.length} client{busy.length === 1 ? " already has" : "s already have"} a banner</summary>
          <ul className="mt-2 max-h-36 space-y-1 overflow-y-auto">
            {busy.map((c) => <li key={c.id} className="flex justify-between gap-3"><span className="min-w-0 truncate">{c.name}</span><span className="shrink-0 text-slate-500">{until(taken.get(c.id)!)}</span></li>)}
          </ul>
        </details>
      )}
    </div>
  );
}
