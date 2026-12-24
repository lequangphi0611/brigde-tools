// @story: 155
// Dán nhiều dòng xong thì danh sách cho thấy từ dòng đầu vừa dán (AC-1 … AC-3).
import { test, expect } from "../support/harness";
import type { APIRequestContext, Locator, Page } from "@playwright/test";

const T10 = { timeout: 10_000 };
const STICKY = "Việc chung";

let keySeq = 0;
/** Khoá phía client của dữ liệu gieo: 32 ký tự hex. */
const clientKey = () => (Date.now().toString(16) + (++keySeq).toString(16).padStart(8, "0")).padStart(32, "0");
const numbered = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => `${prefix} ${String(i + 1).padStart(2, "0")}`);

async function seed(api: APIRequestContext, titles: string[]) {
  const res = await api.post("/api/todo/stickies", { data: { name: STICKY, color: 1, clientKey: clientKey() } });
  expect(res.ok(), `tạo sticky: ${res.status()}`).toBe(true);
  const { id } = (await res.json()) as { id: number };
  for (const title of titles) {
    const saved = await api.post(`/api/todo/stickies/${id}/tasks`, { data: { title, clientKey: clientKey() } });
    expect(saved.ok(), `ghi việc "${title}": ${saved.status()}`).toBe(true);
  }
}

const quickAdd = (page: Page) => page.getByRole("textbox", { name: `Ghi việc vào ${STICKY}`, exact: true });
const tasks = (page: Page) => page.getByTestId("todo-task");
const task = (page: Page, title: string) => tasks(page).filter({ has: page.getByText(title, { exact: true }) });

async function openBoard(page: Page) {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/todo");
  await expect(page.getByTestId("todo-page")).toHaveAttribute("data-state", "ready", T10);
}
/** Dán thật qua clipboard (Ctrl+V), bấm "Thêm n việc", chờ mọi dòng lưu xong. */
async function pasteAndAdd(page: Page, titles: string[], total: number) {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.evaluate((t) => navigator.clipboard.writeText(t), titles.join("\n"));
  await quickAdd(page).focus();
  await page.keyboard.press("ControlOrMeta+V");
  await page.getByTestId("todo-paste-add").click();
  await expect(page.getByTestId("todo-paste-confirm")).toHaveCount(0);
  await expect(tasks(page)).toHaveCount(total, T10);
  await expect(page.locator('[data-testid="todo-task"][data-state="open"]')).toHaveCount(total, T10);
}
const expectWhole = (row: Locator) => expect(row).toBeInViewport({ ratio: 0.99, ...T10 });
const pageScroll = (page: Page) => page.evaluate(() => [window.scrollX, window.scrollY]);

test("AC-1 Dán nhiều dòng vào sticky trống: thấy từ dòng đầu", async ({ page, harness: _harness }) => {
  await seed(page.request, []);
  await openBoard(page);
  const pasted = numbered("Dòng dán", 40);
  await pasteAndAdd(page, pasted, 40);

  await expectWhole(task(page, pasted[0]!));
  await expectWhole(task(page, pasted[1]!));
  // Đoạn dán dài hơn sticky: dòng cuối ở dưới, có dấu hiệu còn việc.
  await expect(task(page, pasted[39]!)).not.toBeInViewport();
  await expect(page.getByTestId("todo-sticky-more")).toHaveText("Còn việc bên dưới");
  await expect(quickAdd(page)).toBeFocused();
  expect(await pageScroll(page)).toEqual([0, 0]);
});

test("AC-2 Dán đoạn dài vào sticky đã dài: dòng đầu vừa dán lên đầu danh sách", async ({ page, harness: _harness }) => {
  const old = numbered("Việc cũ", 30);
  await seed(page.request, old);
  await openBoard(page);
  const pasted = numbered("Dòng dán", 40);
  await pasteAndAdd(page, pasted, 70);

  await expectWhole(task(page, pasted[0]!));
  await expectWhole(task(page, pasted[1]!));
  await expect(task(page, old[29]!)).not.toBeInViewport({ ratio: 0.5 });
  await expect(task(page, pasted[39]!)).not.toBeInViewport();
  expect(await pageScroll(page)).toEqual([0, 0]);
});

test("AC-3 Dán đoạn ngắn vào sticky đã dài: mọi dòng vừa dán hiện trọn", async ({ page, harness: _harness }) => {
  await seed(page.request, numbered("Việc cũ", 30));
  await openBoard(page);
  const pasted = numbered("Dòng dán", 3);
  await expect(task(page, "Việc cũ 30")).not.toBeInViewport();
  await pasteAndAdd(page, pasted, 33);

  for (const title of pasted) await expectWhole(task(page, title));
  expect(await pageScroll(page)).toEqual([0, 0]);
});
