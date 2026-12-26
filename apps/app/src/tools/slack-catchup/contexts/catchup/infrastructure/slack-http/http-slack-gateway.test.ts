import { describe, expect, it } from "vitest";
import { CONTRACT_TOKEN, contractWorkspace, slackGatewayContract } from "../../../../shared/ports/testing/slack-gateway.contract.ts";
import { FakeSlackGateway } from "../../../../test-harness/fake-slack-gateway.ts";
import { HttpSlackGateway } from "./http-slack-gateway.ts";
import { fakeSlackFetch, type RecordedRequest } from "./testing/fake-slack-fetch.ts";

slackGatewayContract("HttpSlackGateway", (fake) => new HttpSlackGateway({ fetch: fakeSlackFetch(fake) }));

describe("HttpSlackGateway gửi đúng tham số (170 AC-2)", () => {
  it("users.conversations xin channel công khai và riêng tư; history mang channel, oldest, latest, limit", async () => {
    const recorded: RecordedRequest[] = [];
    const gw = new HttpSlackGateway({ fetch: fakeSlackFetch(new FakeSlackGateway(contractWorkspace()), recorded) });
    await gw.listMyChannels(CONTRACT_TOKEN, null, { timeoutMs: 1000 });
    await gw.history(CONTRACT_TOKEN, { channelId: "C01AAAAAAA", oldest: "10.000000", latest: "20.000000", cursor: "abc", limit: 1000 }, { timeoutMs: 1000 });
    expect(recorded[0]?.params).toEqual({ types: "public_channel,private_channel", exclude_archived: "true", limit: "200" });
    expect(recorded[1]?.params).toEqual({ channel: "C01AAAAAAA", oldest: "10.000000", latest: "20.000000", inclusive: "false", limit: "1000", cursor: "abc" });
  });

  it("users.info gửi đúng một tham số user; tên lấy display name, rồi real name, rồi name (172)", async () => {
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

  it("176 AC-3 chỉ is_ext_shared quyết channel có chung với bên ngoài không; thiếu thì null, không đoán từ cờ khác", async () => {
    const flags = [{ is_ext_shared: false, is_shared: true }, { is_ext_shared: true }, { is_shared: true, is_org_shared: true }, { is_shared: true }, { is_ext_shared: null, is_shared: false }, {}];
    const channels = flags.map((f, i) => ({ id: `C${i}`, name: "x", ...f }));
    const gw = new HttpSlackGateway({ fetch: async () => new Response(JSON.stringify({ ok: true, channels }), { status: 200 }) });
    const r = await gw.listMyChannels(CONTRACT_TOKEN, null, { timeoutMs: 1000 });
    expect(r.ok && r.value.items.map((c) => c.isExtShared)).toEqual([false, true, null, null, null, null]);
  });

  it("hạn lời gọi lẻ (thời gian còn lại tính từ performance.now) không làm ném lỗi: Node chỉ nhận số nguyên ms", async () => {
    const gw = new HttpSlackGateway({ fetch: async () => new Response(JSON.stringify({ ok: true, channels: [] }), { status: 200 }) });
    expect(await gw.listMyChannels(CONTRACT_TOKEN, null, { timeoutMs: 19_999.53 })).toEqual({ ok: true, value: { items: [], nextCursor: null, hasMore: false } });
    await expect(gw.authTest(CONTRACT_TOKEN, { timeoutMs: 0.4 })).resolves.toBeDefined();
  });

  it("thân sai dạng thì bad_response", async () => {
    const gw = new HttpSlackGateway({ fetch: async () => new Response(JSON.stringify({ ok: true, channels: "x" }), { status: 200 }) });
    expect(await gw.listMyChannels(CONTRACT_TOKEN, null, { timeoutMs: 1000 })).toEqual({ ok: false, failure: { kind: "bad_response" } });
  });
});
