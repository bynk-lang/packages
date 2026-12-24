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

export interface Person {
  id: number;
  login: string;
}

export interface TokenInfo {
  id: string;
  can: Capability[];
  /** Epoch milliseconds. */
  expiresAt: number;
  note: string;
  /** The minter's GitHub id. */
  mintedBy: number;
}

export type Capability = "publish" | "yank";

export interface TrustedPublisher {
  id: string;
  repository: string;
  workflow: string;
  environment: string | null;
  can: Capability[];
}

export interface Binding {
  kind: "user" | "org";
  login: string;
  /** As the registry last found it on GitHub. */
  state: "current" | "app_missing" | "owner_lapsed" | "gone";
}

export interface OrgView {
  name: string;
  owner: Person;
  members: Person[];
  blocked: boolean;
  tokens: TokenInfo[];
  trusted: TrustedPublisher[];
  /** The GitHub account the name belongs to, if it is bound to one. */
  github: Binding | null;
  teams: { id: number; slug: string }[];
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

  async organisation(org: string): Promise<Answer<OrgView>> {
    const answer = await this.call<OrgView>("GET", `orgs/${org}`);
    if (!answer.ok) return answer;
    const { data } = answer;
    return {
      ok: true,
      data: {
        ...data,
        github: optional(data.github),
        trusted: data.trusted.map((t) => ({ ...t, environment: optional(t.environment) })),
      },
    };
  }

  setBlocked(org: string, blocked: boolean): Promise<Answer<unknown>> {
    return this.call("PUT", `orgs/${org}/blocked`, { blocked });
  }

  addMember(org: string, login: string): Promise<Answer<unknown>> {
    return this.call("PUT", `orgs/${org}/members/${encodeURIComponent(login)}`);
  }

  removeMember(org: string, id: number): Promise<Answer<unknown>> {
    return this.call("DELETE", `orgs/${org}/members/${id}`);
  }

  addTeam(org: string, slug: string): Promise<Answer<unknown>> {
    return this.call("PUT", `orgs/${org}/teams/${encodeURIComponent(slug)}`);
  }

  removeTeam(org: string, id: number): Promise<Answer<unknown>> {
    return this.call("DELETE", `orgs/${org}/teams/${id}`);
  }

  mint(org: string, request: { can: Capability[]; days: number; note: string }): Promise<Answer<{ token: string; info: TokenInfo }>> {
    return this.call("POST", `orgs/${org}/tokens`, request);
  }

  revoke(org: string, id: string): Promise<Answer<unknown>> {
    return this.call("DELETE", `orgs/${org}/tokens/${encodeURIComponent(id)}`);
  }

  trust(org: string, publisher: Omit<TrustedPublisher, "id">): Promise<Answer<unknown>> {
    return this.call("POST", `orgs/${org}/trusted`, publisher);
  }

  distrust(org: string, id: string): Promise<Answer<unknown>> {
    return this.call("DELETE", `orgs/${org}/trusted/${encodeURIComponent(id)}`);
  }

  /** Asks GitHub about the organisation's account again; may make the caller its owner. */
  verify(org: string): Promise<Answer<{ state: Binding["state"]; adopted: boolean }>> {
    return this.call("POST", `orgs/${org}/verify`);
  }

  /** Ties a name claimed for someone by the operators to its GitHub account. */
  bind(org: string): Promise<Answer<unknown>> {
    return this.call("POST", `orgs/${org}/bind`);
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

/** An optional value as the registry writes it (`{"kind":"Some","value":…}`), or plain. */
export function optional<T>(value: unknown): T | null {
  if (typeof value === "object" && value !== null && "kind" in value) {
    if (value.kind === "None") return null;
    if (value.kind === "Some" && "value" in value) return value.value as T;
  }
  return (value ?? null) as T | null;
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
