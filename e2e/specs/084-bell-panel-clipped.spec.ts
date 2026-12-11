// @story: 084
// Bugfix: ở cửa sổ rộng, khung thông báo của chuông (360px, mở từ mép phải sidebar 240px) bị sidebar cắt
// (sidebar `overflow-y: auto` từ 049) nên phần tràn sang vùng nội dung trông như nằm sau nội dung trang.
import { test, expect, type Harness, type SeedIssue } from "../support/harness";
import type { Page } from "@playwright/test";

const NOW = "2026-12-01T03:00:00Z";
const T10 = { timeout: 10_000 };

test.use({ timezoneId: "Asia/Ho_Chi_Minh" });

/** Body dài để trang cuộn được (AC-2). */
const LONG_BODY = Array.from({ length: 80 }, (_, i) => `段落${i + 1}です。`).join("\n\n");

function issue(nodeId: string, number: number, body = "ログイン後に画面が白くなります。"): SeedIssue {
  return {
    nodeId,
    repo: "acme/web",
    number,
    url: `https://ghes.example/acme/web/issues/${number}`,
    title: `課題${number}`,
    body,
    assignees: [],
    updatedAt: NOW,
    comments: [],
  };
}

/** Hai issue mới đã dịch: chuông có 2 mục chưa đọc. */
async function seedUnread(harness: Harness) {
  await harness.setClock(NOW);
  await harness.seedIssues([]);
  await harness.runPoll();
  await harness.seedIssues([issue("I_A", 12), issue("I_LONG", 13, LONG_BODY)]);
  await harness.runPoll();
  await harness.runTranslation();
}

async function gotoPath(page: Page, path: string) {
  await page.clock.setFixedTime(NOW);
  await page.goto(path);
}

const bell = (page: Page) => page.getByTestId("bell");
const bellPanel = (page: Page) => page.getByTestId("bell-panel");

async function openBell(page: Page) {
  await expect(page.getByTestId("bell-count")).toHaveText("2", T10);
  await bell(page).click();
  await expect(bellPanel(page)).toBeVisible();
  await expect(page.getByTestId("bell-item")).toHaveCount(2, T10);
}

/** Phần tử trên cùng tại điểm (x, y) có thuộc khung thông báo không; kèm mô tả để in khi đỏ. Không cuộn trang. */
async function hitsPanel(page: Page, x: number, y: number): Promise<string> {
  return page.evaluate(([px, py]) => {
    const el = document.elementFromPoint(px, py);
    const panel = document.querySelector('[data-testid="bell-panel"]');
    if (el && panel && panel.contains(el)) return "panel";
    if (!el) return "none";
    const tid = el.closest("[data-testid]")?.getAttribute("data-testid") ?? "";
    return `${el.tagName.toLowerCase()}${tid ? `[${tid}]` : ""}`;
  }, [x, y] as const);
}

/** Các điểm trong khung: góc trái-trên, giữa, phần nằm ngoài sidebar, góc phải-dưới (cách mép 12px). */
async function expectPanelOnTop(page: Page) {
  const p = await bellPanel(page).boundingBox();
  expect(p).not.toBeNull();
  const vw = page.viewportSize()!.width;
  expect(p!.x).toBeGreaterThanOrEqual(0);
  expect(p!.x + p!.width).toBeLessThanOrEqual(vw);
  const points: Array<[string, number, number]> = [
    ["trái-trên", p!.x + 12, p!.y + 12],
    ["giữa", p!.x + p!.width / 2, p!.y + p!.height / 2],
    ["phải-dưới", p!.x + p!.width - 12, p!.y + p!.height - 12],
  ];
  const sidebar = await page.getByTestId("app-sidebar").boundingBox();
  const sidebarRight = sidebar!.x + sidebar!.width;
  if (p!.x + p!.width > sidebarRight + 40) points.push(["ngoài sidebar", sidebarRight + 24, p!.y + 24]);
  const hits = [];
  for (const [name, x, y] of points) hits.push(`${name}=${await hitsPanel(page, x, y)}`);
  expect(hits.join(" "), `điểm trên cùng (khung ${Math.round(p!.x)},${Math.round(p!.y)} ${Math.round(p!.width)}×${Math.round(p!.height)}, sidebar phải ${Math.round(sidebarRight)})`).toBe(
    points.map(([name]) => `${name}=panel`).join(" "),
  );
}

