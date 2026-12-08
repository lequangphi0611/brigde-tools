// @story: 051
import { test, expect, type Harness, type SeedIssue } from "../support/harness";
import type { Locator, Page } from "@playwright/test";

const NOW = "2026-12-08T03:00:00Z";

const COLS = 8;
/** Bảng nguồn tiếng Nhật; bản dịch là bảng tiếng Việt, mỗi ô một "từ" dài (không có điểm ngắt) và tổng rộng hơn khung. */
const JA_TABLE = [
  `| ${Array.from({ length: COLS }, (_, i) => `列${i + 1}`).join(" | ")} |`,
  `| ${Array.from({ length: COLS }, () => "---").join(" | ")} |`,
  `| ${Array.from({ length: COLS }, (_, i) => `値${i + 1}`).join(" | ")} |`,
].join("\n");
const VI_WORDS = Array.from({ length: COLS }, (_, i) => `kiem_tra_dang_nhap_${i + 1}`);
const VI_TABLE = [
  `| ${Array.from({ length: COLS }, (_, i) => `Cột ${i + 1}`).join(" | ")} |`,
  `| ${Array.from({ length: COLS }, () => "---").join(" | ")} |`,
  `| ${VI_WORDS.join(" | ")} |`,
].join("\n");

const LONG_URL = `https://ghes.example/acme/web/blob/main/${"a".repeat(300)}`;
const URL_BODY = `参考: ${LONG_URL}`;

function issue(nodeId: string, number: number, body: string): SeedIssue {
  return {
    nodeId,
    repo: "acme/web",
    number,
    url: `https://ghes.example/acme/web/issues/${number}`,
    title: "表のテスト",
    body,
    assignees: [],
    updatedAt: NOW,
    comments: [],
  };
}

async function seedTranslated(harness: Harness, issues: SeedIssue[]) {
  await harness.setClock(NOW);
  await harness.seedIssues([]);
  await harness.runPoll();
  await harness.seedIssues(issues);
  await harness.runPoll();
  await harness.runTranslation();
}

async function openIssue(page: Page, id: string) {
  await page.clock.setFixedTime(NOW);
  await page.goto(`/issues/${encodeURIComponent(id)}`);
}

const viBody = (page: Page): Locator => page.locator('[data-testid="content"][data-kind="body"]').first().getByTestId("content-vi");

/** Số hàng hiển thị của chữ trong phần tử (1 = không bị bẻ). */
const textLines = (el: Locator) =>
  el.evaluate((node) => {
    const range = document.createRange();
    range.selectNodeContents(node);
    return new Set(Array.from(range.getClientRects(), (r) => Math.round(r.top))).size;
  });

test("AC-1 Bảng tiếng Việt không bẻ từ, bảng rộng thì cuộn ngang", async ({ page, harness }) => {
  await page.setViewportSize({ width: 720, height: 900 });
  await harness.setTranslationOutputs({ [JA_TABLE]: VI_TABLE });
  await seedTranslated(harness, [issue("I_TBL", 51, JA_TABLE)]);
  await openIssue(page, "I_TBL");

  const table = viBody(page).locator("table");
  await expect(table).toBeVisible();
  const cells = table.locator("td");
  await expect(cells).toHaveCount(COLS);
  for (let i = 0; i < COLS; i++) {
    await expect(cells.nth(i)).toHaveText(VI_WORDS[i]!);
    expect(await textLines(cells.nth(i)), `ô ${VI_WORDS[i]} bị bẻ giữa từ`).toBe(1);
  }
  const { scrollWidth, clientWidth } = await table.evaluate((t) => ({ scrollWidth: t.scrollWidth, clientWidth: t.clientWidth }));
  expect(scrollWidth).toBeGreaterThan(clientWidth);
});

test("AC-2 URL dài ngoài bảng vẫn xuống dòng, không làm tràn trang (chặn hồi quy)", async ({ page, harness }) => {
  await page.setViewportSize({ width: 720, height: 900 });
  await seedTranslated(harness, [issue("I_URL", 52, URL_BODY)]);
  await openIssue(page, "I_URL");

  const col = viBody(page);
  const p = col.locator("p", { hasText: "aaaa" }).first();
  await expect(p).toBeVisible();
  const colWidth = await col.evaluate((n) => n.clientWidth);
  const pWidth = await p.evaluate((n) => n.scrollWidth);
  expect(pWidth).toBeLessThanOrEqual(colWidth);
  const pageOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(pageOverflow).toBeLessThanOrEqual(0);
});
