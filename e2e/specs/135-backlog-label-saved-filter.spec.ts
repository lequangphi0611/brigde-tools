// @story: 135
import { test, expect, type Harness, type SeedIssue } from "../support/harness";
import type { APIRequestContext, APIResponse, Locator, Page } from "@playwright/test";

/**
 * Lọc Backlog theo label, lưu bộ lọc riêng từng người (135). Quy ước (spec 135 mục Acceptance criteria): admin `fake-user` (phiên sẵn
 * của `page`); P1 = `org:fake/1` "Fake Project" (`seq` 1), P2 = `org:fake/2` "Bảng thứ hai" (`seq` 2), cả hai khai bằng `setProjects`
 * với quy tắc đóng Status/["Done"]; board nạp bằng `seedBoard` (label theo từng issue). "Đã quét" = `harness.runPoll()`.
 */

const NOW = "2026-12-01T03:00:00Z";
const T10 = { timeout: 10_000 };
const P1 = { owner: "fake", number: 1 };
const P2 = { owner: "fake", number: 2 };
const TITLE_1 = "Fake Project";
const TITLE_2 = "Bảng thứ hai";
const RULE = { statusField: "Status", closedStatuses: ["Done"] };

const MEMBER = "dong-nghiep";
const PASSWORD = "mat-khau-dong-nghiep-1";

test.use({ timezoneId: "Asia/Ho_Chi_Minh" });

function issue(nodeId: string, number: number, title: string, status: string, assignees: string[], labels: string[], updatedAt: string): SeedIssue {
  return {
    nodeId,
    repo: "acme/web",
    number,
    url: `https://ghes.example/acme/web/issues/${number}`,
    title,
    body: `${title}の詳細です。`,
    assignees,
    updatedAt,
    comments: [],
    status,
    labels,
  };
}

/** Board P1: thứ tự hiển thị (mới cập nhật trước) A, B, C, D, E, F. `over` thay label của từng issue (AC-4). */
const p1Issues = (over: Record<string, string[]> = {}): SeedIssue[] => [
  issue("I_A", 1, "課題A", "Todo", [], over.I_A ?? ["bug", "frontend"], "2026-12-01T02:50:00Z"),
  issue("I_B", 2, "課題B", "Doing", ["alice"], over.I_B ?? ["frontend"], "2026-12-01T02:40:00Z"),
  issue("I_C", 3, "課題C", "Todo", ["bob"], over.I_C ?? ["bug", "backend"], "2026-12-01T02:30:00Z"),
  issue("I_D", 4, "課題D", "Review", [], over.I_D ?? ["backend"], "2026-12-01T02:20:00Z"),
  issue("I_E", 5, "課題E", "Done", [], over.I_E ?? ["bug"], "2026-12-01T02:10:00Z"),
  issue("I_F", 6, "課題F", "Todo", [], over.I_F ?? [], "2026-12-01T02:00:00Z"),
];
const p2Issues = (): SeedIssue[] => [
  issue("I_G", 21, "課題G", "Ready", [], ["urgent"], "2026-12-01T02:50:00Z"),
  issue("I_H", 22, "課題H", "Backlog", [], [], "2026-12-01T02:40:00Z"),
];

async function given(harness: Harness) {
  await harness.setClock(NOW);
  await harness.setProjects([
    { ...P1, ...RULE },
    { ...P2, ...RULE },
  ]);
  await harness.seedBoard({ project: P1, title: TITLE_1, issues: p1Issues(), statusOptions: ["Todo", "Doing", "Review", "Done"] });
  await harness.seedBoard({ project: P2, title: TITLE_2, issues: p2Issues(), statusOptions: ["Backlog", "Ready", "Done"] });
  const report = await harness.runPoll();
  expect(report.status, `lấy mốc: ${JSON.stringify(report)}`).toBe("BASELINE");
}

const row = (page: Page, id: string): Locator => page.locator(`[data-testid="backlog-row"][data-issue-id="${id}"]`);
const rowIds = async (page: Page) => page.getByTestId("backlog-row").evaluateAll((els) => els.map((e) => e.getAttribute("data-issue-id")));
const labelChip = (page: Page, label: string): Locator => page.locator(`[data-testid="backlog-label-option"][data-label="${label}"]`);
const statusChip = (page: Page, status: string): Locator => page.locator(`[data-testid="backlog-status-option"][data-status="${status}"]`);

