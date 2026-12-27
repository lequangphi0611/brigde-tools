// @story: 134
import { test, expect, type Harness, type SeedIssue } from "../support/harness";
import type { APIRequestContext, APIResponse, Locator, Page } from "@playwright/test";

/**
 * Lọc Backlog theo Status và "Chưa assign ai", nút "Việc có thể nhận" (134). Quy ước (spec 134 mục Acceptance criteria): admin
 * `fake-user` (phiên sẵn của `page`); P1 = `org:fake/1` "Fake Project" (`seq` 1), P2 = `org:fake/2` "Bảng thứ hai" (`seq` 2), cả hai
 * khai bằng `setProjects` với quy tắc đóng Status/["Done"]; board nạp bằng `seedBoard` (Status là option của field "Status").
 * "Đã quét" = `harness.runPoll()` (lấy mốc: issue chỉ có mốc, có thẻ, Status trên board, tập assignee của lần quét).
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

function issue(nodeId: string, number: number, title: string, status: string, assignees: string[], updatedAt: string): SeedIssue {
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
  };
}

/** Board P1: thứ tự hiển thị (mới cập nhật trước) A, B, C, D, E, F. */
const p1Issues = (): SeedIssue[] => [
  issue("I_A", 1, "課題A", "Todo", [], "2026-12-01T02:50:00Z"),
  issue("I_B", 2, "課題B", "Doing", ["alice"], "2026-12-01T02:40:00Z"),
  issue("I_C", 3, "課題C", "Todo", ["bob"], "2026-12-01T02:30:00Z"),
  issue("I_D", 4, "課題D", "Review", [], "2026-12-01T02:20:00Z"),
  issue("I_E", 5, "課題E", "Done", [], "2026-12-01T02:10:00Z"),
  issue("I_F", 6, "課題F", "Todo", [], "2026-12-01T02:00:00Z"),
];
const p2Issues = (): SeedIssue[] => [
  issue("I_G", 21, "課題G", "Ready", [], "2026-12-01T02:50:00Z"),
  issue("I_H", 22, "課題H", "Backlog", [], "2026-12-01T02:40:00Z"),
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
const chip = (page: Page, status: string): Locator => page.locator(`[data-testid="backlog-status-option"][data-status="${status}"]`);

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

async function putClaimable(api: APIRequestContext, data: unknown) {
  return bodyOf(await api.fetch("/api/backlog/claimable-statuses", { method: "PUT", headers: { "content-type": "application/json" }, data }));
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

/** Mở hộp "Status có thể nhận" từ lời nhắc, tick các Status, Lưu. */
async function chooseClaimable(page: Page, statuses: string[]) {
  await page.getByTestId("backlog-claimable-setup").click();
  await saveClaimable(page, statuses);
}
/** (192) Hộp "Status có thể nhận" đang mở (bấm "Việc có thể nhận" lần đầu mở thẳng hộp): tích rồi lưu. */
async function saveClaimable(page: Page, statuses: string[]) {
  const dialog = page.getByTestId("claimable-dialog");
  await expect(dialog).toBeVisible(T10);
  for (const s of statuses) await dialog.locator(`[data-testid="claimable-status-option"][data-status="${s}"] input[type="checkbox"]`).check();
  await page.getByTestId("claimable-save").click();
  await expect(dialog).toHaveCount(0, T10);
}

// ---------------------------------------------------------------------------

test("AC-1 Lọc theo một hay nhiều Status, giữ qua tải lại", async ({ page, harness }) => {
  await given(harness);
  await openBacklog(page);
  await expectRows(page, ["I_A", "I_B", "I_C", "I_D", "I_F"]);

  const chips = page.getByTestId("backlog-status-option");
  await expect(chips).toHaveCount(4);
  expect(await chips.evaluateAll((els) => els.map((e) => e.getAttribute("data-status")))).toEqual(["Doing", "Done", "Review", "Todo"]);
  await expect(chip(page, "Todo").getByTestId("backlog-status-count")).toHaveText("3");
  await expect(chip(page, "Todo")).toHaveAttribute("aria-pressed", "false");

  await chip(page, "Todo").click();
  await expect(chip(page, "Todo")).toHaveAttribute("aria-pressed", "true", T10);
  await expectRows(page, ["I_A", "I_C", "I_F"]);
  await expect(page.getByTestId("backlog-count-open")).toContainText("3");
  await expect(page).toHaveURL(/status=/);

  await chip(page, "Review").click();
  await expectRows(page, ["I_A", "I_C", "I_D", "I_F"]);

  await page.clock.setFixedTime(NOW);
  await page.reload();
  await expect(chip(page, "Todo")).toHaveAttribute("aria-pressed", "true", T10);
  await expect(chip(page, "Review")).toHaveAttribute("aria-pressed", "true");
  await expectRows(page, ["I_A", "I_C", "I_D", "I_F"]);

  await chip(page, "Todo").click();
  await expectRows(page, ["I_D"]);
  await chip(page, "Review").click();
  await expectRows(page, ["I_A", "I_B", "I_C", "I_D", "I_F"]);
  await expect(chip(page, "Review")).toHaveAttribute("aria-pressed", "false");
});

test("AC-2 Chưa assign ai, kết hợp với Status và lọc Đóng", async ({ page, harness }) => {
  await given(harness);
  await openBacklog(page);
  await expectRows(page, ["I_A", "I_B", "I_C", "I_D", "I_F"]);

  await page.getByTestId("backlog-unassigned").click();
  await expect(page.getByTestId("backlog-unassigned")).toHaveAttribute("aria-pressed", "true", T10);
  await expectRows(page, ["I_A", "I_D", "I_F"]);

  await chip(page, "Todo").click();
  await expectRows(page, ["I_A", "I_F"]);

  await page.getByTestId("backlog-state-closed").click();
  await expect(page.getByTestId("backlog-row")).toHaveCount(0, T10);
  const empty = page.getByTestId("backlog-empty");
  await expect(empty).toBeVisible();
  await expect(empty).toHaveAttribute("data-filtered", "true");
  await expect(empty).toContainText("Không có issue khớp bộ lọc.");
  await expect(page.getByTestId("backlog-count-closed")).toContainText("0");
});

test("AC-3 Việc có thể nhận: lần đầu chọn Status, app nhớ, bấm lại về bộ lọc thường", async ({ page, harness }) => {
  await given(harness);
  await openBacklog(page);
  await expectRows(page, ["I_A", "I_B", "I_C", "I_D", "I_F"]);

  // (192) Lần đầu bấm: hộp chọn Status mở ngay, bộ lọc chưa bật.
  await page.getByTestId("backlog-claimable").click();
  await expect(page.getByTestId("claimable-dialog")).toBeVisible(T10);
  await expect(page.getByTestId("backlog-claimable")).toHaveAttribute("aria-pressed", "false");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("claimable-dialog")).toHaveCount(0);
  // Địa chỉ `view=claimable` khi chưa chọn Status: trang báo chưa chọn, không liệt kê dòng nào.
  await page.goto("/backlog?view=claimable");
  await expect(page.getByTestId("backlog-claimable")).toHaveAttribute("aria-pressed", "true", T10);
  await expect(page.getByTestId("backlog-claimable-unset")).toBeVisible(T10);
  await expect(page.getByTestId("backlog-row")).toHaveCount(0);

  await chooseClaimable(page, ["Todo", "Review"]);
  await expectRows(page, ["I_A", "I_D", "I_F"]);
  await expect(page.getByTestId("backlog-claimable-unset")).toHaveCount(0);
  await expect(page.getByTestId("backlog-claimable-note")).toContainText("Todo, Review");
  await expect(page.getByTestId("backlog-state-closed")).toBeDisabled();
  await expect(page.getByTestId("backlog-unassigned")).toBeDisabled();
  await expect(page.getByTestId("backlog-more")).toBeDisabled();
  await expect(page.getByTestId("backlog-status-option")).toHaveCount(0);

  await page.clock.setFixedTime(NOW);
  await page.reload();
  await expect(page.getByTestId("backlog-claimable")).toHaveAttribute("aria-pressed", "true", T10);
  await expectRows(page, ["I_A", "I_D", "I_F"]);

  await page.getByTestId("backlog-claimable").click();
  await expect(page.getByTestId("backlog-claimable")).toHaveAttribute("aria-pressed", "false", T10);
  await expectRows(page, ["I_A", "I_B", "I_C", "I_D", "I_F"]);
  await expect(page.getByTestId("backlog-state-closed")).toBeEnabled();
});

test("AC-4 Mỗi người, mỗi board một lựa chọn Status có thể nhận", async ({ page, harness, playwright, baseURL }) => {
  await given(harness);
  await harness.createAccount({ username: MEMBER, password: PASSWORD, role: "member" });
  await harness.setAccess(MEMBER, [{ tool: "translator", projects: ["org:fake/1"] }]);

  await openBacklog(page);
  await page.getByTestId("backlog-claimable").click();
  await saveClaimable(page, ["Todo", "Review"]);
  await expectRows(page, ["I_A", "I_D", "I_F"]);

  await selectViewing(page.request, 2);
  await openBacklog(page);
  await expect(page.getByTestId("backlog-project-title")).toHaveText(TITLE_2, T10);
  await page.getByTestId("backlog-claimable").click();
  // Board thứ hai chưa chọn gì: lựa chọn của board 1 không lan sang, hộp chọn mở ra.
  await expect(page.getByTestId("claimable-dialog")).toBeVisible(T10);
  await expect(page.getByTestId("claimable-dialog").getByRole("checkbox", { checked: true })).toHaveCount(0);
  await saveClaimable(page, ["Ready"]);
  await expectRows(page, ["I_G"]);

  await selectViewing(page.request, 1);
  await openBacklog(page);
  await expect(page.getByTestId("backlog-project-title")).toHaveText(TITLE_1, T10);
  await page.getByTestId("backlog-claimable").click();
  await expectRows(page, ["I_A", "I_D", "I_F"]);

  const member = await requestAs(playwright, harness, baseURL!, MEMBER);
  const before = await bodyOf(await member.get("/api/backlog?project=1&view=claimable"));
  expect(before.status, before.text).toBe(200);
  expect(before.json).toMatchObject({ claimableStatuses: [], rows: [] });

  const saved = await putClaimable(member, { project: 1, statuses: [" Doing ", "Doing"] });
  expect(saved.status, saved.text).toBe(200);
  expect(saved.json).toEqual({ project: 1, statuses: ["Doing"] });
  const after = await bodyOf(await member.get("/api/backlog?project=1&view=claimable"));
  expect(after.json).toMatchObject({ claimableStatuses: ["Doing"], rows: [] });

  const admin = await bodyOf(await page.request.get("/api/backlog?project=1&view=claimable"));
  expect(admin.json).toMatchObject({ claimableStatuses: ["Todo", "Review"] });
  expect((admin.json as { rows: Array<{ id: string }> }).rows.map((r) => r.id)).toEqual(["I_A", "I_D", "I_F"]);

  const outside = await putClaimable(member, { project: 2, statuses: ["Ready"] });
  expect(outside.status, outside.text).toBe(404);
  expect(outside.json).toEqual({ error: "project_not_found" });
  await member.dispose();
});

test("AC-5 Dòng hiện Status và người được assign", async ({ page, harness }) => {
  await given(harness);
  await openBacklog(page);
  await expectRows(page, ["I_A", "I_B", "I_C", "I_D", "I_F"]);

  await expect(row(page, "I_B")).toHaveAttribute("data-status", "Doing");
  await expect(row(page, "I_B")).toHaveAttribute("data-assigned", "true");
  await expect(row(page, "I_B").getByTestId("backlog-row-status")).toHaveText("Doing");
  await expect(row(page, "I_B").getByTestId("backlog-row-assignees")).toHaveText("@alice");

  await expect(row(page, "I_A")).toHaveAttribute("data-status", "Todo");
  await expect(row(page, "I_A")).toHaveAttribute("data-assigned", "false");
  await expect(row(page, "I_A").getByTestId("backlog-row-status")).toHaveText("Todo");
  await expect(row(page, "I_A").getByTestId("backlog-row-assignees")).toHaveText("Chưa ai nhận");
});

test("AC-6 Lỗi đầu vào của bộ lọc và của lưu Status có thể nhận", async ({ page, harness }) => {
  await given(harness);
  const long = "x".repeat(101);

  for (const qs of ["assignee=ai", "view=khac", "status=", `status=${long}`]) {
    const res = await bodyOf(await page.request.get(`/api/backlog?project=1&${qs}`));
    expect(res.status, `GET /api/backlog?${qs}: ${res.text}`).toBe(400);
    expect(res.json).toEqual({ error: "invalid_input" });
  }
  const ok = await bodyOf(await page.request.get("/api/backlog?project=1&status=Todo&status=Review&assignee=none"));
  expect(ok.status, ok.text).toBe(200);
  expect(ok.json).toMatchObject({ filter: { statuses: ["Todo", "Review"], unassigned: true, view: null } });
  expect((ok.json as { rows: Array<{ id: string }> }).rows.map((r) => r.id)).toEqual(["I_A", "I_D", "I_F"]);

  const bad: unknown[] = [
    { project: 1 },
    { project: 1, statuses: "Todo" },
    { project: 1, statuses: Array.from({ length: 51 }, (_, i) => `S${i}`) },
    { project: 1, statuses: [long] },
    { project: 0, statuses: ["Todo"] },
  ];
  for (const data of bad) {
    const res = await putClaimable(page.request, data);
    expect(res.status, `PUT ${JSON.stringify(data).slice(0, 80)}: ${res.text}`).toBe(400);
    expect(res.json).toEqual({ error: "invalid_input" });
  }
  const missing = await putClaimable(page.request, { project: 9, statuses: ["Todo"] });
  expect(missing.status, missing.text).toBe(404);
  expect(missing.json).toEqual({ error: "project_not_found" });
});
