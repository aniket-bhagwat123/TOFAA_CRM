"use client";
import { Archive, ArchiveRestore, Cake, CalendarDays, Gem, Pencil, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Avatar } from "@/components/ui/avatar";
import { Sheet } from "@/components/ui/sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tooltip } from "@/components/ui/tooltip";
import { clientEvents } from "@/features/people/events";
import { formatDate, formatFullDate } from "@/lib/format";
import type { OsEvent } from "@/types/os-modules";
import { cn } from "@/lib/utils";
import type { Person } from "@/types/people";
import { mobileText, relationshipOf } from "./labels";

type SortKey = "name" | "city" | "nextOccasion" | "created";
type Props = {
  people: Person[];
  showAccount: boolean;
  selected: Set<string>;
  onToggle: (id: string) => void;
  onToggleAll: (on: boolean) => void;
  sort: { key: SortKey; desc: boolean };
  onSort: (key: SortKey) => void;
  onOpen: (p: Person) => void;
  onEdit: (p: Person) => void;
  onArchive: (p: Person) => void;
  onDelete?: (p: Person) => void; // left out: this person may not delete
};

/** The events of the clients on this page. A client not linked to Gifting OS simply has none. */
function useEvents(people: Person[]): OsEvent[] {
  const companies = [...new Set(people.map((p) => p.companyId))].sort().join(",");
  const [events, setEvents] = useState<OsEvent[]>([]);
  useEffect(() => {
    let live = true;
    Promise.all((companies ? companies.split(",") : []).map((id) => clientEvents(id).catch(() => []))).then((found) => { if (live) setEvents(found.flat()); });
    return () => { live = false; };
  }, [companies, people]); // read again whenever the list is reloaded
  return events;
}

const SHOWN = 4;

function occasionLook(name: string) {
  const key = name.toLowerCase();
  if (key.includes("birthday")) return { Icon: Cake, tone: "bg-emerald-50 text-emerald-700" };
  if (key.includes("anniversary")) return { Icon: Gem, tone: "bg-amber-50 text-amber-700" };
  return { Icon: CalendarDays, tone: "bg-brand-soft text-brand" };
}

/** A person's dated occasions: birthday, anniversary and their events (own or joined). One listed without a date is left
 *  out of the table, as it is hard to read there. The first few show; "View more" opens all of them in a dialog. */
function OccasionsCell({ person, events }: { person: Person; events: OsEvent[] }) {
  const [open, setOpen] = useState(false);
  const found = [
    ...(person.dateOfBirth ? [{ name: "Birthday", date: person.dateOfBirth }] : []),
    ...(person.anniversaryDate ? [{ name: "Anniversary", date: person.anniversaryDate }] : []),
    ...events.filter((e) => e.isActive && (e.recipientId === person.id || e.participantIds?.includes(person.id))).map((e) => ({ name: e.eventName, date: e.eventDate })),
  ];
  // The same occasion on the same day of the year (a birthday also saved as an event, say) is listed once.
  const all = Array.from(new Map(found.map((o) => [`${o.name.trim().toLowerCase()}|${o.date.slice(5, 10)}`, o])).values());
  if (!all.length) return <span className="text-slate-300">—</span>;
  return (
    <>
      <ul aria-label={`Occasions of ${person.name}`} className="flex max-w-[18rem] flex-wrap gap-1">
        {all.slice(0, SHOWN).map((o, i) => (
          <li key={i} title={formatFullDate(o.date)} className="whitespace-nowrap rounded-md bg-brand-soft px-2 py-0.5 text-xs font-medium text-brand">
            {o.name}<span className="font-normal tabular-nums text-slate-500"> · {formatDate(o.date)}</span>
          </li>
        ))}
        {all.length > SHOWN && (
          <li>
            <button type="button" onClick={() => setOpen(true)} aria-label={`View all ${all.length} occasions of ${person.name}`} className="pressable whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-semibold text-brand underline-offset-2 hover:underline">
              View more (+{all.length - SHOWN})
            </button>
          </li>
        )}
      </ul>
      <Sheet open={open} title={person.name} subtitle={`${all.length} occasions`} icon={CalendarDays} onClose={() => setOpen(false)}>
        <ul className="divide-y divide-slate-100">
          {all.map((o, i) => {
            const { Icon, tone } = occasionLook(o.name);
            return (
              <li key={i} className="flex items-center gap-3 py-3">
                <span aria-hidden="true" className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-full", tone)}><Icon className="h-[1.15rem] w-[1.15rem]" /></span>
                <span className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-900">{o.name}</span>
                <span className="whitespace-nowrap text-sm tabular-nums text-slate-500">{formatFullDate(o.date)}</span>
              </li>
            );
          })}
        </ul>
      </Sheet>
    </>
  );
}

