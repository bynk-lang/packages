/**
 * What a package page adds in the browser: tabs, the copy button, and
 * everything that comes from the package's archive (description, licence,
 * repository, experimental features, readme and files). The archive is a stranger's, so nothing is read
 * from it until its checksum matches, and its text reaches the page only as text
 * or through the readme's sanitiser.
 */
import { parse } from "smol-toml";
import { h } from "../lib/dom";
import { formatSize } from "../lib/format";
import { listedGates } from "../lib/gates";
import { BadArchive, openArchive, type Tree } from "../lib/registry/archive";
import { repositoryFile, repositoryUrl } from "../lib/repository";

const ARCHIVE_MAX = 10 * 1024 * 1024;
const FILE_MAX = 1024 * 1024;
const GATES_MAX = 20;
const TIME_LIMIT_MS = 30_000;
const VIEWABLE = /\.(bynk|toml|md)$/;
const IMAGES: Record<string, string> = {
  avif: "image/avif",
  gif: "image/gif",
  jpeg: "image/jpeg",
  jpg: "image/jpeg",
  png: "image/png",
  svg: "image/svg+xml",
  webp: "image/webp",
};

const root = document.querySelector<HTMLElement>("[data-package]");
if (root) {
  setUpTabs(root);
  setUpCopy(root);
  const { archive, hex } = root.dataset;
  if (archive && hex) void showArchive(root, archive, hex);
}

