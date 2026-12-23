import { describe, expect, it } from "vitest";
import { CONTRACT_TOKEN, contractWorkspace, slackGatewayContract } from "../../../../shared/ports/testing/slack-gateway.contract.ts";
import { FakeSlackGateway } from "../../../../test-harness/fake-slack-gateway.ts";
import { HttpSlackGateway } from "./http-slack-gateway.ts";
import { fakeSlackFetch, type RecordedRequest } from "./testing/fake-slack-fetch.ts";

slackGatewayContract("HttpSlackGateway", (fake) => new HttpSlackGateway({ fetch: fakeSlackFetch(fake) }));

describe("HttpSlackGateway gửi đúng tham số (145 AC-2)", () => {
  it("users.conversations xin channel công khai và riêng tư; history mang channel, oldest, latest, limit", async () => {
    const recorded: RecordedRequest[] = [];
    const gw = new HttpSlackGateway({ fetch: fakeSlackFetch(new FakeSlackGateway(contractWorkspace()), recorded) });
    await gw.listMyChannels(CONTRACT_TOKEN, null, { timeoutMs: 1000 });
    await gw.history(CONTRACT_TOKEN, { channelId: "C01AAAAAAA", oldest: "10.000000", latest: "20.000000", cursor: "abc", limit: 1000 }, { timeoutMs: 1000 });
    expect(recorded[0]?.params).toEqual({ types: "public_channel,private_channel", exclude_archived: "true", limit: "200" });
    expect(recorded[1]?.params).toEqual({ channel: "C01AAAAAAA", oldest: "10.000000", latest: "20.000000", inclusive: "false", limit: "1000", cursor: "abc" });
  });

  it("users.info gửi đúng một tham số user; tên lấy display name, rồi real name, rồi name (147)", async () => {
    const recorded: RecordedRequest[] = [];
    const gw = new HttpSlackGateway({ fetch: fakeSlackFetch(new FakeSlackGateway(contractWorkspace()), recorded) });
    await gw.userInfo(CONTRACT_TOKEN, "U02", { timeoutMs: 1000 });
    expect(recorded[0]?.url).toBe("https://slack.com/api/users.info");
    expect(recorded[0]?.params).toEqual({ user: "U02" });
    const reply = (user: object) => new HttpSlackGateway({ fetch: async () => new Response(JSON.stringify({ ok: true, user }), { status: 200 }) });
    const opts = { timeoutMs: 1000 };
    expect(await reply({ id: "U1", name: "login", real_name: "Thật", profile: { display_name: " ", real_name: "Hồ sơ" } }).userInfo(CONTRACT_TOKEN, "U1", opts)).toEqual({ ok: true, value: { id: "U1", name: "Hồ sơ" } });
    expect(await reply({ id: "U1", name: "login", real_name: "Thật" }).userInfo(CONTRACT_TOKEN, "U1", opts)).toEqual({ ok: true, value: { id: "U1", name: "Thật" } });
    expect(await reply({ id: "U1", name: "login" }).userInfo(CONTRACT_TOKEN, "U1", opts)).toEqual({ ok: true, value: { id: "U1", name: "login" } });
    expect(await reply({ name: "x" }).userInfo(CONTRACT_TOKEN, "U1", opts)).toEqual({ ok: false, failure: { kind: "bad_response" } });
  });

  it("thân sai dạng thì bad_response", async () => {
    const gw = new HttpSlackGateway({ fetch: async () => new Response(JSON.stringify({ ok: true, channels: "x" }), { status: 200 }) });
    expect(await gw.listMyChannels(CONTRACT_TOKEN, null, { timeoutMs: 1000 })).toEqual({ ok: false, failure: { kind: "bad_response" } });
  });
});
