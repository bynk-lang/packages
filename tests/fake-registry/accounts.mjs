// The fake registry's account API: enough of the real one's routes, shapes and
// refusals (bynk-lang/registry, "Accounts") for the signed-in pages. Every
// sign-in is Example--Person's (a login GitHub doesn't allow, so nobody's picture
// is ever loaded), with data of its own, so tests don't meet.
import { randomUUID } from "node:crypto";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const sessions = new Map();

const ME = { id: 1001, login: "Example--Person" };
const OTHER = { id: 1002, login: "Other--Person" };
const none = { kind: "None" };
const some = (value) => ({ kind: "Some", value });

/** An organisation as `GET orgs/<org>` answers it, plus the caller's role. */
function organisation(name, { owner = ME, kind = "org", state = "current", ...rest } = {}) {
  const github = kind && some({ kind, id: 9, login: name, verifiedAt: Date.now(), state });
  return { name, owner, members: owner === ME ? [ME] : [owner, ME], blocked: false, tokens: [], trusted: [], github: github || none, teams: [], ...rest };
}

function newAccount() {
  const token = (id, note, days, mintedBy) => ({ id, can: ["publish"], expiresAt: Date.now() + days * DAY, note, mintedBy, team: none });
  const orgs = [
    organisation("acme", {
      members: [ME, OTHER],
      tokens: [token("t1", "laptop", 60, ME.id), token("t2", "old build server", 3, OTHER.id)],
      trusted: [{ id: "p1", repository: "acme/money", repositoryId: 5, workflow: ".github/workflows/publish.yml", environment: some("release"), can: ["publish"] }],
      teams: [{ id: 71, orgId: 9, slug: "release-crew" }],
    }),
    organisation("globex", { owner: OTHER, tokens: [token("t3", "shared", 60, OTHER.id), token("t4", "mine", 60, ME.id)] }),
    organisation("shelved", { blocked: true }),
  ];
  // Reached by their address, and left off the list so that it stays short.
  const unlisted = [organisation("uninstalled", { state: "app_missing" }), organisation("unbound", { kind: null })];
  return { me: ME, orgs: new Map([...orgs, ...unlisted].map((o) => [o.name, o])), unlisted: unlisted.map((o) => o.name) };
}

/** Everything under `orgs/<org>/`: the answer's status and body. */
function manage(account, org, method, rest, body) {
  const no = (status, error, message) => [status, { error, message }];
  const ok = [200, { ok: true }];
  const o = account.orgs.get(org);
  const [what, id] = rest.split("/");
  if (what === "verify") {
    if (org === "lapsed") {
      account.orgs.set(org, organisation(org));
      return [200, { state: "current", adopted: true, review: { members: [] } }];
    }
    if (!o) return no(404, "not_found", "no such organisation, or you aren't a member of it");
    o.github.value.state = "current";
    return [200, { state: "current", adopted: false, review: { members: [] } }];
  }
  if (!o) return no(404, "not_found", "no such organisation, or you aren't a member of it");
  const owner = o.owner.id === account.me.id;
  const without = (list) => {
    const at = list.findIndex((item) => String(item.id) === id);
    if (at >= 0) list.splice(at, 1);
    return at >= 0 ? ok : no(404, "not_found", "no such thing");
  };
  if (method === "DELETE" && what === "tokens") {
    if (!owner && o.tokens.find((t) => t.id === id)?.mintedBy !== account.me.id) return no(403, "forbidden", "only the owner or its minter revokes a token");
    return without(o.tokens);
  }
  if (o.github.value?.state === "app_missing") return no(409, "app_not_installed", `the registry's GitHub App isn't installed on \`${org}\``);
  if (method === "POST" && what === "tokens") {
    if (!(body.days >= 1 && body.days <= 365)) return no(400, "bad_days", "`days` is from 1 to 365");
    const info = { id: randomUUID(), can: body.can, expiresAt: Date.now() + body.days * DAY, note: body.note, mintedBy: account.me.id, team: none };
    o.tokens.push(info);
    return [201, { token: `bynk_made-up-${info.id}`, info }];
  }
  if (!owner) return no(403, "forbidden", "only the owner can do that");
  if (what === "bind") {
    o.github = some({ kind: "org", id: 9, login: org, verifiedAt: Date.now(), state: "current" });
    return ok;
  }
  if (method === "PUT" && what === "blocked") {
    o.blocked = body.blocked;
    return ok;
  }
  if (method === "PUT" && what === "members") {
    if (id === "nobody") return no(404, "no_such_user", "GitHub has no user `nobody`");
    o.members.push({ id: 2000 + o.members.length, login: id });
    return ok;
  }
  if (method === "PUT" && what === "teams") {
    o.teams.push({ id: 100 + o.teams.length, orgId: 9, slug: id });
    return [200, o.teams.at(-1)];
  }
  if (method === "POST" && what === "trusted") {
    if (!/^\.github\/workflows\/[\w.-]+\.ya?ml$/.test(body.workflow)) return no(400, "bad_workflow", "`workflow` is a file under .github/workflows/");
    o.trusted.push({ ...body, id: randomUUID(), repositoryId: 6, environment: body.environment === null ? none : some(body.environment) });
    return [201, o.trusted.at(-1)];
  }
  if (method === "DELETE" && ["members", "teams", "trusted"].includes(what)) return without(o[what]);
  return no(404, "not_found", "no such route");
}

