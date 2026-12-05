"use client";
import { CalendarClock, ImagePlus, Images, Users, type LucideIcon } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { BannerCrop } from "@/components/banners/banner-crop";
import { BannerClients } from "@/components/banners/banner-clients";
import { BannerPicture, type ShownPicture } from "@/components/banners/banner-picture";
import { ScreenTabs } from "@/components/banners/screen-tabs";
import { holding, takenClients, until as lasts } from "@/components/banners/taken-clients";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { InputField } from "@/components/ui/input-field";
import { useApi } from "@/hooks/use-api";
import { Sheet } from "@/components/ui/sheet";
import { fieldErrors } from "@/lib/api-errors";
import type { BannerScreen } from "@/lib/banner-crop";
import { useAppSelector } from "@/store/hooks";
import { apiClient, errorMessage } from "@/services/api-client";
import type { Banner } from "@/types/people";

const MAX_INPUT_BYTES = 15 * 1024 * 1024; // the cropped picture that is uploaded is far smaller
const PICTURES: { screen: BannerScreen; title: string }[] = [
  { screen: "wide", title: "Website (desktop)" },
  { screen: "tablet", title: "Tablet" },
  { screen: "mobile", title: "Mobile phone" },
];

/** A numbered part of the form with its icon and heading. */
function Section({ step, icon: Icon, title, note, children }: { step: number; icon: LucideIcon; title: string; note?: string; children: ReactNode }) {
  return (
    <section className="space-y-3 border-t border-slate-100 pt-4 first:border-0 first:pt-0">
      <h3 className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] font-bold uppercase tracking-wide text-slate-700">
        <Icon className="h-4 w-4 text-brand" aria-hidden="true" />{step}. {title}
        {note && <span className="text-xs font-normal normal-case tracking-normal text-slate-500">({note})</span>}
      </h3>
      {children}
    </section>
  );
}

const SCREENS: BannerScreen[] = ["wide", "tablet", "mobile"];

// One picture in the form. at / url: where a saved one sits and its link. source: the file as chosen, for cropping again.
// file + preview: the cropped one to upload. removed: take the saved one away.
type Item = { key: string; at?: number; url?: string | null; source?: File; file?: File; preview?: string; removed?: boolean };
type Drafts = Record<BannerScreen, Item[]>;
type Cropping = { screen: BannerScreen; key: string; source: File; isNew: boolean };

const savedItems = (urls?: (string | null)[]): Item[] => (urls ?? []).map((url, at) => ({ key: `saved-${at}`, at, url }));
const draftsOf = (banner: Banner | null): Drafts => ({ wide: savedItems(banner?.imageUrls), tablet: savedItems(banner?.tabletImageUrls), mobile: savedItems(banner?.mobileImageUrls) });
const kept = (items: Item[]) => items.filter((item) => !item.removed);
const forget = (item?: Item) => { if (item?.preview) URL.revokeObjectURL(item.preview); };

type Props = { open: boolean; banner: Banner | null; banners: Banner[]; onClose: () => void; onSaved: () => void };

function send(method: "post" | "put", url: string, file: File) {
  const form = new FormData();
  form.append("file", file);
  return apiClient[method](url, form);
}

/**
 * Saves one screen's picture changes. A new picture takes the place of a removed one where it can; then changed ones are
 * replaced, leftover removals go from the end (so positions stay true), and the rest are added after.
 */
async function savePictures(id: string, screen: BannerScreen, items: Item[]) {
  const base = `/admin/banners/${id}/pictures/${screen}`;
  const removed = items.filter((x) => x.at !== undefined && x.removed);
  const added = items.filter((x) => x.at === undefined && x.file && !x.removed);
  for (const item of items) {
    if (item.at !== undefined && item.file && !item.removed) await send("put", `${base}/${item.at}`, item.file);
  }
  while (removed.length && added.length) await send("put", `${base}/${removed.shift()!.at}`, added.shift()!.file!);
  for (const item of removed.reverse()) await apiClient.delete(`${base}/${item.at}`);
  for (const item of added) await send("post", base, item.file!);
}

/** Add or edit a banner for the Gifting OS dashboard: its pictures (cropped here), which clients see it, title (alt text),
 * order, on/off, and an optional show-from / until window. */
