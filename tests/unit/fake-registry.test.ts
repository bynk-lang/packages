import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { handle } from "../fake-registry/server.mjs";

let server: Server;
let base: string;

beforeAll(async () => {
  server = createServer(handle);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  base = `http://localhost:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

describe("the fake registry", () => {
  it("serves config.json to any origin, without credentials", async () => {
    const res = await fetch(`${base}/config.json`, { headers: { origin: "https://elsewhere.example" } });
    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    expect(res.headers.get("access-control-allow-credentials")).toBeNull();
    expect((await res.json()).protocol).toBe(2);
  });

  it("refuses a malformed name before reading anything", async () => {
    const res = await fetch(`${base}/Acme/money`);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "not_found", message: "no such object" });
  });

  it("grants the account API to the UI's origin only, with credentials", async () => {
    const ui = await fetch(`${base}/_/account/me`, { headers: { origin: "http://localhost:4321" } });
    expect(ui.status).toBe(401);
    expect(ui.headers.get("access-control-allow-origin")).toBe("http://localhost:4321");
    expect(ui.headers.get("access-control-allow-credentials")).toBe("true");

    const other = await fetch(`${base}/_/account/me`, { headers: { origin: "https://elsewhere.example" } });
    expect(other.headers.get("access-control-allow-origin")).toBeNull();
  });
});
