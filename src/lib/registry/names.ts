/** The manifest's rules for a package's name, as the registry applies them. */
const ORG = /^[a-z][a-z0-9-]{0,63}$/;
const PACKAGE = /^[a-z][a-z0-9_]{0,63}$/;

export function isOrg(name: string | undefined): name is string {
  return name !== undefined && ORG.test(name);
}

export function isPackage(name: string | undefined): name is string {
  return name !== undefined && PACKAGE.test(name);
}

/** `text` as `org/package`, if it is one. */
export function parseName(text: string): { org: string; pkg: string } | null {
  const [org, pkg, ...rest] = text.trim().split("/");
  return isOrg(org) && isPackage(pkg) && rest.length === 0 ? { org, pkg } : null;
}

/** By character code, as the registry sorts them. */
export function compareNames(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
