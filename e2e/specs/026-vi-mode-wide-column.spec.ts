// @story: 026
import { test, expect, type Harness, type SeedIssue } from "../support/harness";
import type { Locator, Page } from "@playwright/test";

const NOW = "2026-12-01T03:00:00Z";
const LONG = "ログイン後に画面が白くなり、再起動しても同じ症状が続きます。".repeat(12);

function issue(): SeedIssue {
  return {
    nodeId: "I_W",
    repo: "acme/web",
    number: 41,
    url: "https://ghes.example/acme/web/issues/41",
    title: "画面幅テスト",
    body: LONG,
    assignees: [],
    updatedAt: NOW,
    comments: [{ nodeId: "C_W", author: "tanaka", body: LONG, createdAt: NOW, updatedAt: NOW }],
  };
}

async function seedTranslated(harness: Harness) {
  await harness.setClock(NOW);
  await harness.seedIssues([]);
  await harness.runPoll();
  await harness.seedIssues([issue()]);
  await harness.runPoll();
  await harness.runTranslation();
}

async function openIssue(page: Page) {
  await page.setViewportSize({ width: 1600, height: 1000 });
  await page.clock.setFixedTime(NOW);
  await page.goto("/issues/I_W");
  await expect(page.getByTestId("issue-page")).toBeVisible();
}

const block = (page: Page, kind: "title" | "body" | "comment"): Locator => page.locator(`[data-testid="content"][data-kind="${kind}"]`).first();

/** Bề rộng (px) của `n` ch trong font của cột Việt. */
async function chPx(col: Locator, n: number): Promise<number> {
  return col.evaluate((el, count) => {
    const probe = document.createElement("div");
    probe.style.width = `${count}ch`;
    probe.style.position = "absolute";
    probe.style.visibility = "hidden";
    el.appendChild(probe);
    const w = probe.getBoundingClientRect().width;
    probe.remove();
    return w;
  }, n);
}

async function width(l: Locator): Promise<number> {
  const b = await l.boundingBox();
  expect(b).toBeTruthy();
  return b?.width ?? 0;
}

async function right(l: Locator): Promise<number> {
  const b = await l.boundingBox();
  expect(b).toBeTruthy();
  return (b?.x ?? 0) + (b?.width ?? 0);
}

test("AC-1 Chỉ tiếng Việt: khối chưa mở bản gốc dùng cột Việt rộng tới 120ch", async ({ page, harness }) => {
  await seedTranslated(harness);
  await openIssue(page);
  await page.getByRole("button", { name: "Chỉ tiếng Việt" }).click();
  await expect(page.getByTestId("issue-page")).toHaveAttribute("data-view-mode", "vi");

  // (192) Đã dịch xong thì không có khối "Tiêu đề".
  for (const kind of ["body", "comment"] as const) {
    const b = block(page, kind);
    await expect(b).toHaveAttribute("data-ja-open", "false");
    const col = b.getByTestId("content-vi");
    const w = await width(col);
    const narrow = await chPx(col, 72);
    const wide = await chPx(col, 120);
    expect(w, `${kind}: rộng hơn 72ch rõ rệt`).toBeGreaterThan(narrow * 1.3);
    expect(w, `${kind}: không quá 120ch`).toBeLessThanOrEqual(wide + 1);
    expect(w, `${kind}: không tràn khối`).toBeLessThanOrEqual((await width(b)) + 0.5);
  }
});

test("AC-2 Chỉ tiếng Việt: mở bản gốc thì khối chia đôi Việt | Nhật", async ({ page, harness }) => {
  await seedTranslated(harness);
  await openIssue(page);
  await page.getByRole("button", { name: "Chỉ tiếng Việt" }).click();
  const b = block(page, "body");
  await b.getByTestId("content-toggle-ja").click();
  await expect(b).toHaveAttribute("data-ja-open", "true");
  const viW = await width(b.getByTestId("content-vi"));
  const jaW = await width(b.getByTestId("content-ja"));
  expect(Math.abs(viW - jaW)).toBeLessThanOrEqual(2);
});

test("AC-3 Song song: cột Việt và cột Nhật chia đôi như trước", async ({ page, harness }) => {
  await seedTranslated(harness);
  await openIssue(page);
  await page.getByRole("button", { name: "Song song" }).click();
  await expect(page.getByTestId("issue-page")).toHaveAttribute("data-view-mode", "parallel");
  const b = block(page, "body");
  const col = b.getByTestId("content-vi");
  const jaW = await width(b.getByTestId("content-ja"));
  const viW = await width(col);
  // Cột Việt vẫn giữ trần đọc 72ch trong ô của nó (không bị nới như chế độ Chỉ tiếng Việt).
  expect(viW).toBeLessThanOrEqual((await chPx(col, 72)) + 1);
  expect(jaW).toBeGreaterThan(0);
});

test("AC-4 Chỉ tiếng Việt: nút \"Xem bản gốc\" ở mép phải khối, dù đóng hay mở", async ({ page, harness }) => {
  await seedTranslated(harness);
  await openIssue(page);
  await page.getByRole("button", { name: "Chỉ tiếng Việt" }).click();
  const closed = block(page, "comment");
  const opened = block(page, "body");
  await opened.getByTestId("content-toggle-ja").click();
  await expect(opened).toHaveAttribute("data-ja-open", "true");
  await expect(closed).toHaveAttribute("data-ja-open", "false");
  const rClosed = await right(closed.getByTestId("content-toggle-ja"));
  const rOpened = await right(opened.getByTestId("content-toggle-ja"));
  expect(Math.abs(rClosed - rOpened)).toBeLessThanOrEqual(1);
  expect(Math.abs(rClosed - (await right(closed)))).toBeLessThanOrEqual(1);
});
