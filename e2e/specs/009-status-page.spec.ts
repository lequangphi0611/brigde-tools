// @story: 009
import { test, expect, type Harness, type SeedIssue } from "../support/harness";
import type { Page } from "@playwright/test";

const NOW = "2026-12-01T03:00:00Z";
const T10 = { timeout: 10_000 };

test.use({ timezoneId: "Asia/Ho_Chi_Minh" });

function issueA(over: Partial<SeedIssue> = {}): SeedIssue {
  return {
    nodeId: "I_A",
    repo: "acme/web",
    number: 12,
    url: "https://ghes.example/acme/web/issues/12",
    title: "ログイン画面が崩れる",
    body: "ログイン後に画面が白くなります。",
    assignees: [],
    updatedAt: NOW,
    comments: [],
    ...over,
  };
}
function issueB(): SeedIssue {
  return issueA({ nodeId: "I_B", number: 13, url: "https://ghes.example/acme/web/issues/13", title: "検索結果が空になる", body: "キーワードを入れても何も表示されません。" });
}
function issueC(): SeedIssue {
  return issueA({ nodeId: "I_C", number: 14, url: "https://ghes.example/acme/web/issues/14", title: "通知が届かない", body: "メール通知が届きません。" });
}

/** "Issue mới": BASELINE rỗng rồi phát hiện các issue đã cho (job queued). */
async function seedNew(harness: Harness, issues: SeedIssue[]) {
  await harness.setClock(NOW);
  await harness.seedIssues([]);
  await harness.runPoll();
  await harness.seedIssues(issues);
  await harness.runPoll();
}

async function fixBrowserClock(page: Page, iso = NOW) {
  await page.clock.setFixedTime(iso);
}
async function openStatus(page: Page) {
  await fixBrowserClock(page);
  await page.goto("/status");
}
async function openHome(page: Page) {
  await fixBrowserClock(page);
  await page.goto("/");
  await expect(page.getByTestId("app-sidebar")).toBeVisible();
}
const tid = (page: Page, id: string) => page.getByTestId(id);
async function recheck(page: Page) {
  const btn = tid(page, "status-recheck");
  await expect(btn).toBeEnabled(T10);
  await btn.click();
}
const alertBadge = (page: Page) => page.getByTestId("nav-status-alert");