async function expectRows(page: Page, ids: string[]) {
  await expect(page.getByTestId("backlog-row")).toHaveCount(ids.length, T10);
  await expect.poll(() => rowIds(page), T10).toEqual(ids);
}

/** (192) Status và label nằm sau nút "Bộ lọc"; lựa chọn mở được trình duyệt nhớ (mặc định gập kiểm ở 192 AC-10). */
async function openFilters(page: Page) {
  const more = page.getByTestId("backlog-more");
  await expect(more).toBeVisible(T10);
  if ((await more.getAttribute("aria-expanded")) !== "true") await more.click();
  await expect(more).toHaveAttribute("aria-expanded", "true");
}

async function openBacklog(page: Page) {
  await page.clock.setFixedTime(NOW);
  await page.goto("/backlog");
  await expect(page.getByTestId("backlog-page")).toBeVisible(T10);
  await openFilters(page);
}

async function selectViewing(api: APIRequestContext, seq: number) {
  const res = await api.put("/api/viewing-project", { data: { project: seq } });
  expect(res.ok(), `PUT /api/viewing-project ${seq}: ${await res.text()}`).toBe(true);
}

async function bodyOf(res: APIResponse): Promise<{ status: number; json: unknown; text: string }> {
  const text = await res.text();
  let json: unknown = undefined;
  try {
    json = JSON.parse(text);
  } catch {
    json = undefined;
  }
  return { status: res.status(), json, text };
}

async function putSavedFilter(api: APIRequestContext, data: unknown) {
  return bodyOf(await api.fetch("/api/backlog/saved-filter", { method: "PUT", headers: { "content-type": "application/json" }, data }));
}

/** Context request riêng mang phiên của `username` (không đụng phiên admin của `page`). */
async function requestAs(
  playwright: { request: { newContext(o: { baseURL: string; extraHTTPHeaders: Record<string, string> }): Promise<APIRequestContext> } },
  harness: Harness,
  baseURL: string,
  username: string,
): Promise<APIRequestContext> {
  const s = await harness.createSession(username);
  return playwright.request.newContext({ baseURL, extraHTTPHeaders: { cookie: `${s.cookieName}=${s.token}`, origin: baseURL } });
}

const FILTER = (over: Record<string, unknown> = {}) => ({ state: "open", statuses: [], labels: [], unassigned: false, claimable: false, ...over });

// ---------------------------------------------------------------------------

test("AC-1 Lọc theo label (có đủ), kết hợp Status, giữ qua tải lại", async ({ page, harness }) => {
  await given(harness);
  await openBacklog(page);
  await expectRows(page, ["I_A", "I_B", "I_C", "I_D", "I_F"]);

  const chips = page.getByTestId("backlog-label-option");
  await expect(chips).toHaveCount(3, T10);
  expect(await chips.evaluateAll((els) => els.map((e) => e.getAttribute("data-label")))).toEqual(["backend", "bug", "frontend"]);
  await expect(labelChip(page, "bug").getByTestId("backlog-label-count")).toHaveText("2");
  await expect(labelChip(page, "bug")).toHaveAttribute("aria-pressed", "false");
  await expect(row(page, "I_A").getByTestId("backlog-row-label")).toHaveText(["bug", "frontend"]);
  await expect(row(page, "I_F").getByTestId("backlog-row-label")).toHaveCount(0);

  await labelChip(page, "bug").click();
  await expect(labelChip(page, "bug")).toHaveAttribute("aria-pressed", "true", T10);
  await expectRows(page, ["I_A", "I_C"]);
  await expect(page.getByTestId("backlog-count-closed")).toContainText("1");
  await expect(page).toHaveURL(/label=/);
  await expect(page.getByTestId("backlog-label-hint")).toHaveCount(0);

  await labelChip(page, "frontend").click();
  await expectRows(page, ["I_A"]);
  await expect(page.getByTestId("backlog-label-hint")).toHaveText("Issue có đủ các label đã chọn.");

  await page.clock.setFixedTime(NOW);
  await page.reload();
  await expect(labelChip(page, "bug")).toHaveAttribute("aria-pressed", "true", T10);
  await expect(labelChip(page, "frontend")).toHaveAttribute("aria-pressed", "true");
  await expectRows(page, ["I_A"]);

  await statusChip(page, "Todo").click();
  await expect(statusChip(page, "Todo")).toHaveAttribute("aria-pressed", "true", T10);
  await labelChip(page, "frontend").click();
  await expectRows(page, ["I_A", "I_C"]);

  // (192) Chưa chọn Status có thể nhận thì bấm mở hộp chọn; lưu xong bộ lọc bật.
  await page.getByTestId("backlog-claimable").click();
  const dialog = page.getByTestId("claimable-dialog");
  await dialog.locator('[data-testid="claimable-status-option"][data-status="Todo"] input[type="checkbox"]').check();
  await page.getByTestId("claimable-save").click();
  await expect(dialog).toHaveCount(0, T10);
  await expect(page.getByTestId("backlog-claimable")).toHaveAttribute("aria-pressed", "true", T10);
  await expect(page.getByTestId("backlog-more")).toBeDisabled();
  await expect(page.getByTestId("backlog-label-option")).toHaveCount(0);
});

