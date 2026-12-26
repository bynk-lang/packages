const NAME = /^bynk(\.[A-Za-z][A-Za-z0-9_]*)+$/;
const NAME_MAX = 100;

/**
 * The experimental features a manifest lists in `[unstable] allow`. A stranger
 * wrote it, so only what has the form of a feature's name counts.
 */
export function listedGates(manifest: Record<string, unknown>): string[] {
  const { unstable } = manifest;
  if (typeof unstable !== "object" || unstable === null || !("allow" in unstable) || !Array.isArray(unstable.allow)) {
    return [];
  }
  const names = unstable.allow.filter(
    (entry): entry is string => typeof entry === "string" && entry.length <= NAME_MAX && NAME.test(entry),
  );
  return [...new Set(names)];
}
