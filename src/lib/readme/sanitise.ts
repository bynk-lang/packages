import DOMPurify from "dompurify";

/** The second check on a rendered README: only what `render.ts` can write. */
export function sanitise(html: string): DocumentFragment {
  const clean = DOMPurify.sanitize(html, {
    ALLOWED_TAGS: [
      "a", "blockquote", "br", "code", "em", "h2", "h3", "h4", "h5", "h6", "hr", "img", "li", "ol", "p", "pre",
      "s", "strong", "table", "tbody", "td", "th", "thead", "tr", "ul",
    ],
    ALLOWED_ATTR: ["align", "alt", "href", "id", "rel", "src", "start"],
    // The pattern below is for addresses; these hold none.
    ADD_URI_SAFE_ATTR: ["align", "rel", "start"],
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
    ALLOWED_URI_REGEXP: /^(?:https?:\/\/|mailto:|blob:|#)/i,
    RETURN_DOM_FRAGMENT: true,
  });
  if (!clean) throw new Error("the readme couldn't be sanitised");
  return clean;
}
