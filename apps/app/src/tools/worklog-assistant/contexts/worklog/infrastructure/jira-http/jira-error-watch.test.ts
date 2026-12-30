import { describe, expect, it } from "vitest";
import type { JiraAuth, JiraBaseUrl, JiraGateway, JiraWhoAmI } from "../../../../shared/ports/jira-gateway.port.ts";
import { watchJiraErrors } from "./jira-error-watch.ts";

const URL_ = "https://jira.example.test" as JiraBaseUrl;
const AUTH = "token" as JiraAuth;

/** Gọi `whoAmI` qua lớp bọc với kết quả cho trước; trả kết quả và các lý do đã báo. */
async function call(result: JiraWhoAmI | Error, signal?: AbortSignal) {
  const reported: unknown[] = [];
  const jira = { whoAmI: async () => (result instanceof Error ? Promise.reject(result) : result) } as unknown as JiraGateway;
  const watched = watchJiraErrors(jira, { report: (e) => void reported.push(e) });
  const outcome = await watched.whoAmI(URL_, AUTH, { timeoutMs: 1, ...(signal ? { signal } : {}) }).catch((e: unknown) => e);
  return { outcome, reported };
}
const failed = (detail: string) => [{ kind: "external", tool: "worklog-assistant", code: "jira_failed", detail }];

describe("watchJiraErrors (221)", () => {
  it.each<[JiraWhoAmI, string]>([
    [{ kind: "unreachable", reason: "dns" }, "dns"],
    [{ kind: "http", status: 503 }, "http_503"],
    [{ kind: "redirect", status: 302 }, "redirect"],
    [{ kind: "not_jira" }, "not_jira"],
  ])("Jira không trả lời dùng được: %j → %s, kết quả giữ nguyên", async (result, detail) => {
    const r = await call(result);
    expect(r.outcome).toBe(result);
    expect(r.reported).toEqual(failed(detail));
  });

  it.each<[JiraWhoAmI]>([[{ kind: "ok", identity: { key: "k", name: "n", displayName: null } }], [{ kind: "unauthorized" }], [{ kind: "forbidden" }]])("trả lời được, kể cả từ chối: %j → không báo", async (result) => {
    expect((await call(result)).reported).toEqual([]);
  });

  it.each(["readWorklog", "updateWorklogStarted", "deleteWorklog"] as const)("204, 207: %s cũng được theo dõi, tham số và kết quả giữ nguyên", async (name) => {
    const reported: unknown[] = [];
    const seen: unknown[][] = [];
    const down = { kind: "http", status: 503 };
    const watched = watchJiraErrors({ [name]: async (...args: unknown[]) => (seen.push(args), down) } as unknown as JiraGateway, { report: (e) => void reported.push(e) });
    const args = [URL_, AUTH, "SM-1", "700", ...(name === "updateWorklogStarted" ? ["2026-12-11T09:00:00.000+0700"] : []), { timeoutMs: 1 }];
    expect(await (watched[name] as unknown as (...a: unknown[]) => Promise<unknown>)(...args)).toBe(down);
    expect(seen).toEqual([args]);
    expect(reported).toEqual(failed("http_503"));
  });

  it("người dùng bỏ request thì không báo, kể cả khi signal đó được ghép với hạn chờ; hết hạn chờ thì vẫn báo", async () => {
    const timeout: JiraWhoAmI = { kind: "unreachable", reason: "timeout" };
    const gone = AbortSignal.abort();
    expect((await call(timeout, gone)).reported).toEqual([]);
    expect((await call(timeout, AbortSignal.any([gone, AbortSignal.timeout(60_000)]))).reported).toEqual([]);
    const expired = AbortSignal.abort(new DOMException("hết giờ", "TimeoutError"));
    expect((await call(timeout, AbortSignal.any([expired, new AbortController().signal]))).reported).toEqual(failed("timeout"));
  });

  it("cổng ném lỗi: báo như mất mạng, ném lại đúng lỗi đó, không kèm thông điệp", async () => {
    const error = new Error("token bí mật");
    const r = await call(error);
    expect(r.outcome).toBe(error);
    expect(r.reported).toEqual(failed("network"));
  });
});

describe("watchJiraErrors: đo lần gọi (222)", () => {
  async function outcomes(result: JiraWhoAmI | Error, signal?: AbortSignal) {
    const seen: string[] = [];
    const jira = { whoAmI: async () => (result instanceof Error ? Promise.reject(result) : result), checkServer: async () => ({ kind: "not_jira" }) } as unknown as JiraGateway;
    const watched = watchJiraErrors(jira, { report: () => {} }, { start: (service, tool) => (outcome) => void seen.push(`${service} ${tool} ${outcome}`) });
    await watched.whoAmI(URL_, AUTH, { timeoutMs: 1, ...(signal ? { signal } : {}) }).catch(() => {});
    await watched.checkServer(URL_, { timeoutMs: 1 });
    return seen.map((s) => s.replace("jira worklog-assistant ", ""));
  }

  it("AC-3 từ chối token thì Jira vẫn tốt, 429 đếm riêng, không trả lời dùng được là hỏng, người dùng bỏ thì không tính; admin thử địa chỉ không bao giờ tính", async () => {
    expect(await outcomes({ kind: "unauthorized" })).toEqual(["ok", "uncounted"]);
    expect(await outcomes({ kind: "http", status: 429 })).toEqual(["limited", "uncounted"]);
    expect(await outcomes({ kind: "http", status: 503 })).toEqual(["failed", "uncounted"]);
    expect(await outcomes({ kind: "unreachable", reason: "timeout" }, AbortSignal.abort())).toEqual(["uncounted", "uncounted"]);
    expect(await outcomes(new Error("x"))).toEqual(["failed", "uncounted"]);
  });
});
