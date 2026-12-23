import { describe, expect, it } from "vitest";
import type { SlackGateway, SlackUserToken } from "../slack-gateway.port.ts";
import { FakeSlackGateway, type FakeSlackWorkspace } from "../../../test-harness/fake-slack-gateway.ts";

/** Dữ liệu Slack chung cho contract test (145). */
export const CONTRACT_TOKEN = "xoxp-contract-0000000001" as SlackUserToken;
export function contractWorkspace(): FakeSlackWorkspace {
  return {
    token: CONTRACT_TOKEN,
    auth: { url: "https://contract.slack.com/", teamId: "T01CONTRACT", userId: "U01ME", enterpriseId: "E01ORG", isEnterpriseInstall: false },
    scopes: ["channels:read", "groups:read", "channels:history", "groups:history", "users:read"],
    maxPerCall: 2,
    users: { U02: "Lan", U03: null },
    channels: [
      { id: "C01AAAAAAA", name: "chung", isPrivate: false, isOrgShared: true, isExtShared: false, roots: [{ ts: "100.000100", text: "a" }, { ts: "200.000100", text: "b", replies: [{ ts: "250.000100", text: "r1" }, { ts: "260.000100", text: "r2" }] }, { ts: "300.000100", userId: "U02", text: "c" }] },
      { id: "G01BBBBBBB", name: "rieng", isPrivate: true, isOrgShared: false, isExtShared: false, roots: [] },
      { id: "C01CCCCCCC", name: "khac", isPrivate: false, isOrgShared: false, isExtShared: true, roots: [{ ts: "150.000100", omitLatestReply: true, replies: [{ ts: "160.000100" }] }] },
    ],
  };
}

/**
 * Contract chung của `SlackGateway` (145): chạy cho `FakeSlackGateway` và `HttpSlackGateway` (qua `fetch` giả mô phỏng Slack). `make`
 * nhận một `FakeSlackGateway` chứa dữ liệu và trả gateway cần kiểm (fake thì trả chính nó).
 */
