"use client";
import { Download, FileUp } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Popover } from "@/components/ui/popover";
import { SelectField } from "@/components/ui/select-field";
import { Sheet } from "@/components/ui/sheet";
import { clientEvents } from "@/features/people/events";
import { errorData, statusOf } from "@/lib/api-errors";
import { ACCEPT, FILE_FORMATS, type FileFormat, type Table, readTable, writeTable } from "@/lib/data-io";
import { FIELDS, FIELD_HEADERS, type BuiltRow, type FieldKey, addToOccasions, autoMap, buildRecipient, hasOccasion, templateRows } from "@/lib/recipient-fields";
import { apiClient, errorMessage } from "@/services/api-client";
import type { Duplicate, PeopleGroup, Person } from "@/types/people";

type Props = { open: boolean; accounts: { id: string; name: string }[]; defaultCompanyId?: string; onClose: () => void; onDone: () => void };
interface Prepared extends BuiltRow { line: number; /** The same person as an earlier row, with another occasion. */ again?: boolean }
type Occasion = NonNullable<BuiltRow["occasion"]>;
type SavedEvents = Map<string, Array<{ name: string; date: string }>>;

const select = "min-h-9 w-full rounded-xl border border-slate-200 bg-white px-2.5 text-sm text-slate-900 outline-none focus:border-brand focus:ring-4 focus:ring-brand/15";
const POOL = 3;
const GROUP_BATCH = 1000; // the most people one group request takes
const SLOW = { timeout: 30_000 };
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const reason = (error: unknown) => errorMessage(error, error instanceof Error && !statusOf(error) ? error.message : "Could not be saved.");
// No reply at all, or the server answering that it is busy or failed: worth another try.
const isTransient = (error: unknown) => { const status = statusOf(error); return status === undefined || status === 500 || status === 502 || status === 503 || status === 504; };
const duplicates = (error: unknown) => (statusOf(error) === 409 ? errorData<{ duplicates?: Duplicate[] }>(error)?.duplicates ?? [] : []);
const sameMobile = (error: unknown) => duplicates(error).find((d) => d.reasons.includes("SAME_MOBILE"));

/** Creates one person. A dropped connection or a busy server is retried. If the earlier try had in fact saved them, the retry is
 *  refused as the same mobile number, and that is treated as success. Someone who only has a similar name is a different person. */
async function createPerson(payload: Record<string, unknown>): Promise<string> {
  let allowDuplicate = false;
  for (let attempt = 0; ; attempt++) {
    try { return (await apiClient.post<Person>("/people", { ...payload, allowDuplicate }, { ...SLOW, params: { source: "IMPORT" } })).data.id; }
    catch (error) {
      const found = duplicates(error);
      if (!allowDuplicate && found.length && found.every((d) => !d.reasons.includes("SAME_MOBILE") && !d.reasons.includes("SAME_EMAIL"))) { allowDuplicate = true; continue; }
      const saved = attempt > 0 ? sameMobile(error) : undefined;
      if (saved) return saved.id;
      if (attempt >= 2 || !isTransient(error)) {
        const clash = found.find((d) => d.reasons.includes("SAME_MOBILE") || d.reasons.includes("SAME_EMAIL"));
        if (clash && !sameMobile(error)) throw new Error(`Already in this client's people (${clash.name}).`);
        throw error;
      }
      await sleep(1000 * (attempt + 1));
    }
  }
}

/** A dated occasion goes on the Gift Calendar, in Gifting OS, which copies a new person a moment after the CRM saves them. */
async function addEvent(companyId: string, recipientId: string, occasion: Occasion) {
  const body = { recipientId, name: occasion.name, day: occasion.date, repeatAnnually: false };
  for (let attempt = 0; ; attempt++) {
    try { await apiClient.post(`/os/${companyId}/events`, body, SLOW); return; }
    catch (error) {
      if (statusOf(error) !== 404 || attempt >= 3) throw new Error(`Occasion date not added to the calendar: ${errorMessage(error)}`);
      await sleep(1500);
    }
  }
}

/** Import people from any common file (Excel, CSV, TSV, JSON, ODS ...) into one client. Columns are matched by their names and
 *  can be changed before importing. Rows are saved one by one, so a long file never times out. Same screen as in Gifting OS. */
