"use client";
import { ImagePlus, Plus, Trash2 } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { ACCEPT_ATTR, prepareImage } from "@/lib/image";
import { apiClient, errorMessage } from "@/services/api-client";
import type { GiftRequest, GiftRequestDetail } from "@/types/gifting";

const MAX_OPTIONS = 5; // as in Gifting OS
const FIELD = "w-full rounded-xl border border-slate-300/80 bg-white px-3.5 py-2.5 text-sm outline-none placeholder:text-slate-400 focus:border-brand focus:ring-4 focus:ring-brand/15";

// file: picked but not uploaded yet. preview: how it looks until then. imageUrl: where Gifting OS keeps it.
type Option = { name: string; description: string; price: string; imageUrl?: string; file?: File; preview?: string };
const EMPTY: Option = { name: "", description: "", price: "" };
const letter = (index: number) => String.fromCharCode(65 + index);

/** "Share a proposal", laid out like Gifting OS's. Mounted only while open, so it starts from the request's last proposal. */
export function ProposalDialog({ requestId, proposal, onClose, onDone }: {
  requestId: string; proposal: GiftRequest["proposal"]; onClose: () => void; onDone: (d: GiftRequestDetail) => void;
}) {
  const [note, setNote] = useState(proposal?.note ?? "");
  const [options, setOptions] = useState<Option[]>(() => proposal?.options?.length
    ? proposal.options.map((o) => ({ name: o.name, description: o.description ?? "", price: String(o.price), imageUrl: o.imageUrl ?? undefined }))
    : [EMPTY]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const change = (index: number, patch: Partial<Option>) => { setOptions((current) => current.map((o, i) => (i === index ? { ...o, ...patch } : o))); setError(""); };

  async function send(event: FormEvent) {
    event.preventDefault();
    const rows = options.filter((o) => o.name.trim() || o.price.trim());
    if (!rows.length || rows.some((o) => !o.name.trim() || o.price.trim() === "" || !(Number(o.price) >= 0))) return setError("Each option needs a name and a price.");
    setBusy(true);
    try {
      // Photos go up only now, so closing the form leaves nothing behind. A retry reuses what is already uploaded.
      for (let i = 0; i < rows.length; i++) {
        const { file, imageUrl } = rows[i];
        if (!file || imageUrl) continue;
        const form = new FormData();
        form.append("file", file);
        const saved = await apiClient.post<{ url: string }>(`/gifting-requests/${requestId}/proposal-image`, form, { timeout: 30000 });
        const uploaded = { ...rows[i], imageUrl: saved.data.url };
        setOptions((current) => current.map((o) => (o === rows[i] ? uploaded : o)));
        rows[i] = uploaded;
      }
      const res = await apiClient.post<GiftRequestDetail>(`/gifting-requests/${requestId}/actions`, {
        action: "publish_proposal",
        proposal: {
          note: note.trim() || undefined,
          options: rows.map((o) => ({ name: o.name.trim(), description: o.description.trim() || undefined, price: Number(o.price), imageUrl: o.imageUrl })),
        },
      });
      toast.success("Proposal sent to the client");
      onDone(res.data);
      onClose();
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  }

  return (
    <Modal open title="Share a proposal" width="2xl" onClose={() => { if (!busy) onClose(); }}>
      <form noValidate onSubmit={(e) => void send(e)} className="space-y-5 text-sm">
        <label className="block space-y-1.5 font-medium text-slate-800">
          <span>Note to the client <span className="font-normal text-slate-500">(optional)</span></span>
          <textarea rows={2} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} className={FIELD} />
        </label>
        <div className="space-y-3">
          {options.map((o, i) => (
            <div key={i} className="space-y-2 rounded-xl border border-slate-200 p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold tracking-wide text-slate-500">OPTION {letter(i)}</span>
                {options.length > 1 && <button type="button" aria-label={`Remove option ${letter(i)}`} disabled={busy} onClick={() => setOptions((current) => current.filter((_, n) => n !== i))} className="pressable rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"><Trash2 className="h-4 w-4" /></button>}
              </div>
              <Photo name={o.name || "Gift"} src={o.preview ?? o.imageUrl} label={`Photo for option ${letter(i)}`} disabled={busy}
                onPick={(file, preview) => change(i, { file, preview, imageUrl: undefined })}
                onRemove={() => change(i, { file: undefined, preview: undefined, imageUrl: undefined })} />
              <input aria-label={`Gift name for option ${letter(i)}`} placeholder="Enter gift name" maxLength={180} value={o.name} onChange={(e) => change(i, { name: e.target.value })} className={FIELD} />
              <textarea aria-label={`Description for option ${letter(i)}`} placeholder="Enter description" rows={2} maxLength={1000} value={o.description} onChange={(e) => change(i, { description: e.target.value })} className={FIELD} />
              <input aria-label={`Price for option ${letter(i)}`} placeholder="Enter price per recipient (₹)" inputMode="decimal" value={o.price} onChange={(e) => change(i, { price: e.target.value.replace(/[^0-9.]/g, "") })} className={FIELD} />
            </div>
          ))}
          {options.length < MAX_OPTIONS && <Button type="button" variant="secondary" disabled={busy} onClick={() => setOptions((current) => [...current, EMPTY])}><Plus className="h-4 w-4" />Add option</Button>}
        </div>
        {error && <p role="alert" className="text-red-600">{error}</p>}
        <div className="flex flex-col-reverse gap-3 border-t border-slate-200 pt-5 sm:flex-row sm:justify-end">
          <Button type="button" variant="secondary" disabled={busy} onClick={onClose}>Close</Button>
          <Button type="submit" loading={busy}>Send proposal</Button>
        </div>
      </form>
    </Modal>
  );
}

function Photo({ name, src, label, disabled, onPick, onRemove }: {
  name: string; src?: string; label: string; disabled: boolean; onPick: (file: File, preview: string) => void; onRemove: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);

  async function choose(file?: File) {
    if (!file) return;
    try {
      const ready = await prepareImage(file, 1600);
      // A data address needs no cleaning up when the option or the dialog goes away.
      const reader = new FileReader();
      reader.onload = () => onPick(ready, String(reader.result));
      reader.readAsDataURL(ready);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Could not use that image."); }
  }

  return (
    <div className="flex items-center gap-4">
      <Avatar name={name} src={src ?? null} size="xl" square />
      <div className="flex flex-wrap items-center gap-2">
        <input ref={input} type="file" accept={ACCEPT_ATTR} hidden aria-label={label} onChange={(e) => { void choose(e.target.files?.[0]); e.target.value = ""; }} />
        <Button type="button" variant="secondary" disabled={disabled} onClick={() => input.current?.click()}><ImagePlus className="h-4 w-4" />{src ? "Change photo" : "Upload photo"}</Button>
        {src && <Button type="button" variant="ghost" disabled={disabled} className="text-red-600 hover:bg-red-50" onClick={onRemove}><Trash2 className="h-4 w-4" />Remove</Button>}
        <p className="w-full text-xs text-slate-500">PNG, JPG or WebP. Large pictures are compressed automatically.</p>
      </div>
    </div>
  );
}
