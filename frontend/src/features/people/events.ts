import { apiClient } from "@/services/api-client";
import type { Events, OsEvent } from "@/types/os-modules";

/** All of one client's events (they live in Gifting OS), read page by page. */
export async function clientEvents(companyId: string): Promise<OsEvent[]> {
  const all: OsEvent[] = [];
  for (let page = 1; ; page++) {
    const { items } = (await apiClient.get<Events>(`/os/${companyId}/events`, { params: { page, limit: 100 } })).data;
    all.push(...items);
    if (items.length < 100) return all;
  }
}