export function ImportSheet({ open, accounts, defaultCompanyId, onClose, onDone }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const templateButton = useRef<HTMLButtonElement>(null);
  const [formats, setFormats] = useState(false);
  const closeFormats = useCallback(() => setFormats(false), []);
  const [companyId, setCompanyId] = useState("");
  const [fileName, setFileName] = useState("");
  const [table, setTable] = useState<Table | null>(null);
  const [mapping, setMapping] = useState<Record<FieldKey, string | null> | null>(null);
  const [problem, setProblem] = useState<string>();
  const [progress, setProgress] = useState<number | null>(null);
  const [phase, setPhase] = useState<"people" | "groups">("people");
  const [existingGroups, setExistingGroups] = useState<PeopleGroup[]>([]);
  const [failures, setFailures] = useState<Array<{ line: number; name: string; reason: string }>>([]);
  const busy = progress !== null;
  const account = companyId || defaultCompanyId || (accounts.length === 1 ? accounts[0].id : "");

  const reset = () => { setFileName(""); setTable(null); setMapping(null); setProblem(undefined); setProgress(null); setFailures([]); if (input.current) input.current.value = ""; };
  const close = () => { if (busy) return; reset(); setCompanyId(""); onClose(); };

  const loadGroups = (id: string) => apiClient.get<PeopleGroup[]>("/people-groups", { params: { companyId: id } }).then((r) => r.data);
  useEffect(() => {
    let current = true;
    setExistingGroups([]);
    if (open && account) loadGroups(account).then((rows) => { if (current) setExistingGroups(rows); }).catch(() => undefined);
    return () => { current = false; };
  }, [open, account]);

  const choose = async (file?: File) => {
    if (!file) return;
    setFileName(file.name); setProblem(undefined); setFailures([]); setTable(null); setMapping(null);
    try { const read = await readTable(file); setTable(read); setMapping(autoMap(read.headers)); }
    catch (err) { setProblem(err instanceof Error ? err.message : "That file could not be read."); }
  };

  const prepared = useMemo<Prepared[]>(() => {
    if (!table || !mapping) return [];
    const seen = new Set<string>();
    const occasions = new Set<string>(); // mobile + occasion + date already in the file
    return table.rows.map((row, index) => {
      const built = buildRecipient((key) => (mapping[key] ? row[mapping[key]!] : ""));
      const line = index + 2;
      // A repeated mobile number is the same person: allowed when the row brings another occasion.
      if (built.mobile && !built.errors.length) {
        const key = built.occasion ? `${built.mobile}|${built.occasion.name.toLowerCase()}|${built.occasion.date ?? ""}` : "";
        const again = seen.has(built.mobile);
        if (again && key && occasions.has(key)) return { ...built, line, payload: undefined, errors: [`The occasion "${built.occasion!.name}" is already in an earlier row for this mobile number.`] };
        if (again && !key) return { ...built, line, payload: undefined, errors: ["This mobile number is already in the file."] };
        seen.add(built.mobile);
        if (key) occasions.add(key);
        return { ...built, line, again };
      }
      return { ...built, line };
    });
  }, [table, mapping]);
  const valid = prepared.filter((row) => row.payload);
  const invalid = prepared.filter((row) => !row.payload);
  const warned = valid.filter((row) => row.warnings.length);
  const missingRequired = FIELDS.filter((f) => f.required && !mapping?.[f.key]);

  // The groups named in the file, and whether each already exists.
  const groupNames = useMemo(() => {
    const names = new Map<string, string>();
    for (const row of valid) for (const g of row.groups) if (!names.has(g.toLowerCase())) names.set(g.toLowerCase(), g);
    return [...names.entries()].map(([key, name]) => ({ key, name, exists: existingGroups.some((g) => g.name.trim().toLowerCase() === key) }));
  }, [valid, existingGroups]);

  const run = async () => {
    const failed: typeof failures = [];
    const members = new Map<string, { name: string; ids: string[] }>(); // group -> the people just added to it
    const ids = new Map<string, string>(); // mobile -> person
    let done = 0, finished = 0, next = 0, occasionsAdded = 0;
    const first = valid.filter((row) => !row.again);
    const join = (row: Prepared, id: string) => { for (const g of row.groups) { const key = g.toLowerCase(); const entry = members.get(key) ?? { name: g, ids: [] }; entry.ids.push(id); members.set(key, entry); } };
    let calendar: Promise<SavedEvents> | null = null; // read once, only when a saved person needs checking
    const savedEvents = () => (calendar ??= clientEvents(account).then((events) => {
      const by: SavedEvents = new Map();
      for (const e of events) for (const who of [e.recipientId, ...(e.participantIds ?? [])]) if (who) by.set(who, [...(by.get(who) ?? []), { name: e.eventName, date: e.eventDate }]);
      return by;
    }).catch(() => new Map())); // not linked to Gifting OS: there are no events to clash with
    /** Gives a saved person the row's occasion: on their occasion list, and with a date on the Gift Calendar. */
    const toExisting = async (row: Prepared, id: string) => {
      const occasion = row.occasion!;
      const events = await savedEvents();
      const person = (await apiClient.get<Person>(`/people/${id}`, SLOW)).data;
      if (hasOccasion({ ...person, events: events.get(id) }, occasion)) throw new Error(`The occasion "${occasion.name}"${occasion.date ? ` on ${occasion.date.split("-").reverse().join("/")}` : ""} already exists for ${person.name}.`);
      const list = addToOccasions(person.giftingOccasion, occasion.name);
      if (list && list.length > 200) throw new Error("This person's occasion list is full (200 characters).");
      if (occasion.date) { await addEvent(account, id, occasion); events.set(id, [...(events.get(id) ?? []), { name: occasion.name, date: occasion.date }]); }
      if (list) await apiClient.patch(`/people/${id}`, { giftingOccasion: list, version: person.version }, SLOW);
      occasionsAdded++;
      join(row, id);
    };
    setPhase("people"); setProgress(0);
    const worker = async () => {
      while (next < first.length) {
        const row = first[next++];
        try {
          let id: string;
          try { id = await createPerson({ ...row.payload, companyId: account }); }
          catch (error) {
            // Refused as the same mobile number: it is that person, who gets the new occasion.
            const saved = sameMobile(error);
            if (saved) ids.set(row.mobile, saved.id);
            if (!saved) throw error;
            if (!row.occasion) throw new Error(`Already in this client's people (${saved.name}).`);
            await toExisting(row, saved.id);
            continue;
          }
          done++;
          ids.set(row.mobile, id);
          join(row, id);
          // A date that is their birthday or anniversary is already saved on the person.
          if (row.occasion?.date && !hasOccasion({ ...row.payload, giftingOccasion: null } as Parameters<typeof hasOccasion>[0], row.occasion)) await addEvent(account, id, row.occasion);
        } catch (error) { failed.push({ line: row.line, name: row.name, reason: reason(error) }); }
        finally { setProgress(++finished); }
      }
    };
    await Promise.all(Array.from({ length: Math.min(POOL, first.length) }, worker));
    // Further rows for the same person, one at a time so each sees the one before.
    for (const row of valid.filter((r) => r.again)) {
      try {
        const id = ids.get(row.mobile);
        if (!id) throw new Error("This person's first row was not saved.");
        await toExisting(row, id);
      } catch (error) { failed.push({ line: row.line, name: row.name, reason: reason(error) }); }
      setProgress(++finished);
    }

    // Groups are created from the file itself: an existing group (same name) gets the new people, otherwise a new group is made.
    let made = 0, filled = 0;
    const groupProblems: string[] = [];
    if (members.size) {
      setPhase("groups"); setProgress(0);
      let current = existingGroups;
      try { current = await loadGroups(account); } catch { /* use what was loaded earlier */ }
      let step = 0;
      for (const [key, entry] of members) {
        const found = current.find((g) => g.name.trim().toLowerCase() === key);
        const people = [...new Set(entry.ids)];
        try {
          let groupId = found?.id, from = 0;
          if (!groupId) {
            groupId = (await apiClient.post<PeopleGroup>("/people-groups", { companyId: account, name: entry.name, recipientIds: people.slice(0, GROUP_BATCH) }, SLOW)).data.id;
            from = GROUP_BATCH;
          }
          for (; from < people.length; from += GROUP_BATCH) await apiClient.put(`/people-groups/${groupId}`, { addRecipientIds: people.slice(from, from + GROUP_BATCH) }, SLOW);
          if (found) filled++; else made++;
        } catch (error) { groupProblems.push(`${entry.name}: ${reason(error)}`); }
        setProgress(++step);
      }
    }
    setProgress(null);
    if (done || occasionsAdded) { toast.success(`${done} ${done === 1 ? "person" : "people"} added.${occasionsAdded ? ` ${occasionsAdded} occasion${occasionsAdded === 1 ? "" : "s"} added to saved people.` : ""}${made || filled ? ` ${made ? `${made} group${made === 1 ? "" : "s"} created` : ""}${made && filled ? ", " : ""}${filled ? `${filled} group${filled === 1 ? "" : "s"} updated` : ""}.` : ""}`); onDone(); }
    if (groupProblems.length) toast.error(`Some groups could not be saved. ${groupProblems[0]}`);
    if (failed.length) { setFailures(failed.sort((a, b) => a.line - b.line)); toast.error(`${failed.length} could not be added.`); }
    else if (!groupProblems.length) { reset(); setCompanyId(""); onClose(); }
  };

  const downloadTemplate = (format: FileFormat) => { setFormats(false); writeTable(FIELD_HEADERS, templateRows(), format, "people-import-template"); };
  const downloadProblems = () => {
    const rows = [...invalid.map((r) => [r.line, r.name, r.errors.join(" ")]), ...failures.map((f) => [f.line, f.name, f.reason])];
    writeTable(["Row", "Name", "Problem"], rows, "csv", "people-import-problems");
  };

  return (
    <Sheet open={open} title="Import people" onClose={close} width="xl">
      <p className="text-sm text-slate-500">Upload Excel, CSV, TSV, JSON or ODS. Columns are matched by name, so &ldquo;Phone Number&rdquo; and &ldquo;Mobile&rdquo; both work, and you can change any match below.</p>
      <button ref={templateButton} type="button" aria-expanded={formats} onClick={() => setFormats((v) => !v)} className="pressable mt-4 inline-flex min-h-9 items-center gap-2 rounded-xl border border-slate-200 px-3.5 text-sm font-medium text-brand hover:bg-slate-50"><Download className="h-4 w-4" />Download template</button>
      <Popover anchor={templateButton} open={formats} onClose={closeFormats} width={224} label="Template format">
        {FILE_FORMATS.map((format) => <button key={format.id} type="button" onClick={() => downloadTemplate(format.id)} className="flex min-h-9 w-full items-center rounded-lg px-3 text-left text-sm text-slate-800 hover:bg-slate-50">{format.label}</button>)}
      </Popover>

      {accounts.length > 1 && (
        <div className="mt-4">
          <SelectField label="Client account" required placeholder="Select" value={account} disabled={busy} onChange={(e) => { setCompanyId(e.target.value); setFailures([]); }} options={accounts.map((a) => ({ value: a.id, label: a.name }))} />
        </div>
      )}

      <label className="mt-5 flex cursor-pointer flex-col items-center gap-2 rounded-lg border-2 border-dashed border-slate-200 px-6 py-7 text-center transition hover:border-brand/50 hover:bg-brand/5">
        <FileUp className="h-6 w-6 text-brand" />
        <span className="text-base font-medium text-slate-900">{fileName || "Choose a file"}</span>
        <span className="text-sm text-slate-500">{fileName ? "Choose a different file" : "Name and mobile number are required. Everything else is optional. A Group column creates the groups, and a new Gifting Occasion for someone already saved is added to them."}</span>
        <input ref={input} type="file" accept={ACCEPT} disabled={busy} className="sr-only" onChange={(event) => void choose(event.target.files?.[0])} />
      </label>

      {problem && <p role="alert" className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{problem}</p>}

      {table && mapping && <div className="mt-5 space-y-5">
        <div>
          <p className="text-sm font-medium text-slate-900">Match your columns <span className="font-normal text-slate-500">· {table.rows.length} row{table.rows.length === 1 ? "" : "s"} found{table.sheet && !/^sheet\d*$/i.test(table.sheet) ? ` in “${table.sheet}”` : ""}</span></p>
          <div className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-200">
            {FIELDS.map((field) => <div key={field.key} className="grid items-center gap-2 px-3 py-2 sm:grid-cols-[11rem_minmax(0,1fr)]">
              <span className="text-sm text-slate-900">{field.label}{field.required && <span className="text-rose-600"> *</span>}</span>
              <select aria-label={`Column for ${field.label}`} value={mapping[field.key] ?? ""} disabled={busy} onChange={(event) => setMapping({ ...mapping, [field.key]: event.target.value || null })} className={select}>
                <option value="">{field.required ? "Choose a column" : "Not in my file"}</option>
                {table.headers.map((h) => <option key={h} value={h}>{h}</option>)}
              </select>
            </div>)}
          </div>
          {missingRequired.length > 0 && <p role="alert" className="mt-2 text-sm text-rose-700">Choose a column for {missingRequired.map((f) => f.label).join(" and ")}.</p>}
        </div>

        {!missingRequired.length && <div>
          <p className="text-base text-slate-900"><strong>{valid.length}</strong> ready to import{invalid.length > 0 && <>, <strong className="text-rose-700">{invalid.length}</strong> need fixing</>}{warned.length > 0 && <>, <strong className="text-amber-700">{warned.length}</strong> with a note</>}</p>
          {invalid.length > 0 && <ul className="mt-3 max-h-40 space-y-1.5 overflow-y-auto rounded-xl bg-slate-50 p-3 text-sm text-slate-700">{invalid.slice(0, 50).map((r) => <li key={r.line}><span className="font-medium">Row {r.line}{r.name ? ` · ${r.name}` : ""}:</span> {r.errors.join(" ")}</li>)}{invalid.length > 50 && <li className="text-slate-500">…and {invalid.length - 50} more</li>}</ul>}
          {warned.length > 0 && <details className="mt-2 text-sm text-amber-800"><summary className="cursor-pointer font-medium">See the notes</summary><ul className="mt-1 max-h-32 space-y-1 overflow-y-auto">{warned.slice(0, 50).map((r) => <li key={r.line}>Row {r.line} · {r.name}: {r.warnings.join(" ")}</li>)}</ul></details>}
          {groupNames.length > 0 && <p className="mt-2 text-sm text-slate-900">Groups from the file: {groupNames.map((g, i) => <span key={g.key}>{i > 0 && ", "}<strong>{g.name}</strong> <span className="text-slate-500">({g.exists ? "exists, people are added" : "will be created"})</span></span>)}</p>}
          {invalid.length > 0 && valid.length > 0 && <p className="mt-2 text-sm text-slate-500">Rows that need fixing are skipped.</p>}
        </div>}
      </div>}

      {failures.length > 0 && <div role="alert" className="mt-5 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
        <p className="font-medium">{failures.length} could not be added</p>
        <ul className="mt-1 max-h-32 space-y-1 overflow-y-auto">{failures.slice(0, 30).map((f) => <li key={f.line}>Row {f.line} · {f.name}: {f.reason}</li>)}</ul>
      </div>}

      {busy && <div className="mt-5" role="status"><div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-brand transition-all" style={{ width: `${(progress! / Math.max(phase === "groups" ? groupNames.length : valid.length, 1)) * 100}%` }} /></div><p className="mt-2 text-sm text-slate-500">{phase === "groups" ? `Setting up groups… ${progress} of ${groupNames.length}` : `Adding ${progress} of ${valid.length}…`}</p></div>}

      <div className="mt-6 flex flex-col-reverse gap-3 border-t border-slate-100 pt-5 sm:flex-row sm:items-center sm:justify-end">
        {(invalid.length > 0 || failures.length > 0) && <Button variant="ghost" disabled={busy} onClick={downloadProblems} className="sm:mr-auto">Download problems</Button>}
        <Button variant="secondary" disabled={busy} onClick={close}>{failures.length ? "Close" : "Cancel"}</Button>
        <Button loading={busy} disabled={!account || !valid.length || missingRequired.length > 0 || failures.length > 0} onClick={() => void run()}>{busy ? "Importing…" : valid.length ? `Import ${valid.length} row${valid.length === 1 ? "" : "s"}` : "Import"}</Button>
      </div>
      {!account && valid.length > 0 && <p role="alert" className="mt-2 text-right text-xs font-medium text-rose-700">Pick the client account to import into.</p>}
    </Sheet>
  );
}
