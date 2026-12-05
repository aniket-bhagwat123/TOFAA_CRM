"use client";
/**
 * The one upload design used for every picture and logo: a dashed area to click or drop files on.
 * `UploadDropzone` is the empty area; `PhotoUpload` swaps it for a preview once there is a picture.
 */
import { ImagePlus, Loader2, RefreshCw, Trash2, UploadCloud } from "lucide-react";
import { useState, type DragEvent } from "react";
import { cn } from "@/lib/utils";
import { Avatar } from "./avatar";

type DropzoneProps = {
  onFiles: (files: File[]) => void;
  accept: string;
  title?: string;
  hint?: string;
  multiple?: boolean;
  disabled?: boolean;
  busy?: boolean;
  compact?: boolean; // a single line, for use inside a row of a list
  error?: boolean;
  label?: string; // read to screen readers when the title alone is not enough
  className?: string;
};

export function UploadDropzone({ onFiles, accept, title = "Upload picture", hint = "PNG, JPEG or WebP, up to 15 MB", multiple, disabled, busy, compact, error, label, className }: DropzoneProps) {
  const [over, setOver] = useState(false);
  const off = disabled || busy;
  const send = (list: FileList | null) => {
    const files = Array.from(list ?? []);
    if (files.length && !off) onFiles(multiple ? files : files.slice(0, 1));
  };
  const drop = (e: DragEvent) => {
    e.preventDefault(); // also tells an outer drop area that these files are already taken
    setOver(false);
    send(e.dataTransfer.files);
  };
  const Cloud = busy ? Loader2 : UploadCloud;
  return (
    <label
      onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={drop}
      className={cn(
        "flex w-full rounded-xl border border-dashed text-center transition-colors focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/30",
        compact ? "flex-wrap items-center justify-center gap-x-3 gap-y-1 px-3 py-2.5" : "flex-col items-center gap-1 px-4 py-5",
        over ? "border-brand bg-brand-soft/60" : error ? "border-red-400 bg-slate-50/60" : "border-slate-300 bg-slate-50/60",
        off ? "cursor-not-allowed opacity-60" : "pressable cursor-pointer hover:border-brand hover:bg-brand-soft/40",
        className,
      )}
    >
      <Cloud className={cn("shrink-0 text-slate-400", compact ? "h-4 w-4" : "h-6 w-6", busy && "animate-spin")} aria-hidden="true" />
      <span className={cn("inline-flex items-center gap-1.5 font-semibold text-brand", compact ? "text-xs" : "text-sm")}>
        <ImagePlus className="h-4 w-4" aria-hidden="true" />{busy ? "Uploading…" : title}
      </span>
      <span className={cn("text-slate-500", compact ? "text-[11px]" : "text-xs")}>{hint}</span>
      <input type="file" accept={accept} multiple={multiple} disabled={off} aria-label={label ?? title} className="sr-only"
        onChange={(e) => { send(e.target.files); e.target.value = ""; }} />
    </label>
  );
}

export const UPLOAD_ACTION = "pressable inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50";

type PhotoProps = Omit<DropzoneProps, "onFiles" | "multiple" | "compact" | "error"> & {
  src?: string | null;
  name?: string | null; // for the initials if a saved photo fails to load
  shape?: "circle" | "square" | "logo";
  onFile: (file: File) => void;
  onRemove?: () => void;
};

/** One photo or logo: the upload area while there is none, otherwise its preview with Change and Remove. */
export function PhotoUpload({ src, name, shape = "circle", onFile, onRemove, ...zone }: PhotoProps) {
  const off = zone.disabled || zone.busy;
  if (!src) return <UploadDropzone {...zone} onFiles={(files) => onFile(files[0])} />;
  return (
    <div className="flex items-center gap-4 rounded-xl border border-slate-200 bg-slate-50/60 p-3">
      {zone.busy ? <Loader2 className="h-8 w-8 shrink-0 animate-spin text-brand" aria-label="Uploading" />
        // eslint-disable-next-line @next/next/no-img-element -- a saved logo, shown whole
        : shape === "logo" ? <img src={src} alt={name ? `${name} logo` : "Logo"} className="h-16 w-16 shrink-0 rounded-xl border border-slate-200 bg-white object-contain" />
        : <Avatar src={src} name={name} size="lg" square={shape === "square"} />}
      <div className="min-w-0 space-y-1.5">
        <div className="flex flex-wrap gap-2">
          <label className={cn(UPLOAD_ACTION, off && "cursor-not-allowed opacity-60")}>
            <RefreshCw className="h-3.5 w-3.5" />Change
            <input type="file" accept={zone.accept} disabled={off} aria-label={zone.label ?? "Change picture"} className="sr-only"
              onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) onFile(file); }} />
          </label>
          {onRemove && <button type="button" disabled={off} onClick={onRemove} className={cn(UPLOAD_ACTION, "text-red-600 hover:bg-red-50 disabled:opacity-60")}><Trash2 className="h-3.5 w-3.5" />Remove</button>}
        </div>
        {zone.hint && <p className="text-xs text-slate-500">{zone.hint}</p>}
      </div>
    </div>
  );
}
