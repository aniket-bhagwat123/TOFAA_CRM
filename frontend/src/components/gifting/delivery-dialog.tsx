"use client";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Modal } from "@/components/ui/modal";
import { todayIso } from "@/lib/format";
import { apiClient, errorMessage } from "@/services/api-client";
import type { GiftRequest, GiftRequestDetail } from "@/types/gifting";

const FIELD = "w-full rounded-xl border border-slate-300/80 bg-white px-3 py-2 outline-none focus:border-brand focus:ring-4 focus:ring-brand/15";

/** A KAM or admin changes where and when a gift is delivered. Mounted only while open, so it starts from the request. */
export function DeliveryDialog({ request, onClose, onDone }: { request: GiftRequest; onClose: () => void; onDone: (d: GiftRequestDetail) => void }) {
  const [date, setDate] = useState(request.deliveryDate ?? "");
  const [address, setAddress] = useState(request.deliveryAddress ?? "");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function save() {
    const nextDate = date && date !== (request.deliveryDate ?? "") ? date : undefined;
    const nextAddress = address.trim() && address.trim() !== (request.deliveryAddress ?? "") ? address.trim() : undefined;
    if (request.deliveryAddress && !address.trim()) return setError("The delivery address cannot be empty.");
    if (!nextDate && !nextAddress) return setError("Nothing was changed.");
    setBusy(true);
    try {
      const res = await apiClient.patch<GiftRequestDetail>(`/gifting-requests/${request.id}/delivery`, { deliveryDate: nextDate, deliveryAddress: nextAddress, reason: reason.trim() || undefined });
      toast.success("Delivery details updated");
      onDone(res.data);
      onClose();
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  }

  return (
    <Modal open title="Edit delivery details" width="md" onClose={() => { if (!busy) onClose(); }}>
      <div className="space-y-4 text-sm">
        <DatePicker label="Required delivery date" value={date} min={todayIso()} onChange={(v) => { setDate(v); setError(""); }} />
        <label className="block space-y-1">
          <span className="font-medium text-slate-700">Delivery address</span>
          <textarea rows={3} maxLength={600} value={address} onChange={(e) => { setAddress(e.target.value); setError(""); }} className={FIELD} />
        </label>
        <label className="block space-y-1">
          <span className="font-medium text-slate-700">Reason <span className="font-normal text-slate-500">(optional)</span></span>
          <textarea rows={2} maxLength={500} value={reason} onChange={(e) => { setReason(e.target.value); setError(""); }} className={FIELD} />
        </label>
        {error && <p role="alert" className="text-red-600">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" disabled={busy} onClick={onClose}>Close</Button>
          <Button loading={busy} onClick={() => void save()}>Save changes</Button>
        </div>
      </div>
    </Modal>
  );
}
