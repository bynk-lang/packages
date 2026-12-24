// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { renderReadme } from "../../src/lib/readme/render";
import { sanitise } from "../../src/lib/readme/sanitise";
import { repositoryFile, repositoryUrl } from "../../src/lib/repository";

const repository = repositoryUrl("https://github.com/acme/money.git");
const context = {
  fileUrl: (path: string) => repositoryFile(repository, path),
  imageUrl: (path: string) => (path === "docs/logo.png" ? "blob:logo" : null),
};
const readme = (name: string) => readFileSync(`tests/fake-registry/readmes/${name}.md`, "utf8");
const show = (text: string) => {
  const page = document.createElement("div");
  page.append(sanitise(renderReadme(text, context)));
  return page;
};

describe("readmes", () => {
  it("shows a plain one, with its links and images resolved", () => {
    const page = show(readme("money"));
    expect(page.querySelector("h2")).toMatchObject({ id: "readme-money", textContent: "Money" });
    expect(page.querySelector("img")?.getAttribute("src")).toBe("blob:logo");
    expect([...page.querySelectorAll("a")].map((a) => a.getAttribute("href"))).toEqual([
      "https://github.com/acme/money/blob/HEAD/docs/guide.md",
      "https://bynk-lang.org/book/",
      "#readme-use-it",
    ]);
    expect(page.querySelector("#readme-use-it")).not.toBeNull();
    expect(page.querySelector("td:last-child")?.getAttribute("align")).toBe("right");
    expect(page.querySelector("[style]")).toBeNull();
  });
  it("shows a hostile one as text", () => {
    const page = show(readme("hostile"));
    expect(page.querySelector("script, iframe, img, [onerror]")).toBeNull();
    for (const a of page.querySelectorAll("a[href]")) expect(a.getAttribute("href")).toMatch(/^https:/);
    expect(page.textContent).toContain("click me and data");
    expect(page.textContent).toContain("[Image: remote tracker]");
  });
  it("sanitises even what the renderer should never write", () => {
    const page = document.createElement("div");
    page.append(sanitise('<p style="color:red" onclick="x()">a<svg><script>x()</script></svg><a href="javascript:x()">b</a></p>'));
    expect(page.innerHTML).toBe("<p>a<a>b</a></p>");
  });
  it("numbers repeated headings as GitHub does", () => {
    expect([...show("# A b\n\n# A b").children].map((h) => h.id)).toEqual(["readme-a-b", "readme-a-b-1"]);
  });
});

describe("repositories", () => {
  it("links only to https", () => {
    for (const bad of ["javascript:alert(1)", "http://github.com/a/b", "https://user:pass@github.com/a", "nope", 1]) {
      expect(repositoryUrl(bad), String(bad)).toBeNull();
    }
  });
  it("points at a file only where it knows the website's addresses", () => {
    expect(repositoryFile(repositoryUrl("https://gitlab.com/a/b/"), "x y.md")).toBe("https://gitlab.com/a/b/-/blob/HEAD/x%20y.md");
    expect(repositoryFile(repositoryUrl("https://git.example/a/b"), "x.md")).toBeNull();
  });
});
