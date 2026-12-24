import { describe, expect, it } from "vitest";
import { contentSecurityPolicy, securityHeaders } from "../../src/lib/csp";

describe("contentSecurityPolicy", () => {
  const csp = contentSecurityPolicy("https://registry.bynk-lang.dev/");

  it("allows connections only to this site and the registry's origin", () => {
    expect(csp).toContain("connect-src 'self' https://registry.bynk-lang.dev;");
  });

  it("allows no inline script or style", () => {
    expect(csp).toContain("script-src 'self';");
    expect(csp).toContain("style-src 'self';");
    expect(csp).not.toContain("unsafe-inline");
  });

  it("can't be framed and has no base URI", () => {
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("base-uri 'none'");
  });

  it("uses the registry's origin, not its path", () => {
    expect(contentSecurityPolicy("http://localhost:8788/some/path")).toContain(
      "connect-src 'self' http://localhost:8788;",
    );
  });
});

describe("securityHeaders", () => {
  it("sets the headers every page carries", () => {
    const headers = securityHeaders("https://registry.bynk-lang.dev");
    expect(Object.keys(headers).sort()).toEqual([
      "content-security-policy",
      "cross-origin-opener-policy",
      "permissions-policy",
      "referrer-policy",
      "strict-transport-security",
      "x-content-type-options",
    ]);
  });
});
