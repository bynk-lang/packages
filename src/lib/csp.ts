/**
 * The security headers every page carries (spec, "Security"). The UI loads
 * nothing third-party except GitHub avatars, runs no inline script, and calls
 * only itself and the registry.
 */
export function contentSecurityPolicy(registryUrl: string): string {
  const registry = new URL(registryUrl).origin;
  return [
    "default-src 'self'",
    `connect-src 'self' ${registry}`,
    "img-src 'self' blob: data: https://github.com https://avatars.githubusercontent.com",
    "script-src 'self'",
    "style-src 'self'",
    "font-src 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "base-uri 'none'",
    `form-action 'self' ${registry}`,
  ].join("; ");
}

export function securityHeaders(registryUrl: string): Record<string, string> {
  return {
    "content-security-policy": contentSecurityPolicy(registryUrl),
    "strict-transport-security": "max-age=31536000; includeSubDomains",
    "x-content-type-options": "nosniff",
    "referrer-policy": "strict-origin-when-cross-origin",
    "permissions-policy":
      "accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=(), interest-cohort=()",
    "cross-origin-opener-policy": "same-origin",
  };
}