export function BannerSheet({ open, banner, banners, onClose, onSaved }: Props) {
  const isAdmin = useAppSelector((s) => s.auth.session?.profile.role) === "admin"; // only an admin posts to every client
  const [drafts, setDrafts] = useState<Drafts>(() => draftsOf(null));
  const [cropping, setCropping] = useState<Cropping | null>(null);
  const [tab, setTab] = useState<BannerScreen>("wide");
  const [everyone, setEveryone] = useState(true);
  const [clients, setClients] = useState<string[]>([]);
  const [title, setTitle] = useState("");
  const [order, setOrder] = useState("0");
  const [active, setActive] = useState(true);
  const [from, setFrom] = useState("");
  const [until, setUntil] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  // A client has one banner at a time (it holds several pictures), so those covered by another are not offered again.
  const others = holding(banners, banner?.id);
  const forAll = others.find((b) => !b.companyIds?.length);
  const taken = takenClients(others);
  const accounts = useApi<{ id: string }[]>(open ? "/gifting-planning/accounts" : null);
  if (forAll) for (const account of accounts.data ?? []) taken.set(account.id, forAll);
  const full = !banner && (!!forAll || (!!accounts.data?.length && accounts.data.every((a) => taken.has(a.id))));

  useEffect(() => {
    if (!open) return;
    setDrafts((d) => { Object.values(d).flat().forEach(forget); return draftsOf(banner); });
    setErrors({}); setCropping(null); setTab("wide");
    setEveryone(isAdmin && (banner ? !banner.companyIds?.length : !holding(banners).length)); setClients(banner?.companyIds ?? []);
    setTitle(banner?.title ?? ""); setOrder(String(banner?.sortOrder ?? 0));
    setActive(banner?.isActive ?? true); setFrom(banner?.startsOn ?? ""); setUntil(banner?.endsOn ?? "");
  }, [open, banner, isAdmin]); // eslint-disable-line react-hooks/exhaustive-deps -- a reloaded list must not reset the form

  const clearError = (screen: BannerScreen) => setErrors((x) => ({ ...x, [screen]: "" }));
  const update = (screen: BannerScreen, change: (items: Item[]) => Item[]) => setDrafts((d) => ({ ...d, [screen]: change(d[screen]) }));

  /** A chosen file opens the crop window: for a new picture, or (with its key) in place of one. */
  function pick(screen: BannerScreen, f: File, key?: string) {
    clearError(screen);
    const problem = !["image/png", "image/jpeg", "image/webp"].includes(f.type) ? "Use a PNG, JPEG or WebP picture."
      : f.size > MAX_INPUT_BYTES ? "That picture is too large. Pick one under 15 MB." : "";
    if (problem) return setErrors((x) => ({ ...x, [screen]: problem }));
    setCropping({ screen, key: key ?? crypto.randomUUID(), source: f, isNew: !key });
  }
  function cropped(result: File) {
    if (!cropping) return;
    const { screen, key, source, isNew } = cropping;
    const next = { source, file: result, preview: URL.createObjectURL(result) };
    if (!isNew) forget(drafts[screen].find((x) => x.key === key));
    update(screen, (items) => (isNew ? [...items, { key, ...next }] : items.map((x) => (x.key === key ? { ...x, ...next } : x))));
    setCropping(null);
  }
  function adjust(screen: BannerScreen, key: string) {
    const source = drafts[screen].find((x) => x.key === key)?.source;
    if (source) setCropping({ screen, key, source, isNew: false });
  }
  /** A saved picture is marked to be taken away on save; one only chosen here is simply dropped. */
  function remove(screen: BannerScreen, key: string) {
    forget(drafts[screen].find((x) => x.key === key));
    update(screen, (items) => items.flatMap((x) => (x.key !== key ? [x] : x.at === undefined ? [] : [{ key: x.key, at: x.at, url: x.url, removed: true }])));
    clearError(screen);
  }

  async function save() {
    const e: Record<string, string> = {};
    if (!kept(drafts.wide).length) e.wide = "Add at least one website picture.";
    const chosen = everyone ? [] : clients;
    if (!everyone && !chosen.length) e.companyIds = "Choose at least one client.";
    const n = Number(order);
    if (!Number.isInteger(n) || n < 0 || n > 9999) e.sortOrder = "Use a whole number from 0 to 9999.";
    if (from && until && until < from) e.endsOn = "The end date is before the start date.";
    if (e.wide) setTab("wide"); // its message must be in view
    if (Object.keys(e).length) return setErrors(e);
    setBusy(true);
    try {
      if (!banner) {
        const [first, ...rest] = kept(drafts.wide);
        const form = new FormData();
        form.append("file", first.file!);
        form.append("sortOrder", String(n));
        form.append("isActive", String(active));
        chosen.forEach((id) => form.append("companyIds", id));
        if (title.trim()) form.append("title", title.trim());
        if (from) form.append("startsOn", from);
        if (until) form.append("endsOn", until);
        const created = await apiClient.post<Banner>("/admin/banners", form);
        try {
          await savePictures(created.data.id, "wide", rest);
          for (const screen of ["tablet", "mobile"] as const) await savePictures(created.data.id, screen, drafts[screen]);
          toast.success("Banner added");
        } catch (err) { // the banner exists now: close, so saving again cannot add it twice
          toast.error(`Banner added, but not every picture was saved. ${errorMessage(err)} Edit the banner to try again.`);
        }
      } else {
        await apiClient.patch(`/admin/banners/${banner.id}`, { title: title.trim() || null, sortOrder: n, isActive: active, startsOn: from || null, endsOn: until || null, companyIds: chosen });
        try {
          for (const screen of SCREENS) await savePictures(banner.id, screen, drafts[screen]);
          toast.success("Banner saved");
        } catch (err) { // some positions have moved: close and reload rather than send the same changes again
          toast.error(`Settings saved, but not every picture change was. ${errorMessage(err)} Open the banner to check.`);
        }
      }
      onClose();
      onSaved();
    } catch (err) {
      const fe = fieldErrors(err);
      if (Object.keys(fe).length) setErrors(fe);
      else toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
    <Sheet open={open} title={banner ? "Edit banner" : "Add banner"} subtitle="Shown at the top of the Gifting OS dashboard" icon={ImagePlus} tone="violet" onClose={onClose} width="lg">
      {full ? (
        <div className="space-y-4 text-sm">
          <div role="status" className="rounded-2xl bg-amber-50 px-4 py-4 text-center text-amber-900">
            <CalendarClock className="mx-auto h-7 w-7" aria-hidden="true" />
            <p className="mt-2 font-semibold">No client is available for a new banner</p>
            <p className="mt-1 text-xs">{forAll ? "A banner for all clients is already set." : "Every client already has a banner."} To make room, edit, switch off or delete one.</p>
          </div>
          <ul className="divide-y divide-slate-200/70 rounded-2xl bg-slate-50">
            {others.map((b) => (
              <li key={b.id} className="flex items-center justify-between gap-3 px-4 py-3">
                <span className="min-w-0">
                  <span className="block truncate font-semibold text-slate-900">{b.title || "Untitled banner"}</span>
                  <span className="block truncate text-xs text-slate-500">{b.companyIds?.length ? (b.clients ?? []).map((c) => c.name).join(", ") : "All clients"}</span>
                </span>
                <span className="shrink-0 text-xs font-semibold text-slate-600">{b.endsOn ? `Ends ${lasts(b).replace("until ", "")}` : "No end date"}</span>
              </li>
            ))}
          </ul>
          <Button variant="secondary" onClick={onClose} className="w-full">Close</Button>
        </div>
      ) : (
      <div className="space-y-5">
        <Section step={1} icon={Images} title="Banner pictures" note="up to 3 per screen; keep text and logos away from the side edges">
          <ScreenTabs value={tab} onChange={setTab} errors={errors} counts={{ wide: kept(drafts.wide).length, tablet: kept(drafts.tablet).length, mobile: kept(drafts.mobile).length }} />
          {PICTURES.filter((p) => p.screen === tab).map(({ screen, title: name }) => {
            const pictures: ShownPicture[] = kept(drafts[screen]).map((x) => ({ key: x.key, url: x.preview ?? x.url ?? null, canAdjust: !!x.source }));
            return (
              <BannerPicture key={screen} screen={screen} title={name}
                required={screen === "wide"} pictures={pictures} error={errors[screen]}
                onAdd={(f) => pick(screen, f)} onReplace={(key, f) => pick(screen, f, key)}
                onAdjust={(key) => adjust(screen, key)} onRemove={(key) => remove(screen, key)} />
            );
          })}
        </Section>
        <Section step={2} icon={Users} title="Who sees it">
        <BannerClients allowEveryone={isAdmin} everyone={everyone} onEveryone={(value) => { setEveryone(value); setErrors((x) => ({ ...x, companyIds: "" })); }}
          chosen={clients} onChosen={(ids) => { setClients(ids); setErrors((x) => ({ ...x, companyIds: "" })); }} known={banner?.clients} error={errors.companyIds} taken={taken} />
        </Section>
        <Section step={3} icon={CalendarClock} title="Details and schedule">
        <InputField label="Title (optional)" placeholder="Describes the picture for screen readers" maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} />
        <div className="grid gap-3 sm:grid-cols-2">
          <InputField label="Order (0 shows first)" type="number" integer min={0} max={9999} value={order} onChange={(e) => { setOrder(e.target.value); setErrors((x) => ({ ...x, sortOrder: "" })); }} error={errors.sortOrder} />
          <DatePicker label="Show from (optional)" value={from} onChange={(d) => { setFrom(d); setErrors((x) => ({ ...x, endsOn: "" })); }} max={until || undefined} />
          <DatePicker label="Show until (optional)" value={until} onChange={(d) => { setUntil(d); setErrors((x) => ({ ...x, endsOn: "" })); }} min={from || undefined} error={errors.endsOn} />
        </div>
        <label className="flex items-center gap-2.5 text-sm font-medium text-slate-700">
          <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} className="h-4 w-4 rounded border-slate-300 text-brand focus:ring-brand/30" />
          Active (switch off to hide it without deleting)
        </label>
        </Section>
        <Button onClick={() => void save()} loading={busy} className="w-full">{banner ? "Save banner" : "Add banner"}</Button>
      </div>
      )}
    </Sheet>
    {open && cropping && <BannerCrop file={cropping.source} screen={cropping.screen} onCancel={() => setCropping(null)} onDone={cropped} />}
    </>
  );
}
