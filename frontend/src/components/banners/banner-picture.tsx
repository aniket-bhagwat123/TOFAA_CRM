"use client";
import { CheckCircle2, Crop, RefreshCw, Trash2, type LucideIcon } from "lucide-react";
import { UPLOAD_ACTION as ACTION, UploadDropzone } from "@/components/ui/upload-dropzone";
import { BANNER_SIZES, MAX_PICTURES, type BannerScreen } from "@/lib/banner-crop";
import { cn } from "@/lib/utils";

/** One picture as the form shows it. */
export type ShownPicture = { key: string; url: string | null; canAdjust: boolean };

type Props = {
  screen: BannerScreen; title: string; description: string; icon: LucideIcon; required?: boolean; pictures: ShownPicture[]; error?: string;
  onAdd: (file: File) => void; onReplace: (key: string, file: File) => void; onAdjust: (key: string) => void; onRemove: (key: string) => void;
};

const ACCEPT = "image/png,image/jpeg,image/webp";

/** One screen's pictures in the form: which screen and size, whether one is needed, each picture and a place to add more. */
export function BannerPicture({ screen, title, description, icon: Icon, required, pictures, error, onAdd, onReplace, onAdjust, onRemove }: Props) {
  const { width, height } = BANNER_SIZES[screen];
  const count = pictures.length;
  return (
    <div className={cn("rounded-2xl border bg-white p-3.5", error ? "border-red-300" : "border-slate-200")}>
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand"><Icon className="h-5 w-5" aria-hidden="true" /></span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="text-sm font-semibold text-slate-900">{title}</h4>
            <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold", required ? "bg-red-50 text-red-700" : "bg-slate-100 text-slate-500")}>{required ? "Required" : "Optional"}</span>
            {count > 0 && <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700"><CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />{count} of {MAX_PICTURES} added</span>}
          </div>
          <p className="text-xs text-slate-500">{description}</p>
        </div>
        <span className="shrink-0 whitespace-nowrap rounded-lg bg-slate-100 px-2 py-1 text-[11px] font-semibold tabular-nums text-slate-600">{width} × {height}</span>
      </div>

      {count > 0 && (
        <ol className="mt-3 space-y-3">
          {pictures.map((picture, i) => (
            <li key={picture.key} className="space-y-2 rounded-xl border border-slate-100 bg-slate-50/60 p-2.5">
              {picture.url
                // eslint-disable-next-line @next/next/no-img-element -- a local preview or a signed link
                ? <img src={picture.url} alt={`${title} picture ${i + 1}`} width={width} height={height} className={cn("block h-auto w-full rounded-lg border border-slate-200", screen !== "wide" && "mx-auto max-w-xs")} />
                : <p className="py-3 text-center text-xs text-slate-400">Picture unavailable</p>}
              <div className="flex flex-wrap items-center justify-end gap-2">
                <span className="mr-auto text-xs font-semibold text-slate-500">Slide {i + 1}</span>
                <label className={ACTION}>
                  <RefreshCw className="h-3.5 w-3.5" />Change
                  <input type="file" accept={ACCEPT} aria-label={`Change ${title} picture ${i + 1}`} className="sr-only" onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) onReplace(picture.key, file); }} />
                </label>
                {picture.canAdjust && <button type="button" onClick={() => onAdjust(picture.key)} className={ACTION}><Crop className="h-3.5 w-3.5" />Adjust crop</button>}
                {/* a required screen keeps at least one picture: use Change instead */}
                {!(required && count === 1) && <button type="button" onClick={() => onRemove(picture.key)} className={cn(ACTION, "text-red-600 hover:bg-red-50")}><Trash2 className="h-3.5 w-3.5" />Remove</button>}
              </div>
            </li>
          ))}
        </ol>
      )}

      {count < MAX_PICTURES && (
        <UploadDropzone className="mt-3" compact={count > 0} accept={ACCEPT} title={count ? "Add another picture" : "Upload picture"} label={`${title} picture`}
          error={!!error} onFiles={(files) => onAdd(files[0])} />
      )}
      {error && <p role="alert" className="mt-2 text-xs font-medium text-red-600">{error}</p>}
    </div>
  );
}
