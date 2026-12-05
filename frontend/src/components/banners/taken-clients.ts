import { formatDate, todayIso } from "@/lib/format";
import type { Banner } from "@/types/people";

/** The banners that hold their clients: switched on and not past their end date (a later start still counts). */
export const holding = (banners: Banner[], editingId?: string) =>
  banners.filter((b) => b.id !== editingId && b.isActive && (!b.endsOn || b.endsOn >= todayIso()));

export const until = (b: Banner) => (b.endsOn ? `until ${formatDate(b.endsOn)}` : "no end date");

/** Each client that already has a banner, with the one that lasts longest. A banner for every client is not in here. */
export function takenClients(banners: Banner[]) {
  const taken = new Map<string, Banner>();
  for (const banner of banners) {
    for (const id of banner.companyIds ?? []) {
      const held = taken.get(id);
      if (!held || (held.endsOn && (!banner.endsOn || banner.endsOn > held.endsOn))) taken.set(id, banner);
    }
  }
  return taken;
}
