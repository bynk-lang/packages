import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { install, skippedReleases } from "../../src/lib/package-view";
import { BadArchive, openArchive, unpack } from "../../src/lib/registry/archive";
import { archiveBase, readCatalogue, readPackage } from "../../src/lib/registry/client";
import { defaultRelease, parseIndex } from "../../src/lib/registry/index-file";
import { parseName } from "../../src/lib/registry/names";
import { parseRecords } from "../../src/lib/registry/records";
import { compareVersions, parseVersion } from "../../src/lib/registry/semver";

const fixture = (path: string) => readFileSync(new URL(`../fake-registry/fixtures/${path}`, import.meta.url));
const indexOf = (name: string) => parseIndex(fixture(name).toString(), name);
const line = (extra: object) =>
  JSON.stringify({ name: "a/b", version: "1.0.0", checksum: `sha256-${"A".repeat(43)}=`, sig: "s", deps: [], npm: [], ...extra });

describe("names", () => {
  it("takes the manifest's form only", () => {
    expect(parseName("acme-2/money_x")).toEqual({ org: "acme-2", pkg: "money_x" });
    for (const bad of ["acme", "Acme/money", "acme/mon-ey", "-/search", "acme/money/1.0.0", "acme/", "2a/b", "a/.."]) {
      expect(parseName(bad), bad).toBeNull();
    }
  });
});

describe("semver", () => {
  it("orders by semver's precedence", () => {
    const ordered = ["1.0.0-1", "1.0.0-2", "1.0.0-10", "1.0.0-alpha", "1.0.0-alpha.1", "1.0.0-beta", "1.0.0", "1.2.0", "1.10.0", "99999999999999999999.0.0"];
    const shuffled = [...ordered].reverse();
    expect(shuffled.sort((a, b) => compareVersions(parseVersion(a)!, parseVersion(b)!))).toEqual(ordered);
  });
  it("refuses what isn't a version", () => {
    for (const bad of ["1.0", "01.0.0", "1.0.0-01", "v1.0.0", ""]) expect(parseVersion(bad), bad).toBeNull();
  });
});

describe("index files", () => {
  it("reads the toolchain's own lines, newest first", () => {
    const { releases, unreadable } = indexOf("acme/money");
    expect(releases.map((r) => [r.version, r.yanked])).toEqual([
      ["2.0.0-beta.1", false], ["1.2.0", false], ["1.1.0", true], ["1.0.0", false],
    ]);
    expect(releases[1]).toMatchObject({ toolchain: "0.940.0", deps: [{ package: "globex/rounding", range: "^0.3" }] });
    expect(unreadable).toEqual([]);
    expect(defaultRelease(releases)?.version).toBe("1.2.0");
  });
  it("keeps a line it can't read as unreadable, and never reads a withdrawal as absent", () => {
    const { releases, unreadable } = indexOf("broken/lines");
    expect(releases.map((r) => r.version)).toEqual(["1.0.0"]);
    expect(unreadable).toEqual([{ line: 2, version: null }, { line: 3, version: "1.0.2" }]);
  });
  it.each([
    { withdrawn: null }, { withdrawn: 1 }, { toolchain: 1 }, { yanked: "no" }, { deps: [{ package: "a/c" }] },
    { npm: {} }, { checksum: "sha256-x" }, { sig: undefined }, { name: "a/c" }, { version: "1" },
  ])("refuses a line with %j", (extra) => {
    expect(parseIndex(line(extra), "a/b")).toMatchObject({ releases: [], unreadable: [{ line: 1 }] });
  });
  it("refuses a repeated version", () => {
    expect(parseIndex(`${line({})}\n${line({ yanked: true })}\n`, "a/b")).toMatchObject({
      releases: [{ yanked: false }], unreadable: [{ line: 2, version: "1.0.0" }],
    });
  });
  it("takes control characters out of a withdrawal's reason, and cuts it", () => {
    const { releases } = parseIndex(line({ withdrawn: `a\u202eb\n${"c".repeat(600)}` }), "a/b");
    expect(releases[0]!.withdrawn).toMatch(/^a b c{496}$/);
  });
  it("falls back to a pre-release, then a yanked version, then a withdrawn one", () => {
    const pick = (...lines: object[]) => defaultRelease(parseIndex(lines.map(line).join("\n"), "a/b").releases)?.version;
    expect(pick({ version: "2.0.0-rc.1" }, { version: "1.0.0", yanked: true })).toBe("2.0.0-rc.1");
    expect(pick({ version: "2.0.0", yanked: true, withdrawn: "x" }, { version: "1.0.0", yanked: true })).toBe("1.0.0");
    expect(pick({ version: "2.0.0", yanked: true, withdrawn: "x" })).toBe("2.0.0");
    expect(pick()).toBeUndefined();
  });
});