/** Claims the real registry would refuse, by name. */
const REFUSALS = {
  bigco: [
    409,
    "app_not_installed",
    "the registry's GitHub App isn't installed on `bigco`: an owner installs it at https://github.com/apps/bynk-registry-staging/installations/new, then claims again",
  ],
  mallory: [409, "taken", "`mallory` is already claimed"],
  notmine: [403, "not_owner", "only an active owner of `notmine` on GitHub can claim it"],
};

async function readJson(req) {
  let text = "";
  for await (const chunk of req) text += chunk;
  return text === "" ? null : JSON.parse(text);
}

export async function answerAccount(req, res, url, { cors, origins }) {
  const send = (status, body, headers = {}) => {
    res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store", ...cors, ...headers });
    res.end(body === undefined ? undefined : JSON.stringify(body));
  };
  const refuse = (status, error, message) => send(status, { error, message });
  const path = url.pathname.slice("/_/account/".length);
  const route = `${req.method} ${path}`;

  if (route === "GET login/github") {
    const id = randomUUID();
    sessions.set(id, newAccount());
    const back = url.searchParams.get("return") ?? "/";
    const safe = /^\/(?!\/)[\x21-\x5b\x5d-\x7e]*$/.test(back) ? back : "/";
    return send(302, undefined, {
      location: `${origins[0]}${safe}`,
      "set-cookie": `session=${id}; Path=/; HttpOnly; SameSite=Lax`,
    });
  }

  // As the real one: a change needs the UI's exact origin before its cookie is read.
  const allowed = req.method === "GET" || origins.includes(req.headers.origin);
  const id = /(?:^|; )session=([^;]+)/.exec(req.headers.cookie ?? "")?.[1];
  const account = allowed ? sessions.get(id) : undefined;
  if (!account) return refuse(401, "unauthorized", "sign in first");

  if (route === "GET me") return send(200, { ...account.me, expiresAt: Date.now() + 720 * HOUR });
  if (route === "POST session/renew") return send(200, { renewed: true, retryAfter: 0 });
  if (route === "DELETE session" || route === "DELETE sessions") {
    sessions.delete(id);
    return send(204, undefined, { "set-cookie": "session=; Path=/; Max-Age=0" });
  }
  if (route === "GET orgs") {
    const orgs = [...account.orgs.values()]
      .filter((o) => !account.unlisted.includes(o.name))
      .map((o) => ({ name: o.name, role: o.owner.id === account.me.id ? "owner" : "member", blocked: o.blocked }));
    return send(200, { orgs: orgs.sort((a, b) => (a.name < b.name ? -1 : 1)), truncated: false });
  }
  const [, org, , rest] = /^orgs\/([a-z][a-z0-9-]*)(\/(.+))?$/.exec(path) ?? [];
  if (org && rest) return send(...manage(account, org, req.method, rest, await readJson(req)));
  if (org && req.method === "GET") {
    const found = account.orgs.get(org);
    return found ? send(200, found) : refuse(404, "not_found", "no such organisation, or you aren't a member of it");
  }
  if (org && req.method === "POST") {
    const body = await readJson(req);
    if (typeof body?.block !== "boolean") return refuse(400, "bad_request", "the body needs `block`");
    if (REFUSALS[org]) return refuse(...REFUSALS[org]);
    account.orgs.set(org, organisation(org, { kind: "user", blocked: body.block }));
    return send(201, {
      org,
      owner: account.me.login,
      blocked: body.block,
      github: { kind: "Some", value: { kind: "user", id: account.me.id, login: account.me.login } },
    });
  }
  return refuse(404, "not_found", "no such route");
}
