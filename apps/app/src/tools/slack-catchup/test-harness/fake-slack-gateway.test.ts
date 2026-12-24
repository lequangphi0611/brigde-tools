import { describe, expect, it } from "vitest";
import type { SlackUserToken } from "../shared/ports/slack-gateway.port.ts";
import { CONTRACT_TOKEN, slackGatewayContract } from "../shared/ports/testing/slack-gateway.contract.ts";
import { FAKE_SLACK_WORKSPACES, FakeSlackGateway } from "./fake-slack-gateway.ts";

slackGatewayContract("FakeSlackGateway", (fake) => fake);

describe("FakeSlackGateway ghi lời gọi (170 AC-8)", () => {
  it("ghi method, có token không, channel", async () => {
    const fake = new FakeSlackGateway({ token: CONTRACT_TOKEN, auth: { url: null, teamId: null, userId: null, enterpriseId: null, isEnterpriseInstall: false }, scopes: [], channels: [] });
    await fake.probe({ timeoutMs: 1 });
    await fake.history(CONTRACT_TOKEN, { channelId: "C01AAAAAAA", oldest: "0", latest: "1", cursor: null, limit: 1 }, { timeoutMs: 1 });
    expect(fake.calls).toEqual([{ method: "auth.test", withToken: false }, { method: "conversations.history", withToken: true, channelId: "C01AAAAAAA" }]);
  });

  it("chỉ có thao tác đọc", () => {
    const methods = Object.getOwnPropertyNames(FakeSlackGateway.prototype).filter((m) => m !== "constructor" && !m.startsWith("private"));
    expect(methods.filter((m) => /post|send|update|delete|mark|react|write/i.test(m))).toEqual([]);
  });
});

describe("FakeSlackGateway điều khiển cho e2e (175f)", () => {
  const [a, b] = FAKE_SLACK_WORKSPACES.map((w) => w.token as SlackUserToken) as [SlackUserToken, SlackUserToken];
  const opts = { timeoutMs: 1 };
  const first = { kind: "slack_error", code: "first" } as const;
  const second = { kind: "slack_error", code: "second" } as const;

  it("lỗi không kèm token giữ nghĩa cũ: lời gọi kế tiếp bất kỳ, theo thứ tự xếp", async () => {
    const fake = new FakeSlackGateway(...FAKE_SLACK_WORKSPACES);
    fake.failNext(first, second);
    expect(await fake.listMyChannels(b, null, opts)).toEqual({ ok: false, failure: first });
    expect(await fake.authTest(a, opts)).toEqual({ ok: false, failure: second });
    expect(await fake.authTest(a, opts)).toMatchObject({ ok: true });
  });

  it("lỗi kèm token chờ đúng workspace, không chặn lỗi xếp sau; reset xoá", async () => {
    const fake = new FakeSlackGateway(...FAKE_SLACK_WORKSPACES);
    fake.failNextFor(b, first);
    fake.failNext(second);
    expect(await fake.listMyChannels(a, null, opts)).toEqual({ ok: false, failure: second });
    expect(await fake.listMyChannels(a, null, opts)).toMatchObject({ ok: true });
    expect(await fake.listMyChannels(b, null, opts)).toEqual({ ok: false, failure: first });
    fake.failNextFor(b, first);
    fake.reset();
    expect(await fake.listMyChannels(b, null, opts)).toMatchObject({ ok: true });
  });
});
