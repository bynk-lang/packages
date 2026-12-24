/** What every signed-in page shares: the session, its messages and its errors. */
import { AccountApi, type Me, type Refusal } from "../../lib/account/api";
import { forget, remember, renewalDue } from "../../lib/account/remembered";
import { h } from "../../lib/dom";

export const api = new AccountApi(document.body.dataset.registry!);
const view = document.querySelector<HTMLElement>("[data-account-view]")!;

/** Shows `nodes` as the page's content. */
export function show(...nodes: Node[]): void {
  view.replaceChildren(...nodes);
  view.removeAttribute("aria-busy");
}

/** Runs `page` for whoever is signed in, or asks the reader to sign in. */
export async function signedIn(page: (me: Me) => Promise<void>): Promise<void> {
  const me = await api.me();
  if (!me.ok) {
    if (me.status === 401) {
      forget();
      askToSignIn("Sign in with GitHub to claim a name and manage your organisations.");
    } else {
      showRefusal(me);
    }
    return;
  }
  remember(me.data.login);
  const link = document.querySelector("[data-account]");
  if (link) link.textContent = me.data.login;
  if (renewalDue()) void api.renew();
  addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && renewalDue()) void api.renew();
  });
  await page(me.data);
}

function askToSignIn(why: string): void {
  show(
    h("p", {}, why),
    h("p", {}, h("a", { class: "button button-primary", href: api.signInUrl(location.pathname) }, "Sign in with GitHub")),
    h("p", { class: "muted" }, "The registry asks GitHub who you are and keeps your id and login. It gets no access to your repositories."),
  );
}

/**
 * Shows a refusal in `place`, or as the whole page. A `401` here means the
 * session has ended, so the page asks for a new one instead.
 */
export function showRefusal(answer: Refusal, place: HTMLElement = view): void {
  if (answer.status === 401) {
    forget();
    askToSignIn("Your session has ended. Sign in again to carry on.");
    return;
  }
  place.replaceChildren(alert(...withInstallLink(answer.message)));
  if (place === view) view.removeAttribute("aria-busy");
}

export function alert(...message: (Node | string)[]): HTMLElement {
  return h("div", { class: "alert", role: "alert" }, h("p", {}, ...message));
}

/** The one link the registry's messages carry: where its GitHub App is installed. */
function withInstallLink(message: string): (Node | string)[] {
  const link = /https:\/\/github\.com\/apps\/[a-z0-9-]+\/installations\/new/.exec(message);
  if (!link) return [message];
  const [url] = link;
  return [message.slice(0, link.index), h("a", { href: url }, url), message.slice(link.index + url.length)];
}

/** Runs a change with its button held, so it can't be sent twice. */
export async function whileBusy<T>(button: HTMLButtonElement, change: () => Promise<T>): Promise<T> {
  button.disabled = true;
  try {
    return await change();
  } finally {
    button.disabled = false;
  }
}
