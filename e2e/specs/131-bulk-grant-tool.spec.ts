// @story: 131
import { test, expect, type Harness } from "../support/harness";
import type { Browser, BrowserContext, Locator, Page } from "@playwright/test";

const T0 = "2026-12-10T01:00:00Z";
const T10 = { timeout: 10_000 };
const P1 = { owner: "fake", number: 1 };
const P2 = { owner: "fake", number: 2 };
const TITLE_1 = "Fake Project";
const TITLE_2 = "Bảng thứ hai";

const ADMIN = "fake-user";
const M_NAME = "Octo-Cat";
const M_PASSWORD = "member-pass-123";
const N_NAME = "other-user";
const K_NAME = "Khoa-K";

async function twoProjects(harness: Harness) {
  await harness.setClock(T0);
  await harness.setProjects([P1, P2]);
  await harness.seedBoard({ project: P1, title: TITLE_1, issues: [] });
  await harness.seedBoard({ project: P2, title: TITLE_2, issues: [] });
  await harness.runPoll();
}

async function seedMemberM(harness: Harness) {
  await harness.createAccount({ username: M_NAME, password: M_PASSWORD, role: "member" });
  await harness.setAccess(M_NAME, [{ tool: "translator", projects: ["org:fake/1"] }]);
}

async function seedMemberN(harness: Harness) {
  await harness.createAccount({ username: N_NAME, password: "other-pass-1234", role: "member" });
  await harness.setAccess(N_NAME, [{ tool: "translator", projects: ["org:fake/1"] }, { tool: "worklog-assistant" }]);
}

type MemberApi = { id: number; username: string; access: { kind: string; tools?: Array<{ tool: string; projects: Array<{ id: string }> }> } };

async function members(page: Page): Promise<MemberApi[]> {
  const res = await page.request.get("/api/admin/members");
  expect(res.ok()).toBe(true);
  return ((await res.json()) as { members: MemberApi[] }).members;
}

async function memberId(page: Page, username: string): Promise<number> {
  const found = (await members(page)).find((m) => m.username === username);
  expect(found).toBeTruthy();
  return found!.id;
}

async function seedLockedK(harness: Harness, page: Page) {
  await harness.createAccount({ username: K_NAME, password: "khoa-pass-1234", role: "member" });
  await harness.setAccess(K_NAME, [{ tool: "translator", projects: ["org:fake/1"] }]);
  const res = await page.request.post(`/api/admin/members/${await memberId(page, K_NAME)}/lock`, { data: {} });
  expect(res.ok()).toBe(true);
}

/** Quyền đã lưu của một người qua API admin: tool → id board. */
async function grantsOf(page: Page, username: string): Promise<Record<string, string[]>> {
  const m = (await members(page)).find((x) => x.username === username)!;
  return Object.fromEntries((m.access.tools ?? []).map((t) => [t.tool, t.projects.map((p) => p.id)]));
}

function row(page: Page, username: string): Locator {
  return page
    .getByTestId("member-row")
    .filter({ has: page.getByTestId("member-username").filter({ hasText: new RegExp(`^${username}$`) }) });
}

function memberOption(dialog: Locator, username: string): Locator {
  return dialog.getByTestId("member-bulk-member-option").filter({ hasText: new RegExp(`^\\s*${username}`) });
}

async function openBulk(page: Page): Promise<Locator> {
  await page.goto("/admin/members");
  await page.getByTestId("member-bulk-open").click();
  const dialog = page.getByTestId("member-bulk-dialog");
  await expect(dialog).toBeVisible(T10);
  await expect(dialog.getByTestId("member-bulk-tool-option").first()).toBeVisible(T10);
  return dialog;
}

async function pageAs(browser: Browser, harness: Harness, baseURL: string, username: string): Promise<{ ctx: BrowserContext; page: Page }> {
  const s = await harness.createSession(username);
  const ctx = await browser.newContext({ baseURL });
  await ctx.addCookies([{ name: s.cookieName, value: s.token, url: baseURL }]);
  return { ctx, page: await ctx.newPage() };
}

test("AC-1 E2E: cấp thêm board cho nhiều member, quyền cũ giữ nguyên", async ({ page, harness }) => {
  await twoProjects(harness);
  await seedMemberM(harness);
  await seedMemberN(harness);

  const dialog = await openBulk(page);
  const save = dialog.getByTestId("member-bulk-save");
  await expect(save).toBeDisabled();
  await dialog.getByTestId("member-bulk-tool-option").filter({ hasText: "Issue Translator" }).getByRole("radio").check();
  await expect(dialog.getByTestId("member-bulk-project-option")).toHaveCount(2);
  await expect(save).toBeDisabled();

  await memberOption(dialog, M_NAME).getByRole("checkbox").check();
  await memberOption(dialog, N_NAME).getByRole("checkbox").check();
  await expect(save).toBeDisabled();
  await dialog.getByTestId("member-bulk-project-option").filter({ hasText: TITLE_2 }).getByRole("checkbox").check();
  await expect(save).toBeEnabled();
  await save.click();

  await expect(dialog).toBeHidden(T10);
  await expect(page.getByTestId("member-bulk-result")).toContainText("Đã cấp thêm Issue Translator cho 2 người.", T10);
  for (const name of [M_NAME, N_NAME]) {
    const access = row(page, name).getByTestId("member-access");
    await expect(access).toContainText(TITLE_1, T10);
    await expect(access).toContainText(TITLE_2);
  }
  await expect(row(page, N_NAME).getByTestId("member-access")).toContainText("Worklog Assistant");

  expect(await grantsOf(page, M_NAME)).toEqual({ translator: ["org:fake/1", "org:fake/2"] });
  expect(await grantsOf(page, N_NAME)).toEqual({ translator: ["org:fake/1", "org:fake/2"], "worklog-assistant": [] });
});

