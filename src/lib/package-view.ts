/** What a package page says, worked out from the registry's answers. */
import { defaultRelease, type PackageIndex, type Release } from "./registry/index-file";
import { compareVersions } from "./registry/semver";

export function packagePath(name: string, version?: string): string {
  return version === undefined ? `/${name}` : `/${name}/${encodeURIComponent(version)}`;
}

export function isLive(release: Release): boolean {
  return !release.yanked && release.withdrawn === null;
}

export interface Install {
  /** The line for `bynk.toml`. */
  line: string;
  /** The `bynk add` command that writes that line. */
  command: string;
}

/**
 * How to depend on `release`: a caret range on the version the page leads with,
 * and that exact version on any other version's page.
 */
export function install(name: string, release: Release, index: PackageIndex): Install {
  const range = `${release === defaultRelease(index.releases) ? "^" : "="}${release.version}`;
  // With no range `bynk add` takes the highest live version, pre-releases
  // included, so the range is left out only when that is this one.
  const highest = index.releases.find(isLive);
  const plain = range.startsWith("^") && highest === release;
  return {
    line: `${name.split("/")[1]} = { package = "${name}", version = "${range}" }`,
    command: plain ? `bynk add ${name}` : `bynk add "${name}@${range}"`,
  };
}

/** Releases newer than the one the page leads with that were taken back. */
export function skippedReleases(index: PackageIndex, shown: Release): Release[] {
  return index.releases.filter(
    (r) => !isLive(r) && r.parsed.pre.length === 0 && compareVersions(r.parsed, shown.parsed) > 0,
  );
}
