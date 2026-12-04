"use client";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ProposalDialog } from "@/components/gifting/proposal-dialog";
import { apiClient, errorMessage } from "@/services/api-client";
import type { GiftAction, GiftRequest, GiftRequestDetail } from "@/types/gifting";

const ACTIONS: Record<GiftAction, { label: string; done: string; ask?: string }> = {
  start_review: { label: "Start review", done: "Moved to review" },
  publish_proposal: { label: "Send proposal", done: "Proposal sent to the client" },
  request_info: { label: "Ask for information", done: "Information requested", ask: "What do you need from the client?" },
  reject: { label: "Reject", done: "Request rejected", ask: "Why is this request rejected?" },
  start_fulfilment: { label: "Start fulfilment", done: "Request is in progress" },
  send_to_oms: { label: "Send to OMS", done: "Sent to OMS" },
  dispatch: { label: "Mark dispatched", done: "Marked as dispatched" },
  deliver: { label: "Mark delivered", done: "Marked as delivered" },
};
/** What the KAM can do with this request now. Every step is confirmed before it is sent to Gifting OS. */
export function RequestActions({ requestId, allowed, proposal, onDone }: { requestId: string; allowed: GiftAction[]; proposal?: GiftRequest["proposal"]; onDone: (d: GiftRequestDetail) => void }) {
  const [proposing, setProposing] = useState(false);
  const [chosen, setChosen] = useState<GiftAction | null>(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const pick = (a: GiftAction | null) => { setChosen(a); setNote(""); setError(""); };
  async function send() {
    if (!chosen) return;
    if (ACTIONS[chosen].ask && !note.trim()) return setError("Please write a note for the client.");
    setBusy(true);
    try {
      const res = await apiClient.post<GiftRequestDetail>(`/gifting-requests/${requestId}/actions`, { action: chosen, note: note.trim() || undefined });
      toast.success(ACTIONS[chosen].done);
      pick(null);
      onDone(res.data);
    } catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); }
  }

  if (!allowed.length) return null;
  return (
    <section className="space-y-3 text-sm">
      {!chosen ? (
        <div className="flex flex-wrap gap-2">
          {allowed.map((a, i) => <Button key={a} variant={a === "reject" ? "secondary" : i ? "secondary" : "primary"} className={a === "reject" ? "text-red-600" : undefined} onClick={() => (a === "publish_proposal" ? setProposing(true) : pick(a))}>{ACTIONS[a].label}</Button>)}
        </div>
      ) : (
        <>
          <h3 className="font-semibold text-slate-900">{ACTIONS[chosen].label}</h3>
          {ACTIONS[chosen].ask && (
            <label className="block space-y-1">
              <span className="font-medium text-slate-700">{ACTIONS[chosen].ask}</span>
              <textarea rows={3} maxLength={2000} value={note} onChange={(e) => { setNote(e.target.value); setError(""); }}
                className="w-full rounded-xl border border-slate-300/80 bg-white px-3 py-2 outline-none focus:border-brand focus:ring-4 focus:ring-brand/15" />
            </label>
          )}
          {!ACTIONS[chosen].ask && <p className="text-slate-600">{chosen === "send_to_oms" ? "The order goes to OMS and the request moves to In progress." : "The client sees the new status in Gifting OS."}</p>}
          {error && <p role="alert" className="text-red-600">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" disabled={busy} onClick={() => pick(null)}>Cancel</Button>
            <Button variant={chosen === "reject" ? "danger" : "primary"} loading={busy} onClick={() => void send()}>{ACTIONS[chosen].label}</Button>
          </div>
        </>
      )}
      {proposing && <ProposalDialog requestId={requestId} proposal={proposal} onClose={() => setProposing(false)} onDone={onDone} />}
    </section>
  );
}
