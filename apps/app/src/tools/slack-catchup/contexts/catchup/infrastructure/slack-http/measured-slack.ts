import { measuredCall, type ExternalCalls, type ExternalOutcome } from "../../../../../../shared/ports/external-calls.port.ts";
import type { SlackCallOptions, SlackGateway, SlackResult } from "../../../../shared/ports/slack-gateway.port.ts";

/** Mã lỗi Slack nói rằng chính Slack đang hỏng. Mã khác là Slack từ chối: token, quyền, channel. */
const SLACK_DOWN: ReadonlySet<string> = new Set(["internal_error", "fatal_error", "service_unavailable"]);

function outcomeOf(result: SlackResult<unknown>, signal: AbortSignal | undefined): ExternalOutcome {
  if (result.ok) return "ok";
  const { failure } = result;
  if (failure.kind === "rate_limited") return "limited";
  if (failure.kind === "slack_error" && !SLACK_DOWN.has(failure.code)) return "ok";
  return signal?.aborted ? "uncounted" : "failed";
}

/** Cổng Slack có đo thời gian (222). Kết quả đi qua nguyên vẹn; không đọc token hay nội dung. */
export function measuredSlack(slack: SlackGateway, calls: ExternalCalls): SlackGateway {
  const measure = <T>(opts: SlackCallOptions, call: () => Promise<SlackResult<T>>): Promise<SlackResult<T>> =>
    measuredCall(calls, "slack", "slack-catchup", call, { value: (r) => outcomeOf(r, opts.signal), error: () => "failed" });
  return {
    probe: (opts) => measure(opts, () => slack.probe(opts)),
    authTest: (token, opts) => measure(opts, () => slack.authTest(token, opts)),
    listMyChannels: (token, cursor, opts) => measure(opts, () => slack.listMyChannels(token, cursor, opts)),
    history: (token, query, opts) => measure(opts, () => slack.history(token, query, opts)),
    replies: (token, query, opts) => measure(opts, () => slack.replies(token, query, opts)),
    userInfo: (token, userId, opts) => measure(opts, () => slack.userInfo(token, userId, opts)),
  };
}
