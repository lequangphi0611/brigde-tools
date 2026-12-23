import { describe, expect, it } from "vitest";
import { CONTRACT_TOKEN, slackGatewayContract } from "../shared/ports/testing/slack-gateway.contract.ts";
import { FakeSlackGateway } from "./fake-slack-gateway.ts";

slackGatewayContract("FakeSlackGateway", (fake) => fake);

describe("FakeSlackGateway ghi lời gọi (145 AC-8)", () => {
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
