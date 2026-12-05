"use client";
import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { BannerCard } from "@/components/banners/banner-card";
import { BannerSheet } from "@/components/banners/banner-sheet";
import { Button } from "@/components/ui/button";
import { DeleteDialog } from "@/components/ui/delete-dialog";
import { PageHeader } from "@/components/ui/page-header";
import { PAGE_SIZE } from "@/components/ui/pagination";
import { Skeleton } from "@/components/ui/skeleton";
import { StateView } from "@/components/ui/state-view";
import { useApi } from "@/hooks/use-api";
import { formatDate, todayIso } from "@/lib/format";
import { apiClient, errorMessage } from "@/services/api-client";
import { useAppSelector } from "@/store/hooks";
import type { Banner } from "@/types/people";
import { usePaged } from "@/components/ui/use-paged";

/** Where a banner stands today: live, waiting for its start date, past its end date, or switched off. */
function state(b: Banner): { label: string; tone: string } {
  const today = todayIso();
  if (!b.isActive) return { label: "Off", tone: "bg-slate-100 text-slate-600" };
  if (b.startsOn && b.startsOn > today) return { label: `From ${formatDate(b.startsOn)}`, tone: "bg-sky-50 text-sky-700" };
  if (b.endsOn && b.endsOn < today) return { label: "Ended", tone: "bg-amber-50 text-amber-800" };
  return { label: "Live", tone: "bg-emerald-50 text-emerald-700" };
}

/** Banners: pictures shown as a rotating strip at the top of the Gifting OS dashboard (and the CRM's OS Home), for
 * every client or chosen ones. An admin manages them all; a KAM those for their own clients. */
export default function BannersPage() {
  const role = useAppSelector((s) => s.auth.session?.profile.role);
  const router = useRouter();
  const allowed = role === "admin" || role === "kam";
  const list = useApi<Banner[]>(allowed ? "/admin/banners" : null);
  const [editing, setEditing] = useState<Banner | null>(null);
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<Banner | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => { if (role && !allowed) router.replace("/dashboard"); }, [role, allowed, router]);
  const paged = usePaged(list.data ?? [], ["banner", "banners"]);
  if (!allowed) return null;
  const reload = () => void list.reload();

  async function toggle(b: Banner) {
    setBusy(b.id);
    try {
      await apiClient.patch(`/admin/banners/${b.id}`, { isActive: !b.isActive });
      toast.success(b.isActive ? "Banner switched off" : "Banner switched on");
      reload();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  async function remove() {
    if (!removing) return;
    setBusy(removing.id);
    try {
      await apiClient.delete(`/admin/banners/${removing.id}`);
      toast.success("Banner deleted");
      setRemoving(null);
      reload();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-4">
      <PageHeader title="Banners" description={role === "kam" ? "Wide pictures shown at the top of your clients' Gifting OS dashboard. Add, order, schedule or switch them off."
          : "Wide pictures shown at the top of the Gifting OS dashboard, for every client or chosen ones. Add, order, schedule or switch them off."}
        actions={<Button onClick={() => setAdding(true)}><Plus className="h-4 w-4" /> Add banner</Button>} />

      {list.loading && !list.data && (
        <div className="grid gap-4 xl:grid-cols-2">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-72 rounded-2xl" />)}</div>
      )}
      {list.error && !list.data && <StateView kind="error" message={list.error} onRetry={reload} />}
      {list.data && list.data.length === 0 && (
        <StateView kind="empty" title="No banners yet" message="Upload a banner picture to show it on the Gifting OS dashboard." action={<Button onClick={() => setAdding(true)}><Plus className="h-4 w-4" /> Add banner</Button>} />
      )}
      {list.data && list.data.length > 0 && (
        <ul className="grid gap-4 xl:grid-cols-2">
          {paged.rows.map((b) => (
            <BannerCard key={b.id} banner={b} status={state(b)} busy={busy === b.id}
              onToggle={() => void toggle(b)} onEdit={() => setEditing(b)} onDelete={() => setRemoving(b)} />
          ))}
        </ul>
      )}

      {(list.data?.length ?? 0) >= PAGE_SIZE && paged.footer} {/* one page of banners needs no pagination */}

      <BannerSheet open={adding || !!editing} banner={editing} banners={list.data ?? []} onClose={() => { setAdding(false); setEditing(null); }} onSaved={reload} />
      <DeleteDialog open={!!removing} title="Delete this banner?" message="It disappears from the Gifting OS dashboard and its picture is removed." loading={busy === removing?.id}
        onConfirm={() => void remove()} onCancel={() => setRemoving(null)} />
    </div>
  );
}