test("AC-2 Lưu bộ lọc, mở lại Backlog dùng bộ lọc đã lưu, bỏ bộ lọc đã lưu", async ({ page, harness }) => {
  await given(harness);
  await openBacklog(page);
  await expectRows(page, ["I_A", "I_B", "I_C", "I_D", "I_F"]);
  await expect(page.getByTestId("backlog-save-filter")).toHaveCount(0);
  await expect(page.getByTestId("backlog-clear-saved-filter")).toHaveCount(0);
  await expect(page.getByTestId("backlog-saved-filter-active")).toHaveCount(0);

  await labelChip(page, "backend").click();
  await expect(labelChip(page, "backend")).toHaveAttribute("aria-pressed", "true", T10);
  await page.getByTestId("backlog-unassigned").click();
  await expect(page.getByTestId("backlog-unassigned")).toHaveAttribute("aria-pressed", "true", T10);
  await expectRows(page, ["I_D"]);
  await expect(page.getByTestId("backlog-save-filter")).toBeEnabled();

  await page.getByTestId("backlog-save-filter").click();
  await expect(page.getByTestId("backlog-saved-filter-active")).toBeVisible(T10);
  await expect(page.getByTestId("backlog-save-filter")).toHaveCount(0);
  await expect(page.getByTestId("backlog-clear-saved-filter")).toBeVisible();

  await page.getByTestId("nav-inbox").click();
  await expect(page).toHaveURL(/\/(\?.*)?$/, T10);
  await page.getByTestId("nav-backlog").click();
  await expect(page.getByTestId("backlog-page")).toBeVisible(T10);
  await expect(page).toHaveURL(/label=.*backend/, T10);
  await expect(page).toHaveURL(/assignee=none/);
  await expect(labelChip(page, "backend")).toHaveAttribute("aria-pressed", "true", T10);
  await expect(page.getByTestId("backlog-unassigned")).toHaveAttribute("aria-pressed", "true");
  await expectRows(page, ["I_D"]);
  await expect(page.getByTestId("backlog-saved-filter-active")).toBeVisible();

  await labelChip(page, "backend").click();
  await expectRows(page, ["I_A", "I_D", "I_F"]);
  await expect(page.getByTestId("backlog-saved-filter-active")).toHaveCount(0);
  await expect(page.getByTestId("backlog-save-filter")).toBeEnabled();

  await page.getByTestId("backlog-clear-saved-filter").click();
  await expect(page.getByTestId("backlog-clear-saved-filter")).toHaveCount(0, T10);
  await openBacklog(page);
  await expectRows(page, ["I_A", "I_B", "I_C", "I_D", "I_F"]);
  await expect(page).not.toHaveURL(/label=|assignee=/);
  await expect(page.getByTestId("backlog-unassigned")).toHaveAttribute("aria-pressed", "false");
});

