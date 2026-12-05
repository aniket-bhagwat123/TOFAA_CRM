"use client";
import { ClipboardCheck, MessageCircleQuestion, PackageCheck, PackageOpen, Send, Truck, XCircle, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { ProposalDialog } from "@/components/gifting/proposal-dialog";
import { StatusChip } from "@/components/gifting/shared";
import { apiClient, errorMessage } from "@/services/api-client";
import type { GiftAction, GiftRequest, GiftRequestDetail, GiftStatus } from "@/types/gifting";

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
// The line under each popup's title, in everyday words.
const MESSAGE: Partial<Record<GiftAction, string>> = {
  start_review: "You will start working on this request. The client will see that it is being reviewed.",
  request_info: "The client will see your message and can update the request.",
  reject: "We will not go ahead with this request. The client will see your reason.",
  start_fulfilment: "Ready to prepare the gift? The client will see that work has started.",
  send_to_oms: "This sends the order to OMS so the team can start preparing the gift.",
  dispatch: "Has the gift been sent? The client will see that it is on its way.",
  deliver: "Has the gift reached the recipient? The client will see it as delivered.",
};
// How each step looks in its popup: the stage's icon and colour, and the status it leads to.
const LOOK: Record<GiftAction, { Icon: LucideIcon; tint: string; to?: GiftStatus }> = {
  start_review: { Icon: ClipboardCheck, tint: "bg-blue-100 text-blue-600 ring-blue-50", to: "IN_REVIEW" },
  publish_proposal: { Icon: Send, tint: "bg-emerald-100 text-emerald-600 ring-emerald-50" },
  request_info: { Icon: MessageCircleQuestion, tint: "bg-amber-100 text-amber-600 ring-amber-50" },
  reject: { Icon: XCircle, tint: "bg-red-100 text-red-600 ring-red-50" },
  start_fulfilment: { Icon: PackageOpen, tint: "bg-violet-100 text-violet-600 ring-violet-50", to: "IN_PROGRESS" },
  send_to_oms: { Icon: Send, tint: "bg-violet-100 text-violet-600 ring-violet-50", to: "IN_PROGRESS" },
  dispatch: { Icon: Truck, tint: "bg-sky-100 text-sky-600 ring-sky-50", to: "DISPATCHED" },
  deliver: { Icon: PackageCheck, tint: "bg-green-100 text-green-600 ring-green-50", to: "DELIVERED" },
};

/** What the KAM can do with this request now. Every step is confirmed in a popup before it is sent to Gifting OS. */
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
  const look = chosen ? LOOK[chosen] : null;
  return (
    <section className="space-y-3 text-sm">
      <div className="flex flex-wrap gap-2">
        {allowed.map((a, i) => <Button key={a} variant={a === "reject" ? "secondary" : i ? "secondary" : "primary"} className={a === "reject" ? "text-red-600" : undefined} onClick={() => (a === "publish_proposal" ? setProposing(true) : pick(a))}>{ACTIONS[a].label}</Button>)}
      </div>
      {chosen && look && (
        <Modal open bare width="sm" title={ACTIONS[chosen].label} onClose={() => { if (!busy) pick(null); }}>
          <div className="space-y-4 pt-1 text-center text-sm">
            <span aria-hidden="true" className={`mx-auto flex h-16 w-16 items-center justify-center rounded-full ring-8 ${look.tint}`}><look.Icon className="h-7 w-7" strokeWidth={2} /></span>
            <div className="space-y-1.5">
              <h2 className="text-lg font-semibold tracking-tight text-slate-900">{ACTIONS[chosen].ask ? ACTIONS[chosen].label : `${ACTIONS[chosen].label}?`}</h2>
              <p className="text-balance text-slate-500">{MESSAGE[chosen]}</p>
              {look.to && <p className="flex items-center justify-center gap-2 pt-1 text-xs text-slate-500">New status <StatusChip status={look.to} /></p>}
            </div>
            {ACTIONS[chosen].ask && (
              <label className="block space-y-1.5 text-left">
                <span className="font-medium text-slate-700">{ACTIONS[chosen].ask}<span className="ml-0.5 font-semibold text-red-600" aria-hidden="true">*</span></span>
                <textarea autoFocus required rows={3} maxLength={2000} value={note} onChange={(e) => { setNote(e.target.value); setError(""); }} aria-invalid={!!error}
                  className={`w-full rounded-xl border bg-white px-3 py-2 outline-none focus:border-brand focus:ring-4 focus:ring-brand/15 ${error ? "border-red-400" : "border-slate-300/80"}`} />
              </label>
            )}
            {error && <p role="alert" className="text-red-600">{error}</p>}
            <div className="grid grid-cols-2 gap-2.5 pt-1 [&>button]:min-h-11 [&>button]:w-full">
              <Button variant="secondary" disabled={busy} onClick={() => pick(null)}>Cancel</Button>
              <Button variant={chosen === "reject" ? "danger" : "primary"} loading={busy} onClick={() => void send()}>{ACTIONS[chosen].ask ? ACTIONS[chosen].label.replace("Ask for information", "Ask") : "Yes, confirm"}</Button>
            </div>
          </div>
        </Modal>
      )}
      {proposing && <ProposalDialog requestId={requestId} proposal={proposal} onClose={() => setProposing(false)} onDone={onDone} />}
    </section>
  );
}
