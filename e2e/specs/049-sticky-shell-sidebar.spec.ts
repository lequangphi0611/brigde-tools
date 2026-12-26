// @story: 049
import { test, expect, type Harness, type SeedIssue } from "../support/harness";
import type { Page } from "@playwright/test";

const NOW = "2026-12-08T03:00:00Z";

/** Body dài hơn nhiều màn hình: 80 đoạn. */
const LONG_BODY = Array.from({ length: 80 }, (_, i) => `段落${i + 1}です。`).join("\n\n");

function longIssue(): SeedIssue {
  return {
    nodeId: "I_LONG",
    repo: "acme/web",
    number: 49,
    url: "https://ghes.example/acme/web/issues/49",
    title: "長い本文",
    body: LONG_BODY,
    assignees: [],
    updatedAt: NOW,
    comments: [],
  };
}

async function seedTranslated(harness: Harness) {
  await harness.setClock(NOW);
  await harness.seedIssues([]);
  await harness.runPoll();
  await harness.seedIssues([longIssue()]);
  await harness.runPoll();
  await harness.runTranslation();
}

async function openLongIssue(page: Page) {
  await page.clock.setFixedTime(NOW);
  await page.goto(`/issues/${encodeURIComponent("I_LONG")}`);
  await expect(page.locator('[data-testid="content"][data-kind="body"]').first()).toContainText("段落80です。");
}

async function scrollToBottom(page: Page) {
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
}

test("AC-1 Cửa sổ rộng: cuộn nội dung dài thì sidebar đứng yên", async ({ page, harness }) => {
  await page.setViewportSize({ width: 1280, height: 600 });
  await seedTranslated(harness);
  await openLongIssue(page);

  await scrollToBottom(page);

  const sidebar = page.getByTestId("app-sidebar");
  const box = await sidebar.boundingBox();
  expect(box).not.toBeNull();
  expect(Math.abs(box!.y)).toBeLessThanOrEqual(1);
  await expect(page.getByTestId("nav-inbox")).toBeInViewport();
});

test("AC-2 Cửa sổ hẹp giữ thanh ngang trên cùng, dính đỉnh khi cuộn (chặn hồi quy)", async ({ page, harness }) => {
  await page.setViewportSize({ width: 720, height: 900 });
  await seedTranslated(harness);
  await openLongIssue(page);

  const sidebar = page.getByTestId("app-sidebar");
  const before = await sidebar.boundingBox();
  expect(before).not.toBeNull();
  expect(before!.y).toBeLessThanOrEqual(1);
  expect(before!.height).toBeLessThanOrEqual(52.5);
  expect(before!.width).toBeGreaterThanOrEqual(719);

  await scrollToBottom(page);

  // (192) Thanh trên dính đỉnh, vẫn chỉ là một thanh mỏng.
  const after = await sidebar.boundingBox();
  expect(after).not.toBeNull();
  expect(Math.abs(after!.y)).toBeLessThanOrEqual(1);
  expect(after!.height).toBeLessThanOrEqual(52.5);
});
