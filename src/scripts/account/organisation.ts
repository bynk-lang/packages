/**
 * One organisation: its publish tokens, trusted publishers, members and whether
 * its name is held. The registry decides what each person may do; this page only
 * leaves out what it would refuse. After a change it reads everything again.
 */
import type { Answer, Me, OrgView, TokenInfo, TrustedPublisher } from "../../lib/account/api";
import { publishWorkflow } from "../../lib/account/workflow";
import { h } from "../../lib/dom";
import { formatDate } from "../../lib/format";
import { capabilities, confirmed, copyButton, field } from "./controls";
import { alert, api, show, showRefusal, signedIn, whileBusy } from "./page";

const DAY_MS = 86_400_000;
const EXPIRES_SOON_MS = 14 * DAY_MS;
const GUIDE = "https://bynk-lang.org/book/guides/projects-build-and-deployment/publish-a-package/";

const org = document.querySelector<HTMLElement>("[data-org]")!.dataset.org!;
/** Both outlive a redraw: what just happened, and a token shown only once. */
const status = h("p", { role: "status", class: "status" });
const minted = h("div");

void signedIn(draw);

async function draw(me: Me): Promise<void> {
  const answer = await api.organisation(org);
  if (!answer.ok) {
    if (answer.status === 404) {
      show(notYours(me));
      return;
    }
    showRefusal(answer);
    // Whatever went wrong, a token that is shown once stays until it is saved.
    document.querySelector("[data-account-view]")!.prepend(minted);
    return;
  }
  const view = answer.data;
  const owner = view.owner.id === me.id;
  show(
    status,
    minted,
    ...standing(me, view, owner),
    tokens(me, view, owner),
    trusted(me, view, owner),
    members(me, view, owner),
    ...(owner ? [holding(me, view)] : []),
  );
}

/**
 * Makes a change on `button`'s behalf: a refusal is shown in `problem`, and
 * success redraws the page and says what happened.
 */
async function change<T>(
  me: Me,
  button: HTMLButtonElement,
  problem: HTMLElement,
  act: () => Promise<Answer<T>>,
  done: string,
): Promise<void> {
  problem.replaceChildren();
  status.textContent = "";
  const answer = await whileBusy(button, act);
  if (!answer.ok) {
    showRefusal(answer, problem);
    return;
  }
  await draw(me);
  // After the redraw, so that it is announced from its place on the page.
  status.textContent = done;
  status.tabIndex = -1;
  status.focus();
}

function section(title: string, ...children: (Node | false)[]): HTMLElement {
  return h("section", {}, h("h2", { class: "label" }, title), ...children);
}

function remover(label: string, name: string): HTMLButtonElement {
  return h("button", { class: "button", type: "button", "aria-label": `${label} ${name}` }, label);
}

/** Whose the name is, and anything about its GitHub account that needs a hand. */
function standing(me: Me, view: OrgView, owner: boolean): HTMLElement[] {
  const facts = h(
    "p",
    {},
    owner ? "You own this name. " : `${view.owner.login} owns this name; you are a member. `,
    h("a", { href: `/${org}` }, "See its packages"),
  );
  const problem = h("div");
  const ask = (text: string, label: string, act: () => Promise<Answer<unknown>>, done: string) => {
    const button = h("button", { class: "button", type: "button" }, label);
    button.addEventListener("click", () => void change(me, button, problem, act, done));
    return h("div", { class: "notice" }, h("p", {}, text), h("p", {}, button), problem);
  };
  const { github } = view;
  if (!github) {
    return owner
      ? [facts, ask("This name isn't tied to a GitHub account yet. Tying it lets the registry check that its owner is still its owner.", "Tie it to GitHub", () => api.bind(org), "Tied to its GitHub account.")]
      : [facts];
  }
  const check = (text: string) => ask(text, "Check again", () => api.verify(org), "Checked with GitHub.");
  switch (github.state) {
    case "app_missing":
      return [facts, check("The registry's GitHub App is no longer installed on this organisation, so nothing here can be changed. Install it again, then check.")];
    case "owner_lapsed":
      return [facts, check(`${view.owner.login} is no longer an owner of ${github.login} on GitHub, so can't manage this name. An owner of the GitHub organisation can check again to take it over.`)];
    case "gone":
      return [facts, h("div", { class: "notice" }, h("p", {}, `The GitHub account behind this name (${github.login}) has been deleted. Everything here still works.`))];
    default:
      return [facts];
  }
}