/** The People list: tick to select, a click on the name opens the profile. */
export function PeopleTable({ people, showAccount, selected, onToggle, onToggleAll, sort, onSort, onOpen, onEdit, onArchive, onDelete }: Props) {
  const all = people.length > 0 && people.every((p) => selected.has(p.id));
  const events = useEvents(people);
  const sortHead = (key: SortKey, label: string, className?: string) => (
    <TableHead className={className} aria-sort={sort.key === key ? (sort.desc ? "descending" : "ascending") : undefined}>
      <button type="button" onClick={() => onSort(key)} className="inline-flex items-center gap-1 uppercase hover:text-slate-800">
        {label}{sort.key === key && <span aria-hidden="true">{sort.desc ? "↓" : "↑"}</span>}
      </button>
    </TableHead>
  );
  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-card">
      <Table className="min-w-[64rem]">
        <TableHeader className="bg-slate-50/80">
          <TableRow>
            <TableHead className="w-10 pl-4">
              <input type="checkbox" aria-label="Select all on this page" checked={all} onChange={(e) => onToggleAll(e.target.checked)} className="h-4 w-4 rounded border-slate-300 text-brand" />
            </TableHead>
            {sortHead("name", "Person")}
            {showAccount && <TableHead>Account</TableHead>}
            <TableHead>Relationship</TableHead>
            <TableHead>Contact</TableHead>
            {sortHead("city", "City")}
            {sortHead("nextOccasion", "Occasions")}
            <TableHead>Profile</TableHead>
            <TableHead className="pr-4 text-right">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {people.map((p) => {
            const rel = relationshipOf(p.relationship);
            const pct = p.completeness?.percent ?? 0;
            return (
              <TableRow key={p.id} data-state={selected.has(p.id) ? "selected" : undefined} className={p.status === "ARCHIVED" ? "opacity-70" : undefined}>
                <TableCell className="pl-4">
                  <input type="checkbox" aria-label={`Select ${p.name}`} checked={selected.has(p.id)} onChange={() => onToggle(p.id)} className="h-4 w-4 rounded border-slate-300 text-brand" />
                </TableCell>
                <TableCell className="py-3">
                  <button type="button" onClick={() => onOpen(p)} className="flex min-w-0 items-center gap-3 text-left">
                    <Avatar src={p.photoUrl} name={p.name} size="sm" />
                    <span className="min-w-0">
                      <span className="block truncate font-semibold text-slate-900 hover:text-brand">{p.name}{p.status === "ARCHIVED" && <span className="ml-1.5 text-[12px] font-medium text-slate-400">Archived</span>}</span>
                      <span className="block truncate text-xs text-slate-500">
                        {[p.designation, p.groups.map((g) => g.name).join(", ")].filter(Boolean).join(" · ") || "—"}
                      </span>
                    </span>
                  </button>
                </TableCell>
                {showAccount && <TableCell className="max-w-[12rem] truncate text-slate-600">{p.account?.name ?? "—"}</TableCell>}
                <TableCell>{rel ? <span className={cn("whitespace-nowrap rounded-full px-2 py-0.5 text-[12px] font-semibold", rel.tone)}>{rel.label}</span> : <span className="text-slate-300">—</span>}</TableCell>
                <TableCell className="whitespace-nowrap text-xs">
                  <div className="tabular-nums text-slate-700">{mobileText(p.mobileNumber) || "—"}</div>
                  {p.email && <div className="max-w-[12rem] truncate text-slate-400">{p.email}</div>}
                </TableCell>
                <TableCell className="text-slate-600">{p.city || <span className="text-slate-300">—</span>}</TableCell>
                <TableCell>
                  <OccasionsCell person={p} events={events} />
                </TableCell>
                <TableCell>
                  <div className="flex w-24 items-center gap-2" title={`Profile ${pct}% complete`}>
                    <span className="h-1.5 flex-1 rounded-full bg-slate-100">
                      <span className={cn("block h-full rounded-full", pct < 50 ? "bg-amber-500" : "bg-emerald-500")} style={{ width: `${pct}%` }} />
                    </span>
                    <span className="w-8 text-right text-[12px] tabular-nums text-slate-500">{pct}%</span>
                  </div>
                </TableCell>
                <TableCell className="pr-4">
                  <div className="flex items-center justify-end gap-0.5">
                    <Tooltip label="Edit"><button type="button" aria-label={`Edit ${p.name}`} onClick={() => onEdit(p)} className="pressable rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800"><Pencil className="h-4 w-4" /></button></Tooltip>
                    <Tooltip label={p.status === "ARCHIVED" ? "Restore" : "Archive"}>
                      <button type="button" aria-label={p.status === "ARCHIVED" ? `Restore ${p.name}` : `Archive ${p.name}`} onClick={() => onArchive(p)} className="pressable rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800">
                        {p.status === "ARCHIVED" ? <ArchiveRestore className="h-4 w-4" /> : <Archive className="h-4 w-4" />}
                      </button>
                    </Tooltip>
                    {onDelete && <Tooltip label="Delete" align="end"><button type="button" aria-label={`Delete ${p.name}`} onClick={() => onDelete(p)} className="pressable rounded-lg p-2 text-slate-500 hover:bg-red-50 hover:text-red-600"><Trash2 className="h-4 w-4" /></button></Tooltip>}
                  </div>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