export function slackGatewayContract(name: string, make: (fake: FakeSlackGateway) => SlackGateway): void {
  const opts = { timeoutMs: 1000 };
  const setup = () => {
    const fake = new FakeSlackGateway(contractWorkspace());
    return { fake, gw: make(fake) };
  };

  describe(`SlackGateway contract: ${name}`, () => {
    it("probe: Slack trả lời là gọi ra được; mạng hỏng thì unreachable", async () => {
      const { fake, gw } = setup();
      expect(await gw.probe(opts)).toEqual({ ok: true, value: { reachable: true } });
      fake.unreachable = "dns";
      expect(await gw.probe(opts)).toEqual({ ok: false, failure: { kind: "unreachable", reason: "dns" } });
    });

    it("authTest trả workspace và scope thật", async () => {
      const { gw } = setup();
      expect(await gw.authTest(CONTRACT_TOKEN, opts)).toEqual({
        ok: true,
        value: { url: "https://contract.slack.com/", teamId: "T01CONTRACT", userId: "U01ME", enterpriseId: "E01ORG", isEnterpriseInstall: false, scopes: ["channels:read", "groups:read", "channels:history", "groups:history", "users:read"] },
      });
    });

    it("authTest không có header scope thì scopes null; token sai thì invalid_auth", async () => {
      const { fake, gw } = setup();
      fake.setWorkspace({ ...contractWorkspace(), scopes: null });
      const r = await gw.authTest(CONTRACT_TOKEN, opts);
      expect(r.ok && r.value.scopes).toBeNull();
      expect(await gw.authTest("xoxp-wrong-000000000" as SlackUserToken, opts)).toEqual({ ok: false, failure: { kind: "slack_error", code: "invalid_auth" } });
    });

    it("listMyChannels phân trang tới hết", async () => {
      const { gw } = setup();
      const ids: string[] = [];
      let cursor: string | null = null;
      for (let i = 0; i < 5; i++) {
        const r = await gw.listMyChannels(CONTRACT_TOKEN, cursor, opts);
        if (!r.ok) throw new Error("fail");
        ids.push(...r.value.items.map((c) => c.id));
        cursor = r.value.nextCursor;
        if (!r.value.hasMore) break;
      }
      expect(ids).toEqual(["C01AAAAAAA", "G01BBBBBBB", "C01CCCCCCC"]);
      const first = await gw.listMyChannels(CONTRACT_TOKEN, null, opts);
      expect(first.ok && first.value.items[0]).toEqual({ id: "C01AAAAAAA", name: "chung", isPrivate: false, isOrgShared: true, isExtShared: false });
    });

    it("history: tin gốc mới nhất trước, có trường thread, phân trang", async () => {
      const { gw } = setup();
      const r1 = await gw.history(CONTRACT_TOKEN, { channelId: "C01AAAAAAA", oldest: "0", latest: "1000", cursor: null, limit: 1000 }, opts);
      if (!r1.ok) throw new Error("fail");
      expect(r1.value.items.map((m) => m.ts)).toEqual(["300.000100", "200.000100"]);
      expect(r1.value.hasMore).toBe(true);
      expect(r1.value.items[1]).toEqual({ ts: "200.000100", threadTs: "200.000100", replyCount: 2, latestReply: "260.000100", userId: null, subtype: null, text: "b" });
      const r2 = await gw.history(CONTRACT_TOKEN, { channelId: "C01AAAAAAA", oldest: "0", latest: "1000", cursor: r1.value.nextCursor, limit: 1000 }, opts);
      expect(r2.ok && r2.value.items.map((m) => m.ts)).toEqual(["100.000100"]);
      expect(r2.ok && r2.value.hasMore).toBe(false);
    });

    it("history lọc theo oldest/latest; thiếu latest_reply thì null", async () => {
      const { gw } = setup();
      const r = await gw.history(CONTRACT_TOKEN, { channelId: "C01CCCCCCC", oldest: "100", latest: "200", cursor: null, limit: 10 }, opts);
      expect(r.ok && r.value.items).toEqual([{ ts: "150.000100", threadTs: "150.000100", replyCount: 1, latestReply: null, userId: null, subtype: null, text: "" }]);
      const none = await gw.history(CONTRACT_TOKEN, { channelId: "C01AAAAAAA", oldest: "301", latest: "400", cursor: null, limit: 10 }, opts);
      expect(none.ok && none.value.items).toEqual([]);
    });

    it("replies trả tin mở thread trước rồi trả lời", async () => {
      const { gw } = setup();
      const r = await gw.replies(CONTRACT_TOKEN, { channelId: "C01AAAAAAA", threadTs: "200.000100", oldest: "0", latest: "1000", cursor: null, limit: 10 }, opts);
      if (!r.ok) throw new Error("fail");
      expect(r.value.items.map((m) => m.ts)).toEqual(["200.000100", "250.000100"]);
      expect(r.value.items[1]?.threadTs).toBe("200.000100");
    });

    it("userInfo trả tên hiển thị; người không tên → null; mã không có → user_not_found (147)", async () => {
      const { gw } = setup();
      expect(await gw.userInfo(CONTRACT_TOKEN, "U02", opts)).toEqual({ ok: true, value: { id: "U02", name: "Lan" } });
      expect(await gw.userInfo(CONTRACT_TOKEN, "U03", opts)).toEqual({ ok: true, value: { id: "U03", name: null } });
      expect(await gw.userInfo(CONTRACT_TOKEN, "U09", opts)).toEqual({ ok: false, failure: { kind: "slack_error", code: "user_not_found" } });
    });

    it("channel không có: slack_error; giới hạn tần suất mang Retry-After", async () => {
      const { fake, gw } = setup();
      expect(await gw.history(CONTRACT_TOKEN, { channelId: "C09ZZZZZZZ", oldest: "0", latest: "1", cursor: null, limit: 1 }, opts)).toEqual({ ok: false, failure: { kind: "slack_error", code: "channel_not_found" } });
      fake.failNext({ kind: "rate_limited", retryAfterSec: 7 }, { kind: "rate_limited", retryAfterSec: null });
      expect(await gw.authTest(CONTRACT_TOKEN, opts)).toEqual({ ok: false, failure: { kind: "rate_limited", retryAfterSec: 7 } });
      expect(await gw.authTest(CONTRACT_TOKEN, opts)).toEqual({ ok: false, failure: { kind: "rate_limited", retryAfterSec: null } });
    });
  });
}
