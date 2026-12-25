import { describe, expect, it } from "vitest";
import { CONTRACT_TOKEN, contractWorkspace } from "../../../shared/ports/testing/slack-gateway.contract.ts";
import { FakeSlackGateway } from "../../../test-harness/fake-slack-gateway.ts";
import { SlackChannelReader } from "./slack-channel-reader.ts";
import { SlackCallBudget } from "./slack-retry.ts";

const budgetOf = () => new SlackCallBudget({ wait: async () => {}, now: () => 0, deadline: 1_000_000, signal: new AbortController().signal });

describe("đọc channel (170 AC-10)", () => {
  it("đọc mọi trang history, đếm lời gọi và số tin tối đa mỗi trang", async () => {
    const fake = new FakeSlackGateway(contractWorkspace());
    const reader = new SlackChannelReader(fake, budgetOf());
    const r = await reader.history(CONTRACT_TOKEN, "C01AAAAAAA", "0", "1000");
    expect(r.kind).toBe("ok");
    if (r.kind !== "ok") return;
    expect(r.value.messages.map((m) => m.ts)).toEqual(["300.000100", "200.000100", "100.000100"]);
    expect(r.value.calls).toBe(2);
    expect(r.value.maxPerCall).toBe(2);
    expect(fake.calls.every((c) => c.channelId === "C01AAAAAAA")).toBe(true);
  });

  it("trả lời của thread", async () => {
    const reader = new SlackChannelReader(new FakeSlackGateway(contractWorkspace()), budgetOf());
    const r = await reader.replies(CONTRACT_TOKEN, "C01AAAAAAA", "200.000100", "0", "1000");
    expect(r.kind === "ok" && r.value.messages.map((m) => m.ts)).toEqual(["200.000100", "250.000100", "260.000100"]);
    expect(r.calls).toBe(2);
  });

  it("lỗi giữa chừng trả lỗi kèm số lời gọi", async () => {
    const fake = new FakeSlackGateway(contractWorkspace());
    const reader = new SlackChannelReader(fake, budgetOf());
    fake.failNext({ kind: "slack_error", code: "missing_scope" });
    expect(await reader.history(CONTRACT_TOKEN, "C01AAAAAAA", "0", "1000")).toEqual({ kind: "failed", failure: { kind: "slack_error", code: "missing_scope" }, calls: 1 });
  });
});
