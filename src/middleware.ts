import { defineMiddleware } from "astro:middleware";
import { REGISTRY_URL } from "astro:env/server";
import { securityHeaders } from "./lib/csp";

// Every response, pages and errors alike, carries the security headers.
export const onRequest = defineMiddleware(async (_context, next) => {
  const response = await next();
  for (const [name, value] of Object.entries(securityHeaders(REGISTRY_URL))) {
    response.headers.set(name, value);
  }
  return response;
});