test("AC-3 Mỗi người, mỗi board một bộ lọc đã lưu", async ({ page, harness, playwright, baseURL }) => {
  await given(harness);
  await harness.createAccount({ username: MEMBER, password: PASSWORD, role: "member" });
  await harness.setAccess(MEMBER, [{ tool: "translator", projects: ["org:fake/1"] }]);

  await openBacklog(page);
  await labelChip(page, "bug").click();
  await expectRows(page, ["I_A", "I_C"]);
  await page.getByTestId("backlog-save-filter").click();
  await expect(page.getByTestId("backlog-saved-filter-active")).toBeVisible(T10);

  await selectViewing(page.request, 2);
  await openBacklog(page);
  await expect(page.getByTestId("backlog-project-title")).toHaveText(TITLE_2, T10);
  await expectRows(page, ["I_G", "I_H"]);
  await expect(page.locator('[data-testid="backlog-label-option"][aria-pressed="true"]')).toHaveCount(0);

  await selectViewing(page.request, 1);
  await openBacklog(page);
  await expect(page.getByTestId("backlog-project-title")).toHaveText(TITLE_1, T10);
  await expectRows(page, ["I_A", "I_C"]);
  await expect(labelChip(page, "bug")).toHaveAttribute("aria-pressed", "true");

  const member = await requestAs(playwright, harness, baseURL!, MEMBER);
  const before = await bodyOf(await member.get("/api/backlog/saved-filter"));
  expect(before.status, before.text).toBe(200);
  expect(before.json).toEqual({ project: 1, filter: null });

  const saved = await putSavedFilter(member, { project: 1, filter: FILTER({ state: "all", labels: [" bug ", "bug"] }) });
  expect(saved.status, saved.text).toBe(200);
  expect(saved.json).toEqual({ project: 1, filter: FILTER({ state: "all", labels: ["bug"] }) });
  const after = await bodyOf(await member.get("/api/backlog/saved-filter"));
  expect(after.json).toEqual({ project: 1, filter: FILTER({ state: "all", labels: ["bug"] }) });

  const admin = await bodyOf(await page.request.get("/api/backlog?project=1"));
  expect(admin.json).toMatchObject({ savedFilter: FILTER({ labels: ["bug"] }) });

  const outside = await putSavedFilter(member, { project: 2, filter: FILTER({ labels: ["urgent"] }) });
  expect(outside.status, outside.text).toBe(404);
  expect(outside.json).toEqual({ error: "project_not_found" });

  const cleared = await putSavedFilter(member, { project: 1, filter: FILTER() });
  expect(cleared.status, cleared.text).toBe(200);
  expect(cleared.json).toEqual({ project: 1, filter: null });
  await member.dispose();
});

test("AC-4 Lần quét cập nhật label", async ({ page, harness }) => {
  await given(harness);
  await harness.seedBoard({ project: P1, title: TITLE_1, issues: p1Issues({ I_C: ["backend"], I_F: ["bug"] }), statusOptions: ["Todo", "Doing", "Review", "Done"] });
  const report = await harness.runPoll();
  expect(report.status, `quét lại: ${JSON.stringify(report)}`).not.toBe("FAIL");

  await openBacklog(page);
  await expectRows(page, ["I_A", "I_B", "I_C", "I_D", "I_F"]);
  await labelChip(page, "bug").click();
  await expectRows(page, ["I_A", "I_F"]);
  await expect(row(page, "I_F").getByTestId("backlog-row-label")).toHaveText(["bug"]);
});

test("AC-5 Lỗi đầu vào của lọc label và của lưu bộ lọc", async ({ page, harness }) => {
  await given(harness);
  const long = "x".repeat(101);

  for (const qs of ["label=", `label=${long}`]) {
    const res = await bodyOf(await page.request.get(`/api/backlog?project=1&${qs}`));
    expect(res.status, `GET /api/backlog?${qs}: ${res.text}`).toBe(400);
    expect(res.json).toEqual({ error: "invalid_input" });
  }
  const ok = await bodyOf(await page.request.get("/api/backlog?project=1&label=bug&label=frontend"));
  expect(ok.status, ok.text).toBe(200);
  expect(ok.json).toMatchObject({ filter: { labels: ["bug", "frontend"] }, savedFilter: null });
  expect((ok.json as { rows: Array<{ id: string }> }).rows.map((r) => r.id)).toEqual(["I_A"]);

  const bad: unknown[] = [
    { project: 1 },
    { project: 1, filter: FILTER({ state: "khac" }) },
    { project: 1, filter: FILTER({ labels: "bug" }) },
    { project: 1, filter: FILTER({ labels: Array.from({ length: 51 }, (_, i) => `L${i}`) }) },
    { project: 1, filter: FILTER({ labels: [long] }) },
    { project: 1, filter: FILTER({ q: "a" }) },
    { project: 0, filter: FILTER({ labels: ["bug"] }) },
  ];
  for (const data of bad) {
    const res = await putSavedFilter(page.request, data);
    expect(res.status, `PUT ${JSON.stringify(data).slice(0, 80)}: ${res.text}`).toBe(400);
    expect(res.json).toEqual({ error: "invalid_input" });
  }
  const missing = await putSavedFilter(page.request, { project: 9, filter: FILTER({ labels: ["bug"] }) });
  expect(missing.status, missing.text).toBe(404);
  expect(missing.json).toEqual({ error: "project_not_found" });
});
