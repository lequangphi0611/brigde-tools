// @story: 024
import { test, expect, type Harness, type SeedIssue } from "../support/harness";
import type { Locator, Page } from "@playwright/test";

const NOW = "2026-12-01T03:00:00Z";

/** Ba dòng nối bằng xuống dòng đơn: một "\n" và một "\r\n" (body tạo trên web GitHub dùng CRLF). */
const BODY = "ログインできません。\n再起動しても同じです。\r\nよろしくお願いします。";
const COMMENT = "再現しました。\n環境は Windows です。";
const STRUCTURED = "一段落目です。\n\n二段落目です。\n\n```\nnpm install\nnpm start\n```";

function issue(nodeId: string, number: number, body: string, comments: SeedIssue["comments"] = []): SeedIssue {
  return {
    nodeId,
    repo: "acme/web",
    number,
    url: `https://ghes.example/acme/web/issues/${number}`,
    title: "改行テスト",
    body,
    assignees: [],
    updatedAt: NOW,
    comments,
  };
}

/** "issue mới": BASELINE rỗng rồi phát hiện issue, dịch xong. */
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

const block = (page: Page, kind: "body" | "comment"): Locator => page.locator(`[data-testid="content"][data-kind="${kind}"]`).first();
const columns = (b: Locator): Array<[string, Locator]> => [
  ["ja", b.getByTestId("content-ja")],
  ["vi", b.getByTestId("content-vi")],
];

/** Các dòng nằm trong cùng một <p>, giữa hai dòng liền nhau có một <br>. */
async function expectLinesSplitByBr(col: Locator, lines: string[]) {
  const p = col.locator("p", { hasText: lines[0] }).first();
  await expect(p).toBeVisible();
  for (const line of lines) await expect(p).toContainText(line);
  await expect(p.locator("br")).toHaveCount(lines.length - 1);
  // Mỗi dòng hiển thị ở một hàng riêng: inner text tách bằng xuống dòng.
  const rendered = (await p.innerText()).split("\n").map((s) => s.trim()).filter(Boolean);
  expect(rendered).toHaveLength(lines.length);
}

test("AC-1 Xuống dòng đơn trong body (\\n và \\r\\n) hiển thị thành dòng mới ở cả cột Nhật và cột Việt", async ({ page, harness }) => {
  await seedTranslated(harness, [issue("I_BR", 31, BODY)]);
  await openIssue(page, "I_BR");

  const body = block(page, "body");
  for (const [, col] of columns(body)) {
    await expectLinesSplitByBr(col, ["ログインできません。", "再起動しても同じです。", "よろしくお願いします。"]);
  }
});

test("AC-2 Comment có xuống dòng đơn cũng hiển thị thành dòng mới ở cả hai cột", async ({ page, harness }) => {
  await seedTranslated(harness, [
    issue("I_BRC", 32, "本文です。", [{ nodeId: "C_BR", author: "tanaka", body: COMMENT, createdAt: NOW, updatedAt: NOW }]),
  ]);
  await openIssue(page, "I_BRC");

  const comment = block(page, "comment");
  for (const [, col] of columns(comment)) {
    await expectLinesSplitByBr(col, ["再現しました。", "環境は Windows です。"]);
  }
});

test("AC-3 Dòng trống vẫn tách đoạn, khối code giữ nguyên xuống dòng và không có <br>", async ({ page, harness }) => {
  await seedTranslated(harness, [issue("I_BRS", 33, STRUCTURED)]);
  await openIssue(page, "I_BRS");

  const body = block(page, "body");
  for (const [, col] of columns(body)) {
    await expect(col.locator("p", { hasText: "一段落目です。" })).toHaveCount(1);
    await expect(col.locator("p", { hasText: "二段落目です。" })).toHaveCount(1);
    await expect(col.locator("p", { hasText: "一段落目です。" }).locator("br")).toHaveCount(0);
    const code = col.locator("pre code");
    await expect(code).toHaveCount(1);
    await expect(code.locator("br")).toHaveCount(0);
    expect(await code.textContent()).toBe("npm install\nnpm start\n");
  }
});