function tokens(me: Me, view: OrgView, owner: boolean): HTMLElement {
  const problem = h("div");
  const minter = (token: TokenInfo) =>
    token.mintedBy === me.id ? "you" : (view.members.find((m) => m.id === token.mintedBy)?.login ?? "someone in a team");
  const row = (token: TokenInfo) => {
    const left = token.expiresAt - Date.now();
    const name = token.note || "Token without a note";
    const revoke = remover("Revoke", name);
    revoke.addEventListener("click", async () => {
      if (!(await confirmed(`Revoke “${name}”?`, "Anything that publishes with it stops working at once.", "Revoke"))) return;
      await change(me, revoke, problem, () => api.revoke(org, token.id), `Revoked “${name}”.`);
    });
    return h(
      "li",
      {},
      h("strong", {}, name),
      h("span", { class: "muted" }, `May ${token.can.join(" and ")}. Minted by ${minter(token)}.`),
      h("span", { class: "muted" }, left <= 0 ? "Expired " : "Expires ", h("time", { datetime: new Date(token.expiresAt).toISOString() }, formatDate(token.expiresAt))),
      left > 0 && left < EXPIRES_SOON_MS && h("span", { class: "tag" }, "Soon"),
      (owner || token.mintedBy === me.id) && revoke,
    );
  };

  const note = field("note", "Note", "What it is for, so you know it later.", { maxlength: "100", required: true });
  const days = field("days", "Days it lasts", "From 1 to 365.", { type: "number", min: "1", max: "365", value: "90", required: true });
  const can = capabilities("token", ["publish"]);
  const button = h("button", { class: "button button-primary", type: "submit" }, "Mint token");
  const form = h("form", {}, note.element, days.element, can.element, h("div", {}, button));
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (can.value().length === 0) {
      problem.replaceChildren(alert("Choose what the token may do."));
      return;
    }
    const request = { can: can.value(), days: days.input.valueAsNumber, note: note.input.value.trim() };
    const mint = async () => {
      const answer = await api.mint(org, request);
      // Before the page is read again, which may fail.
      if (answer.ok) reveal(answer.data.token);
      return answer;
    };
    await change(me, button, problem, mint, "Minted. Copy the token now: it isn't shown again.");
  });
  return section(
    "Publish tokens",
    h("p", {}, "A token lets ", h("code", {}, "bynk publish"), " act for this name. For GitHub Actions, a trusted publisher needs no token at all."),
    view.tokens.length > 0 && h("ul", { class: "rows" }, ...view.tokens.map(row)),
    h("details", {}, h("summary", {}, "Mint a token"), form),
    problem,
  );
}

/**
 * Shows a new token until the reader puts it away. It is kept nowhere else, so
 * a second one goes under the first rather than in its place.
 */
function reveal(token: string): void {
  const guard = (event: BeforeUnloadEvent) => event.preventDefault();
  addEventListener("beforeunload", guard);
  const done = h("button", { class: "button", type: "button" }, "I've saved it");
  const panel = h(
    "div",
    { class: "notice" },
    h("p", {}, h("strong", {}, "Your new token. You won't see it again.")),
    h("div", { class: "line" }, h("pre", { tabindex: "0", "aria-label": "New token" }, h("code", {}, token)), copyButton(token)),
    h("p", { class: "muted" }, "Give it to ", h("code", {}, "bynk publish"), " in the environment variable ", h("code", {}, "BYNK_REGISTRY_BYNK_TOKEN"), "."),
    h("p", {}, done),
  );
  done.addEventListener("click", () => {
    removeEventListener("beforeunload", guard);
    panel.remove();
    status.textContent = "";
  });
  minted.append(panel);
}

function trusted(me: Me, view: OrgView, owner: boolean): HTMLElement {
  const problem = h("div");
  const row = (publisher: TrustedPublisher) => {
    const workflow = publishWorkflow(document.body.dataset.registry!, org, publisher);
    const remove = remover("Remove", publisher.repository);
    remove.addEventListener("click", async () => {
      const sure = await confirmed(
        `Stop trusting ${publisher.repository}?`,
        `${publisher.workflow} can no longer publish. A token it has already been given lasts up to 15 minutes more.`,
        "Remove",
      );
      if (sure) await change(me, remove, problem, () => api.distrust(org, publisher.id), `${publisher.repository} is no longer trusted.`);
    });
    return h(
      "li",
      {},
      h("strong", { class: "mono" }, publisher.repository),
      h("span", { class: "muted" }, h("code", {}, publisher.workflow), publisher.environment === null ? ", in any environment" : `, in the environment ${publisher.environment}`, `. May ${publisher.can.join(" and ")}.`),
      owner && remove,
      h("details", {}, h("summary", {}, "Workflow to use"), h("div", { class: "line" }, h("pre", { tabindex: "0", "aria-label": `Workflow for ${publisher.repository}` }, h("code", {}, workflow)), copyButton(workflow))),
    );
  };

  const form = () => {
    const repository = field("repository", "Repository", "On GitHub, as owner/name.", { required: true, pattern: "[A-Za-z0-9._\\-]+/[A-Za-z0-9._\\-]+", title: "owner/name" });
    const file = field("workflow", "Workflow file", "Directly in .github/workflows/, ending in .yml or .yaml.", { required: true, value: ".github/workflows/publish.yml", maxlength: "200" });
    const environment = field("environment", "Environment", "Optional, and worth having: with required reviewers, it stops any other branch from publishing.");
    const can = capabilities("trusted", ["publish"]);
    const button = h("button", { class: "button", type: "submit" }, "Trust it");
    const element = h("form", {}, repository.element, file.element, environment.element, can.element, h("div", {}, button));
    element.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (can.value().length === 0) {
        problem.replaceChildren(alert("Choose what the workflow may do."));
        return;
      }
      const publisher = {
        repository: repository.input.value.trim(),
        workflow: file.input.value.trim(),
        environment: environment.input.value.trim() || null,
        can: can.value(),
      };
      await change(me, button, problem, () => api.trust(org, publisher), `${publisher.repository} can now publish.`);
    });
    return h("details", {}, h("summary", {}, "Trust a workflow"), element);
  };
  return section(
    "Trusted publishers",
    h("p", {}, "A GitHub Actions workflow named here can publish with no stored secret. ", h("a", { href: `${GUIDE}#publish-from-ci` }, "How it works")),
    view.trusted.length > 0 ? h("ul", { class: "rows" }, ...view.trusted.map(row)) : h("p", { class: "muted" }, "None yet."),
    owner && form(),
    problem,
  );
}

