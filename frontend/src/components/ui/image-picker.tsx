"use client";
import { useEffect, useState } from "react";
import { ACCEPT_ATTR, prepareImage } from "@/lib/image";
import { PhotoUpload } from "./upload-dropzone";

type Props = {
  label: string;
  name?: string | null; // for the initials shown until a photo is chosen
  file: File | null;
  onChange: (file: File | null) => void;
  existingUrl?: string | null;
  hint?: string;
  square?: boolean;
};

/** Pick a photo (camera or gallery on phones). It is resized here; the parent decides when to upload. */
export function ImagePicker({ label, name, file, onChange, existingUrl, hint, square }: Props) {
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!file) return setPreview(null);
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  async function pick(f: File | undefined) {
    if (!f) return;
    setBusy(true);
    setError(null);
    try {
      onChange(await prepareImage(f));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not use that image.");
    } finally {
      setBusy(false);
    }
  }

  const shown = preview ?? existingUrl ?? null;
  return (
    <div className="space-y-2">
      <span className="text-sm font-medium text-slate-700">{label}</span>
      <PhotoUpload src={shown} name={name} shape={square ? "square" : "circle"} accept={ACCEPT_ATTR} busy={busy} title="Upload photo" label={`Upload ${label.toLowerCase()}`}
        hint={hint ?? "PNG, JPEG or WebP, up to 15 MB. Optional."} onFile={(f) => void pick(f)} onRemove={file ? () => onChange(null) : undefined} />
      {error && <p className="text-xs text-red-600" role="alert">{error}</p>}
    </div>
  );
}
