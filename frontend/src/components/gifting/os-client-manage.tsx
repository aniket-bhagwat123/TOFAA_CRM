"use client";
/** The client's Gifting OS details and logins, changed from the CRM. Everything is saved in Gifting OS. */
import { Building2, Loader2, Trash2, UploadCloud, UserCog } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { InputField } from "@/components/ui/input-field";
import { SelectField } from "@/components/ui/select-field";
import { Sheet } from "@/components/ui/sheet";
import { apiClient, errorMessage } from "@/services/api-client";
import type { GiftingClient, GiftingLogin } from "@/types/gifting";

export const LOGIN_ROLES = [{ value: "OWNER", label: "Owner (Director)" }, { value: "EA", label: "Executive assistant" }, { value: "HR", label: "HR" }];
const MAX_BYTES = 2 * 1024 * 1024;

type Saved = (data: GiftingClient) => void;

/** Logo, and switching the client on or off. Mount only while open. */
export function ClientDetailsSheet({ companyId, client, onClose, onSaved }: { companyId: string; client: GiftingClient; onClose: () => void; onSaved: Saved }) {
  const [busy, setBusy] = useState("");
  const [confirmOff, setConfirmOff] = useState(false);
  const [over, setOver] = useState(false); // a picture is being dragged over the logo box
  const inactive = client.status === "DEACTIVATED";
  const base = `/gifting-clients/${companyId}`;

  async function run(what: string, done: string, call: () => Promise<{ data: GiftingClient }>, close = false) {
    setBusy(what);
    try {
      const res = await call();
      onSaved(res.data);
      toast.success(done);
      if (close) onClose();
    } catch (e) {
      toast.error(errorMessage(e), { duration: 8000 });
    } finally {
      setBusy("");
    }
  }

  function upload(file: File | undefined) {
    if (!file || busy || inactive) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) return toast.error("Use a PNG, JPG or WebP picture.");
    if (file.size > MAX_BYTES) return toast.error("The logo must be 2 MB or smaller.");
    const body = new FormData();
    body.append("file", file);
    void run("logo", "Logo saved", () => apiClient.put<GiftingClient>(`${base}/logo`, body));
  }

  return (
    <Sheet open title="Client details" subtitle="Saved in Gifting OS" icon={Building2} onClose={onClose}>
      <div className="space-y-4">
        {/* The same logo box as Gifting OS: click it or drop a picture on it */}
        <div className="relative">
          <label onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
            onDrop={(e) => { e.preventDefault(); setOver(false); upload(e.dataTransfer.files?.[0]); }}
            className={`flex min-h-[6rem] w-full items-center justify-center gap-4 rounded-2xl border-2 border-dashed px-4 py-4 transition focus-within:border-brand ${over ? "border-brand bg-brand/5" : "border-slate-200 bg-slate-50/60"} ${inactive ? "cursor-not-allowed opacity-60" : "cursor-pointer hover:border-brand/40 hover:bg-brand/5"}`}>
            <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" aria-label="Choose a logo" disabled={!!busy || inactive} onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ""; }} />
            {busy === "logo" ? <Loader2 className="h-8 w-8 shrink-0 animate-spin text-brand" />
              // eslint-disable-next-line @next/next/no-img-element -- the client's saved logo
              : client.logoUrl ? <img src={client.logoUrl} alt={`${client.name} logo`} className="h-14 w-14 shrink-0 rounded-xl border border-slate-200 bg-white object-contain" />
              : <UploadCloud className="h-9 w-9 shrink-0 text-brand" strokeWidth={1.75} />}
            <span>
              <span className="block text-sm font-semibold text-slate-900">{busy === "logo" ? "Saving…" : client.logoUrl ? "Change logo" : "Upload logo"}</span>
              <span className="block text-xs text-slate-500">PNG, JPG or WebP • Max 2MB</span>
            </span>
          </label>
          {client.logoUrl && !inactive && (
            <button type="button" aria-label="Remove logo" title="Remove logo" disabled={!!busy} onClick={() => void run("logo", "Logo removed", () => apiClient.delete<GiftingClient>(`${base}/logo`))}
              className="pressable absolute right-2 top-2 rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600">
              <Trash2 className="h-4 w-4" />
            </button>
          )}
        </div>
        {inactive && <p className="rounded-xl bg-amber-50 px-4 py-2.5 text-sm text-amber-900">This client is switched off in Gifting OS. Switch it on to change its details.</p>}

        <div className="border-t border-slate-200 pt-4">
          {confirmOff ? (
            <div className="space-y-3 rounded-xl bg-red-50 p-4">
              <p className="text-sm text-red-800">Switch {client.name} off in Gifting OS? Its people there can no longer sign in or make changes. Nothing is deleted.</p>
              <div className="flex justify-end gap-2">
                <Button variant="secondary" onClick={() => setConfirmOff(false)}>Cancel</Button>
                <Button variant="danger" loading={busy === "active"} onClick={() => void run("active", "Switched off in Gifting OS", () => apiClient.post<GiftingClient>(`${base}/active`, { active: false }), true)}>Switch off</Button>
              </div>
            </div>
          ) : inactive ? (
            <Button variant="secondary" className="w-full" loading={busy === "active"} onClick={() => void run("active", "Switched on in Gifting OS", () => apiClient.post<GiftingClient>(`${base}/active`, { active: true }), true)}>Switch on in Gifting OS</Button>
          ) : (
            <button type="button" onClick={() => setConfirmOff(true)} className="text-sm font-medium text-red-600 hover:underline">Switch off in Gifting OS</button>
          )}
        </div>
      </div>
    </Sheet>
  );
}

/** One client login: name, role, and whether it can sign in. Mount only while open. */
export function ClientLoginSheet({ companyId, login, onClose, onSaved }: { companyId: string; login: GiftingLogin; onClose: () => void; onSaved: Saved }) {
  const [fullName, setFullName] = useState(login.fullName ?? "");
  const [clientRole, setClientRole] = useState(login.clientRole ?? "");
  const [busy, setBusy] = useState("");
  const off = login.status !== "ACTIVE" && login.status !== "INVITED";

  async function run(what: string, done: string, body: Record<string, unknown>) {
    setBusy(what);
    try {
      const res = await apiClient.patch<GiftingClient>(`/gifting-clients/${companyId}/users/${login.userId}`, body);
      onSaved(res.data);
      toast.success(done);
      onClose();
    } catch (e) {
      toast.error(errorMessage(e), { duration: 8000 });
    } finally {
      setBusy("");
    }
  }

  return (
    <Sheet open title="Client login" subtitle={login.email} icon={UserCog} onClose={onClose}>
      <div className="space-y-4">
        <InputField label="Full name" maxLength={150} value={fullName} onChange={(e) => setFullName(e.target.value)} />
        <SelectField label="Role" value={clientRole} placeholder="Choose a role" options={LOGIN_ROLES} onChange={(e) => setClientRole(e.target.value)} />
        <Button className="w-full" loading={busy === "save"} disabled={!fullName.trim()} onClick={() => void run("save", "Login saved", { fullName: fullName.trim(), clientRole: clientRole || undefined })}>Save</Button>
        <Button variant={off ? "secondary" : "danger"} className="w-full" loading={busy === "active"} onClick={() => void run("active", off ? "Sign-in switched on" : "Sign-in switched off", { isActive: off })}>
          {off ? "Allow sign-in" : "Stop sign-in"}
        </Button>
      </div>
    </Sheet>
  );
}
