/** The repository a manifest names, as something safe to link to. */
export function repositoryUrl(text: unknown): URL | null {
  if (typeof text !== "string") return null;
  try {
    const url = new URL(text);
    return url.protocol === "https:" && url.username === "" && url.password === "" ? url : null;
  } catch {
    return null;
  }
}

/**
 * Where `path`, relative to the package's root, is on the repository's website,
 * or `null` if that isn't known. The default branch, since nothing records which
 * commit a version was published from.
 */
export function repositoryFile(repository: URL | null, path: string): string | null {
  if (!repository) return null;
  const root = `${repository.origin}${repository.pathname.replace(/\/$/, "").replace(/\.git$/, "")}`;
  const file = path.split("/").map(encodeURIComponent).join("/");
  if (repository.hostname === "github.com") return `${root}/blob/HEAD/${file}`;
  if (repository.hostname === "gitlab.com") return `${root}/-/blob/HEAD/${file}`;
  return null;
}
