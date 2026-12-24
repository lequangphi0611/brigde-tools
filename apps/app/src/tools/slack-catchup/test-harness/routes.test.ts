import { describe, expect, it } from "vitest";
import type { SlackCallOptions, SlackUserToken } from "../shared/ports/slack-gateway.port.ts";
import { FAKE_SLACK_WORKSPACES, FakeSlackGateway } from "./fake-slack-gateway.ts";
import { slackCatchupHarness } from "./routes.ts";

const TOKEN = FAKE_SLACK_WORKSPACES[0]!.token as SlackUserToken;
const TOKEN_B = FAKE_SLACK_WORKSPACES[1]!.token as SlackUserToken;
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

  it("/slack/fail kèm token: chỉ lời gọi của workspace đó nhận lỗi; token lạ → 404, không xếp gì", async () => {
    const { slack, post } = setup();
    const failure = { kind: "slack_error", code: "internal_error" } as const;
    expect((await post("/slack/fail", { token: TOKEN_B, failures: [failure] })).status).toBe(200);
    expect(await slack.listMyChannels(TOKEN, null, opts)).toMatchObject({ ok: true });
    expect(await slack.probe(opts)).toMatchObject({ ok: true });
    expect(await slack.listMyChannels(TOKEN_B, null, opts)).toEqual({ ok: false, failure });
    expect(await slack.listMyChannels(TOKEN_B, null, opts)).toMatchObject({ ok: true });
    const res = await post("/slack/fail", { token: "xoxp-la", failures: [failure] });
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "unknown_token" });
    expect(await slack.listMyChannels(TOKEN, null, opts)).toMatchObject({ ok: true });
  });

  it("/slack/channels thay danh sách của đúng workspace, mã đã có giữ tin mẫu; /reset trả về đầu", async () => {
    const { slack, h, post } = setup();
    const channels = [
      { id: "C0FAKEA001", name: "ten-moi" },
      { id: "C0NEW00001", name: "", isPrivate: true, isOrgShared: true, isExtShared: null },
    ];
    expect((await post("/slack/channels", { token: TOKEN, channels })).status).toBe(200);
    expect(await slack.listMyChannels(TOKEN, null, opts)).toEqual({
      ok: true,
      value: {
        items: [
          { id: "C0FAKEA001", name: "ten-moi", isPrivate: false, isOrgShared: false, isExtShared: false },
          { id: "C0NEW00001", name: "", isPrivate: true, isOrgShared: true, isExtShared: null },
        ],
        nextCursor: null,
        hasMore: false,
      },
    });
    const history = await slack.history(TOKEN, { channelId: "C0FAKEA001", oldest: "0", latest: "9999999999", cursor: null, limit: 100 }, opts);
    expect(history.ok && history.value.items.length).toBeGreaterThan(0);
    expect(await slack.listMyChannels(TOKEN_B, null, opts)).toMatchObject({ ok: true, value: { items: [{ id: "C0FAKEB001" }, { id: "C0FAKEAB01" }] } });
    h.reset();
    expect(await slack.listMyChannels(TOKEN, null, opts)).toMatchObject({ ok: true, value: { items: [{ name: "du-an-a" }, { name: "noi-bo-a" }] } });
  });

  it.each([
    ["/slack/channels", "{"],
    ["/slack/channels", { token: TOKEN }],
    ["/slack/channels", { token: TOKEN, channels: [{ id: "C0NEW00001" }] }],
    ["/slack/channels", { token: TOKEN, channels: [{ id: "C0NEW00001", name: "a", topic: "x" }] }],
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
    expect((await post("/slack/channels", { token: "xoxp-la", channels: [] })).status).toBe(404);
  });
});
