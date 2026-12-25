import { describe, expect, it } from "vitest";
import { buildDeps } from "../composition-root.ts";
import { createApp } from "../server/app.ts";
import type { SlackCallOptions, SlackUserToken } from "../tools/slack-catchup/shared/ports/slack-gateway.port.ts";
import { FAKE_SLACK_WORKSPACES } from "../tools/slack-catchup/test-harness/fake-slack-gateway.ts";

const TOKEN = FAKE_SLACK_WORKSPACES[0]!.token as SlackUserToken;
const opts: SlackCallOptions = { timeoutMs: 10_000 };

describe("174f harness Slack Catchup trong app fake", () => {
  it("app fake: /__test__/reset đưa Slack giả về ban đầu, xoá lỗi xếp hàng và bộ đếm", async () => {
    const deps = buildDeps("fake");
    const app = createApp(deps);
    const post = (path: string, body?: unknown) =>
      app.request(`/__test__${path}`, { method: "POST", ...(body ? { headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {}) });
    const slack = deps.harness!.slackCatchup.slack;
    expect((await post("/slack-catchup/slack/workspace", { token: TOKEN, scopes: [] })).status).toBe(200);
    expect((await post("/slack-catchup/slack/fail", { failures: [{ kind: "redirected" }, { kind: "redirected" }] })).status).toBe(200);
    await slack.authTest(TOKEN, opts);
    expect((await post("/reset")).status).toBe(200);
    expect(await (await app.request("/__test__/slack-catchup/slack")).json()).toEqual({ authTests: 0 });
    expect(await slack.authTest(TOKEN, opts)).toMatchObject({ ok: true, value: { scopes: FAKE_SLACK_WORKSPACES[0]!.scopes } });
  });
});
