// The fake registry's account API: enough of the real one's routes, shapes and
// refusals (bynk-lang/registry, "Accounts") for the signed-in pages. Every
// sign-in is Example--Person's (a login GitHub doesn't allow, so nobody's picture
// is ever loaded), with data of its own, so tests don't meet.
import { randomUUID } from "node:crypto";

const HOUR = 3_600_000;
const sessions = new Map();

function newAccount() {
  return {
    me: { id: 1001, login: "Example--Person" },
    orgs: new Map([
      ["acme", { role: "owner", blocked: false }],
      ["globex", { role: "member", blocked: false }],
      ["shelved", { role: "owner", blocked: true }],
    ]),
  };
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
    const orgs = [...account.orgs].map(([name, { role, blocked }]) => ({ name, role, blocked }));
    return send(200, { orgs: orgs.sort((a, b) => (a.name < b.name ? -1 : 1)), truncated: false });
  }
  const [, org] = /^orgs\/([a-z][a-z0-9-]*)$/.exec(path) ?? [];
  if (org && req.method === "POST") {
    const body = await readJson(req);
    if (typeof body?.block !== "boolean") return refuse(400, "bad_request", "the body needs `block`");
    if (REFUSALS[org]) return refuse(...REFUSALS[org]);
    account.orgs.set(org, { role: "owner", blocked: body.block });
    return send(201, {
      org,
      owner: account.me.login,
      blocked: body.block,
      github: { kind: "Some", value: { kind: "user", id: account.me.id, login: account.me.login } },
    });
  }
  return refuse(404, "not_found", "no such route");
}
