"use client";
/** The client's Gifting OS details and logins, changed from the CRM. Everything is saved in Gifting OS. */
import { Building2, UserCog } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { InputField } from "@/components/ui/input-field";
import { SelectField } from "@/components/ui/select-field";
import { Sheet } from "@/components/ui/sheet";
import { PhotoUpload } from "@/components/ui/upload-dropzone";
import { apiClient, errorMessage } from "@/services/api-client";
import type { GiftingClient, GiftingLogin } from "@/types/gifting";

export const LOGIN_ROLES = [{ value: "OWNER", label: "Owner (Director)" }, { value: "EA", label: "Executive assistant" }, { value: "HR", label: "HR" }];
const MAX_BYTES = 2 * 1024 * 1024;

type Saved = (data: GiftingClient) => void;

/** Logo, and switching the client on or off. Mount only while open. */
export function ClientDetailsSheet({ companyId, client, onClose, onSaved }: { companyId: string; client: GiftingClient; onClose: () => void; onSaved: Saved }) {
  const [busy, setBusy] = useState("");
  const [confirmOff, setConfirmOff] = useState(false);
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
        <PhotoUpload src={client.logoUrl} name={client.name} shape="logo" accept="image/png,image/jpeg,image/webp" title="Upload logo" label="Choose a logo" hint="PNG, JPEG or WebP, up to 2 MB"
          disabled={inactive || (!!busy && busy !== "logo")} busy={busy === "logo"} onFile={upload}
          onRemove={client.logoUrl && !inactive ? () => void run("logo", "Logo removed", () => apiClient.delete<GiftingClient>(`${base}/logo`)) : undefined} />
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
