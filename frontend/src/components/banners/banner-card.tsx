"use client";
import { ChevronLeft, ChevronRight, Pencil, Trash2 } from "lucide-react";
import { useState, type ReactNode } from "react";
import { ScreenTabs } from "@/components/banners/screen-tabs";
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
function Slider({ screen, label, urls, alt }: { screen: BannerScreen; label: string; urls: string[]; alt: string }) {
  const { width, height } = BANNER_SIZES[screen];
  const [index, setIndex] = useState(0);
  const count = urls.length;
  const current = count ? index % count : 0;
  const go = (step: number) => setIndex((current + step + count) % count);
  return (
    <figure className="min-w-0 space-y-1" aria-roledescription={count > 1 ? "carousel" : undefined}>
      {/* one shape for all three screens, so switching tabs does not make the card jump */}
      <div className="relative flex aspect-[5/2] items-center justify-center rounded-xl bg-slate-50 p-2">
        {count
          // eslint-disable-next-line @next/next/no-img-element -- a signed storage link
          ? <img src={urls[current]} alt={`${alt}: ${label} ${current + 1} of ${count}`} width={width} height={height} className="block h-auto max-h-full w-full rounded-lg object-contain" />
          : <p className="text-xs text-slate-400">No {label.toLowerCase()} picture added</p>}
        {count > 1 && (
          <>
            <button type="button" aria-label={`Previous ${label} picture`} onClick={() => go(-1)} className={cn(ARROW, "left-1.5")}><ChevronLeft className="h-4 w-4" /></button>
            <button type="button" aria-label={`Next ${label} picture`} onClick={() => go(1)} className={cn(ARROW, "right-1.5")}><ChevronRight className="h-4 w-4" /></button>
          </>
        )}
      </div>
      <figcaption className="flex h-5 items-center justify-between gap-2 text-[11px] tabular-nums text-slate-400">
        <span>{width} × {height}</span>
        {count > 1 && (
          <span className="flex">
            {urls.map((url, i) => (
              <button key={url} type="button" aria-label={`Show ${label} picture ${i + 1}`} aria-current={i === current} onClick={() => setIndex(i)} className="flex h-5 min-w-4 items-center justify-center">
                <span className={cn("h-1.5 rounded-full transition-all", i === current ? "w-4 bg-brand" : "w-1.5 bg-slate-300")} />
              </button>
            ))}
          </span>
        )}
        <span aria-live="polite">{count > 1 ? `${current + 1} of ${count}` : ""}</span>
      </figcaption>
    </figure>
  );
}

const LABEL: Record<BannerScreen, string> = { wide: "Website", tablet: "Tablet", mobile: "Mobile" };
const ACTION = "pressable flex min-h-11 items-center justify-center gap-2 text-sm font-semibold";

/** One labelled line of the banner's settings. */
function Row({ label, children, title }: { label: string; children: ReactNode; title?: string }) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-3 px-3.5 py-2">
      <dt className="shrink-0 text-slate-500">{label}</dt>
      <dd className="min-w-0 truncate text-right font-medium text-slate-900" title={title}>{children}</dd>
    </div>
  );
}

/** A banner as a card: its picture for each screen, who sees it, when, and what can be done with it. */
export function BannerCard({ banner: b, status, busy, onToggle, onEdit, onDelete }: Props) {
  const name = b.title || "Banner";
  const clients = b.clients ?? [];
  const [screen, setScreen] = useState<BannerScreen>("wide");
  const found = (urls?: (string | null)[]) => (urls ?? []).filter((url): url is string => !!url);
  const pictures: Record<BannerScreen, string[]> = { wide: found(b.imageUrls), tablet: found(b.tabletImageUrls), mobile: found(b.mobileImageUrls) };
  return (
    <li className="flex flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-card">
      <header className="flex items-center justify-between gap-3 px-4 pt-4">
        <h2 className={cn("truncate text-base font-semibold", b.title ? "text-slate-900" : "text-slate-400")}>{b.title || "Untitled banner"}</h2>
        <span className={cn("shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[12px] font-semibold", status.tone)}>{status.label}</span>
      </header>

      <div className="flex-1 space-y-3 px-4 py-3">
        <ScreenTabs value={screen} onChange={setScreen} counts={{ wide: pictures.wide.length, tablet: pictures.tablet.length, mobile: pictures.mobile.length }} />
        <Slider key={screen} screen={screen} label={LABEL[screen]} urls={pictures[screen]} alt={name} />

        <dl className="divide-y divide-slate-200/70 rounded-xl bg-slate-50 text-[13px]">
          <Row label="Clients" title={clients.map((c) => c.name).join(", ")}>{!clients.length ? "All clients" : `${clients[0].name}${clients.length > 1 ? ` +${clients.length - 1} more` : ""}`}</Row>
          <Row label="Schedule">{b.startsOn || b.endsOn ? `${b.startsOn ? formatDate(b.startsOn) : "Now"} – ${b.endsOn ? formatDate(b.endsOn) : "no end"}` : "Always"}</Row>
          <Row label="Order"><span className="tabular-nums">{b.sortOrder}</span></Row>
          <Row label="Show banner">
            <button type="button" role="switch" aria-checked={b.isActive} aria-label="Show banner" disabled={busy} onClick={onToggle}
              className={cn("relative block h-7 w-12 rounded-full transition-colors disabled:opacity-50", b.isActive ? "bg-emerald-500" : "bg-slate-300")}>
              <span className={cn("absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all", b.isActive ? "left-[1.375rem]" : "left-0.5")} />
            </button>
          </Row>
        </dl>
      </div>

      <footer className="grid grid-cols-2 divide-x divide-slate-100 border-t border-slate-100">
        <button type="button" onClick={onEdit} className={cn(ACTION, "text-brand hover:bg-brand-soft/50")}><Pencil className="h-4 w-4" />Edit</button>
        <button type="button" onClick={onDelete} className={cn(ACTION, "text-red-600 hover:bg-red-50")}><Trash2 className="h-4 w-4" />Delete</button>
      </footer>
    </li>
  );
}
