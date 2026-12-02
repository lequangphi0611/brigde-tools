// @story: 007
import { test, expect, type Harness, type SeedIssue } from "../support/harness";
import type { Page } from "@playwright/test";

const NOW = "2026-12-01T03:00:00Z";
const LATER = "2026-12-01T03:10:00Z";
const BASE = "http://localhost:4317";
const PROJECT_BODY = "Issue mới · Fake Project";

test.use({ timezoneId: "Asia/Ho_Chi_Minh" });

function issue(nodeId: string, number: number, title: string, over: Partial<SeedIssue> = {}): SeedIssue {
  return {
    nodeId,
    repo: "acme/web",
    number,
    url: `https://ghes.example/acme/web/issues/${number}`,
    title,
    body: `${title}の詳細です。`,
    assignees: [],
    updatedAt: NOW,
    comments: [],
    ...over,
  };
}

const OLD = issue("I_0", 1, "古い課題");

/** Lấy mốc với các issue cũ, rồi cho `fresh` xuất hiện; poll xong và dịch xong. */
async function baselineThenAppear(harness: Harness, old: SeedIssue[], fresh: SeedIssue[]) {
  await harness.setClock(NOW);
  await harness.seedIssues(old);
  await harness.runPoll(); // BASELINE
  await harness.seedIssues([...old, ...fresh]);
  await harness.runPoll();
  await harness.runTranslation();
}

function openUrlPath(url: string): string {
  expect(url.startsWith(`${BASE}/`)).toBe(true);
  return url.slice(BASE.length);
}

async function openToast(page: Page, url: string) {
  await page.clock.setFixedTime(LATER);
  await page.goto(openUrlPath(url));
}

test("AC-1 Issue mới → đúng một toast title tiếng Việt + tên project, bấm mở trang issue", async ({ page, harness }) => {
  const title = "ログイン画面でエラーが発生する";
  const i1 = issue("I_1", 2, title);
  await baselineThenAppear(harness, [OLD], [i1]);

  const toasts = await harness.toasts();
  expect(toasts).toHaveLength(1);
  expect(toasts[0]?.title).toBe(`[vi] ${title}`);
  expect(toasts[0]?.body).toBe(PROJECT_BODY);
  expect(toasts[0]?.openUrl).toBe(`${BASE}/issues/${encodeURIComponent(i1.nodeId)}`);

  await openToast(page, toasts[0]?.openUrl ?? "");
  await expect(page.getByTestId("issue-title-vi")).toHaveText(`[vi] ${title}`);
  await expect(page.getByTestId("issue-title-ja")).toHaveText(title);
});

test("AC-2 Issue cũ (lấy mốc) và issue mới đã đóng không có toast", async ({ harness }) => {
  const closed = issue("I_2", 3, "完了済みの課題", { state: "CLOSED" });
  await harness.setClock(NOW);
  await harness.seedIssues([OLD, closed]);
  await harness.runPoll(); // BASELINE
  await harness.runTranslation();
  expect(await harness.toasts()).toEqual([]);

  const closedNew = issue("I_3", 4, "新しいが閉じた課題", { state: "CLOSED", updatedAt: LATER });
  await harness.setClock(LATER);
  await harness.seedIssues([OLD, closed, closedNew]);
  await harness.runPoll();
  await harness.runTranslation();
  expect(await harness.toasts()).toEqual([]);

  // Đối chứng: cùng đường ống, issue mới đang mở thì có toast (và chỉ nó).
  const open = issue("I_OPEN", 5, "開いている新しい課題", { updatedAt: LATER });
  await harness.seedIssues([OLD, closed, closedNew, open]);
  await harness.runPoll();
  await harness.runTranslation();
  const toasts = await harness.toasts();
  expect(toasts.map((t) => t.title)).toEqual(["[vi] 開いている新しい課題"]);
});

test("AC-3 Sửa issue sau khi đã báo → dịch lại, không toast lại", async ({ page, harness }) => {
  const i1 = issue("I_1", 2, "ログイン画面でエラーが発生する");
  await baselineThenAppear(harness, [OLD], [i1]);
  const before = await harness.toasts();
  expect(before).toHaveLength(1);

  await harness.setClock(LATER);
  await harness.seedIssues([OLD, issue("I_1", 2, "修正後のタイトル", { body: "修正後の本文です。", updatedAt: LATER })]);
  await harness.runPoll();
  await harness.runTranslation();

  await openToast(page, before[0]?.openUrl ?? "");
  await expect(page.getByTestId("issue-title-vi")).toHaveText("[vi] 修正後のタイトル");
  expect(await harness.toasts()).toEqual(before);
});

test("AC-4 Node id có ký tự đặc biệt", async ({ page, harness }) => {
  const i = issue("MDU6SXNzdWUx+/=", 6, "特殊なIDの課題");
  await baselineThenAppear(harness, [OLD], [i]);
  const toasts = await harness.toasts();
  expect(toasts).toHaveLength(1);
  expect(toasts[0]?.openUrl).toBe(`${BASE}/issues/MDU6SXNzdWUx%2B%2F%3D`);

  await openToast(page, toasts[0]?.openUrl ?? "");
  await expect(page.getByTestId("issue-title-vi")).toHaveText("[vi] 特殊なIDの課題");
});

test("AC-5 Hai issue mới cùng chu kỳ → hai toast riêng", async ({ harness }) => {
  const i4 = issue("I_4", 7, "一つ目の新しい課題");
  const i5 = issue("I_5", 8, "二つ目の新しい課題");
  await baselineThenAppear(harness, [OLD], [i4, i5]);

  const toasts = await harness.toasts();
  expect(toasts).toHaveLength(2);
  const byUrl = new Map(toasts.map((t) => [t.openUrl, t.title]));
  expect(byUrl.get(`${BASE}/issues/${encodeURIComponent(i4.nodeId)}`)).toBe("[vi] 一つ目の新しい課題");
  expect(byUrl.get(`${BASE}/issues/${encodeURIComponent(i5.nodeId)}`)).toBe("[vi] 二つ目の新しい課題");
});

test("AC-6 Issue mới dịch lỗi hẳn → không toast", async ({ page, harness }) => {
  await harness.setClock(NOW);
  await harness.seedIssues([OLD]);
  await harness.runPoll(); // BASELINE
  const i6 = issue("I_6", 9, "翻訳に失敗する課題");
  await harness.seedIssues([OLD, i6]);
  await harness.runPoll();
  await harness.failTranslations(1, "input_too_large");
  await harness.runTranslation();
  expect(await harness.toasts()).toEqual([]);

  await page.clock.setFixedTime(LATER);
  await page.goto(`/issues/${encodeURIComponent(i6.nodeId)}`);
  await expect(page.getByTestId("content-status").first()).toHaveAttribute("data-status", "failed");

  // Đối chứng: dịch lỗi không làm hỏng đường toast; issue mới kế tiếp vẫn được báo.
  const i7 = issue("I_7", 10, "次の新しい課題", { updatedAt: LATER });
  await harness.setClock(LATER);
  await harness.seedIssues([OLD, i6, i7]);
  await harness.runPoll();
  await harness.runTranslation();
  expect((await harness.toasts()).map((t) => t.title)).toEqual(["[vi] 次の新しい課題"]);
});