test("AC-2 E2E: tool không theo board, người đã có thì không đổi", async ({ page, harness }) => {
  await twoProjects(harness);
  await seedMemberM(harness);
  await seedMemberN(harness);

  const dialog = await openBulk(page);
  await dialog.getByTestId("member-bulk-tool-option").filter({ hasText: "Worklog Assistant" }).getByRole("radio").check();
  await expect(dialog.getByTestId("member-bulk-project-option")).toHaveCount(0);
  await expect(memberOption(dialog, N_NAME).getByTestId("member-bulk-member-has")).toHaveText("Đã có");
  await expect(memberOption(dialog, M_NAME).getByTestId("member-bulk-member-has")).toHaveCount(0);

  await memberOption(dialog, M_NAME).getByRole("checkbox").check();
  await memberOption(dialog, N_NAME).getByRole("checkbox").check();
  await dialog.getByTestId("member-bulk-save").click();

  await expect(dialog).toBeHidden(T10);
  const result = page.getByTestId("member-bulk-result");
  await expect(result).toContainText("Đã cấp thêm Worklog Assistant cho 1 người.", T10);
  await expect(result).toContainText("1 người đã có sẵn quyền này.");
  await expect(row(page, M_NAME).getByTestId("member-access")).toContainText("Worklog Assistant", T10);
  await expect(row(page, M_NAME).getByTestId("member-access")).toContainText(TITLE_1);
  expect(await grantsOf(page, M_NAME)).toEqual({ translator: ["org:fake/1"], "worklog-assistant": [] });

  await page.getByTestId("member-bulk-result-close").click();
  await expect(result).toHaveCount(0);
});

test("AC-3 E2E: không có admin và tài khoản đang khoá", async ({ page, harness }) => {
  await twoProjects(harness);
  await seedMemberM(harness);
  await seedMemberN(harness);
  await seedLockedK(harness, page);

  const dialog = await openBulk(page);
  const options = dialog.getByTestId("member-bulk-member-option");
  await expect(options).toHaveCount(2);
  await expect(memberOption(dialog, M_NAME)).toHaveCount(1);
  await expect(memberOption(dialog, N_NAME)).toHaveCount(1);
  await expect(memberOption(dialog, ADMIN)).toHaveCount(0);
  await expect(memberOption(dialog, K_NAME)).toHaveCount(0);
  for (const box of await options.getByRole("checkbox").all()) await expect(box).not.toBeChecked();
  for (const radio of await dialog.getByTestId("member-bulk-tool-option").getByRole("radio").all()) await expect(radio).not.toBeChecked();

  const all = dialog.getByTestId("member-bulk-select-all").getByRole("checkbox");
  await all.check();
  for (const box of await options.getByRole("checkbox").all()) await expect(box).toBeChecked();
  await all.uncheck();
  for (const box of await options.getByRole("checkbox").all()) await expect(box).not.toBeChecked();
  await dialog.getByTestId("member-bulk-cancel").click();
  await expect(dialog).toBeHidden();

  const adminId = await memberId(page, ADMIN);
  const kId = await memberId(page, K_NAME);
  const res = await page.request.post("/api/admin/members/grants", { data: { tool: "worklog-assistant", userIds: [adminId, kId] } });
  expect(res.status()).toBe(200);
  expect((await res.json()).results).toEqual([
    { userId: adminId, outcome: "skipped_admin" },
    { userId: kId, outcome: "skipped_locked" },
  ]);
  expect(await grantsOf(page, K_NAME)).toEqual({ translator: ["org:fake/1"] });
});

test("AC-4 E2E: chỉ admin", async ({ page, harness, browser, baseURL }) => {
  await twoProjects(harness);
  await seedMemberM(harness);
  await seedMemberN(harness);
  const nId = await memberId(page, N_NAME);
  const member = await pageAs(browser, harness, baseURL!, M_NAME);

  const res = await member.page.request.post("/api/admin/members/grants", { data: { tool: "translator", projects: ["org:fake/2"], userIds: [nId] } });
  expect(res.status()).toBe(403);
  await member.ctx.close();
  expect(await grantsOf(page, N_NAME)).toEqual({ translator: ["org:fake/1"], "worklog-assistant": [] });
});

test("AC-5 E2E: không có member nào để cấp thì không có nút", async ({ page, harness }) => {
  await twoProjects(harness);
  await seedLockedK(harness, page);

  await page.goto("/admin/members");
  await expect(page.getByTestId("member-row")).toHaveCount(2, T10);
  await expect(page.getByTestId("member-bulk-open")).toHaveCount(0);
});

test("AC-6 E2E: lỗi đầu vào", async ({ page, harness }) => {
  await twoProjects(harness);
  await seedMemberM(harness);
  const mId = await memberId(page, M_NAME);

  const cases: Array<[unknown, string]> = [
    [{ tool: "translator", userIds: [mId] }, "projects_required"],
    [{ tool: "translator", projects: [], userIds: [mId] }, "projects_required"],
    [{ tool: "translator", projects: ["org:fake/9"], userIds: [mId] }, "project_not_found"],
    [{ tool: "translator", projects: ["org:fake/2"], userIds: [] }, "invalid_input"],
  ];
  for (const [data, error] of cases) {
    const res = await page.request.post("/api/admin/members/grants", { data });
    expect(res.status()).toBe(400);
    expect((await res.json()).error).toBe(error);
  }
  expect(await grantsOf(page, M_NAME)).toEqual({ translator: ["org:fake/1"] });
});
