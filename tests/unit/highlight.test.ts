import { createJavaScriptRegexEngine } from "@shikijs/engine-javascript";
import { describe, expect, it } from "vitest";
import { highlight } from "../../src/lib/highlight";
import grammar from "../../src/vendor/bynk/bynk.tmLanguage.json";

const kindOf = async (code: string, path: string, text: string) =>
  (await highlight(code, path))?.find((piece) => piece.text.includes(text))?.kind;

describe("colouring a file", () => {
  it("knows Bynk, TOML and Markdown", async () => {
    const bynk = 'commons money\n\n-- not a comment\n// a comment\nfn double(n: Int) -> String {\n\t"x"\n}\n';
    expect(await kindOf(bynk, "src/money.bynk", "commons")).toBe("syn-keyword");
    expect(await kindOf(bynk, "src/money.bynk", "// a comment")).toBe("syn-comment");
    expect(await kindOf(bynk, "src/money.bynk", "Int")).toBe("syn-type");
    expect(await kindOf(bynk, "src/money.bynk", '"x"')).toBe("syn-string");
    expect(await kindOf('name = "acme/money"\n', "bynk.toml", "acme/money")).toBe("syn-string");
    expect(await kindOf("Run `bynk add`.\n", "README.md", "bynk add")).toBe("syn-string");
  });
  it("never changes the text", async () => {
    const code = "\uFEFFcommons a\r\n\r\n\t<script>alert(1)</script> é 🎉\r\nfn x() -> Int { 1 }  \n\n";
    for (const path of ["a.bynk", "a.toml", "a.md"]) {
      expect((await highlight(code, path))!.map((piece) => piece.text).join("")).toBe(code);
    }
    expect(await highlight("", "a.bynk")).toEqual([]);
  });
  it("leaves alone what it doesn't know, and what is very long", async () => {
    expect(await highlight("x", "a.txt")).toBeNull();
    expect(await highlight("x".repeat(100_001), "a.bynk")).toBeNull();
  });
  it("runs every pattern of the grammar without WebAssembly", () => {
    const patterns = new Set<string>();
    JSON.stringify(grammar, (key, value) => {
      if (["match", "begin", "end", "while"].includes(key) && typeof value === "string") patterns.add(value);
      return value;
    });
    // An `end` that quotes its `begin` can't stand alone.
    const alone = [...patterns].filter((pattern) => !/\\[1-9]/.test(pattern));
    expect(alone.length).toBeGreaterThan(50);
    expect(() => createJavaScriptRegexEngine({ forgiving: false }).createScanner(alone)).not.toThrow();
  });
});
