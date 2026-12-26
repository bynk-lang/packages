import { describe, expect, it } from "vitest";
import { listedGates } from "../../src/lib/gates";

describe("a manifest's experimental features", () => {
  it("are listed once each, in the manifest's order", () => {
    const allow = ["bynk.html.typed", "bynk.cloudflare", "bynk.http.ANY", "bynk.html.typed"];
    expect(listedGates({ unstable: { allow } })).toEqual(["bynk.html.typed", "bynk.cloudflare", "bynk.http.ANY"]);
  });
  it("leave out what isn't a feature's name", () => {
    const allow = [1, null, ["bynk.crypto"], "", "bynk", "bynk.", "acme.money", "bynk.<b>", "bynk.crypto\n", `bynk.${"a".repeat(100)}`];
    expect(listedGates({ unstable: { allow } })).toEqual([]);
  });
  it.each([{}, { unstable: null }, { unstable: "bynk.crypto" }, { unstable: {} }, { unstable: { allow: "bynk.crypto" } }])(
    "are none in %j",
    (manifest) => expect(listedGates(manifest)).toEqual([]),
  );
});
