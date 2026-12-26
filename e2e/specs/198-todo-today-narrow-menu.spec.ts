// @story: 198
// Dưới 900px nút ⋯ của dải Hôm nay sát mép phải; từ 900px danh sách vẫn ở nửa trái (AC-1, AC-2).
import { test, expect, type Harness } from "../support/harness";
import type { APIRequestContext, Page } from "@playwright/test";

const T10 = { timeout: 10_000 };
const DAY0 = "2026-12-01";
const DAY1 = "2026-12-02";
const LONG = "Rà lại toàn bộ tài liệu cài đặt cho nhóm mới trước buổi họp cuối tuần này";

let keySeq = 0;
const clientKey = () => (Date.now().toString(16) + (++keySeq).toString(16).padStart(8, "0")).padStart(32, "0");
const setVn = (harness: Harness, day: string) => harness.setClock(new Date(`${day}T10:00:00+07:00`).toISOString());

async function send(api: APIRequestContext, method: "post" | "put", path: string, data: object): Promise<{ id: number }> {
  const res = await api[method](path, { data });
  expect(res.ok(), `${method} ${path}: ${res.status()}`).toBe(true);
  return method === "post" ? ((await res.json()) as { id: number }) : { id: 0 };
}
const addTask = async (api: APIRequestContext, stickyId: number, title: string) =>
  (await send(api, "post", `/api/todo/stickies/${stickyId}/tasks`, { title, clientKey: clientKey() })).id;
const choose = (api: APIRequestContext, day: string, id: number) =>
  send(api, "put", "/api/todo/today/item", { day, item: { kind: "task", id }, chosen: true });

/** Hai việc tên ngắn ở Hôm nay; `previous`: thêm một việc hôm trước còn dở. Trả về id của sticky. */
async function seed(harness: Harness, api: APIRequestContext, previous: boolean): Promise<number> {
  await setVn(harness, DAY0);
  const sticky = (await send(api, "post", "/api/todo/stickies", { name: "Việc chung", color: 1, clientKey: clientKey() })).id;
  if (previous) await choose(api, DAY0, await addTask(api, sticky, "Việc hôm trước"));
  await setVn(harness, DAY1);
  for (const title of ["Việc A", "Việc B"]) await choose(api, DAY1, await addTask(api, sticky, title));
  return sticky;
}

async function openAt(page: Page, width: number, rows: number) {
  await page.setViewportSize({ width, height: 800 });
  await page.goto("/todo");
  await expect(page.getByTestId("todo-today-item")).toHaveCount(rows, T10);
}

/** Mép phải của dải và của từng nút ⋯, px. */
const edges = (page: Page) =>
  page.getByTestId("todo-today").evaluate((strip) => ({
    strip: strip.getBoundingClientRect().right,
    more: [...strip.querySelectorAll('[data-testid="todo-today-actions"]')].map((el) => el.getBoundingClientRect().right),
  }));

for (const previous of [false, true]) {
  for (const width of [320, 375, 720, 899]) {
    test(`AC-1 Nút ⋯ ở mép phải trên màn hẹp (${width}px, ${previous ? "có" : "không có"} việc hôm trước)`, async ({ page, harness }) => {
      const sticky = await seed(harness, page.request, previous);
      await openAt(page, width, 2);
      if (previous) await expect(page.getByTestId("todo-today-previous-item")).toHaveCount(1);
      const before = await edges(page);
      expect(before.more).toHaveLength(2);
      for (const right of before.more) expect(Math.abs(before.strip - right), "⋯ cách mép phải của dải").toBeLessThanOrEqual(1);

      await choose(page.request, DAY1, await addTask(page.request, sticky, LONG));
      await openAt(page, width, 3);
      const after = await edges(page);
      expect(after.more).toHaveLength(3);
      for (const right of after.more) expect(Math.abs(right - before.more[0]!), "⋯ không đổi vị trí ngang").toBeLessThanOrEqual(1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), "trang không cuộn ngang").toBeLessThanOrEqual(0);
    });
  }
}

for (const width of [900, 1280]) {
  test(`AC-2 Màn rộng giữ nguyên hai cột (${width}px)`, async ({ page, harness }) => {
    await seed(harness, page.request, true);
    await openAt(page, width, 2);
    const strip = (await page.getByTestId("todo-today").boundingBox())!;
    const middle = strip.x + strip.width / 2;
    for (const row of await page.getByTestId("todo-today-item").all()) {
      const box = (await row.boundingBox())!;
      expect(box.x + box.width, "mục nằm ở nửa trái của dải").toBeLessThanOrEqual(middle);
      expect(middle - (box.x + box.width), "mục trải hết cột trái").toBeLessThanOrEqual(24);
    }
  });
}
