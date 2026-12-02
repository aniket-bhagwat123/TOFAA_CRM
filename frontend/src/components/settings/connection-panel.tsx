"use client";
import { CheckCircle2, CircleAlert, CircleDashed, Copy, KeyRound, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { InputField } from "@/components/ui/input-field";
import { apiClient, errorMessage } from "@/services/api-client";

type Side = { ok: boolean; message: string };
type Check = { status: "connected" | "error" | "not_configured"; outbound: Side; inbound: Side; checkedAt: string };
type State = {
  peerName: string; peerUrl: string; keyHint: string; keySource: "app" | "env" | "none"; storageReady: boolean;
  lastCheck: Check | null; events: { at: string; level: string; message: string }[]; pendingUntil?: string | null; code?: string;
};

const explain = (e: unknown) => errorMessage(e, "The server could not be reached. Try again.");
/** Where the other app can reach this app's server: the address this screen itself uses. */
const selfUrl = () => new URL(apiClient.defaults.baseURL || "/", window.location.origin).origin;
// A test calls the other app and back, so it may take longer than an ordinary request.
async function call(method: "get" | "post" | "put", path: string, body?: unknown): Promise<State> {
  return (await apiClient.request<State>({ method, url: `/connection${path}`, data: body, timeout: 30000 })).data;
}

const LOOK = {
  connected: { label: "Connected", icon: CheckCircle2, tone: "border-emerald-200 bg-emerald-50 text-emerald-800" },
  error: { label: "Connection error", icon: CircleAlert, tone: "border-red-200 bg-red-50 text-red-800" },
  not_configured: { label: "Not set up", icon: CircleDashed, tone: "border-amber-200 bg-amber-50 text-amber-900" },
};
const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/** Super admin: generates the code that links the two apps, with live status and a log. */
export function ConnectionPanel() {
  const [data, setData] = useState<State | null>(null);
  const [code, setCode] = useState("");
  const [address, setAddress] = useState<string | null>(null); // null = show the saved address
  const [busy, setBusy] = useState<"" | "load" | "test" | "setup">("load");
  const [problem, setProblem] = useState("");

  const run = useCallback(async (kind: "load" | "test" | "setup", work: () => Promise<State>) => {
    setBusy(kind);
    setProblem("");
    try {
      const next = await work();
      setData(next);
      return next;
    } catch (e) {
      const message = explain(e);
      setProblem(message);
      toast.error(message);
      return null;
    } finally {
      setBusy("");
    }
  }, []);

  useEffect(() => {
    // Show what is saved, then test it, so the status is current rather than remembered.
    void (async () => {
      const saved = await run("load", () => call("get", ""));
      if (saved?.keyHint && saved.peerUrl) await run("test", () => call("post", "/test"));
    })();
  }, [run]);

  // While a code is waiting, watch for Gifting OS accepting it, then test the new connection.
  const waiting = !!code && !!data?.pendingUntil;
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => {
      void call("get", "").then(async (next) => {
        setData(next);
        if (next.pendingUntil) return;
        setCode("");
        await run("test", () => call("post", "/test"));
      }).catch(() => undefined); // the next tick tries again
    }, 4000);
    return () => clearInterval(timer);
  }, [waiting, run]);

  async function saveAddress(event: React.FormEvent) {
    event.preventDefault();
    const next = await run("setup", () => call("put", "/address", { peerUrl: (address ?? "").trim() }));
    if (!next) return;
    setAddress(null);
    toast.success("Address saved.");
    await run("test", () => call("post", "/test"));
  }

  async function generate() {
    setCode("");
    const next = await run("setup", () => call("post", "/generate", { selfUrl: selfUrl() }));
    if (next?.code) setCode(next.code);
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      toast.success("Connection code copied");
    } catch {
      toast.error("Could not copy. Select the code and copy it instead.");
    }
  }

  if (!data) {
    return (
      <Card className="space-y-3 p-4">
        <p role={problem ? "alert" : "status"} className="text-sm text-slate-600">{problem || "Loading the connection…"}</p>
        {problem && <Button variant="secondary" onClick={() => void run("load", () => call("get", ""))}>Try again</Button>}
      </Card>
    );
  }

  const status = data.lastCheck?.status ?? "not_configured";
  const look = busy === "test" ? { label: "Testing…", icon: RefreshCw, tone: "border-slate-200 bg-slate-50 text-slate-700" }
    : !data.lastCheck && data.keyHint ? { label: "Not tested yet", icon: CircleDashed, tone: LOOK.not_configured.tone } : LOOK[status];
  const Icon = look.icon;

  return (
    <div className="space-y-4">
      <div role="status" className={`rounded-2xl border p-4 ${look.tone}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="flex items-center gap-2 font-semibold"><Icon className={`h-5 w-5 ${busy === "test" ? "animate-spin" : ""}`} /> {look.label} · {data.peerName}</p>
          <Button variant="secondary" disabled={busy !== "" || !data.keyHint || !data.peerUrl} onClick={() => void run("test", () => call("post", "/test"))}>Test connection</Button>
        </div>
        {data.lastCheck && busy !== "test" && (
          <ul className="mt-2 space-y-1 text-sm">
            <li><b>This app → {data.peerName}:</b> {data.lastCheck.outbound.message}</li>
            <li><b>{data.peerName} → this app:</b> {data.lastCheck.inbound.message}</li>
            <li className="text-xs opacity-75">Last tested {when(data.lastCheck.checkedAt)}</li>
          </ul>
        )}
      </div>

      {!data.storageReady && <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Settings cannot be saved yet: this app&apos;s database could not be read for them. Apply the latest database migration. Until then the server&apos;s environment settings are used.</p>}
      {problem && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{problem}</p>}

      <Card className="space-y-3 p-4">
        <div>
          <h3 className="font-medium">{data.peerName} address</h3>
          <p className="text-sm text-slate-500">The web address of {data.peerName}&apos;s site for this environment, for example https://example.vercel.app. Saved here, no redeploy needed.</p>
        </div>
        <form onSubmit={(e) => void saveAddress(e)} noValidate className="space-y-3">
          <InputField label="Address" name="peerUrl" type="url" autoComplete="off" spellCheck={false} placeholder="https://…" value={address ?? data.peerUrl} onChange={(e) => setAddress(e.target.value)} />
          <Button type="submit" variant="secondary" disabled={busy !== "" || !data.storageReady || address === null}>{busy === "setup" ? "Saving…" : "Save address"}</Button>
        </form>
      </Card>

      <Card className="space-y-3 p-4">
        <div>
          <h3 className="font-medium">Connection key</h3>
          <p className="text-sm text-slate-500">Generate a code here, then accept it in {data.peerName}. The current connection keeps working until it is accepted.</p>
        </div>
        {data.peerUrl && <p className="break-all text-sm text-slate-600">Connected address: {data.peerUrl}{data.keyHint && ` · key ends with ${data.keyHint}`}</p>}
        {code && (
          <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3">
            <p className="text-sm font-medium text-emerald-900">Copy this code and accept it in {data.peerName}{data.pendingUntil ? ` before ${when(data.pendingUntil)}` : ""}. It works once and is not shown again.</p>
            <code className="block max-h-32 select-all overflow-y-auto break-all rounded-lg bg-white p-2 text-xs">{code}</code>
            <Button variant="secondary" onClick={() => void copy()}><Copy className="h-4 w-4" /> Copy code</Button>
            <p role="status" className="text-xs text-emerald-900">Waiting for {data.peerName} to accept…</p>
          </div>
        )}
        {!code && data.pendingUntil && <p className="text-sm text-amber-900">A code is waiting until {when(data.pendingUntil)}. Generating a new one cancels it.</p>}
        <Button disabled={busy !== "" || !data.storageReady} onClick={() => void generate()}><KeyRound className="h-4 w-4" /> {busy === "setup" ? "Generating…" : "Generate key"}</Button>
      </Card>

      <Card className="space-y-2 p-4">
        <h3 className="font-medium">Connection log</h3>
        {data.events.length === 0 && <p className="text-sm text-slate-500">Nothing recorded yet.</p>}
        <ul className="max-h-72 divide-y divide-slate-100 overflow-y-auto text-sm">
          {data.events.map((e, i) => (
            <li key={`${e.at}-${i}`} className="flex gap-3 py-2">
              <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${e.level === "error" ? "bg-red-500" : e.level === "warning" ? "bg-amber-500" : "bg-emerald-500"}`} aria-label={e.level} />
              <span className="min-w-0 flex-1 break-words">{e.message}</span>
              <span className="shrink-0 text-xs text-slate-400">{when(e.at)}</span>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
