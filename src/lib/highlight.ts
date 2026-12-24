/**
 * Colours for a file from a package, with the docs site's grammar and scopes.
 *
 * The file is a stranger's: it only ever becomes text in `<span>`s whose class is
 * one of ours. Classes rather than inline colours, because the page's CSP allows
 * no inline style, and so that the colours follow the theme.
 */
import { createHighlighterCore, type HighlighterCore } from "@shikijs/core";
import { createJavaScriptRegexEngine } from "@shikijs/engine-javascript";
import grammar from "../vendor/bynk/bynk.tmLanguage.json";
import theme from "../vendor/bynk/bynk-theme.json";

/** Past this a file stays plain: colouring runs on the page's own thread. */
const MAX_LENGTH = 100_000;
const MAX_LINE_LENGTH = 2_000;

type Language = "bynk" | "toml" | "markdown";
const LANGUAGES: Record<string, Language> = { bynk: "bynk", toml: "toml", md: "markdown" };

/** The theme's scopes under stand-in colours, and the class each one means. */
const classes = new Map<string, string>();
const scopes = theme.tokenColors.flatMap(({ name, scope }, index) => {
  if (!scope || !name?.startsWith("syn-")) return [];
  const foreground = `#0000${(index + 16).toString(16)}`;
  classes.set(foreground, name);
  return [{ scope, settings: { foreground } }];
});

let highlighter: Promise<HighlighterCore> | undefined;

async function load(language: Language): Promise<HighlighterCore> {
  highlighter ??= createHighlighterCore({
    engine: createJavaScriptRegexEngine(),
    themes: [{ name: "bynk", type: "dark", fg: "#ffffff", bg: "#000000", settings: scopes }],
    langs: [],
  });
  const loaded = await highlighter;
  if (language === "bynk") await loaded.loadLanguage({ ...grammar, name: "bynk" } as never);
  if (language === "toml") await loaded.loadLanguage(import("@shikijs/langs/toml"));
  if (language === "markdown") await loaded.loadLanguage(import("@shikijs/langs/markdown"));
  return loaded;
}

export interface Piece {
  text: string;
  /** `syn-keyword` and so on, or `null` for plain text. */
  kind: string | null;
}

/** `code` cut into coloured pieces that join back into it, or `null` to leave it plain. */
export async function highlight(code: string, path: string): Promise<Piece[] | null> {
  const language = LANGUAGES[path.split(".").pop()!];
  if (!language || code.length > MAX_LENGTH) return null;
  const { tokens } = (await load(language)).codeToTokens(code, {
    lang: language,
    theme: "bynk",
    tokenizeMaxLineLength: MAX_LINE_LENGTH,
  });
  const pieces: Piece[] = [];
  const add = (text: string, kind: string | null) => {
    const last = pieces.at(-1);
    if (last?.kind === kind) last.text += text;
    else if (text !== "") pieces.push({ text, kind });
  };
  let at = 0;
  for (const { offset, content, color } of tokens.flat()) {
    // Line ends aren't tokens; taking them from the file keeps them as they are.
    add(code.slice(at, offset), null);
    at = offset + content.length;
    add(code.slice(offset, at), classes.get(color?.toLowerCase() ?? "") ?? null);
  }
  add(code.slice(at), null);
  return pieces;
}