test("AC-1 Cửa sổ rộng: khung thông báo nằm trên nội dung trang, không bị sidebar cắt", async ({ page, harness }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await seedUnread(harness);
  await gotoPath(page, "/");
  await openBell(page);

  const p = await bellPanel(page).boundingBox();
  const sidebar = await page.getByTestId("app-sidebar").boundingBox();
  // Khung rộng hơn sidebar nên phải tràn sang vùng nội dung, phần tràn vẫn nhìn thấy và bấm được.
  expect(p!.x + p!.width).toBeGreaterThan(sidebar!.x + sidebar!.width + 40);
  await expectPanelOnTop(page);

  // Mở khung không làm sidebar sinh thanh cuộn ngang.
  const sidebarOverflow = await page.getByTestId("app-sidebar").evaluate((el) => ({ sw: el.scrollWidth, cw: el.clientWidth, sl: el.scrollLeft }));
  expect(sidebarOverflow.sl).toBe(0);
  expect(sidebarOverflow.sw).toBeLessThanOrEqual(sidebarOverflow.cw);
});

test("AC-2 Cửa sổ rộng: trang đã cuộn thì khung vẫn mở ngay dưới chuông", async ({ page, harness }) => {
  await page.setViewportSize({ width: 1280, height: 600 });
  await seedUnread(harness);
  await gotoPath(page, `/issues/${encodeURIComponent("I_LONG")}`);
  await expect(page.locator('[data-testid="content"][data-kind="body"]').first()).toContainText("段落80です。", T10);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);

  // Trang issue đã mở I_LONG nên còn 1 mục chưa đọc.
  await expect(page.getByTestId("bell-count")).toHaveText("1", T10);
  await bell(page).click();
  await expect(bellPanel(page)).toBeVisible();
  await expect(page.getByTestId("bell-item")).toHaveCount(1, T10);

  const b = await bell(page).boundingBox();
  const p = await bellPanel(page).boundingBox();
  expect(p!.y).toBeGreaterThan(b!.y + b!.height - 1);
  expect(p!.y).toBeLessThan(b!.y + b!.height + 16);
  expect(Math.abs(p!.x - b!.x)).toBeLessThanOrEqual(2);
  await expectPanelOnTop(page);
});

test("AC-3 Cửa sổ hẹp (chặn hồi quy): khung dưới chuông, trong khung nhìn, không làm trang tràn ngang", async ({ page, harness }) => {
  await page.setViewportSize({ width: 720, height: 900 });
  await seedUnread(harness);
  await gotoPath(page, "/");
  await openBell(page);

  const b = await bell(page).boundingBox();
  const p = await bellPanel(page).boundingBox();
  expect(p!.y).toBeGreaterThan(b!.y + b!.height - 1);
  await expectPanelOnTop(page);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  expect(overflow).toBe(false);
});

test("AC-4 Chặn hồi quy: bàn phím vào khung bằng Tab, Escape đóng và trả focus, bấm ra ngoài thì đóng", async ({ page, harness }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await seedUnread(harness);
  await gotoPath(page, "/");
  await expect(page.getByTestId("bell-count")).toHaveText("2", T10);

  await bell(page).focus();
  await page.keyboard.press("Enter");
  await expect(bellPanel(page)).toBeVisible();
  await expect(page.getByTestId("bell-item")).toHaveCount(2, T10);
  await page.keyboard.press("Tab");
  await expect(page.getByTestId("bell-mark-all-read")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(bellPanel(page)).toBeHidden();
  await expect(bell(page)).toBeFocused();

  await bell(page).click();
  await expect(bellPanel(page)).toBeVisible();
  // Bấm vào một mục trong khung (phần nằm trên vùng nội dung) thì đi tới issue đó.
  await page.locator('[data-testid="bell-item"][data-issue-id="I_A"]').click();
  await expect(page).toHaveURL(/\/issues\/I_A$/);
  await expect(bellPanel(page)).toBeHidden();

  await bell(page).click();
  await expect(bellPanel(page)).toBeVisible();
  // Bấm ra ngoài khung (tên app ở đầu sidebar, không phải liên kết) thì khung đóng.
  await page.getByTestId("app-sidebar").getByText("Bridge Tools").click();
  await expect(bellPanel(page)).toBeHidden();
});
