import { afterEach, describe, expect, it, vi } from "vitest";
import { AccountApi, nameForLogin, sentence } from "../../src/lib/account/api";

const api = new AccountApi("https://registry.example");
afterEach(() => vi.unstubAllGlobals());
const answer = (make: () => Response | Promise<Response>) => {
  const fetch = vi.fn(async (_url: URL, _init: RequestInit) => make());
  vi.stubGlobal("fetch", fetch);
  return fetch;
};

describe("the account API", () => {
  it("sends the cookie, and only the headers the registry's CORS allows", async () => {
    const fetch = answer(() => Response.json({ org: "acme" }, { status: 201 }));
    expect(await api.claim("acme", true)).toEqual({ ok: true, data: { org: "acme" } });
    const [url, init] = fetch.mock.calls[0]!;
    expect(url.href).toBe("https://registry.example/_/account/orgs/acme");
    expect(init).toMatchObject({ method: "POST", credentials: "include", body: '{"block":true}' });
    expect(init.headers).toEqual({ "content-type": "application/json" });
  });
  it("gives the registry's own refusal", async () => {
    answer(() => Response.json({ error: "taken", message: "`acme` is already claimed" }, { status: 409 }));
    expect(await api.claim("acme", false)).toEqual({
      ok: false, status: 409, error: "taken", message: "`acme` is already claimed.",
    });
  });
  it("copes with an answer that isn't the registry's", async () => {
    answer(() => new Response("<html>", { status: 502 }));
    expect(await api.me()).toMatchObject({ ok: false, status: 502, message: "The registry answered 502." });
    answer(() => new Response("<html>"));
    expect(await api.me()).toMatchObject({ ok: false, error: "unreadable" });
  });
  it("never says a change failed when it can't know", async () => {
    answer(() => Promise.reject(new TypeError("no")));
    expect(await api.claim("acme", false)).toMatchObject({ ok: false, status: 0, message: expect.stringContaining("may or may not") });
  });
  it("reads an empty answer", async () => {
    answer(() => new Response(null, { status: 204 }));
    expect(await api.signOut()).toEqual({ ok: true, data: null });
  });
  it("starts signing in with the page to come back to", () => {
    expect(api.signInUrl("/-/account")).toBe("https://registry.example/_/account/login/github?return=%2F-%2Faccount");
  });
});

it("maps a login to a name as the registry does", () => {
  expect(nameForLogin("Ada-L")).toBe("ada-l");
  expect(nameForLogin("1ada")).toBeNull();
});

it("makes a sentence of the registry's clause", () => {
  expect(sentence("sign in first")).toBe("Sign in first.");
  expect(sentence("Done.")).toBe("Done.");
});
