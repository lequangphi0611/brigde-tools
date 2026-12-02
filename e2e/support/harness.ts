import { test as base, type APIRequestContext } from "@playwright/test";

export interface SeedComment {
  nodeId: string;
  author: string | null;
  body: string;
  createdAt: string;
  updatedAt: string;
}
export interface SeedIssue {
  nodeId: string;
  repo: string;
  number: number;
  url: string;
  title: string;
  body: string;
  assignees: string[];
  updatedAt: string;
  comments?: SeedComment[];
  state?: "OPEN" | "CLOSED";
  status?: string;
  /** `false`: issue tồn tại trên GitHub nhưng không nằm trên board (vào `extraIssues` của fake). Mặc định trên board. */
  onBoard?: false;
}

export type ClaudeCliProbeResult =
  | { status: "ok"; version: string | null }
  | { status: "config_problem"; code: string; field?: string }
  | { status: "not_runnable"; reason: "not_found" | "timeout" | "process_failed" };

/** Client cho test-harness API. Spec dùng `harness` thay vì gọi /__test__ trực tiếp. */
export class Harness {
  constructor(private readonly api: APIRequestContext) {}
  async reset() {
    await this.api.post("/__test__/reset");
  }
  async seedIssues(issues: SeedIssue[]) {
    await this.api.post("/__test__/github/issues", { data: issues });
  }
  async setClock(nowIso: string) {
    await this.api.post("/__test__/clock", { data: { now: nowIso } });
  }
  /** Chạy một chu kỳ poll (005b); trả `PollReport`. Chu kỳ đầu sau reset là BASELINE. */
  async runPoll(): Promise<{ status: string; stats?: Record<string, unknown>; cause?: unknown }> {
    return (await this.api.post("/__test__/poll")).json();
  }
  /** Chạy hàng đợi dịch (006) tới khi hết job chạy được tại giờ hiện tại; trả `TranslationReport`. */
  async runTranslation(): Promise<{ ok: number; retried: number; failed: number; skipped: number; remaining: number }> {
    return (await this.api.post("/__test__/translate")).json();
  }
  /** Làm `count` lần dịch kế tiếp lỗi với `reason` (timeout, process_failed, bad_output, input_too_large, not_configured). */
  async failTranslations(count: number, reason: string) {
    await this.api.post("/__test__/translator/failures", { data: { count, reason } });
  }
  /** Các lần dịch kế tiếp treo tới `releaseTranslations()`. */
  async holdTranslations() {
    await this.api.post("/__test__/translator/hold");
  }
  async releaseTranslations() {
    await this.api.post("/__test__/translator/release");
  }
  /** Bắt đầu dịch (bơm hàng đợi) mà không chờ xong. */
  async startTranslation() {
    await this.api.post("/__test__/translate/start");
  }
  /** `count` lần gọi GitHubGateway kế tiếp ném `GitHubFailure(reason)` (not_authenticated, network, timeout, ...). */
  async failGitHub(count: number, reason: string) {
    await this.api.post("/__test__/github/failures", { data: { count, reason } });
  }
  /** Đặt kết quả cho mọi lần kiểm Claude CLI kế tiếp (tới khi đặt lại hoặc reset). Mặc định: ok, version "0.0.0-fake". */
  async setClaudeCliProbe(result: ClaudeCliProbeResult) {
    await this.api.post("/__test__/claude-cli/probe", { data: result });
  }
  /** `false`: mô phỏng config.json không có `project` (022). `reset` khôi phục về đã cấu hình. */
  async setProjectConfigured(configured: boolean) {
    const res = await this.api.post("/__test__/project", { data: { configured } });
    if (!res.ok()) throw new Error(`POST /__test__/project failed: ${res.status()}`);
  }
  async toasts():Promise<Array<{ title: string; body: string; openUrl: string }>> {
    return (await this.api.get("/__test__/toasts")).json();
  }
}

export const test = base.extend<{ harness: Harness }>({
  harness: async ({ request }, use) => {
    const h = new Harness(request);
    await h.reset();
    await use(h);
  },
});
export { expect } from "@playwright/test";
