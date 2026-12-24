import type { Answer, OrgSummary } from "../../lib/account/api";
import { forget } from "../../lib/account/remembered";
import { h } from "../../lib/dom";
import { parseCatalogue, type Catalogue } from "../../lib/registry/catalogue";
import { api, show, showRefusal, signedIn, whileBusy } from "./page";

void signedIn(async (me) => {
  const [list, catalogue] = await Promise.all([api.organisations(), packages()]);
  if (!list.ok) {
    showRefusal(list);
    return;
  }
  const { orgs, truncated } = list.data;
  show(
    h(
      "div",
      { class: "person" },
      h("img", { src: `https://github.com/${encodeURIComponent(me.login)}.png?size=80`, alt: "", width: "40", height: "40" }),
      h("p", {}, "Signed in as ", h("strong", {}, me.login)),
    ),
    h("h2", { class: "label" }, "Your organisations"),
    orgs.length > 0
      ? h("ul", { class: "orgs" }, ...orgs.map((org) => row(org, catalogue)))
      : h("p", {}, "None yet. Claim a name to publish packages under it."),
    ...(truncated ? [h("p", { class: "muted" }, "These are the first 100. The registry lists no more than that.")] : []),
    h("p", {}, h("a", { class: "button button-primary", href: "/-/account/claim" }, "Claim a name")),
    signOut(),
  );
});

function row(org: OrgSummary, catalogue: Catalogue | null): HTMLElement {
  const count = catalogue?.packages.filter((p) => p.org === org.name).length ?? 0;
  const packages = count === 1 ? "1 package" : `${count} packages`;
  return h(
    "li",
    {},
    h("a", { class: "mono", href: `/-/account/orgs/${org.name}` }, org.name),
    h("span", { class: "muted" }, org.role === "owner" ? "Owner" : "Member"),
    org.blocked && h("span", { class: "tag" }, "Held, not publishing"),
    // A held name's packages aren't in the list, so there is nothing to count.
    catalogue && !org.blocked && h("span", { class: "muted count" }, count > 0 ? h("a", { href: `/${org.name}` }, packages) : packages),
  );
}

function signOut(): HTMLElement {
  const problem = h("div");
  const button = (label: string, act: () => Promise<Answer<null>>) => {
    const element = h("button", { class: "button", type: "button" }, label);
    element.addEventListener("click", async () => {
      const answer = await whileBusy(element, act);
      // A 401 is a session already gone, which is what was asked for.
      if (!answer.ok && answer.status !== 401) {
        showRefusal(answer, problem);
        return;
      }
      forget();
      location.assign("/");
    });
    return element;
  };
  return h(
    "section",
    { class: "sign-out" },
    h("h2", { class: "label" }, "Session"),
    h("p", {}, "Signing out everywhere ends your sessions in every browser. The ", h("code", {}, "bynk"), " command stays signed in until ", h("code", {}, "bynk logout"), "."),
    h("p", { class: "buttons" }, button("Sign out", () => api.signOut()), button("Sign out everywhere", () => api.signOutEverywhere())),
    problem,
  );
}

/** Counting packages is an extra: the page does without it. */
async function packages(): Promise<Catalogue | null> {
  try {
    const url = new URL("/_/catalogue.json", document.body.dataset.registry);
    const response = await fetch(url, { credentials: "omit", signal: AbortSignal.timeout(3000) });
    return response.ok ? parseCatalogue(await response.json()) : null;
  } catch {
    return null;
  }
}
