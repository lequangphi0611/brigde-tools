import { describe, expect, it } from "vitest";
import type { SlackUserToken } from "../../../shared/ports/slack-gateway.port.ts";
import { FakeSlackGateway } from "../../../test-harness/fake-slack-gateway.ts";
import { cleanPersonName, lookupPeople, MAX_PERSON_NAME } from "./lookup-people.ts";
import { SlackCallBudget } from "./slack-retry.ts";

const TOKEN = "xoxp-test-000000000001" as SlackUserToken;
const auth = { url: null, teamId: null, userId: null, enterpriseId: null, isEnterpriseInstall: false };

describe("tên người viết tin qua users.info (172 AC-2)", () => {
  it("một lời gọi mỗi mã người (bỏ trùng, bỏ mã sai dạng); lỗi hay không tên thì thiếu tên người đó", async () => {
    const fake = new FakeSlackGateway({ token: TOKEN, auth, scopes: [], channels: [], users: { U0A: "Lan", U0B: null, U0C: "  Minh\n Anh " } });
    const budget = new SlackCallBudget({ wait: async () => {}, now: () => 0, deadline: 1e12, signal: new AbortController().signal });
    const r = await lookupPeople(fake, budget, TOKEN, ["U0A", "U0A", "U0B", "U0C", "U0Z", "bad id"]);
    expect([...r.people]).toEqual([
      ["U0A", "Lan"],
      ["U0C", "Minh Anh"],
    ]);
    expect([r.missing, r.calls, r.stopped]).toEqual([2, 4, null]);
    expect(fake.calls.map((c) => c.method)).toEqual(["users.info", "users.info", "users.info", "users.info"]);
  });

  it("bị huỷ giữa chừng: lời gọi đã xong giữ tên, không gửi thêm, người còn lại tính thiếu", async () => {
    const controller = new AbortController();
    const fake = new FakeSlackGateway({ token: TOKEN, auth, scopes: [], channels: [], users: { U0A: "Lan", U0B: "B" } });
    const original = fake.userInfo.bind(fake);
    fake.userInfo = async (t, u, o) => (controller.abort(), original(t, u, o));
    const budget = new SlackCallBudget({ wait: async () => {}, now: () => 0, deadline: 1e12, signal: controller.signal });
    const r = await lookupPeople(fake, budget, TOKEN, ["U0A", "U0B"]);
    expect([[...r.people.keys()], r.missing, r.stopped]).toEqual([["U0A"], 1, "aborted"]);
    expect(fake.calls).toHaveLength(1);
  });

  it("làm sạch tên: bỏ ký tự điều khiển, gộp khoảng trắng, cắt ở MAX_PERSON_NAME; rỗng → null", () => {
    expect(cleanPersonName(" a\u0007b ")).toBe("a b");
    expect(cleanPersonName("   ")).toBeNull();
    expect(cleanPersonName(null)).toBeNull();
    const long = cleanPersonName("x".repeat(200)) ?? "";
    expect([[...long].length, long.endsWith("…")]).toEqual([MAX_PERSON_NAME, true]);
  });
});
