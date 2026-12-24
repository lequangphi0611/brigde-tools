import { describe, expect, it } from "vitest";
import type { SlackCallOptions, SlackUserToken } from "../shared/ports/slack-gateway.port.ts";
import { FAKE_SLACK_WORKSPACES, FakeSlackGateway } from "./fake-slack-gateway.ts";
import { slackCatchupHarness } from "./routes.ts";

const TOKEN = FAKE_SLACK_WORKSPACES[0]!.token as SlackUserToken;
const opts: SlackCallOptions = { timeoutMs: 10_000 };

function setup() {
  const slack = new FakeSlackGateway(...FAKE_SLACK_WORKSPACES);
  const h = slackCatchupHarness({ slack });
  const post = (path: string, body: unknown) =>
    h.routes.request(path, { method: "POST", headers: { "content-type": "application/json" }, body: typeof body === "string" ? body : JSON.stringify(body) });
  const authTests = async () => (await h.routes.request("/slack")).json();
  return { slack, h, post, authTests };
}

describe("harness Slack Catchup (174f, hợp đồng testing-harness.md)", () => {
  it("/slack/workspace đổi câu trả lời auth.test của đúng workspace, khoá vắng giữ nguyên", async () => {
    const { slack, post } = setup();
    expect((await post("/slack/workspace", { token: TOKEN, scopes: null, isEnterpriseInstall: true })).status).toBe(200);
    expect(await slack.authTest(TOKEN, opts)).toMatchObject({ ok: true, value: { scopes: null, isEnterpriseInstall: true, url: "https://duan-a.slack.com/", enterpriseId: "E0FAKE" } });
    expect((await post("/slack/workspace", { token: TOKEN, url: null, enterpriseId: "E0KHAC" })).status).toBe(200);
    expect(await slack.authTest(TOKEN, opts)).toMatchObject({ ok: true, value: { url: null, enterpriseId: "E0KHAC", scopes: null } });
    expect(await slack.authTest(FAKE_SLACK_WORKSPACES[1]!.token as SlackUserToken, opts)).toMatchObject({ ok: true, value: { isEnterpriseInstall: false } });
  });

  it("/slack/fail xếp lỗi cho lời gọi kế tiếp; GET /slack đếm auth.test", async () => {
    const { slack, post, authTests } = setup();
    expect(await authTests()).toEqual({ authTests: 0 });
    expect((await post("/slack/fail", { failures: [{ kind: "rate_limited", retryAfterSec: 30 }] })).status).toBe(200);
    expect(await slack.authTest(TOKEN, opts)).toEqual({ ok: false, failure: { kind: "rate_limited", retryAfterSec: 30 } });
    expect(await slack.authTest(TOKEN, opts)).toMatchObject({ ok: true });
    expect(await authTests()).toEqual({ authTests: 2 });
  });

  it.each([
    ["/slack/workspace", "{"],
    ["/slack/workspace", {}],
    ["/slack/workspace", { token: TOKEN, teamId: "T1" }],
    ["/slack/fail", { failures: [] }],
    ["/slack/fail", { failures: [{ kind: "unreachable" }] }],
    ["/slack/fail", { failures: [{ kind: "rate_limited", retryAfterSec: null }], extra: 1 }],
  ])("thân sai: %s %j → 400 invalid_body", async (path, body) => {
    const { post } = setup();
    const res = await post(path, body);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "invalid_body" });
  });

  it("token không thuộc workspace giả nào → 404", async () => {
    const { post } = setup();
    expect((await post("/slack/workspace", { token: "xoxp-la", scopes: [] })).status).toBe(404);
  });
});
