import type { SlackCallFailure, SlackChannel, SlackMessage, SlackPage, SlackResult, SlackUserToken } from "../../../../../shared/ports/slack-gateway.port.ts";
import type { FakeSlackGateway } from "../../../../../test-harness/fake-slack-gateway.ts";
import type { SlackFetch } from "../slack-web-api.ts";

/**
 * `fetch` giả mô phỏng Slack Web API (chỉ cho test): đọc request như Slack, trả lời bằng dữ liệu của một `FakeSlackGateway`, theo dạng
 * JSON snake_case của Slack. Để contract test của port chạy được cho `HttpSlackGateway` trên cùng dữ liệu với fake.
 */
export interface RecordedRequest {
  readonly url: string;
  readonly init: RequestInit;
  readonly params: Record<string, string>;
}

const REASON_CODE: Record<string, string> = { dns: "ENOTFOUND", refused: "ECONNREFUSED", timeout: "ETIMEDOUT", tls: "CERT_HAS_EXPIRED", reset: "ECONNRESET", proxy: "EOTHER", network: "EOTHER" };

export function fakeSlackFetch(fake: FakeSlackGateway, recorded: RecordedRequest[] = []): SlackFetch {
  return async (url, init) => {
    const params = Object.fromEntries(new URLSearchParams(String(init.body ?? "")));
    recorded.push({ url, init, params });
    const method = url.slice("https://slack.com/api/".length);
    const auth = new Headers(init.headers).get("authorization");
    const token = (auth?.startsWith("Bearer ") ? auth.slice(7) : null) as SlackUserToken | null;
    const opts = { timeoutMs: 1000 };
    const page = <T>(r: SlackResult<SlackPage<T>>, key: string, map: (x: T) => unknown, extra: Record<string, unknown> = {}): Promise<Response> =>
      respond(r, (v) => ({ ok: true, [key]: v.items.map(map), has_more: v.hasMore, response_metadata: { next_cursor: v.nextCursor ?? "" }, ...extra }));
    switch (method) {
      case "auth.test": {
        if (token === null) {
          const r = await fake.probe(opts);
          return r.ok ? json({ ok: false, error: "not_authed" }) : failure(r.failure);
        }
        const r = await fake.authTest(token, opts);
        if (!r.ok) return failure(r.failure);
        const a = r.value;
        const headers: Record<string, string> = a.scopes === null ? {} : { "x-oauth-scopes": a.scopes.join(",") };
        return json({ ok: true, url: a.url, team_id: a.teamId, user_id: a.userId, enterprise_id: a.enterpriseId ?? undefined, is_enterprise_install: a.isEnterpriseInstall }, headers);
      }
      case "users.conversations":
        return page(await fake.listMyChannels(token as SlackUserToken, params["cursor"] ?? null, opts), "channels", (c: SlackChannel) => ({
          id: c.id,
          name: c.name,
          is_private: c.isPrivate,
          is_org_shared: c.isOrgShared,
          is_ext_shared: c.isExtShared,
        }));
      case "conversations.history":
      case "conversations.replies": {
        const q = { channelId: params["channel"] ?? "", oldest: params["oldest"] ?? "0", latest: params["latest"] ?? "0", cursor: params["cursor"] ?? null, limit: Number(params["limit"] ?? "100") };
        const r = method === "conversations.history" ? await fake.history(token as SlackUserToken, q, opts) : await fake.replies(token as SlackUserToken, { ...q, threadTs: params["ts"] ?? "" }, opts);
        return page(r, "messages", toSlackMessage);
      }
      case "users.info": {
        const r = await fake.userInfo(token as SlackUserToken, params["user"] ?? "", opts);
        return respond(r, (u) => ({ ok: true, user: { id: u.id, name: "", real_name: "", profile: { display_name: u.name ?? "", real_name: "" } } }));
      }
      default:
        return json({ ok: false, error: "unknown_method" });
    }
  };
}

function toSlackMessage(m: SlackMessage): Record<string, unknown> {
  const out: Record<string, unknown> = { ts: m.ts, text: m.text, user: m.userId ?? undefined, subtype: m.subtype ?? undefined };
  if (m.threadTs !== null) out["thread_ts"] = m.threadTs;
  if (m.replyCount > 0) out["reply_count"] = m.replyCount;
  if (m.latestReply !== null) out["latest_reply"] = m.latestReply;
  return out;
}

function respond<T>(r: SlackResult<T>, ok: (v: T) => unknown): Promise<Response> {
  return Promise.resolve(r.ok ? json(ok(r.value)) : failure(r.failure));
}

function json(body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json", ...headers } });
}

function failure(f: SlackCallFailure): Response {
  switch (f.kind) {
    case "slack_error":
      return json({ ok: false, error: f.code });
    case "rate_limited":
      return new Response("", { status: 429, headers: f.retryAfterSec === null ? {} : { "retry-after": String(f.retryAfterSec) } });
    case "http_status":
      return new Response("", { status: f.status });
    case "redirected":
      return new Response(null, { status: 302, headers: { location: "https://elsewhere.example/" } });
    case "bad_response":
      return new Response("<html>", { status: 200 });
    case "unreachable":
      throw Object.assign(new TypeError("fetch failed"), { cause: Object.assign(new Error("x"), { code: REASON_CODE[f.reason] }) });
  }
}