function members(me: Me, view: OrgView, owner: boolean): HTMLElement {
  const problem = h("div");
  const row = (person: OrgView["owner"]) => {
    const remove = remover("Remove", person.login);
    remove.addEventListener("click", async () => {
      if (!(await confirmed(`Remove ${person.login}?`, `The tokens they minted for ${org} stop working at once.`, "Remove"))) return;
      await change(me, remove, problem, () => api.removeMember(org, person.id), `Removed ${person.login}.`);
    });
    const isOwner = person.id === view.owner.id;
    return h(
      "li",
      {},
      h("img", { src: `https://github.com/${encodeURIComponent(person.login)}.png?size=64`, alt: "", width: "32", height: "32" }),
      h("strong", {}, person.login),
      isOwner && h("span", { class: "muted" }, "Owner"),
      owner && !isOwner && remove,
    );
  };
  const team = ({ id, slug }: OrgView["teams"][number]) => {
    const remove = remover("Remove", `the team ${slug}`);
    remove.addEventListener("click", async () => {
      if (!(await confirmed(`Remove the team ${slug}?`, "Tokens its members minted through it stop working at once.", "Remove"))) return;
      await change(me, remove, problem, () => api.removeTeam(org, id), `Removed the team ${slug}.`);
    });
    return h("li", {}, h("strong", {}, slug), h("span", { class: "muted" }, "GitHub team: its members can mint tokens"), owner && remove);
  };

  const adder = (id: string, label: string, help: string, act: (value: string) => Promise<Answer<unknown>>, done: (value: string) => string) => {
    const input = field(id, label, help, { required: true, maxlength: "100" });
    const button = h("button", { class: "button", type: "submit" }, "Add");
    const form = h("form", {}, input.element, h("div", {}, button));
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const value = input.input.value.trim();
      await change(me, button, problem, () => act(value), done(value));
    });
    return h("details", {}, h("summary", {}, `Add a ${label.toLowerCase()}`), form);
  };
  return section(
    "Members",
    h("p", {}, "Members can mint tokens and see this page. Only the owner can change it."),
    h("ul", { class: "rows" }, ...view.members.map(row), ...view.teams.map(team)),
    owner && adder("member", "Member", "Their GitHub login.", (login) => api.addMember(org, login), (login) => `Added ${login}.`),
    owner && view.github?.kind === "org" &&
      adder("team", "Team", "The team's name in its GitHub address, such as release-crew.", (slug) => api.addTeam(org, slug), (slug) => `Added the team ${slug}.`),
    problem,
  );
}

function holding(me: Me, view: OrgView): HTMLElement {
  const problem = h("div");
  const button = h("button", { class: "button", type: "button" }, view.blocked ? "Release the name" : "Hold the name");
  button.addEventListener("click", async () => {
    if (!view.blocked) {
      const sure = await confirmed(
        `Hold ${org}?`,
        "Its packages stop being found, for anyone, and nothing can be published until you release it.",
        "Hold",
      );
      if (!sure) return;
    }
    await change(me, button, problem, () => api.setBlocked(org, !view.blocked), view.blocked ? `${org} is released.` : `${org} is held.`);
  });
  return section(
    "Holding",
    h(
      "p",
      {},
      view.blocked
        ? "This name is held: nothing can be published under it, and any packages it has aren't found."
        : "Holding a name keeps it yours while nothing can be published under it. Any packages it has stop being found.",
    ),
    h("p", {}, button),
    problem,
  );
}

/** The registry gives the same answer for a name nobody holds and one that isn't yours. */
function notYours(me: Me): HTMLElement {
  const problem = h("div");
  const button = h("button", { class: "button", type: "button" }, "Take it over");
  button.addEventListener("click", () => void change(me, button, problem, () => api.verify(org), `You now own ${org}. Look over its members.`));
  return h(
    "div",
    {},
    h("p", {}, "You aren't a member of an organisation with this name."),
    h("p", {}, h("a", { href: "/-/account/claim" }, "Claim it"), " if it is free. If it is your GitHub organisation, and whoever claimed it here no longer owns it on GitHub, you can take it over:"),
    h("p", {}, button),
    problem,
  );
}
