/**
 * A README as HTML. The text is a stranger's: raw HTML is off, a link goes only
 * to https, http or mail, and an image shows only if it is in the archive. The
 * page then sanitises the result again (`sanitise.ts`) before it is shown.
 */
import MarkdownIt from "markdown-it";

export interface ReadmeContext {
  /** Where a path relative to the package's root can be read, if anywhere. */
  fileUrl(path: string): string | null;
  /** An address for an image in the archive, if it has one at `path`. */
  imageUrl(path: string): string | null;
}

/** Keeps the README's own heading ids apart from the page's. */
const ID_PREFIX = "readme-";

export function renderReadme(text: string, context: ReadmeContext): string {
  const md = new MarkdownIt({ html: false, linkify: true });
  md.linkify.set({ fuzzyLink: false, fuzzyEmail: false });
  // Every address is checked in `linkTarget`; refusing one here would leave the
  // link's source in the text.
  md.validateLink = () => true;

  const { rules } = md.renderer;
  rules.link_open = (tokens, i) => {
    const target = linkTarget(String(tokens[i]!.attrGet("href") ?? ""), context);
    // An unusable link keeps its text, as an `a` with nowhere to go.
    if (target === null) return "<a>";
    const rel = target.startsWith("#") ? "" : ' rel="nofollow noopener noreferrer"';
    return `<a href="${md.utils.escapeHtml(target)}"${rel}>`;
  };
  rules.image = (tokens, i, options, env, self) => {
    const token = tokens[i]!;
    const alt = md.utils.escapeHtml(self.renderInlineAsText(token.children ?? [], options, env));
    const path = relativePath(String(token.attrGet("src") ?? ""));
    const url = path && context.imageUrl(path);
    return url ? `<img src="${md.utils.escapeHtml(url)}" alt="${alt}">` : alt && `<em>[Image: ${alt}]</em>`;
  };

  const tokens = md.parse(text, {});
  const ids = new Map<string, number>();
  tokens.forEach((token, i) => {
    if (token.type === "heading_open" || token.type === "heading_close") {
      // The page's title is the only h1.
      token.tag = `h${Math.min(6, Number(token.tag.slice(1)) + 1)}`;
    }
    if (token.type === "heading_open") {
      const slug = slugify(tokens[i + 1]?.content ?? "");
      const count = ids.get(slug) ?? 0;
      ids.set(slug, count + 1);
      token.attrSet("id", `${ID_PREFIX}${slug}${count ? `-${count}` : ""}`);
    }
    // Table alignment arrives as an inline style, which the CSP forbids.
    const align = /^text-align:(left|center|right)$/.exec(String(token.attrGet("style") ?? ""));
    token.attrs = token.attrs?.filter(([name]) => name !== "style") ?? null;
    if (align) token.attrSet("align", align[1]!);
  });
  return md.renderer.render(tokens, md.options, {});
}

function linkTarget(href: string, context: ReadmeContext): string | null {
  if (href.startsWith("#")) return href.length > 1 ? `#${ID_PREFIX}${href.slice(1)}` : null;
  if (/^(https?:\/\/|mailto:)/i.test(href)) return href;
  const path = relativePath(href);
  return path ? context.fileUrl(path) : null;
}

/** `href` as a path inside the package, or `null` if it is anything else. */
function relativePath(href: string): string | null {
  if (/^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith("//")) return null;
  let decoded: string;
  try {
    decoded = decodeURIComponent(href.replace(/[?#].*$/, ""));
  } catch {
    return null;
  }
  const path: string[] = [];
  for (const part of decoded.split("/")) {
    if (part === "" || part === ".") continue;
    if (part !== "..") path.push(part);
    else if (path.pop() === undefined) return null;
  }
  return path.join("/") || null;
}

/** GitHub's heading anchors, near enough for a README's own contents list. */
function slugify(heading: string): string {
  return heading
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, "")
    .trim()
    .replace(/\s/g, "-");
}
