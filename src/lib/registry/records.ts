/**
 * The publish records (`GET /_/meta/<org>/<package>`): when each version was
 * published, and by whom at organisation level. An extra of the first-party
 * registry, so a page does without them when they are missing or unreadable.
 */
export type Publisher =
  | { kind: "member"; org: string }
  | { kind: "trusted"; repository: string }
  | { kind: "operator" };

export interface PublishRecord {
  /** Epoch milliseconds. */
  at: number | null;
  approximate: boolean;
  by: Publisher | null;
}

export function parseRecords(value: unknown): Map<string, PublishRecord> {
  const out = new Map<string, PublishRecord>();
  if (!isObject(value) || value.v !== 1 || !isObject(value.versions)) return out;
  for (const [version, record] of Object.entries(value.versions)) {
    const parsed = parseRecord(record);
    if (parsed) out.set(version, parsed);
  }
  return out;
}

export function parseRecord(value: unknown): PublishRecord | null {
  if (!isObject(value)) return null;
  const at = value.at;
  return {
    at: typeof at === "number" && Number.isFinite(at) && Math.abs(at) <= 8.64e15 ? at : null,
    approximate: value.approximate === true,
    by: publisher(value.by),
  };
}

function publisher(value: unknown): Publisher | null {
  if (!isObject(value)) return null;
  if (value.kind === "member" && typeof value.org === "string") return { kind: "member", org: value.org };
  if (value.kind === "trusted" && typeof value.repository === "string") {
    return { kind: "trusted", repository: value.repository };
  }
  return value.kind === "operator" ? { kind: "operator" } : null;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
