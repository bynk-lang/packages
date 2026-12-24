import { nameForLogin } from "../../lib/account/api";
import { h } from "../../lib/dom";
import { isOrg } from "../../lib/registry/names";
import { alert, api, show, showRefusal, signedIn, whileBusy } from "./page";

void signedIn(async (me) => {
  const own = nameForLogin(me.login);
  const owned = await api.organisations();
  const offer = own && !(owned.ok && owned.data.orgs.some((org) => org.name === own)) ? own : "";

  const name = h("input", {
    id: "name", name: "name", type: "text", required: true, maxlength: "64", value: offer,
    autocomplete: "off", autocapitalize: "none", spellcheck: "false", "aria-describedby": "name-help",
  });
  const hold = h("input", { id: "hold", name: "hold", type: "checkbox", "aria-describedby": "hold-help" });
  const button = h("button", { class: "button button-primary", type: "submit" }, "Claim");
  const problem = h("div");
  const form = h(
    "form",
    { class: "claim" },
    h("label", { for: "name" }, "Name"),
    h("p", { id: "name-help", class: "muted" }, "Your GitHub login, or the login of a GitHub organisation you own, in lower case."),
    name,
    h("div", { class: "check" }, hold, h("label", { for: "hold" }, "Hold the name without publishing")),
    h("p", { id: "hold-help", class: "muted" }, "Nobody can publish under a held name, you included, until you release it."),
    h("div", {}, button),
    problem,
  );
  // The page's own message is clearer than the browser's.
  form.noValidate = true;
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    problem.replaceChildren();
    const org = name.value.trim().toLowerCase();
    name.removeAttribute("aria-invalid");
    if (!isOrg(org)) {
      name.setAttribute("aria-invalid", "true");
      problem.replaceChildren(alert("A name starts with a letter and holds only letters, digits and hyphens, up to 64."));
      name.focus();
      return;
    }
    const answer = await whileBusy(button, () => api.claim(org, hold.checked));
    if (!answer.ok) {
      showRefusal(answer, problem);
      return;
    }
    claimed(org, hold.checked);
  });

  show(
    h("p", {}, "Packages are published under a name you own, as in ", h("code", {}, `${own ?? "acme"}/money`), "."),
    h(
      "p",
      {},
      "For an organisation, one of its owners first installs the registry's GitHub App on it, so that the registry can check who owns it. If that hasn't happened yet, claiming tells you where.",
    ),
    form,
  );
});

function claimed(org: string, held: boolean): void {
  const heading = h("h2", { tabindex: "-1" }, h("span", { class: "mono" }, org), " is yours");
  show(
    heading,
    held
      ? h("p", {}, "It is held, so nobody can publish under it.")
      : h("p", {}, "Next, ", h("a", { href: "https://bynk-lang.org/book/guides/projects-build-and-deployment/publish-a-package/" }, "publish a package"), " under it."),
    h("p", {}, h("a", { href: `/-/account/orgs/${org}` }, "Manage it"), ", or see all ", h("a", { href: "/-/account" }, "your organisations"), "."),
  );
  heading.focus();
}
