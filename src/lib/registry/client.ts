/**
 * The registry's public reads, from the Worker. Each has a time limit and one
 * retry; a read that still fails is `unavailable`, never "not found".
 */
import { parseCatalogue, type Catalogue } from "./catalogue";
import { parseIndex, type PackageIndex } from "./index-file";
import { parseRecords, type PublishRecord } from "./records";

const TIME_LIMIT_MS = 3000;

export type PackageRead =
  | { kind: "found"; index: PackageIndex; records: Map<string, PublishRecord>; archives: string }
  | { kind: "missing" }
  | { kind: "unavailable" };

/** `org` and `pkg` must be valid names: they go into the path as they are. */
export async function readPackage(registry: string, org: string, pkg: string): Promise<PackageRead> {
  const [config, index, records] = await Promise.all([
    read(registry, "/config.json"),
    read(registry, `/${org}/${pkg}`),
    read(registry, `/_/meta/${org}/${pkg}`),
  ]);
  if (index?.status === 404) return { kind: "missing" };
  if (!index?.ok || !config?.ok) return { kind: "unavailable" };
  try {
    return {
      kind: "found",
      index: parseIndex(await index.text(), `${org}/${pkg}`),
      records: records?.ok ? await records.json().then(parseRecords, () => new Map()) : new Map(),
      archives: archiveBase(registry, await config.json()),
    };
  } catch {
    return { kind: "unavailable" };
  }
}

/** The list of packages, or `null` when the registry didn't give a usable one. */
export async function readCatalogue(registry: string): Promise<Catalogue | null> {
  const response = await read(registry, "/_/catalogue.json");
  if (!response?.ok) return null;
  try {
    return parseCatalogue(await response.json());
  } catch {
    return null;
  }
}

/** Where archives are: `config.json`'s `dl`, absolute or relative to the registry. */
export function archiveBase(registry: string, config: unknown): string {
  const dl = (config as { dl?: unknown } | null)?.dl ?? "dl";
  if (typeof dl !== "string") throw new Error("config.json's dl isn't a string");
  return new URL(dl, registry.endsWith("/") ? registry : `${registry}/`).href.replace(/\/$/, "");
}

/** The response, or `null` when the registry didn't give a usable one. */
async function read(registry: string, path: string): Promise<Response | null> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await fetch(new URL(path, registry), { signal: AbortSignal.timeout(TIME_LIMIT_MS) });
      if (response.status < 500) return response;
      await response.body?.cancel();
    } catch {
      // Unreachable or too slow: try once more.
    }
  }
  return null;
}
