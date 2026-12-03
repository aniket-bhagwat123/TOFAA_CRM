/** Close spellings for a search that found nothing ("Paatil" -> "Raj Patil"). Suggestions only, never results. */
const clean = (text: string) => text.toLowerCase().replace(/\s+/g, " ").trim();

/** Letters to add, drop, change or swap to turn one word into the other. */
function distance(a: string, b: string): number {
  const rows = [Array.from({ length: b.length + 1 }, (_, j) => j)];
  for (let i = 1; i <= a.length; i++) {
    rows[i] = [i];
    for (let j = 1; j <= b.length; j++) {
      rows[i][j] = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) rows[i][j] = Math.min(rows[i][j], rows[i - 2][j - 2] + 1);
    }
  }
  return rows[a.length][b.length];
}

/** How far `term` is from this word: the whole word, or its start while the person is still typing. */
const near = (term: string, word: string) => Math.min(distance(term, word), word.length > term.length ? distance(term, word.slice(0, term.length)) + 0.5 : Infinity);

export function suggest(term: string, names: Array<string | null | undefined>, limit = 5): string[] {
  const wanted = clean(term);
  // Short words and numbers (mobile, request ID) are not guessed at.
  if (wanted.length < 3 || /\d{3}/.test(wanted)) return [];
  const words = wanted.split(" ");
  const allowed = (word: string) => (word.length <= 2 ? 0 : word.length <= 4 ? 1 : 2);
  const found = new Map<string, { name: string; score: number }>();
  for (const raw of names) {
    const name = raw?.trim();
    if (!name) continue;
    const key = clean(name);
    if (key.includes(wanted) || found.has(key)) continue;
    const parts = key.split(" ");
    let score = 0;
    for (const word of words) {
      const best = Math.min(...parts.map((part) => near(word, part)));
      if (best > allowed(word)) { score = Infinity; break; }
      score += best;
    }
    if (score !== Infinity) found.set(key, { name, score });
  }
  return [...found.values()].sort((a, b) => a.score - b.score || a.name.localeCompare(b.name)).slice(0, limit).map((x) => x.name);
}

/** Every row of a paged list, for reading the names to compare with. Stops after `max` pages. */
export async function allPages<T>(page: (n: number) => Promise<T[]>, size: number, max = 20): Promise<T[]> {
  // shortcut: reads at most size * max rows, only after an empty search; match in the database if lists outgrow that.
  const out: T[] = [];
  for (let n = 1; n <= max; n++) {
    const rows = await page(n);
    out.push(...rows);
    if (rows.length < size) break;
  }
  return out;
}
