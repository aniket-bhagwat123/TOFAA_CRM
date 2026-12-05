"use client";
import { ChevronLeft, ChevronRight, Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import { Tooltip } from "@/components/ui/tooltip";
import { BANNER_SIZES, type BannerScreen } from "@/lib/banner-crop";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Banner } from "@/types/people";

type Props = {
  banner: Banner; status: { label: string; tone: string }; busy: boolean;
  onToggle: () => void; onEdit: () => void; onDelete: () => void;
};

const ARROW = "pressable absolute inset-y-0 my-auto flex h-6 w-6 items-center justify-center rounded-full bg-white/90 text-slate-900 shadow hover:bg-white";

/** One screen's pictures in their own shape, as a slider when there are several, or a note that none was added. */
function Slider({ screen, label, urls, alt }: { screen: BannerScreen; label: string; urls?: (string | null)[]; alt: string }) {
  const { width, height } = BANNER_SIZES[screen];
  const found = (urls ?? []).filter((url): url is string => !!url);
  const [index, setIndex] = useState(0);
  const count = found.length;
  const current = count ? index % count : 0;
  const go = (step: number) => setIndex((current + step + count) % count);
  return (
    <figure className="min-w-0 space-y-1" aria-roledescription={count > 1 ? "carousel" : undefined}>
      <figcaption className="flex items-baseline justify-between gap-2 text-[12px] font-semibold text-slate-600">
        <span className="truncate">{label} <span className="font-normal text-slate-400">{width} × {height}</span></span>
        {count > 1 && <span className="shrink-0 font-medium tabular-nums text-slate-500" aria-live="polite">{current + 1} / {count}</span>}
      </figcaption>
      {count ? (
        <div className="relative">
          {/* eslint-disable-next-line @next/next/no-img-element -- a signed storage link */}
          <img src={found[current]} alt={`${alt}: ${label} ${current + 1} of ${count}`} width={width} height={height} className="block h-auto w-full rounded-lg border border-slate-200" />
          {count > 1 && (
            <>
              <button type="button" aria-label={`Previous ${label} picture`} onClick={() => go(-1)} className={cn(ARROW, "left-1")}><ChevronLeft className="h-4 w-4" /></button>
              <button type="button" aria-label={`Next ${label} picture`} onClick={() => go(1)} className={cn(ARROW, "right-1")}><ChevronRight className="h-4 w-4" /></button>
            </>
          )}
        </div>
      ) : <div className="flex items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50 text-xs text-slate-400" style={{ aspectRatio: `${width} / ${height}` }}>Not added</div>}
      {count > 1 && (
        <div className="flex justify-center gap-1">
          {found.map((url, i) => (
            <button key={url} type="button" aria-label={`Show ${label} picture ${i + 1}`} aria-current={i === current} onClick={() => setIndex(i)} className="flex h-4 min-w-4 items-center justify-center">
              <span className={cn("h-1.5 rounded-full transition-all", i === current ? "w-4 bg-brand" : "w-1.5 bg-slate-300")} />
            </button>
          ))}
        </div>
      )}
    </figure>
  );
}

/** A banner as a card: its picture for each screen, who sees it, when, and what can be done with it. */
export function BannerCard({ banner: b, status, busy, onToggle, onEdit, onDelete }: Props) {
  const name = b.title || "Banner";
  const clients = b.clients ?? [];
  return (
    <li className="flex flex-col rounded-2xl border border-slate-200/80 bg-white shadow-card">
      <header className="flex items-center justify-between gap-3 px-4 pt-4">
        <h2 className={cn("truncate text-sm font-semibold", b.title ? "text-slate-900" : "text-slate-400")}>{b.title || "Untitled banner"}</h2>
        <span className={cn("shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-[12px] font-semibold", status.tone)}>{status.label}</span>
      </header>

      <div className="flex-1 space-y-3 px-4 py-3">
        <Slider screen="wide" label="Website" urls={b.imageUrls} alt={name} />
        <div className="grid grid-cols-[3fr_2fr] items-start gap-3">
          <Slider screen="tablet" label="Tablet" urls={b.tabletImageUrls} alt={name} />
          <Slider screen="mobile" label="Mobile" urls={b.mobileImageUrls} alt={name} />
        </div>
      </div>

      <dl className="grid grid-cols-[1fr_auto_auto] gap-3 border-t border-slate-100 px-4 py-3 text-xs">
        <div className="min-w-0">
          <dt className="text-slate-400">Clients</dt>
          <dd className="truncate font-medium text-slate-700" title={clients.map((c) => c.name).join(", ")}>
            {!clients.length ? "All clients" : `${clients[0].name}${clients.length > 1 ? ` +${clients.length - 1} more` : ""}`}
          </dd>
        </div>
        <div>
          <dt className="text-slate-400">Schedule</dt>
          <dd className="whitespace-nowrap font-medium text-slate-700">{b.startsOn || b.endsOn ? `${b.startsOn ? formatDate(b.startsOn) : "Now"} – ${b.endsOn ? formatDate(b.endsOn) : "no end"}` : "Always"}</dd>
        </div>
        <div className="text-right">
          <dt className="text-slate-400">Order</dt>
          <dd className="font-medium tabular-nums text-slate-700">{b.sortOrder}</dd>
        </div>
      </dl>

      <footer className="flex items-center justify-between border-t border-slate-100 px-4 py-2">
        <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
          <button type="button" role="switch" aria-checked={b.isActive} aria-label={b.isActive ? "Switch off" : "Switch on"} disabled={busy} onClick={onToggle}
            className={cn("relative h-5 w-9 rounded-full transition-colors disabled:opacity-50", b.isActive ? "bg-brand" : "bg-slate-300")}>
            <span className={cn("absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all", b.isActive ? "left-[1.125rem]" : "left-0.5")} />
          </button>
          {b.isActive ? "On" : "Off"}
        </label>
        <div className="flex gap-1">
          <Tooltip label="Edit"><button type="button" aria-label="Edit" onClick={onEdit} className="pressable rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800"><Pencil className="h-4 w-4" /></button></Tooltip>
          <Tooltip label="Delete" align="end"><button type="button" aria-label="Delete" onClick={onDelete} className="pressable rounded-lg p-2 text-slate-500 hover:bg-red-50 hover:text-red-600"><Trash2 className="h-4 w-4" /></button></Tooltip>
        </div>
      </footer>
    </li>
  );
}
