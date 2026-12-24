/** Finding packages in the catalogue: search, the newest, and near misses. */
import type { Listing } from "./registry/catalogue";
import { compareNames } from "./registry/names";

export const PAGE_SIZE = 50;

/**
 * The packages whose name holds every word of `query`, best match first: the
 * package's own name before its organisation's, and a start before a middle. No
 * words is every package, by name.
 */
export function search(packages: Listing[], query: string): Listing[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return packages
    .filter((p) => words.every((word) => p.name.includes(word)))
    .map((p) => ({ p, rank: Math.min(...words.map((word) => rank(p, word)), 5) }))
    .sort((a, b) => a.rank - b.rank || compareNames(a.p.name, b.p.name))
    .map(({ p }) => p);
}

function rank(p: Listing, word: string): number {
  if (p.pkg === word || p.name === word) return 0;
  if (p.org === word) return 1;
  if (p.pkg.startsWith(word)) return 2;
  if (p.pkg.includes(word)) return 3;
  return 4;
}

/** The packages with the newest latest version, newest first. */
export function newest(packages: Listing[], count: number): Listing[] {
  return packages
    .filter((p) => p.latest !== null && p.published?.at != null)
    .sort((a, b) => b.published!.at! - a.published!.at! || compareNames(a.name, b.name))
    .slice(0, count);
}

/** Live packages a mistyped `org/package` may have meant, nearest first. */
export function nearMisses(packages: Listing[], org: string, pkg: string): Listing[] {
  return packages
    .filter((p) => p.latest !== null)
    .map((p) => ({ p, distance: p.pkg === pkg ? 0 : distance(p.name, `${org}/${pkg}`) }))
    .filter(({ distance }) => distance <= 2)
    .sort((a, b) => a.distance - b.distance || compareNames(a.p.name, b.p.name))
    .slice(0, 5)
    .map(({ p }) => p);
}

/** Levenshtein's, or 3 for anything past 2. */
function distance(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return 3;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      next.push(Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1)));
    }
    if (Math.min(...next) > 2) return 3;
    row = next;
  }
  return row[b.length]!;
}
