import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { nearMisses, newest, search } from "../../src/lib/browse";
import { parseCatalogue } from "../../src/lib/registry/catalogue";

const document = JSON.parse(
  readFileSync(new URL("../fake-registry/fixtures/_/catalogue.json", import.meta.url)).toString(),
);
const { packages } = parseCatalogue(document);
const names = (found: { name: string }[]) => found.map((p) => p.name);
const listed = (...list: string[]) =>
  parseCatalogue({ version: 1, next: null, packages: list.map((name) => ({ name, latest: "1.0.0", versions: 1 })) }).packages;

describe("the catalogue", () => {
  it("reads the registry's shape", () => {
    expect(packages[0]).toEqual({
      name: "acme/money", org: "acme", pkg: "money", latest: "1.2.0", versions: 4,
      published: { at: 1796777600000, approximate: false, by: { kind: "trusted", repository: "acme/money" } },
      description: "Money and currency commons",
    });
    expect(packages.find((p) => p.name === "acme/retired")?.latest).toBeNull();
  });
  it("skips an entry whose name isn't one, and says when the list goes on", () => {
    const read = parseCatalogue({ version: 1, next: "x", packages: [{ name: "../x" }, 1, { name: "a/b" }] });
    expect(read).toMatchObject({ complete: false, packages: [{ name: "a/b", latest: null, published: null }] });
  });
  it("has no description for a package without a usable one", () => {
    const read = (description?: unknown) =>
      parseCatalogue({ version: 1, next: null, packages: [{ name: "a/b", description }] }).packages[0]!.description;
    expect([read(), read(null), read(1), read(["x"]), read(" \n ")]).toEqual([null, null, null, null, null]);
    expect(read(" Rates ")).toBe("Rates");
  });
  it("refuses a form it doesn't know", () => {
    expect(() => parseCatalogue({ version: 2, packages: [] })).toThrow();
  });
});

describe("search", () => {
  it("puts a package's own name before its organisation's, and a start before a middle", () => {
    const some = listed("money/tools", "x/some_money", "x/money_fmt", "x/money", "moneybags/a", "x/other");
    expect(names(search(some, "Money"))).toEqual(["x/money", "money/tools", "x/money_fmt", "x/some_money", "moneybags/a"]);
  });
  it("needs every word, and lists everything for none", () => {
    expect(names(search(packages, "acme tok"))).toEqual(["acme/tokens"]);
    expect(search(packages, " ")).toHaveLength(packages.length);
    expect(search(packages, "nothing")).toEqual([]);
  });

  const described = parseCatalogue({
    version: 1,
    next: null,
    packages: [
      { name: "a/sums", latest: "1.0.0", description: "Money, money, money (in C++ and €)" },
      { name: "b/rates", latest: "1.0.0", description: "Exchange rates for acme/mony" },
      { name: "moneybags/z", latest: "1.0.0" },
    ],
  }).packages;
  it("finds the start of a word in a description, after every match by name", () => {
    expect(names(search(described, "MONEY"))).toEqual(["moneybags/z", "a/sums"]);
    expect(names(search(described, "exch"))).toEqual(["b/rates"]);
    expect(search(described, "change")).toEqual([]);
  });
  it("takes each word from the name or the description", () => {
    expect(names(search(described, "sums money"))).toEqual(["a/sums"]);
    expect(search(described, "sums exchange")).toEqual([]);
  });
  it("takes a query's punctuation as it is", () => {
    expect(names(search(described, "c++"))).toEqual(["a/sums"]);
    expect(names(search(described, "(in"))).toEqual(["a/sums"]);
    expect(search(described, ".*")).toEqual([]);
    expect(search(described, "[")).toEqual([]);
  });
  it("looks for a full name in names alone", () => {
    expect(search(described, "acme/mony")).toEqual([]);
  });
});

describe("the newest", () => {
  it("is by the latest version's date, leaving out what has none", () => {
    expect(names(newest(packages, 20))).toEqual(["acme/money", "mallory/widget"]);
    expect(newest(packages, 1)).toHaveLength(1);
  });
});

describe("near misses", () => {
  it("finds a slip in the name, or the same package elsewhere", () => {
    expect(names(nearMisses(packages, "acme", "mony"))).toEqual(["acme/money"]);
    expect(names(nearMisses(packages, "other", "money"))).toEqual(["acme/money"]);
    expect(nearMisses(packages, "zed", "zzz")).toEqual([]);
  });
  it("never suggests a package with nothing to use", () => {
    expect(nearMisses(packages, "acme", "retire")).toEqual([]);
  });
});
