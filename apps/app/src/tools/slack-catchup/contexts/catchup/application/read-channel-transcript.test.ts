import { describe, expect, it } from "vitest";
import type { SlackUserToken } from "../../../shared/ports/slack-gateway.port.ts";
import { FakeSlackGateway, type FakeSlackRoot } from "../../../test-harness/fake-slack-gateway.ts";
import { transcriptMessages } from "../domain/channel-transcript.ts";
import { vnDateWindow } from "../domain/vn-date-window.ts";
import { readChannelTranscript } from "./read-channel-transcript.ts";
import { SlackChannelReader } from "./slack-channel-reader.ts";
import { SlackCallBudget } from "./slack-retry.ts";

const TOKEN = "xoxp-test-000000000001" as SlackUserToken;
const w = vnDateWindow("2026-11-03", "2026-11-09", 10);
if (!w.ok) throw new Error("window");
const window = w.window;
const S = window.rangeStart;
const DAY = 86_400;
const ts = (s: number): string => `${s}.000100`;

function setup(roots: FakeSlackRoot[]) {
  const fake = new FakeSlackGateway({
    token: TOKEN,
    auth: { url: null, teamId: null, userId: null, enterpriseId: null, isEnterpriseInstall: false },
    scopes: [],
    channels: [{ id: "C0AAAAAAA", name: "x", isPrivate: false, isOrgShared: false, isExtShared: false, roots }],
  });
  const budget = new SlackCallBudget({ wait: async () => {}, now: () => 0, deadline: 1e12, signal: new AbortController().signal });
  return { fake, reader: new SlackChannelReader(fake, budget) };
}

describe("đọc channel thành bản ghi (147 AC-1)", () => {
  it("history của cửa sổ đọc, trả lời của thread trong khoảng và thread cũ có trả lời mới; số đếm và số lời gọi", async () => {
    const { fake, reader } = setup([
      { ts: ts(S + 10), text: "lẻ", userId: "U0A" },
      { ts: ts(S + DAY), text: "gốc", userId: "U0A", replies: [{ ts: ts(S + DAY + 5), text: "trả lời", userId: "U0B" }] },
      { ts: ts(S - 3 * DAY), text: "gốc cũ", userId: "U0C", replies: [{ ts: ts(S - 2 * DAY), text: "trả lời cũ" }, { ts: ts(S + 2 * DAY), text: "trả lời mới", userId: "U0D" }] },
      { ts: ts(S - 2 * DAY), text: "trước kỳ nghỉ" },
    ]);
    const r = await readChannelTranscript(reader, TOKEN, "C0AAAAAAA", window);
    if (r.kind !== "ok") throw new Error(r.kind);
    expect(transcriptMessages(r.value.transcript).map((m) => [m.text, m.beforePeriod])).toEqual([
      ["gốc cũ", true],
      ["trả lời mới", false],
      ["lẻ", false],
      ["gốc", false],
      ["trả lời", false],
    ]);
    expect(r.value).toMatchObject({ threadsRead: 2, threadsSkipped: 0, oldThreads: 1, lookbackNeededDays: 3, latestReplyMissing: 0, historyCalls: 1, repliesCalls: 2 });
    expect(r.calls).toBe(3);
    expect(fake.calls.map((c) => c.method)).toEqual(["conversations.history", "conversations.replies", "conversations.replies"]);
  });

  it("vượt maxThreads: thread dư không đọc trả lời (đếm threadsSkipped)", async () => {
    const roots = [1, 2, 3].map((i) => ({ ts: ts(S + i * 100), text: `gốc ${i}`, replies: [{ ts: ts(S + i * 100 + 1), text: "r" }] }));
    const { fake, reader } = setup(roots);
    const r = await readChannelTranscript(reader, TOKEN, "C0AAAAAAA", window, 2);
    expect(r.kind === "ok" && [r.value.threadsRead, r.value.threadsSkipped, r.value.transcript.threads]).toEqual([2, 1, 2]);
    expect(fake.calls.filter((c) => c.method === "conversations.replies")).toHaveLength(2);
  });

  it("lỗi Slack ở bước trả lời: trả lỗi kèm số lời gọi", async () => {
    const { fake, reader } = setup([{ ts: ts(S + 1), text: "g", replies: [{ ts: ts(S + 2), text: "r" }] }]);
    const original = fake.replies.bind(fake);
    fake.replies = async (t, q, o) => {
      fake.failNext({ kind: "slack_error", code: "thread_not_found" });
      return original(t, q, o);
    };
    const r = await readChannelTranscript(reader, TOKEN, "C0AAAAAAA", window);
    expect(r).toEqual({ kind: "failed", failure: { kind: "slack_error", code: "thread_not_found" }, calls: 2 });
  });
});
