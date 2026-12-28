/**
 * The registry's list of packages (`GET /_/catalogue.json`): a first-party
 * extra that leaves out blocked organisations and wholly withdrawn packages, and
 * trails a publish by up to two minutes.
 */
import { compareNames, parseName } from "./names";
import { parseRecord, type PublishRecord } from "./records";

export interface Listing {
  /** `org/package`. */
  name: string;
  org: string;
  pkg: string;
  /** `null` when every version is yanked. */
  latest: string | null;
  versions: number;
  /** The latest version's record, when the registry has one. */
  published: PublishRecord | null;
  /** What the latest version says of itself, in its publisher's own words. */
  description: string | null;
}

export interface Catalogue {
  /** In order of name. */
  packages: Listing[];
  /** Whether that is all of them: the registry may split a long list. */
  complete: boolean;
}

export function parseCatalogue(value: unknown): Catalogue {
  if (!isObject(value) || value.version !== 1 || !Array.isArray(value.packages)) {
    throw new Error("the catalogue isn't in a form this site reads");
  }
  const packages = value.packages.flatMap((entry: unknown): Listing[] => {
    if (!isObject(entry) || typeof entry.name !== "string") return [];
    const name = parseName(entry.name);
    if (!name) return [];
    return [
      {
        ...name,
        name: entry.name,
        latest: typeof entry.latest === "string" ? entry.latest : null,
        versions: typeof entry.versions === "number" ? entry.versions : 0,
        published: parseRecord(entry.published),
        description: typeof entry.description === "string" ? entry.description.trim() || null : null,
      },
    ];
  });
  return { packages: packages.sort((a, b) => compareNames(a.name, b.name)), complete: (value.next ?? null) === null };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
