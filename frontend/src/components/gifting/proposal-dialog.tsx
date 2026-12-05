"use client";
import { Plus, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { PhotoUpload } from "@/components/ui/upload-dropzone";
import { ACCEPT_ATTR, prepareImage } from "@/lib/image";
import { apiClient, errorMessage } from "@/services/api-client";
import type { GiftRequest, GiftRequestDetail } from "@/types/gifting";

const MAX_OPTIONS = 5; // as in Gifting OS
const FIELD = "w-full rounded-xl border border-slate-300/80 bg-white px-3.5 py-2.5 text-sm outline-none placeholder:text-slate-400 focus:border-brand focus:ring-4 focus:ring-brand/15";

// file: picked but not uploaded yet. preview: how it looks until then. imageUrl: where Gifting OS keeps it.
type Option = { name: string; description: string; price: string; imageUrl?: string; file?: File; preview?: string };
const EMPTY: Option = { name: "", description: "", price: "" };
const letter = (index: number) => String.fromCharCode(65 + index);
// An option the person has started; an untouched extra one is left out.
const started = (o: Option) => !!(o.name.trim() || o.price.trim() || o.description.trim() || o.imageUrl || o.file);
const nameProblem = (o: Option) => (o.name.trim() ? "" : "Enter the gift name.");
const priceProblem = (o: Option) => (!o.price.trim() ? "Enter the price per recipient." : Number(o.price) >= 0 ? "" : "Enter a valid price.");
const star = <span className="ml-0.5 font-semibold text-red-600" aria-hidden="true">*</span>;
const problem = (id: string, text: string) => text && <span id={id} role="alert" className="block text-xs font-normal text-red-600">{text}</span>;

/** "Share a proposal", laid out like Gifting OS's. Mounted only while open, so it starts from the request's last proposal. */
export function ProposalDialog({ requestId, proposal, onClose, onDone }: {
  requestId: string; proposal: GiftRequest["proposal"]; onClose: () => void; onDone: (d: GiftRequestDetail) => void;
}) {
  const [note, setNote] = useState(proposal?.note ?? "");
  const [options, setOptions] = useState<Option[]>(() => proposal?.options?.length
    ? proposal.options.map((o) => ({ name: o.name, description: o.description ?? "", price: String(o.price), imageUrl: o.imageUrl ?? undefined }))
    : [EMPTY]);
  const [error, setError] = useState("");
  const [tried, setTried] = useState(false); // field messages appear after the first Send
  const [busy, setBusy] = useState(false);

  const change = (index: number, patch: Partial<Option>) => { setOptions((current) => current.map((o, i) => (i === index ? { ...o, ...patch } : o))); setError(""); };

  async function send(event: FormEvent) {
    event.preventDefault();
    setTried(true);
    const rows = options.filter(started);
    if (!rows.length || rows.some((o) => nameProblem(o) || priceProblem(o))) {
      const form = event.currentTarget as HTMLFormElement;
      setTimeout(() => form.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()); // bring the first one into view
      return;
    }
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
          {options.map((o, i) => {
            // With nothing filled in anywhere, the first option is the one to complete.
            const check = tried && (started(o) || (i === 0 && !options.some(started)));
            const nameError = check ? nameProblem(o) : "";
            const priceError = check ? priceProblem(o) : "";
            const bad = "!border-red-400";
            return (
              <div key={i} className="space-y-3 rounded-xl border border-slate-200 p-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold tracking-wide text-slate-500">OPTION {letter(i)}</span>
                  {options.length > 1 && <button type="button" aria-label={`Remove option ${letter(i)}`} disabled={busy} onClick={() => setOptions((current) => current.filter((_, n) => n !== i))} className="pressable rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"><Trash2 className="h-4 w-4" /></button>}
                </div>
                <Photo name={o.name || "Gift"} src={o.preview ?? o.imageUrl} label={`Photo for option ${letter(i)}`} disabled={busy}
                  onPick={(file, preview) => change(i, { file, preview, imageUrl: undefined })}
                  onRemove={() => change(i, { file: undefined, preview: undefined, imageUrl: undefined })} />
                <label className="block space-y-1.5 font-medium text-slate-800">
                  <span>Gift name{star}</span>
                  <input required placeholder="Enter gift name" maxLength={180} value={o.name} onChange={(e) => change(i, { name: e.target.value })} aria-invalid={!!nameError} aria-describedby={nameError ? `option-${i}-name` : undefined} className={`${FIELD} font-normal ${nameError ? bad : ""}`} />
                  {problem(`option-${i}-name`, nameError)}
                </label>
                <label className="block space-y-1.5 font-medium text-slate-800">
                  <span>Description <span className="font-normal text-slate-500">(optional)</span></span>
                  <textarea placeholder="Enter description" rows={2} maxLength={1000} value={o.description} onChange={(e) => change(i, { description: e.target.value })} className={`${FIELD} font-normal`} />
                </label>
                <label className="block space-y-1.5 font-medium text-slate-800">
                  <span>Price per recipient (₹){star}</span>
                  <input required placeholder="Enter price per recipient" inputMode="decimal" value={o.price} onChange={(e) => change(i, { price: e.target.value.replace(/[^0-9.]/g, "") })} aria-invalid={!!priceError} aria-describedby={priceError ? `option-${i}-price` : undefined} className={`${FIELD} font-normal ${priceError ? bad : ""}`} />
                  {problem(`option-${i}-price`, priceError)}
                </label>
              </div>
            );
          })}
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

  return <PhotoUpload src={src} name={name} shape="square" accept={ACCEPT_ATTR} disabled={disabled} title="Upload photo" label={label}
    hint="PNG, JPEG or WebP. Large pictures are compressed." onFile={(file) => void choose(file)} onRemove={src ? onRemove : undefined} />;
}
