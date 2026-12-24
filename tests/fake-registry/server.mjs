// A fake registry for development and tests: the protocol's read paths, the
// publish records and the account API's shapes, from fixtures built by the real
// toolchain (build-fixtures.sh), at the real registry's paths and with its CORS
// rules (bynk-lang/registry#41). It grows with each slice; nothing here signs or
// verifies anything.
//
// Signing in takes no password: it makes a new session, with its own copy of the
// account data in accounts.mjs.
//
// `unavailable/<any package>` answers 503, as a registry in trouble does.
//
//   node tests/fake-registry/server.mjs [port]     (default 8788)
//   UI_ORIGIN=http://localhost:4321                 (the origin granted credentials)
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { answerAccount } from "./accounts.mjs";

const port = Number(process.argv[2] ?? process.env.PORT ?? 8788);
const uiOrigins = (process.env.UI_ORIGIN ?? "http://localhost:4321,http://localhost:5173").split(",");
const fixtures = fileURLToPath(new URL("./fixtures/", import.meta.url));

const ORG = /^[a-z][a-z0-9-]{0,63}$/;
const PACKAGE = /^[a-z][a-z0-9_]{0,63}$/;
const HEX = /^[0-9a-f]{64}$/;

function problem(res, status, error, message, headers = {}) {
  res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store", ...headers });
  res.end(JSON.stringify({ error, message }));
}

async function serveFixture(res, path, contentType, headers) {
  try {
    const body = await readFile(fixtures + path);
    res.writeHead(200, { "content-type": contentType, ...headers });
    res.end(body);
  } catch {
    problem(res, 404, "not_found", "no such object", headers);
  }
}

export function handle(req, res) {
  const url = new URL(req.url ?? "/", "http://fake");
  const origin = req.headers.origin;
  const path = url.pathname;

  // The read paths: any origin, no credentials, no Vary on origin.
  const publicCors = { "access-control-allow-origin": "*" };
  // The account API: the UI's exact origin, with credentials.
  const accountCors =
    origin && uiOrigins.includes(origin)
      ? {
          "access-control-allow-origin": origin,
          "access-control-allow-credentials": "true",
          vary: "Origin",
        }
      : {};

  if (path.startsWith("/_/account/")) {
    if (req.method === "OPTIONS") {
      res.writeHead(204, {
        ...accountCors,
        ...(accountCors["access-control-allow-origin"]
          ? {
              "access-control-allow-methods": "GET, POST, PUT, DELETE",
              "access-control-allow-headers": "content-type, authorization",
              "access-control-max-age": "600",
            }
          : {}),
      });
      return res.end();
    }
    return answerAccount(req, res, url, { cors: accountCors, origins: uiOrigins });
  }

  if (req.method === "OPTIONS") {
    res.writeHead(204, { ...publicCors, "access-control-allow-methods": "GET, HEAD" });
    return res.end();
  }
  if (req.method !== "GET" && req.method !== "HEAD") {
    return problem(res, 405, "method_not_allowed", "read paths are GET only", publicCors);
  }

  const cache = { ...publicCors, "cache-control": "public, max-age=60" };
  if (path === "/config.json") return serveFixture(res, "config.json", "application/json", cache);

  if (path === "/_/catalogue.json") return serveFixture(res, "_/catalogue.json", "application/json", cache);

  const parts = path.split("/").slice(1);
  if (path.startsWith("/_/dl/sha256/") && parts.length === 4 && HEX.test(parts[3])) {
    return serveFixture(res, `_/dl/sha256/${parts[3]}`, "application/vnd.bynk.tree-v1", {
      ...publicCors,
      "cache-control": "public, max-age=31536000, immutable",
    });
  }
  if (path.startsWith("/_/meta/") && parts.length === 4 && ORG.test(parts[2]) && PACKAGE.test(parts[3])) {
    return serveFixture(res, `_/meta/${parts[2]}/${parts[3]}`, "application/json", cache);
  }
  if (parts.length === 2 && ORG.test(parts[0]) && PACKAGE.test(parts[1])) {
    if (parts[0] === "unavailable") return problem(res, 503, "unavailable", "try again later", publicCors);
    return serveFixture(res, `${parts[0]}/${parts[1]}`, "application/x-ndjson", cache);
  }
  return problem(res, 404, "not_found", "no such object", publicCors);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  createServer(handle).listen(port, () => {
    console.log(`fake registry on http://localhost:${port} (UI origins: ${uiOrigins.join(", ")})`);
  });
}