/** The page's sections as tabs. Without this script they are links to them. */
function setUpTabs(page: HTMLElement): void {
  const bar = page.querySelector<HTMLElement>("[data-tabs]")!;
  const tabs = [...bar.querySelectorAll<HTMLAnchorElement>("a")];
  const panel = (tab: HTMLAnchorElement) => document.getElementById(tab.hash.slice(1))!;
  // The bar becomes the tab list, so it stops being a navigation landmark.
  bar.setAttribute("role", "tablist");
  for (const tab of tabs) {
    const id = tab.hash.slice(1);
    tab.id = `tab-${id}`;
    tab.setAttribute("role", "tab");
    tab.setAttribute("aria-controls", id);
    panel(tab).setAttribute("role", "tabpanel");
    panel(tab).setAttribute("aria-labelledby", tab.id);
    panel(tab).querySelector("[data-panel-heading]")?.classList.add("visually-hidden");
  }
  const select = (chosen: HTMLAnchorElement) => {
    for (const tab of tabs) {
      tab.setAttribute("aria-selected", String(tab === chosen));
      tab.tabIndex = tab === chosen ? 0 : -1;
      panel(tab).hidden = tab !== chosen;
    }
  };
  /** The tab the address names; a heading in the readme belongs to the readme. */
  const fromAddress = () =>
    tabs.find((tab) => tab.hash === location.hash && !tab.hidden) ?? tabs[0]!;
  const choose = (tab: HTMLAnchorElement) => {
    history.replaceState(null, "", tab.hash);
    select(tab);
  };
  select(fromAddress());
  addEventListener("hashchange", () => select(fromAddress()));
  bar.addEventListener("click", (event) => {
    const tab = (event.target as Element).closest("a");
    if (!tab || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    choose(tab);
  });
  bar.addEventListener("keydown", (event) => {
    const shown = tabs.filter((tab) => !tab.hidden);
    const at = shown.indexOf(document.activeElement as HTMLAnchorElement);
    const next = {
      ArrowRight: (at + 1) % shown.length,
      ArrowLeft: (at - 1 + shown.length) % shown.length,
      Home: 0,
      End: shown.length - 1,
      " ": at,
    }[event.key];
    const tab = next === undefined ? undefined : shown[next];
    if (at < 0 || !tab) return;
    event.preventDefault();
    choose(tab);
    tab.focus();
  });
}

function setUpCopy(page: HTMLElement): void {
  const button = page.querySelector<HTMLButtonElement>("[data-copy]");
  const line = page.querySelector("[data-install]")?.textContent;
  if (!button || !line || !navigator.clipboard) return;
  button.hidden = false;
  let reset: ReturnType<typeof setTimeout>;
  button.addEventListener("click", async () => {
    const copied = await navigator.clipboard.writeText(line).then(
      () => true,
      () => false,
    );
    button.textContent = copied ? "Copied" : "Couldn't copy";
    page.querySelector("[data-copied]")!.textContent = copied ? "Copied to the clipboard" : "Couldn't copy";
    clearTimeout(reset);
    reset = setTimeout(() => {
      button.textContent = "Copy";
    }, 2000);
  });
}

async function showArchive(page: HTMLElement, url: string, hex: string): Promise<void> {
  const readme = page.querySelector<HTMLElement>("[data-readme]")!;
  const loading = readme.querySelector<HTMLElement>("[data-loading]")!;
  // Only a slow answer needs announcing.
  const slow = setTimeout(() => {
    loading.hidden = false;
  }, 300);
  let tree: Tree;
  try {
    tree = await openArchive(await download(url), hex);
  } catch (error) {
    readme.replaceChildren(paragraph(whyNot(error)));
    return;
  } finally {
    clearTimeout(slow);
  }

  const listed = manifest(tree);
  const about = isTable(listed.package) ? listed.package : {};
  const repository = repositoryUrl(about.repository);
  showFacts(page, about, repository);
  showGates(page, listedGates(listed));
  showFiles(page, tree);

  const file = [...tree.keys()].find((path) => /^readme\.md$/i.test(path));
  if (file === undefined) {
    readme.replaceChildren(paragraph("This version has no readme. Its files are under Files."));
    return;
  }
  try {
    const [{ renderReadme }, { sanitise }] = await Promise.all([
      import("../lib/readme/render"),
      import("../lib/readme/sanitise"),
    ]);
    const html = renderReadme(new TextDecoder().decode(tree.get(file)), {
      fileUrl: (path) => repositoryFile(repository, path),
      imageUrl: (path) => imageUrl(tree, path),
    });
    readme.replaceChildren(sanitise(html));
  } catch {
    readme.replaceChildren(paragraph("The readme couldn't be shown. It is under Files as plain text."));
    return;
  }
  // The address may name a heading that has only just appeared.
  if (location.hash.startsWith("#readme-")) document.getElementById(location.hash.slice(1))?.scrollIntoView();
}

class TooLarge extends Error {}

async function download(url: string): Promise<Uint8Array<ArrayBuffer>> {
  const response = await fetch(url, { credentials: "omit", signal: AbortSignal.timeout(TIME_LIMIT_MS) });
  if (!response.ok || !response.body) throw new Error(`the registry answered ${response.status}`);
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = response.body.getReader();
  for (let next = await reader.read(); !next.done; next = await reader.read()) {
    size += next.value.length;
    if (size > ARCHIVE_MAX) {
      await reader.cancel();
      throw new TooLarge();
    }
    chunks.push(next.value);
  }
  return new Uint8Array(await new Blob(chunks as BlobPart[]).arrayBuffer());
}

function whyNot(error: unknown): string {
  if (error instanceof TooLarge) return "This package is over 10 MiB, too large to show here.";
  if (error instanceof BadArchive) {
    return "The registry's copy of this package doesn't match its checksum, so nothing from it is shown. bynk refuses it too.";
  }
  return "The package couldn't be downloaded from the registry. Reload the page to try again.";
}

function manifest(tree: Tree): Record<string, unknown> {
  try {
    return parse(new TextDecoder().decode(tree.get("bynk.toml")));
  } catch {
    return {};
  }
}

function isTable(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function showFacts(page: HTMLElement, about: Record<string, unknown>, repository: URL | null): void {
  if (typeof about.description === "string" && about.description.trim() !== "") {
    const description = page.querySelector<HTMLElement>("[data-description]")!;
    description.textContent = about.description;
    description.hidden = false;
  }
  if (typeof about.license === "string" && about.license.trim() !== "") {
    const licence = page.querySelector<HTMLElement>("[data-licence]")!;
    licence.querySelector("dd")!.textContent = about.license;
    licence.hidden = false;
  }
  if (repository) {
    const fact = page.querySelector<HTMLElement>("[data-repository]")!;
    const link = document.createElement("a");
    link.href = repository.href;
    link.rel = "nofollow noopener noreferrer";
    link.textContent = `${repository.host}${repository.pathname.replace(/\/$/, "")}`;
    fact.querySelector("dd")!.replaceChildren(link);
    fact.hidden = false;
  }
}

/** Nothing is said when there are none: a page that can't tell looks the same. */
function showGates(page: HTMLElement, gates: string[]): void {
  if (gates.length === 0) return;
  const fact = page.querySelector<HTMLElement>("[data-gates]")!;
  const more = gates.length - GATES_MAX;
  fact.querySelector("ul")!.replaceChildren(
    ...gates.slice(0, GATES_MAX).map((gate) => h("li", {}, h("code", {}, gate))),
    ...(more > 0 ? [h("li", {}, `and ${more} more`)] : []),
  );
  fact.hidden = false;
}

function showFiles(page: HTMLElement, tree: Tree): void {
  const list = page.querySelector<HTMLElement>("[data-file-list]")!;
  for (const [path, bytes] of tree) {
    const item = document.createElement("li");
    const size = document.createElement("span");
    size.className = "size";
    size.textContent = ` ${formatSize(bytes.length)}`;
    if (VIEWABLE.test(path) && bytes.length <= FILE_MAX) {
      const details = document.createElement("details");
      const summary = document.createElement("summary");
      summary.append(path, size);
      details.append(summary);
      details.addEventListener(
        "toggle",
        () => {
          const text = document.createElement("pre");
          text.tabIndex = 0;
          const code = new TextDecoder().decode(bytes);
          text.textContent = code;
          details.append(text);
          void colour(text, code, path);
        },
        { once: true },
      );
      item.append(details);
    } else {
      item.append(path, size);
    }
    list.append(item);
  }
  page.querySelector<HTMLElement>("[data-files-tab]")!.hidden = false;
  if (location.hash === "#files") dispatchEvent(new HashChangeEvent("hashchange"));
}

/** Colours a file already on show. It reads just as well if that fails. */
async function colour(element: HTMLElement, code: string, path: string): Promise<void> {
  try {
    const { highlight } = await import("../lib/highlight");
    const pieces = await highlight(code, path);
    if (pieces) element.replaceChildren(...pieces.map(({ text, kind }) => (kind ? h("span", { class: kind }, text) : text)));
  } catch {
    // Left plain.
  }
}

function imageUrl(tree: Tree, path: string): string | null {
  const bytes = tree.get(path);
  const type = IMAGES[path.split(".").pop()!.toLowerCase()];
  return bytes && type ? URL.createObjectURL(new Blob([bytes as BlobPart], { type })) : null;
}

function paragraph(text: string): HTMLParagraphElement {
  const p = document.createElement("p");
  p.textContent = text;
  return p;
}
