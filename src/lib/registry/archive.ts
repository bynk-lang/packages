/**
 * Registry archives (the Book, "Registry protocol", "Archives"): the header
 * `bynk-tree-v1\n`, then each file as `path \0 length \0 bytes` in byte-wise path
 * order. What follows the header is exactly what the checksum covers.
 *
 * The rules are `bynk-registry-core`'s (`archive.rs`), so this page never shows
 * a tree the client would refuse.
 */
const MAGIC = new TextEncoder().encode("bynk-tree-v1\n");
const MAX_FILES = 100_000;

export class BadArchive extends Error {}

export type Tree = Map<string, Uint8Array>;

/** Unpacks an archive whose tree has the checksum `hex`; throws `BadArchive` otherwise. */
export async function openArchive(archive: Uint8Array<ArrayBuffer>, hex: string): Promise<Tree> {
  const tree = unpack(archive);
  const digest = await crypto.subtle.digest("SHA-256", archive.subarray(MAGIC.length));
  const actual = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  if (actual !== hex) throw new BadArchive("the archive isn't the one the registry signed");
  return tree;
}

export function unpack(archive: Uint8Array): Tree {
  if (MAGIC.some((byte, i) => archive[i] !== byte)) throw new BadArchive("it isn't a bynk-tree-v1 archive");
  const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
  const tree: Tree = new Map();
  let previous: Uint8Array | null = null;
  let at = MAGIC.length;
  const field = (): Uint8Array => {
    const end = archive.indexOf(0, at);
    if (end < 0) throw new BadArchive("a field isn't terminated");
    const bytes = archive.subarray(at, end);
    at = end + 1;
    return bytes;
  };
  while (at < archive.length) {
    const rawPath = field();
    let path: string;
    try {
      path = text.decode(rawPath);
    } catch {
      throw new BadArchive("a path isn't UTF-8");
    }
    const length = String.fromCharCode(...field().subarray(0, 20));
    if (!/^\d{1,15}$/.test(length)) throw new BadArchive("a length isn't a number");
    const end = at + Number(length);
    if (end > archive.length) throw new BadArchive("a file is shorter than its length");
    if (!isPlainPath(path)) throw new BadArchive("a path isn't a plain relative path");
    if (previous && compareBytes(previous, rawPath) >= 0) throw new BadArchive("a path is out of order or repeated");
    if (tree.size >= MAX_FILES) throw new BadArchive("it holds too many files");
    previous = rawPath;
    tree.set(path, archive.subarray(at, end));
    at = end;
  }
  return tree;
}

function isPlainPath(path: string): boolean {
  return !/[\\:]/.test(path) && path.split("/").every((part) => part !== "" && part !== "." && part !== "..");
}

function compareBytes(a: Uint8Array, b: Uint8Array): number {
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    if (a[i] !== b[i]) return a[i]! - b[i]!;
  }
  return a.length - b.length;
}
