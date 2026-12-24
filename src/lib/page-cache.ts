/**
 * How long a page rendered from the registry may be kept: as long as the
 * registry's own answers, a minute. One made without them isn't worth keeping.
 */
export function pageCache(answered: boolean): string {
  return answered ? "public, max-age=60, stale-while-revalidate=300" : "no-store";
}