describe("how to add a version", () => {
  const index = indexOf("acme/money");
  const of = (version: string) => install("acme/money", index.releases.find((r) => r.version === version)!, index);
  it("states the range when `bynk add` alone would take the pre-release", () => {
    expect(of("1.2.0")).toEqual({
      line: 'money = { package = "acme/money", version = "^1.2.0" }',
      command: 'bynk add "acme/money@^1.2.0"',
    });
  });
  it("needs no range when the version is the highest", () => {
    const tokens = indexOf("acme/tokens");
    expect(install("acme/tokens", tokens.releases[0]!, tokens).command).toBe("bynk add acme/tokens");
  });
  it("pins any other version exactly", () => {
    expect(of("1.0.0").command).toBe('bynk add "acme/money@=1.0.0"');
  });
  it("names newer releases that were taken back", () => {
    const widget = indexOf("mallory/widget");
    expect(skippedReleases(widget, widget.releases[1]!).map((r) => r.version)).toEqual(["1.0.1"]);
  });
});

describe("archives", () => {
  const archiveOf = (name: string) => {
    const { hex } = indexOf(name).releases[0]!;
    return { hex, bytes: new Uint8Array(fixture(`_/dl/sha256/${hex}`)) };
  };
  const tree = (...files: [string, string][]) =>
    new TextEncoder().encode(`bynk-tree-v1\n${files.map(([path, text]) => `${path}\0${text.length}\0${text}`).join("")}`);

  it("opens an archive the toolchain wrote", async () => {
    const { hex, bytes } = archiveOf("acme/money");
    const files = await openArchive(bytes, hex);
    expect([...files.keys()]).toEqual(["README.md", "bynk.toml", "docs/guide.md", "docs/logo.png", "src/money.bynk"]);
  });
  it("refuses one whose files aren't the ones the line names", async () => {
    const { hex, bytes } = archiveOf("broken/archive");
    await expect(openArchive(bytes, hex)).rejects.toThrow(BadArchive);
  });
  it.each([
    ["the wrong header", new TextEncoder().encode("bynk-tree-v2\n")],
    ["a climbing path", tree(["../x", "a"])],
    ["an absolute path", tree(["/x", "a"])],
    ["a drive", tree(["c:x", "a"])],
    ["paths out of order", tree(["b", "x"], ["a", "x"])],
    ["a repeated path", tree(["a", "x"], ["a", "x"])],
    ["a file cut short", new TextEncoder().encode("bynk-tree-v1\na\u00009\0x")],
    ["a length that isn't a number", new TextEncoder().encode("bynk-tree-v1\na\0-1\0x")],
    ["an unfinished field", new TextEncoder().encode("bynk-tree-v1\na")],
  ])("refuses %s", (_, bytes) => {
    expect(() => unpack(bytes)).toThrow(BadArchive);
  });
});

describe("publish records", () => {
  it("reads the registry's shape", () => {
    const records = parseRecords(JSON.parse(fixture("_/meta/acme/money").toString()));
    expect(records.get("1.0.0")).toEqual({ at: 1796000000000, approximate: true, by: null });
    expect(records.get("1.2.0")?.by).toEqual({ kind: "trusted", repository: "acme/money" });
  });
  it("does without anything it doesn't know", () => {
    expect(parseRecords(null).size).toBe(0);
    expect(parseRecords({ v: 2, versions: { a: {} } }).size).toBe(0);
    expect(parseRecords({ v: 1, versions: { a: { at: 9e99, by: { kind: "new" } }, b: 1 } })).toEqual(
      new Map([["a", { at: null, approximate: false, by: null }]]),
    );
  });
});

describe("reading the registry", () => {
  afterEach(() => vi.unstubAllGlobals());
  const serve = (answer: (path: string) => Response) => {
    const fetch = vi.fn(async (url: URL) => answer(url.pathname));
    vi.stubGlobal("fetch", fetch);
    return fetch;
  };
  const files = (path: string) => {
    try {
      return new Response(new Uint8Array(fixture(path.slice(1))));
    } catch {
      return new Response(null, { status: 404 });
    }
  };

  it("finds archives relative to the registry, or where dl says", () => {
    expect(archiveBase("https://r.example", { dl: "_/dl" })).toBe("https://r.example/_/dl");
    expect(archiveBase("https://r.example/x/", { dl: "https://cdn.example/a/" })).toBe("https://cdn.example/a");
  });
  it("tells a missing package from a registry in trouble", async () => {
    serve(files);
    expect((await readPackage("https://r.example", "acme", "money")).kind).toBe("found");
    expect((await readPackage("https://r.example", "acme", "nope")).kind).toBe("missing");
  });
  it("tries once more, then says it is unavailable", async () => {
    const fetch = serve((path) => (path === "/acme/money" ? new Response(null, { status: 503 }) : files(path)));
    expect((await readPackage("https://r.example", "acme", "money")).kind).toBe("unavailable");
    expect(fetch.mock.calls.filter(([url]) => url.pathname === "/acme/money")).toHaveLength(2);
  });
  it("shows a package without its publish records when they can't be read", async () => {
    serve((path) => (path.startsWith("/_/meta/") ? new Response("oops", { status: 200 }) : files(path)));
    const read = await readPackage("https://r.example", "acme", "money");
    expect(read.kind === "found" && read.records.size).toBe(0);
  });
  it("has no catalogue when the registry has none, or one it can't read", async () => {
    serve(files);
    expect((await readCatalogue("https://r.example"))?.packages.length).toBeGreaterThan(0);
    serve(() => new Response(null, { status: 404 }));
    expect(await readCatalogue("https://r.example")).toBeNull();
    serve(() => new Response("{}"));
    expect(await readCatalogue("https://r.example")).toBeNull();
  });
});
