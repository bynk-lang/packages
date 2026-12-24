/** Small parts the organisation page is built from. */
import type { Capability } from "../../lib/account/api";
import { h } from "../../lib/dom";

/** Asks before something that can't be taken back. Escape and Cancel both say no. */
export function confirmed(question: string, detail: string, action: string): Promise<boolean> {
  const dialog = h(
    "dialog",
    { "aria-labelledby": "confirm-title", "aria-describedby": "confirm-detail" },
    h("h2", { id: "confirm-title" }, question),
    h("p", { id: "confirm-detail" }, detail),
    h(
      "form",
      { method: "dialog", class: "buttons" },
      h("button", { class: "button", value: "no", autofocus: true }, "Cancel"),
      h("button", { class: "button button-danger", value: "yes" }, action),
    ),
  );
  // Inside the page's own container, which carries the styles.
  document.querySelector("[data-account-view]")!.append(dialog);
  dialog.showModal();
  return new Promise((resolve) => {
    dialog.addEventListener("close", () => {
      dialog.remove();
      resolve(dialog.returnValue === "yes");
    });
  });
}

export interface Field {
  element: HTMLElement;
  input: HTMLInputElement;
}

export function field(id: string, label: string, help: string, attributes: Record<string, string | boolean> = {}): Field {
  const input = h("input", {
    id, name: id, type: "text", autocomplete: "off", autocapitalize: "none", spellcheck: "false",
    "aria-describedby": `${id}-help`, ...attributes,
  });
  return {
    element: h("div", { class: "field" }, h("label", { for: id }, label), h("p", { id: `${id}-help`, class: "muted" }, help), input),
    input,
  };
}

/** Tick boxes for what a token or publisher may do. */
export function capabilities(id: string, chosen: Capability[]): { element: HTMLElement; value: () => Capability[] } {
  const box = (can: Capability, label: string) => {
    const input = h("input", { id: `${id}-${can}`, type: "checkbox", value: can, checked: chosen.includes(can) });
    return { can, input, element: h("div", { class: "check" }, input, h("label", { for: `${id}-${can}` }, label)) };
  };
  const boxes = [box("publish", "Publish"), box("yank", "Yank")];
  return {
    element: h("fieldset", {}, h("legend", {}, "It may"), ...boxes.map((b) => b.element)),
    value: () => boxes.filter((b) => b.input.checked).map((b) => b.can),
  };
}

export function copyButton(text: string): HTMLButtonElement {
  const button = h("button", { class: "button", type: "button" }, "Copy");
  button.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(text);
      button.textContent = "Copied";
    } catch {
      button.textContent = "Couldn't copy";
    }
    setTimeout(() => {
      button.textContent = "Copy";
    }, 2000);
  });
  return button;
}
