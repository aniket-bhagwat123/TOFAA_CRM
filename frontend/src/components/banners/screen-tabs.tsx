"use client";
import { Monitor, Smartphone, Tablet } from "lucide-react";
import type { BannerScreen } from "@/lib/banner-crop";
import { cn } from "@/lib/utils";

const TABS = [
  { screen: "wide", label: "Website", Icon: Monitor },
  { screen: "tablet", label: "Tablet", Icon: Tablet },
  { screen: "mobile", label: "Mobile", Icon: Smartphone },
] as const;

type Props = {
  value: BannerScreen; onChange: (screen: BannerScreen) => void;
  counts: Record<BannerScreen, number>; // pictures on each screen
  errors?: Partial<Record<BannerScreen, string>>; // marks a tab that needs attention while another is open
};

/** An iPhone-style segmented control that picks which screen's pictures are shown. */
export function ScreenTabs({ value, onChange, counts, errors }: Props) {
  return (
    <div role="tablist" aria-label="Screen size" className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
      {TABS.map(({ screen, label, Icon }) => {
        const on = screen === value;
        return (
          <button key={screen} type="button" role="tab" aria-selected={on} onClick={() => onChange(screen)}
            className={cn("pressable flex min-h-9 min-w-0 items-center justify-center gap-1.5 rounded-lg px-2 text-[13px] font-semibold", on ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800")}>
            <Icon className="h-4 w-4 shrink-0 max-[419px]:hidden" aria-hidden="true" />
            <span className="truncate">{label}</span>
            {errors?.[screen] ? <span className="h-2 w-2 shrink-0 rounded-full bg-red-500" aria-label="Needs attention" />
              : <span className={cn("shrink-0 rounded-full px-1.5 text-[11px] tabular-nums", on ? "bg-brand-soft text-brand" : "bg-slate-200/70")} aria-label={`${counts[screen]} pictures`}>{counts[screen]}</span>}
          </button>
        );
      })}
    </div>
  );
}
