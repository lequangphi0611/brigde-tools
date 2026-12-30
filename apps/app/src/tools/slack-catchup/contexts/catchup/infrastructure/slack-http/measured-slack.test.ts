import { expect, it } from "vitest";
import type { ExternalCalls } from "../../../../../../shared/ports/external-calls.port.ts";
import type { SlackCallFailure, SlackGateway } from "../../../../shared/ports/slack-gateway.port.ts";
import { measuredSlack } from "./measured-slack.ts";

async function outcomeOf(failure: SlackCallFailure | null, signal?: AbortSignal) {
  const seen: unknown[] = [];
  const calls: ExternalCalls = { start: (service, tool) => (outcome) => void seen.push(`${service} ${tool} ${outcome}`) };
  const result = failure === null ? { ok: true, value: { reachable: true } } : { ok: false, failure };
  const slack = { probe: async () => result } as unknown as SlackGateway;
  expect(await measuredSlack(slack, calls).probe({ timeoutMs: 1, ...(signal ? { signal } : {}) })).toBe(result);
  return seen;
}

it("222 AC-3 Slack: bảo gọi chậm lại thì đếm riêng; từ chối token thì không hỏng; mất mạng, trả sai dạng hay tự báo lỗi là hỏng; người dùng bỏ thì không tính", async () => {
  expect(await outcomeOf(null)).toEqual(["slack slack-catchup ok"]);
  expect(await outcomeOf({ kind: "rate_limited", retryAfterSec: 3 })).toEqual(["slack slack-catchup limited"]);
  expect(await outcomeOf({ kind: "slack_error", code: "token_revoked" })).toEqual(["slack slack-catchup ok"]);
  for (const f of [{ kind: "slack_error", code: "internal_error" }, { kind: "unreachable", reason: "dns" }, { kind: "http_status", status: 503 }, { kind: "bad_response" }] as const) expect(await outcomeOf(f)).toEqual(["slack slack-catchup failed"]);
  expect(await outcomeOf({ kind: "unreachable", reason: "timeout" }, AbortSignal.abort())).toEqual(["slack slack-catchup uncounted"]);
});
