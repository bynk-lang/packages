/** Finding packages in the catalogue: search, the newest, and near misses. */
import type { Listing } from "./registry/catalogue";
import { compareNames, parseName } from "./registry/names";

export const PAGE_SIZE = 50;

/**
 * The packages that have every word of `query` in their name, or at the start of
 * a word of their description. Best match first: the package's own name before
 * its organisation's, a start before a middle, and any match by name alone before
 * one that needs the description, which can say anything. No words is every
 * package, by name.
 *
 * A full name is looked for in names alone, so that no description can put its
 * package in place of the one that was meant.
 */
export function search(packages: Listing[], query: string): Listing[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const byNameAlone = words.length === 1 && parseName(words[0]!) !== null;
  const starts = words.map((word) => new RegExp(`(?<![\\p{L}\\p{N}])${escape(word)}`, "u"));
  return packages
    .flatMap((p) => {
      if (words.every((word) => p.name.includes(word))) {
        return [{ p, rank: Math.min(...words.map((word) => rank(p, word)), 5) }];
      }
      if (byNameAlone || p.description === null) return [];
      const description = p.description.toLowerCase();
      return words.every((word, i) => p.name.includes(word) || starts[i]!.test(description)) ? [{ p, rank: 5 }] : [];
    })
    .sort((a, b) => a.rank - b.rank || compareNames(a.p.name, b.p.name))
    .map(({ p }) => p);
}

/** `text` as a pattern that matches it and nothing else. */
function escape(text: string): string {
  return text.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&");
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
