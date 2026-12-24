/**
 * A package's index file: one JSON line per version (the Book, "Registry
 * protocol", "Index files"). Everything in it is untrusted text.
 *
 * A line that can't be read is kept as such, never dropped or guessed at: a
 * `withdrawn` misread as absent would make a takedown look like a live version.
 */
import { compareVersions, parseVersion, type Version } from "./semver";

export interface Requirement {
  package: string;
  range: string;
}

export interface Release {
  version: string;
  parsed: Version;
  /** The archive's name: the canonical tree's sha256, in hex. */
  hex: string;
  checksum: string;
  deps: Requirement[];
  npm: Requirement[];
  toolchain: string | null;
  yanked: boolean;
  /** Why the registry withdrew it, if it did. */
  withdrawn: string | null;
}

export interface UnreadableLine {
  /** The line's place in the file, from 1. */
  line: number;
  /** The version it says it is, if it gets that far. */
  version: string | null;
}

export interface PackageIndex {
  /** Newest first, by semver. */
  releases: Release[];
  unreadable: UnreadableLine[];
}

const WITHDRAWN_MAX = 500;

export function parseIndex(text: string, name: string): PackageIndex {
  const releases: Release[] = [];
  const unreadable: UnreadableLine[] = [];
  const seen = new Set<string>();
  text.split("\n").forEach((raw, i) => {
    if (raw.trim() === "") return;
    let value: unknown;
    try {
      value = JSON.parse(raw);
    } catch {
      unreadable.push({ line: i + 1, version: null });
      return;
    }
    const release = readLine(value, name);
    if (release && !seen.has(release.version)) {
      seen.add(release.version);
      releases.push(release);
    } else {
      const version = isObject(value) && typeof value.version === "string" ? value.version : null;
      unreadable.push({ line: i + 1, version });
    }
  });
  releases.sort((a, b) => compareVersions(b.parsed, a.parsed));
  return { releases, unreadable };
}

/**
 * The version a page shows first: the newest live release, else the newest live
 * pre-release, else (everything yanked) the newest that isn't withdrawn, else
 * the newest.
 */
export function defaultRelease(releases: Release[]): Release | undefined {
  const live = releases.filter((r) => !r.yanked && r.withdrawn === null);
  return (
    live.find((r) => r.parsed.pre.length === 0) ??
    live[0] ??
    releases.find((r) => r.withdrawn === null) ??
    releases[0]
  );
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readLine(value: unknown, name: string): Release | null {
  if (!isObject(value) || value.name !== name) return null;
  const { version, checksum, toolchain = null, yanked = false, withdrawn = null } = value;
  if (typeof version !== "string" || typeof checksum !== "string" || typeof value.sig !== "string") return null;
  const parsed = parseVersion(version);
  const hex = checksumHex(checksum);
  const deps = requirements(value.deps);
  const npm = requirements(value.npm);
  if (!parsed || !hex || !deps || !npm) return null;
  if (toolchain !== null && typeof toolchain !== "string") return null;
  // Present, it must be a string: `null` is refused too.
  if ("withdrawn" in value && typeof withdrawn !== "string") return null;
  if (typeof yanked !== "boolean") return null;
  return {
    version,
    parsed,
    hex,
    checksum,
    deps,
    npm,
    toolchain,
    yanked,
    withdrawn: typeof withdrawn === "string" ? cleanReason(withdrawn) : null,
  };
}

function requirements(value: unknown): Requirement[] | null {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) return null;
  const out: Requirement[] = [];
  for (const r of value) {
    if (!isObject(r) || typeof r.package !== "string" || typeof r.range !== "string") return null;
    out.push({ package: r.package, range: r.range });
  }
  return out;
}

/** `sha256-<base64>` as lower-case hex, or `null` if it isn't a sha256. */
export function checksumHex(checksum: string): string | null {
  if (!/^sha256-[A-Za-z0-9+/]{43}=$/.test(checksum)) return null;
  const bytes = atob(checksum.slice("sha256-".length));
  return Array.from(bytes, (c) => c.charCodeAt(0).toString(16).padStart(2, "0")).join("");
}

/** As the client prints it: no control characters, at most 500 characters. */
function cleanReason(reason: string): string {
  return Array.from(reason.replace(/\p{C}/gu, " "))
    .slice(0, WITHDRAWN_MAX)
    .join("")
    .trim();
}