test("AC-1 Mở trang tình trạng từ sidebar", async ({ page, harness }) => {
  void harness;
  await openHome(page);
  await tid(page, "nav-status").click();
  await expect(page).toHaveURL(/\/status$/);
  await expect(page.getByRole("heading", { level: 1, name: "Tình trạng" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  await expect(tid(page, "nav-status")).toHaveAttribute("aria-current", "page");
  await expect(tid(page, "nav-inbox")).not.toHaveAttribute("aria-current", /.*/);

  await page.goto("/status");
  await expect(page.getByRole("heading", { level: 1, name: "Tình trạng" })).toBeVisible();
  await expect(tid(page, "status-github")).toBeVisible();
});

test("AC-2 Trạng thái ban đầu: chưa kiểm, chưa poll, hàng đợi trống", async ({ page, harness }) => {
  void harness;
  await openStatus(page);
  const gh = tid(page, "status-github");
  const cl = tid(page, "status-claude");
  await expect(gh).toHaveAttribute("data-state", "unknown");
  await expect(gh).toContainText("Chưa kiểm");
  await expect(cl).toHaveAttribute("data-state", "unknown");
  await expect(cl).toContainText("Chưa kiểm");
  await expect(tid(page, "status-poll")).toContainText("Chưa có chu kỳ poll nào");
  const q = tid(page, "status-queue");
  await expect(tid(page, "status-queue-failed")).toContainText(/\b0\b/);
  await expect(tid(page, "status-queue-queued")).toContainText(/\b0\b/);
  await expect(tid(page, "status-queue-running")).toContainText(/\b0\b/);
  await expect(q).toBeVisible();
  await expect(tid(page, "status-engine-last")).toContainText("Chưa gọi lần nào");
  await expect(tid(page, "status-recheck")).toBeVisible();
  await expect(page.getByRole("button", { name: "Kiểm lại" })).toBeVisible();
  await expect(tid(page, "status-log-file")).toHaveCount(0);
  await expect(alertBadge(page)).toHaveCount(0);
});

test("AC-3 Kiểm môi trường thành công", async ({ page, harness }) => {
  void harness;
  await openStatus(page);
  await recheck(page);
  const gh = tid(page, "status-github");
  const cl = tid(page, "status-claude");
  await expect(gh).toHaveAttribute("data-state", "ok", T10);
  await expect(gh).toContainText("Đã đăng nhập");
  await expect(tid(page, "status-github-login")).toContainText("fake-user");
  await expect(tid(page, "status-github-host")).toContainText("ghes.example");
  await expect(cl).toHaveAttribute("data-state", "ok", T10);
  await expect(cl).toContainText("Chạy được");
  await expect(tid(page, "status-claude-version")).toContainText("0.0.0-fake");
  await expect(tid(page, "status-github-checked-at")).toContainText("10:00");
  await expect(tid(page, "status-claude-checked-at")).toContainText("10:00");
  await expect(gh.getByRole("alert")).toHaveCount(0);
  await expect(cl.getByRole("alert")).toHaveCount(0);
});

const GH_CASES: Array<{ reason: string; sentence: string; hint: string | null }> = [
  { reason: "not_authenticated", sentence: "gh chưa đăng nhập vào GH_HOST", hint: "gh auth login --hostname ghes.example" },
  { reason: "scope_missing", sentence: "Token thiếu quyền read:project", hint: "gh auth refresh -s read:project --hostname ghes.example" },
  { reason: "gh_not_found", sentence: "Không tìm thấy lệnh gh", hint: null },
  { reason: "network", sentence: "Không kết nối được GH_HOST", hint: null },
];
for (const c of GH_CASES) {
  test(`AC-4 gh lỗi: hiện mã lỗi và lệnh gợi ý (${c.reason})`, async ({ page, harness }) => {
    await harness.failGitHub(1, c.reason);
    await openStatus(page);
    await recheck(page);
    const gh = tid(page, "status-github");
    await expect(gh).toHaveAttribute("data-state", "fail", T10);
    await expect(tid(page, "status-github-message")).toHaveAttribute("data-reason", c.reason);
    await expect(tid(page, "status-github-message")).toContainText(c.sentence);
    await expect(tid(page, "status-github-hint")).toBeVisible();
    if (c.hint) await expect(tid(page, "status-github-hint")).toContainText(c.hint);
    await expect(tid(page, "status-claude")).toHaveAttribute("data-state", "ok");
    await expect(tid(page, "status-claude")).toContainText("Chạy được");
  });
}

test("AC-5 Claude CLI chưa cấu hình hoặc cấu hình sai", async ({ page, harness }) => {
  await harness.setClaudeCliProbe({ status: "config_problem", code: "config_missing" });
  await openStatus(page);
  await recheck(page);
  const cl = tid(page, "status-claude");
  await expect(cl).toHaveAttribute("data-state", "fail", T10);
  await expect(tid(page, "status-claude-message")).toHaveAttribute("data-code", "config_missing");
  await expect(tid(page, "status-claude-message")).toContainText("Chưa có file cấu hình Claude CLI");
  await expect(tid(page, "status-claude-config-path")).toContainText("/fake/config/claude-cli.local.json");

  await harness.setClaudeCliProbe({ status: "config_problem", code: "config_invalid", field: "timeoutSeconds" });
  await recheck(page);
  await expect(tid(page, "status-claude-message")).toHaveAttribute("data-code", "config_invalid", T10);
  await expect(tid(page, "status-claude-message")).toContainText("timeoutSeconds");

  await harness.setClaudeCliProbe({ status: "config_problem", code: "forbidden_flag", field: "args" });
  await recheck(page);
  await expect(tid(page, "status-claude-message")).toHaveAttribute("data-code", "forbidden_flag", T10);
  await expect(tid(page, "status-claude-message")).toContainText("args");
});

test("AC-6 Claude CLI có cấu hình nhưng không chạy được", async ({ page, harness }) => {
  await harness.setClaudeCliProbe({ status: "not_runnable", reason: "not_found" });
  await openStatus(page);
  await recheck(page);
  const cl = tid(page, "status-claude");
  await expect(cl).toHaveAttribute("data-state", "fail", T10);
  await expect(tid(page, "status-claude-message")).toContainText("Không chạy được lệnh trong cấu hình");
  await expect(tid(page, "status-claude-config-path")).toContainText("/fake/config/claude-cli.local.json");

  await harness.setClaudeCliProbe({ status: "not_runnable", reason: "timeout" });
  await recheck(page);
  await expect(tid(page, "status-claude-message")).toContainText("quá thời gian", T10);
});

test("AC-7 Kiểm lại sau khi sửa thay kết quả cũ", async ({ page, harness }) => {
  await harness.failGitHub(1, "not_authenticated");
  await harness.setClaudeCliProbe({ status: "config_problem", code: "config_missing" });
  await openStatus(page);
  await recheck(page);
  await expect(tid(page, "status-github")).toHaveAttribute("data-state", "fail", T10);
  await expect(tid(page, "status-claude")).toHaveAttribute("data-state", "fail", T10);

  await harness.setClaudeCliProbe({ status: "ok", version: "2.1.0" });
  const later = "2026-12-01T03:05:00Z";
  await harness.setClock(later);
  await fixBrowserClock(page, later);
  await recheck(page);
  await expect(tid(page, "status-github")).toHaveAttribute("data-state", "ok", T10);
  await expect(tid(page, "status-github")).toContainText("Đã đăng nhập");
  await expect(tid(page, "status-claude")).toHaveAttribute("data-state", "ok", T10);
  await expect(tid(page, "status-claude")).toContainText("Chạy được");
  await expect(tid(page, "status-claude-version")).toContainText("2.1.0");
  await expect(tid(page, "status-github-checked-at")).toContainText("10:05");
  await expect(tid(page, "status-claude-checked-at")).toContainText("10:05");
});

test("AC-8 Lần poll cuối thành công", async ({ page, harness }) => {
  await harness.setClock(NOW);
  await harness.seedIssues([]);
  await harness.runPoll();
  await openStatus(page);
  const poll = tid(page, "status-poll");
  await expect(poll).toHaveAttribute("data-state", "ok");
  await expect(tid(page, "status-poll-result")).toHaveAttribute("data-result", "BASELINE");
  await expect(poll).toContainText("Lấy mốc");
  await expect(tid(page, "status-poll-last-at")).toContainText("10:00");
  await expect(tid(page, "status-poll-interval")).toContainText("5 phút");

  await harness.setClock("2026-12-01T03:05:00Z");
  const r = await harness.runPoll();
  expect(r.status).toBe("OK");
  await expect(tid(page, "status-poll-last-at")).toContainText("10:05", T10);
  await expect(tid(page, "status-poll-result")).toHaveAttribute("data-result", "OK");
  await expect(poll).toContainText("Thành công");
});

test("AC-9 Chu kỳ poll lỗi", async ({ page, harness }) => {
  await harness.setClock(NOW);
  await harness.seedIssues([]);
  await harness.runPoll();
  await harness.setClock("2026-12-01T03:05:00Z");
  await harness.failGitHub(1, "network");
  const r = await harness.runPoll();
  expect(r.status).toBe("FAIL");
  await fixBrowserClock(page, "2026-12-01T03:05:00Z");
  await page.goto("/status");
  await expect(tid(page, "status-poll")).toHaveAttribute("data-state", "fail", T10);
  await expect(tid(page, "status-poll-result")).toHaveAttribute("data-result", "FAIL");
  await expect(tid(page, "status-poll-reason")).toContainText("github:network");
  await expect(tid(page, "status-poll-last-success")).toContainText("10:00");
});

test("AC-10 Poll đang trễ", async ({ page, harness }) => {
  await harness.setClock(NOW);
  await harness.seedIssues([]);
  await harness.runPoll();
  await harness.setClock("2026-12-01T03:15:00Z");
  await fixBrowserClock(page, "2026-12-01T03:15:00Z");
  await page.goto("/status");
  const poll = tid(page, "status-poll");
  await expect(poll).toHaveAttribute("data-state", "ok", T10);
  await expect(tid(page, "status-poll-overdue")).toHaveCount(0);

  await harness.setClock("2026-12-01T03:16:00Z");
  await expect(poll).toHaveAttribute("data-state", "overdue", T10);
  await expect(tid(page, "status-poll-overdue")).toBeVisible();
  await expect(poll).toContainText("Poll đang trễ");
});

test("AC-11 Số job lỗi, đang chờ, theo mã lỗi", async ({ page, harness }) => {
  await seedNew(harness, [issueA(), issueB()]);
  await harness.failTranslations(1, "input_too_large");
  await harness.runTranslation();
  await harness.seedIssues([issueA(), issueB(), issueC()]);
  await harness.runPoll();
  await openStatus(page);
  await expect(tid(page, "status-queue-failed")).toContainText(/\b1\b/, T10);
  await expect(tid(page, "status-queue-queued")).toContainText(/\b1\b/);
  await expect(tid(page, "status-queue-running")).toContainText(/\b0\b/);
  const row = page.locator('[data-testid="status-queue-reason"][data-reason="input_too_large"]');
  await expect(row).toHaveCount(1);
  await expect(row).toContainText("input_too_large");
  await expect(row).toContainText(/\b1\b/);
});

test("AC-12 Lần gọi Claude cuối", async ({ page, harness }) => {
  await seedNew(harness, [issueA()]);
  await harness.failTranslations(1, "timeout");
  await harness.runTranslation();
  await openStatus(page);
  const last = tid(page, "status-engine-last");
  await expect(last).toHaveAttribute("data-state", "fail", T10);
  await expect(tid(page, "status-engine-outcome")).toContainText("timeout");
  await expect(last).toContainText("10:00");
  await expect(tid(page, "status-queue-failed")).toContainText(/\b0\b/);

  await harness.setClock("2026-12-01T03:02:00Z");
  await harness.runTranslation();
  await expect(last).toHaveAttribute("data-state", "ok", T10);
  await expect(last).toContainText("Thành công");
  await expect(last).toContainText("10:02");
});

test("AC-13 Lỗi tải trang và lỗi gửi Kiểm lại", async ({ page, harness }) => {
  void harness;
  const isStatusGet = (url: URL) => url.pathname === "/api/status";
  await page.route(isStatusGet, (route) => route.abort());
  await openStatus(page);
  const err = tid(page, "status-load-error");
  await expect(err).toBeVisible(T10);
  const retry = err.getByRole("button", { name: "Thử lại" });
  await expect(retry).toBeVisible();
  await page.unroute(isStatusGet);
  await retry.click();
  await expect(tid(page, "status-github")).toBeVisible(T10);
  await expect(err).toHaveCount(0);

  const isChecksPost = (url: URL) => url.pathname === "/api/status/checks";
  await page.route(isChecksPost, (route) => route.abort());
  await recheck(page);
  await expect(tid(page, "status-recheck-error")).toBeVisible(T10);
  await expect(tid(page, "status-github")).toHaveAttribute("data-state", "unknown");
  await expect(tid(page, "status-recheck")).toBeEnabled();
});

test("AC-14 Huy hiệu cảnh báo trên sidebar hiện khi có vấn đề, mất khi hết", async ({ page, harness }) => {
  await openHome(page);
  await expect(tid(page, "nav-status")).toBeVisible();
  await expect(alertBadge(page)).toHaveCount(0);

  await harness.failGitHub(1, "network");
  await harness.runPoll(); // FAIL
  await expect(alertBadge(page)).toHaveText("1", T10);
  const link = tid(page, "nav-status");
  await expect(link).toHaveAccessibleDescription("1 vấn đề cần xem");
  await expect(page.getByRole("link", { name: "Tình trạng", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Inbox", exact: true })).toBeVisible();

  await harness.setClaudeCliProbe({ status: "config_problem", code: "config_missing" });
  await link.click();
  await recheck(page);
  await expect(alertBadge(page)).toHaveText("2", T10);

  await harness.setClaudeCliProbe({ status: "ok", version: "2.1.0" });
  await recheck(page);
  await harness.runPoll(); // thành công
  await expect(alertBadge(page)).toHaveCount(0, T10);
  await expect(link).not.toHaveAccessibleDescription(/vấn đề/);
});

test("AC-15 Huy hiệu hiện trên mọi trang, không tính thứ không phải vấn đề", async ({ page, harness }) => {
  await seedNew(harness, [issueA()]);
  await harness.runTranslation();
  await harness.failGitHub(1, "not_authenticated");
  const r = await harness.runPoll();
  expect(r.status).toBe("FAIL");

  for (const path of ["/", "/issues/I_A", "/status", "/khong-co/trang-nay"]) {
    await fixBrowserClock(page);
    await page.goto(path);
    await expect(alertBadge(page), `huy hiệu ở ${path}`).toBeVisible(T10);
    await expect(alertBadge(page)).toHaveText("1");
  }
  // (192) Cửa sổ hẹp: chưa mở menu đã biết có vấn đề, mở ra thấy đúng số.
  await page.setViewportSize({ width: 720, height: 900 });
  await page.goto("/");
  const open = page.getByRole("button", { name: "Mở menu" });
  await expect(open).toHaveAccessibleDescription(/vấn đề/, T10);
  await open.click();
  await expect(alertBadge(page)).toBeVisible(T10);
  await expect(alertBadge(page)).toHaveText("1");

  // Ca thứ hai: job lỗi hẳn (input_too_large) + poll thành công → không huy hiệu.
  await harness.reset();
  await seedNew(harness, [issueA()]);
  await harness.failTranslations(1, "input_too_large");
  await harness.runTranslation();
  await harness.runPoll();
  await page.setViewportSize({ width: 1280, height: 800 });
  await fixBrowserClock(page);
  const summaryLoaded = page.waitForResponse((res) => new URL(res.url()).pathname === "/api/status/summary", T10);
  await page.goto("/status");
  await summaryLoaded;
  await expect(tid(page, "status-queue-failed")).toContainText(/\b1\b/, T10);
  await expect(tid(page, "nav-status")).toBeVisible();
  await expect(alertBadge(page)).toHaveCount(0);
});
