/**
 * The registry's account API, from the browser. The credential is the registry's
 * own HttpOnly cookie: this code sends it and never sees it.
 *
 * The registry's CORS answer allows `content-type` and no other header of ours,
 * and checks `Origin` on every change.
 */
export interface Refusal {
  ok: false;
  /** 0 when there was no answer. */
  status: number;
  /** The registry's code, such as `taken`. */
  error: string;
  message: string;
}
export type Answer<T> = { ok: true; data: T } | Refusal;

export interface Me {
  id: number;
  login: string;
  /** Epoch milliseconds: the latest this sign-in can last. */
  expiresAt: number;
}

export interface OrgSummary {
  name: string;
  role: "owner" | "member";
  blocked: boolean;
}

const TIME_LIMIT_MS = 20_000;

export class AccountApi {
  constructor(private readonly registry: string) {}

  /** Where signing in starts, and where it comes back to. */
  signInUrl(returnTo: string): string {
    const url = new URL("/_/account/login/github", this.registry);
    url.searchParams.set("return", returnTo);
    return url.href;
  }

  me(): Promise<Answer<Me>> {
    return this.call("GET", "me");
  }

  organisations(): Promise<Answer<{ orgs: OrgSummary[]; truncated: boolean }>> {
    return this.call("GET", "orgs");
  }

  claim(org: string, block: boolean): Promise<Answer<{ org: string }>> {
    return this.call("POST", `orgs/${encodeURIComponent(org)}`, { block });
  }

  renew(): Promise<Answer<{ renewed: boolean; retryAfter: number }>> {
    return this.call("POST", "session/renew");
  }

  signOut(): Promise<Answer<null>> {
    return this.call("DELETE", "session");
  }

  signOutEverywhere(): Promise<Answer<null>> {
    return this.call("DELETE", "sessions");
  }

  private async call<T>(method: string, path: string, body?: object): Promise<Answer<T>> {
    let response: Response;
    let text: string;
    try {
      response = await fetch(new URL(`/_/account/${path}`, this.registry), {
        method,
        credentials: "include",
        signal: AbortSignal.timeout(TIME_LIMIT_MS),
        ...(body && { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
      });
      text = await response.text();
    } catch {
      const message =
        method === "GET"
          ? "The registry isn't answering. Try again in a minute."
          : "The registry didn't answer, so this may or may not have happened. Reload the page to see.";
      return { ok: false, status: 0, error: "no_answer", message };
    }
    let data: unknown = null;
    try {
      data = text === "" ? null : JSON.parse(text);
    } catch {
      // An answer that isn't the registry's own, such as an edge's error page.
      if (response.ok) return { ok: false, status: 0, error: "unreadable", message: "The registry's answer couldn't be read." };
    }
    if (response.ok) return { ok: true, data: data as T };
    const { error, message } = (data ?? {}) as { error?: unknown; message?: unknown };
    return {
      ok: false,
      status: response.status,
      error: typeof error === "string" ? error : "unknown",
      message: typeof message === "string" && message !== "" ? sentence(message) : `The registry answered ${response.status}.`,
    };
  }
}

/** The registry writes a message as a clause; a page shows it as a sentence. */
export function sentence(message: string): string {
  const text = message.charAt(0).toUpperCase() + message.slice(1);
  return /[.!?]$/.test(text) ? text : `${text}.`;
}

/**
 * The registry name a GitHub login maps to: itself in lower case, or `null` for
 * one that can't be a name (it starts with a digit).
 */
export function nameForLogin(login: string): string | null {
  const name = login.toLowerCase();
  return /^[a-z][a-z0-9-]{0,63}$/.test(name) ? name : null;
}
