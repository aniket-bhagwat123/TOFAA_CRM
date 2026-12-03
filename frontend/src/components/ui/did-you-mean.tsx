"use client";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { allPages, suggest } from "@/lib/suggest";
import { apiClient } from "@/services/api-client";

type Props = {
  term: string;
  /** Names already on the screen, or `load` to read them (the same list and filters, without the search). */
  names?: Array<string | null | undefined>;
  load?: () => Promise<Array<string | null | undefined>>;
  /** Changes when the filters change, so the names are read again. */
  watch?: string;
  onPick: (name: string) => void;
  /** Show in place instead of floating: for lists that already sit under their search box in a popover. */
  inline?: boolean;
};

type Name = string | null | undefined;

/** The names of a list endpoint with the screen's filters but no search. Reads every page when it is paged. */
export function listNames<T>(path: string, params: Record<string, unknown>, pick: (row: T) => Name | Name[]): Promise<Name[]> {
  const query = Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== ""));
  let whole = false; // an unpaged endpoint answers with everything at once
  return allPages<T>(async (page) => {
    if (whole) return [];
    const { data } = await apiClient.get<T[] | { items: T[] }>(path, { params: { ...query, page, limit: 100 } });
    whole = Array.isArray(data);
    return Array.isArray(data) ? data : data.items;
  }, 100).then((rows) => rows.flatMap((row) => pick(row) ?? []));
}

/** Close spellings to pick, as a dropdown under the search box that found nothing. Renders nothing when none is close. */
export function DidYouMean({ term, names, load, watch = "", onPick, inline = false }: Props) {
  const [loaded, setLoaded] = useState<Array<string | null | undefined>>([]);
  const loader = useRef(load);
  loader.current = load;
  const wanted = term.trim().length >= 3;
  useEffect(() => {
    if (!wanted || !loader.current) return;
    let live = true;
    setLoaded([]);
    loader.current().then((list) => { if (live) setLoaded(list); }).catch(() => undefined); // no suggestions is fine
    return () => { live = false; };
  }, [wanted, watch]);

  const found = suggest(term, names ?? loaded);
  const wantedValue = term.trim();
  const any = found.length > 0;
  const [box, setBox] = useState<HTMLElement | null>(null); // the search box the list hangs under
  const [open, setOpen] = useState(true);

  // The search box is the field holding this term: the one being typed in, else the first visible one.
  useEffect(() => {
    if (inline || !any) return;
    const holds = (el: Element | null): el is HTMLInputElement =>
      el instanceof HTMLInputElement && (el.type === "search" || el.type === "text") && el.value.trim() === wantedValue;
    const input = holds(document.activeElement) ? document.activeElement
      : Array.from(document.querySelectorAll("input")).find((el) => holds(el) && el.offsetParent !== null);
    const parent = input?.parentElement ?? null;
    if (parent && getComputedStyle(parent).position === "static") parent.style.position = "relative";
    setBox(parent);
    setOpen(true);
  }, [inline, any, wantedValue]);

  // Closes like any dropdown: Escape or a click elsewhere. Going back to the search box opens it again.
  useEffect(() => {
    if (!box) return;
    const show = () => setOpen(true);
    const away = (event: Event) => { if (!box.contains(event.target as Node)) setOpen(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    box.addEventListener("focusin", show);
    box.addEventListener("input", show);
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", escape);
    return () => {
      box.removeEventListener("focusin", show);
      box.removeEventListener("input", show);
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", escape);
    };
  }, [box]);

  if (!any) return null;
  const list = (
    <div role="group" aria-label="Did you mean" onMouseDown={(event) => event.preventDefault()}
      className={inline ? "px-1 py-1 text-left" : "absolute left-0 right-0 top-full z-50 mt-1 min-w-[14rem] rounded-xl border border-slate-200 bg-white p-1.5 text-left shadow-lg"}>
      <p role="status" className="px-3 py-1 text-xs font-normal text-slate-500">Did you mean:</p>
      {found.map((name) => (
        <button key={name} type="button" onClick={() => onPick(name)}
          className="block w-full truncate rounded-lg px-3 py-2 text-left text-sm font-medium text-slate-800 hover:bg-brand-soft hover:text-brand focus-visible:bg-brand-soft">
          {name}
        </button>
      ))}
    </div>
  );
  if (inline) return list; // inside a small popover a floating list would be cut off
  return open && box?.isConnected ? createPortal(list, box) : null;
}
