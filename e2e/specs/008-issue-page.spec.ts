// @story: 008
import { test, expect, type Harness, type SeedComment, type SeedIssue } from "../support/harness";
import type { Locator, Page } from "@playwright/test";

const NOW = "2026-12-01T03:00:00Z";
const T10 = { timeout: 10_000 };

test.use({ timezoneId: "Asia/Ho_Chi_Minh" });

const TITLE = "ログイン画面が崩れる";
const BODY = "ログイン後に画面が白くなります。";
const C1_BODY = "再現しました。";

function comment(nodeId: string, body: string, createdAt: string, author: string | null = "tanaka"): SeedComment {
  return { nodeId, author, body, createdAt, updatedAt: createdAt };
}

function issueA(over: Partial<SeedIssue> = {}): SeedIssue {
  return {
    nodeId: "I_A",
    repo: "acme/web",
    number: 12,
    url: "https://ghes.example/acme/web/issues/12",
    title: TITLE,
    body: BODY,
    assignees: [],
    updatedAt: NOW,
    comments: [comment("C_1", C1_BODY, NOW)],
    ...over,
  };
}

/** "issue mới": BASELINE rỗng rồi phát hiện các issue đã cho. */
async function seedNew(harness: Harness, issues: SeedIssue[]) {
  await harness.setClock(NOW);
  await harness.seedIssues([]);
  await harness.runPoll();
  await harness.seedIssues(issues);
  await harness.runPoll();
}

async function openIssue(page: Page, id: string) {
  await page.clock.setFixedTime(NOW);
  await page.goto(`/issues/${encodeURIComponent(id)}`);
}

const blocks = (page: Page, kind: "title" | "body" | "comment"): Locator => page.locator(`[data-testid="content"][data-kind="${kind}"]`);
const vi = (block: Locator) => block.getByTestId("content-vi");
const ja = (block: Locator) => block.getByTestId("content-ja");
const status = (block: Locator) => block.getByTestId("content-status");

async function expectStatus(block: Locator, state: string, text: string | RegExp) {
  await expect(status(block)).toHaveAttribute("data-status", state);
  await expect(status(block)).toHaveText(text);
}

test("AC-1 Đọc issue đã dịch, Việt và Nhật cạnh nhau", async ({ page, harness }) => {
  await seedNew(harness, [issueA()]);
  await harness.runTranslation();
  await openIssue(page, "I_A");

  const h1 = page.locator("h1[data-testid='issue-title-vi']");
  await expect(h1).toHaveText(`[vi] ${TITLE}`);
  await expect(h1).toHaveAttribute("lang", "vi");
  const titleJa = page.getByTestId("issue-title-ja");
  await expect(titleJa).toHaveText(TITLE);
  await expect(titleJa).toHaveAttribute("lang", "ja");

  const main = page.getByTestId("issue-page");
  await expect(main.getByText("Tiêu đề", { exact: true })).toHaveCount(0);
  await expect(main.getByText("Mô tả", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Bình luận (1)" })).toBeVisible();

  const body = blocks(page, "body");
  await expect(vi(body)).toContainText(`[vi] ${BODY}`);
  await expect(ja(body)).toContainText(BODY);
  await expect(body.locator('[lang="ja"]').filter({ hasText: BODY }).first()).toBeVisible();

  const comments = blocks(page, "comment");
  await expect(comments).toHaveCount(1);
  await expect(comments.getByTestId("content-author")).toHaveText("tanaka");
  await expect(comments.getByTestId("content-created-at")).toHaveText("10:00");
  await expect(vi(comments)).toContainText(`[vi] ${C1_BODY}`);
  await expect(ja(comments)).toContainText(C1_BODY);

  await expect(page.getByTestId("content-status")).toHaveCount(0);
});

test("AC-2 Thứ tự comment", async ({ page, harness }) => {
  await seedNew(harness, [
    issueA({
      comments: [
        comment("C_a", "三番目", "2026-12-01T03:00:30Z"),
        comment("C_b", "一番目", "2026-12-01T03:00:10Z"),
        comment("C_c", "二番目", "2026-12-01T03:00:20Z"),
      ],
    }),
  ]);
  await openIssue(page, "I_A");
  const all = page.getByTestId("content");
  await expect(all).toHaveCount(5);
  const rows = await all.evaluateAll((els) =>
    els.map((e) => ({ kind: e.getAttribute("data-kind"), at: e.querySelector('[data-testid="content-created-at"]')?.getAttribute("datetime") ?? null })),
  );
  expect(rows.map((r) => r.kind)).toEqual(["title", "body", "comment", "comment", "comment"]);
  expect(rows.slice(2).map((r) => new Date(r.at ?? "").toISOString())).toEqual([
    "2026-12-01T03:00:10.000Z",
    "2026-12-01T03:00:20.000Z",
    "2026-12-01T03:00:30.000Z",
  ]);
});

test("AC-3 Link sang GitHub", async ({ page, harness }) => {
  await seedNew(harness, [issueA()]);
  await openIssue(page, "I_A");
  const link = page.getByTestId("issue-github-link");
  await expect(link).toHaveText(/acme\/web#12/);
  await expect(link).toHaveAttribute("href", "https://ghes.example/acme/web/issues/12");
  await expect(link).toHaveAttribute("target", "_blank");
  await expect(link).toHaveAttribute("rel", /noopener/);
  await expect(link).toHaveAttribute("rel", /noreferrer/);
});

test("AC-4 Code block, inline code và link giữ nguyên", async ({ page, harness }) => {
  const code = 'const 値 = "ログイン"; // 日本語コメント';
  const body = ["再現手順は以下です。", "```ts", code, "```", "`npm run 起動` を実行。詳細は [仕様書](https://ghes.example/acme/web/wiki/spec) を参照。"].join("\n");
  await seedNew(harness, [issueA({ body })]);
  await harness.runTranslation();
  await openIssue(page, "I_A");
  const block = blocks(page, "body");
  for (const col of [vi(block), ja(block)]) {
    const pre = col.locator("pre code");
    await expect(pre).toHaveCount(1);
    expect((await pre.textContent())?.replace(/\n$/, "")).toBe(code);
    await expect(col.locator("code", { hasText: "npm run 起動" }).first()).toBeVisible();
  }
  const link = ja(block).getByRole("link", { name: "仕様書" });
  await expect(link).toHaveAttribute("href", "https://ghes.example/acme/web/wiki/spec");
  await expect(link).toHaveAttribute("target", "_blank");
});

test("AC-5 Nội dung độc hại không chạy, không thành link nguy hiểm", async ({ page, harness }) => {
  const evil = [
    "危険なテスト",
    "<script>window.__xss = 1</script>",
    '<img src="x" onerror="window.__xss = 2">',
    "[クリック](javascript:window.__xss=3)",
    '<a href="javascript:window.__xss=4">リンク</a>',
    "[相対](../secret)",
    "<!-- 隠しコメント -->",
    "<details><summary>詳細</summary>中身</details>",
  ].join("\n");
  await seedNew(harness, [issueA({ body: evil, comments: [comment("C_1", evil, NOW)] })]);
  await harness.runTranslation();
  const dialogs: string[] = [];
  page.on("dialog", (d) => {
    dialogs.push(d.message());
    void d.dismiss();
  });
  await openIssue(page, "I_A");
  const url = page.url();
  for (const block of [blocks(page, "body"), blocks(page, "comment")]) {
    await expect(vi(block)).toBeVisible();
    for (const col of [vi(block), ja(block)]) {
      for (const label of ["クリック", "リンク", "相対"]) {
        await col.getByText(label, { exact: true }).first().click({ timeout: 5_000 });
      }
    }
  }
  expect(await page.evaluate(() => (window as unknown as { __xss?: unknown }).__xss)).toBeUndefined();
  expect(dialogs).toEqual([]);
  expect(page.url()).toBe(url);

  const main = page.getByTestId("issue-page");
  await expect(main.locator("script")).toHaveCount(0);
  const onAttrs = await main.evaluate((m) => [m, ...m.querySelectorAll("*")].flatMap((e) => e.getAttributeNames().filter((n) => n.startsWith("on"))));
  expect(onAttrs).toEqual([]);
  const hrefs = await main.locator("a[href]").evaluateAll((as) => as.map((a) => a.getAttribute("href") ?? ""));
  expect(hrefs.filter((h) => h.startsWith("javascript:") || h === "../secret")).toEqual([]);
  await expect(page.getByText("隠しコメント")).toHaveCount(0);
  const details = main.locator("details").first();
  await expect(details).toBeVisible();
  await expect(details.locator("summary")).toHaveText("詳細");
});

test("AC-6 Đang chờ dịch", async ({ page, harness }) => {
  await seedNew(harness, [issueA()]);
  await openIssue(page, "I_A");
  for (const kind of ["title", "body", "comment"] as const) {
    const b = blocks(page, kind);
    await expectStatus(b, "queued", "Đang chờ dịch");
    await expect(vi(b)).toContainText("Bản dịch sẽ hiện ở đây khi dịch xong.");
  }
  await expect(ja(blocks(page, "body"))).toContainText(BODY);
  await expect(ja(blocks(page, "comment"))).toContainText(C1_BODY);
  const h1 = page.locator("h1[data-testid='issue-title-ja']");
  await expect(h1).toHaveText(TITLE);
  await expect(h1).toHaveAttribute("lang", "ja");
  await expect(page.getByTestId("issue-title-vi")).toHaveCount(0);
});

test("AC-7 Đang dịch", async ({ page, harness }) => {
  await seedNew(harness, [issueA()]);
  await harness.holdTranslations();
  await harness.startTranslation();
  await openIssue(page, "I_A");
  for (const kind of ["title", "body", "comment"] as const) {
    await expectStatus(blocks(page, kind), "running", "Đang dịch");
  }
  await harness.releaseTranslations();
  await harness.runTranslation();
  await expect(page.getByTestId("issue-title-vi")).toHaveText(`[vi] ${TITLE}`, T10);
  await expect(vi(blocks(page, "body"))).toContainText(`[vi] ${BODY}`, T10);
  await expect(vi(blocks(page, "comment"))).toContainText(`[vi] ${C1_BODY}`, T10);
  await expect(page.getByTestId("content-status")).toHaveCount(0, T10);
});

test("AC-8 Dịch lỗi, sẽ thử lại", async ({ page, harness }) => {
  await seedNew(harness, [issueA()]);
  await harness.failTranslations(1, "timeout");
  await harness.runTranslation();
  await openIssue(page, "I_A");
  for (const kind of ["title", "body", "comment"] as const) {
    const s = status(blocks(page, kind));
    await expect(s).toHaveText("Dịch lỗi (quá thời gian), thử lại lúc 10:01");
    await expect(s).toHaveAttribute("data-status", "retrying");
    await expect(s).toHaveAttribute("data-error-code", "timeout");
    await expect(s).toHaveAttribute("data-next-attempt-at", "2026-12-01T03:01:00.000Z");
  }
  await harness.setClock("2026-12-01T03:01:00Z");
  await harness.runTranslation();
  await expect(vi(blocks(page, "body"))).toContainText(`[vi] ${BODY}`, T10);
  await expect(page.getByTestId("issue-title-vi")).toHaveText(`[vi] ${TITLE}`, T10);
  await expect(vi(blocks(page, "comment"))).toContainText(`[vi] ${C1_BODY}`, T10);
  await expect(page.getByTestId("content-status")).toHaveCount(0, T10);
});

test("AC-9 Dịch lỗi, không tự thử lại", async ({ page, harness }) => {
  await seedNew(harness, [issueA()]);
  await harness.failTranslations(1, "input_too_large");
  await harness.runTranslation();
  await openIssue(page, "I_A");
  for (const kind of ["title", "body", "comment"] as const) {
    const b = blocks(page, kind);
    const s = status(b);
    await expect(s).toHaveText("Dịch lỗi (nội dung quá dài)");
    await expect(s).toHaveAttribute("data-status", "failed");
    await expect(s).toHaveAttribute("data-error-code", "input_too_large");
    await expect(s).not.toHaveAttribute("data-next-attempt-at", /.+/);
    await expect(s).not.toContainText("thử lại");
    await expect(vi(b)).toContainText("Sẽ dịch lại khi nội dung trên GitHub thay đổi.");
  }
});

test("AC-10 Bản dịch cũ khi nội dung gốc bị sửa", async ({ page, harness }) => {
  await seedNew(harness, [issueA({ body: "古い本文" })]);
  await harness.runTranslation();
  await harness.seedIssues([issueA({ body: "修正後の本文", updatedAt: "2026-12-01T03:05:00Z" })]);
  await harness.runPoll();
  await openIssue(page, "I_A");

  const body = blocks(page, "body");
  await expect(ja(body)).toContainText("修正後の本文");
  await expect(vi(body)).toHaveAttribute("data-stale", "true");
  await expect(vi(body).getByTestId("content-stale")).toHaveText("Bản dịch cũ");
  await expect(vi(body).getByTestId("content-status")).toHaveText("Đang chờ dịch");
  await expect(vi(body)).toContainText("Nội dung gốc đã sửa sau lần dịch này.");
  await expect(vi(body)).toContainText("[vi] 古い本文");
  await expect(status(blocks(page, "title"))).toHaveCount(0);
  await expect(status(blocks(page, "comment"))).toHaveCount(0);
  await expect(blocks(page, "title").getByTestId("content-stale")).toHaveCount(0);
  await expect(blocks(page, "comment").getByTestId("content-stale")).toHaveCount(0);

  await harness.runTranslation();
  await expect(vi(body)).toContainText("[vi] 修正後の本文", T10);
  await expect(body.getByTestId("content-stale")).toHaveCount(0, T10);
});

test("AC-11 Nội dung lưu im lặng thì Chưa dịch", async ({ page, harness }) => {
  const B = (over: Partial<SeedIssue> = {}): SeedIssue => ({
    ...issueA({ nodeId: "I_B", number: 20, url: "https://ghes.example/acme/web/issues/20", title: "古い課題", body: "古い説明", updatedAt: "2026-12-01T01:00:00Z" }),
    comments: [comment("C_0", "古いコメント", "2026-12-01T00:30:00Z")],
    ...over,
  });
  await harness.setClock(NOW);
  await harness.seedIssues([B()]);
  await harness.runPoll(); // BASELINE
  await harness.seedIssues([
    B({
      updatedAt: "2026-12-01T02:00:00Z",
      comments: [comment("C_0", "古いコメント", "2026-12-01T00:30:00Z"), comment("C_2", "新しいコメント", "2026-12-01T02:00:00Z")],
    }),
  ]);
  await harness.runPoll();
  await harness.runTranslation();
  await openIssue(page, "I_B");

  const comments = blocks(page, "comment");
  await expect(comments).toHaveCount(2);
  for (const b of [blocks(page, "title"), blocks(page, "body"), comments.nth(0)]) {
    await expectStatus(b, "untranslated", "Chưa dịch");
    await expect(vi(b)).toContainText("Nội dung này chưa được dịch.");
  }
  await expect(ja(blocks(page, "body"))).toContainText("古い説明");
  await expect(ja(comments.nth(0))).toContainText("古いコメント");
  await expect(vi(comments.nth(1))).toContainText("[vi] 新しいコメント");
  await expect(status(comments.nth(1))).toHaveCount(0);
  const h1 = page.locator("h1[data-testid='issue-title-ja']");
  await expect(h1).toHaveText("古い課題");
  await expect(h1).toHaveAttribute("lang", "ja");
  await expect(page.getByTestId("issue-title-vi")).toHaveCount(0);
});

test("AC-12 Issue đã đóng", async ({ page, harness }) => {
  await seedNew(harness, [issueA()]);
  await harness.runTranslation();
  await harness.seedIssues([issueA({ state: "CLOSED", updatedAt: "2026-12-01T03:05:00Z" })]);
  await harness.runPoll();
  await openIssue(page, "I_A");
  const closed = page.getByTestId("issue-closed");
  await expect(closed).toContainText("Đã đóng");
  await expect(closed).toContainText("Issue này đã đóng. App không tự dịch và không báo nội dung mới của issue đã đóng.");
  await expect(page.getByTestId("issue-title-vi")).toHaveText(`[vi] ${TITLE}`);
  await expect(vi(blocks(page, "body"))).toContainText(`[vi] ${BODY}`);
  await expect(ja(blocks(page, "body"))).toContainText(BODY);
  await expect(vi(blocks(page, "comment"))).toContainText(`[vi] ${C1_BODY}`);
  await expect(ja(blocks(page, "comment"))).toContainText(C1_BODY);
});

test("AC-13 Issue chỉ có mốc", async ({ page, harness }) => {
  await harness.setClock(NOW);
  await harness.seedIssues([issueA({ nodeId: "I_B", number: 20 })]);
  await harness.runPoll(); // BASELINE
  await openIssue(page, "I_B");
  const box = page.getByTestId("issue-not-loaded");
  await expect(box.getByRole("heading", { level: 1, name: "Issue chưa tải nội dung" })).toBeVisible();
  await expect(box).toContainText("App mới ghi nhận issue này trên board, chưa tải title, mô tả và comment.");
  await expect(box).toContainText("Nội dung sẽ được tải và dịch khi issue có thay đổi trên GitHub.");
  await expect(page.getByTestId("app-sidebar").getByRole("link", { name: "Inbox", exact: true })).toBeVisible();
  await expect(page.getByTestId("issue-github-link")).toHaveCount(0);
  await expect(page.getByTestId("view-mode")).toHaveCount(0);
  await expect(page.getByTestId("content")).toHaveCount(0);
});

test("AC-14 Issue không tồn tại", async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await page.goto("/issues/khong-co-issue-nay");
  const box = page.getByTestId("issue-not-found");
  await expect(box.getByRole("heading", { level: 1, name: "Không tìm thấy issue" })).toBeVisible();
  await expect(box).toContainText("App chưa có issue này. Có thể link đã sai, hoặc issue chưa được tải từ board.");
  await expect(page.getByRole("link", { name: "Về Inbox" })).toHaveAttribute("href", "/");
  const res = await page.request.get("/api/issues/khong-co-issue-nay");
  expect(res.status()).toBe(404);
  expect(await res.json()).toEqual({ error: "issue_not_found" });
});

test("AC-15 Body và comment rỗng", async ({ page, harness }) => {
  await seedNew(harness, [issueA({ body: "", comments: [comment("C_1", "   ", NOW)] })]);
  await harness.runTranslation();
  await openIssue(page, "I_A");
  const body = blocks(page, "body");
  await expect(vi(body)).toContainText("Không có mô tả.");
  await expect(ja(body)).toContainText("Không có mô tả.");
  await expect(status(body)).toHaveCount(0);
  const c = blocks(page, "comment");
  await expect(vi(c)).toContainText("Không có nội dung.");
  await expect(ja(c)).toContainText("Không có nội dung.");
  await expect(status(c)).toHaveCount(0);
});

test("AC-16 Tự cập nhật khi có comment mới", async ({ page, harness }) => {
  await seedNew(harness, [issueA()]);
  await harness.runTranslation();
  await openIssue(page, "I_A");
  await expect(blocks(page, "comment")).toHaveCount(1);
  await harness.seedIssues([
    issueA({ updatedAt: "2026-12-01T03:10:00Z", comments: [comment("C_1", C1_BODY, NOW), comment("C_3", "追加コメント", "2026-12-01T03:10:00Z")] }),
  ]);
  await harness.runPoll();
  const comments = blocks(page, "comment");
  await expect(comments).toHaveCount(2, T10);
  await expect(ja(comments.nth(1))).toContainText("追加コメント");
  await expectStatus(comments.nth(1), "queued", "Đang chờ dịch");
});

test("AC-17 Node id có ký tự đặc biệt", async ({ page, harness }) => {
  const id = "MDU6SXNzdWUx+/ab=";
  await seedNew(harness, [issueA({ nodeId: id })]);
  await harness.runTranslation();
  await openIssue(page, id);
  await expect(page.getByTestId("issue-title-vi")).toHaveText(`[vi] ${TITLE}`);
});

test("AC-18 Lỗi tải dữ liệu", async ({ page, harness }) => {
  await seedNew(harness, [issueA()]);
  await harness.runTranslation();
  await page.route("**/api/issues/**", (r) => r.abort());
  await openIssue(page, "I_A");
  const err = page.getByTestId("issue-load-error");
  await expect(err).toContainText("Không tải được issue");
  await expect(err).toContainText("App không phản hồi. Kiểm tra app còn đang chạy rồi thử lại.");
  await page.unroute("**/api/issues/**");
  await err.getByRole("button", { name: "Thử lại" }).click();
  await expect(page.getByTestId("issue-title-vi")).toHaveText(`[vi] ${TITLE}`);
});

test("AC-19 Danh sách tối thiểu ở trang chủ", async ({ page, harness }) => {
  const E = issueA({ nodeId: "I_E", number: 5, title: "古い課題E", updatedAt: "2026-12-01T01:00:00Z", comments: [] });
  const D = issueA({
    nodeId: "I_D",
    number: 13,
    url: "https://ghes.example/acme/web/issues/13",
    title: "別の課題D",
    updatedAt: "2026-12-01T02:00:00Z",
    comments: [],
  });
  await harness.setClock(NOW);
  await harness.seedIssues([E]);
  await harness.runPoll(); // BASELINE: E chỉ có mốc
  await harness.seedIssues([E, issueA()]);
  await harness.runPoll();
  await harness.runTranslation();
  await harness.seedIssues([E, issueA(), D]);
  await harness.runPoll();
  await page.clock.setFixedTime(NOW);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Inbox", exact: true })).toBeVisible();
  await expect(page.getByTestId("inbox-empty")).toHaveCount(0);
  const rows = page.getByTestId("issue-row");
  await expect(rows).toHaveCount(2);
  expect(await rows.evaluateAll((els) => els.map((e) => e.getAttribute("data-issue-id")))).toEqual(["I_A", "I_D"]);
  await expect(rows.nth(0)).toContainText(`[vi] ${TITLE}`);
  await expect(rows.nth(0).getByTestId("issue-row-number")).toHaveText("#12");
  await expect(rows.nth(0)).toContainText("acme/web");
  await expect(rows.nth(1)).toContainText("別の課題D");
  await rows.nth(0).click();
  await expect(page).toHaveURL(/\/issues\/I_A$/);
  await expect(page.getByTestId("issue-title-vi")).toHaveText(`[vi] ${TITLE}`);
});

test("AC-21 Header CSP cho trang", async ({ page, harness }) => {
  await seedNew(harness, [issueA()]);
  const res = await page.goto("/issues/I_A");
  const csp = res?.headers()["content-security-policy"] ?? "";
  expect(csp).toContain("script-src 'self'");
  expect(csp).toContain("object-src 'none'");
});

test("AC-25 Về Inbox từ điều hướng và giờ cập nhật trên GitHub", async ({ page, harness }) => {
  await seedNew(harness, [issueA({ updatedAt: "2026-12-01T02:59:00Z" })]);
  await harness.runTranslation();
  await openIssue(page, "I_A");
  const nav = page.getByRole("navigation", { name: "Điều hướng" });
  await expect(nav.getByRole("link", { name: "Inbox", exact: true })).toHaveAttribute("href", "/");
  await expect(page.getByTestId("issue-github-link")).toHaveText(/acme\/web#12/);
  await expect(page.getByText(/Cập nhật trên GitHub lúc 09:59/)).toBeVisible();
  await nav.getByRole("link", { name: "Inbox", exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { name: "Inbox", exact: true })).toBeVisible();
});

test("AC-26 Chọn chế độ hiển thị và nhớ lựa chọn", async ({ page, harness }) => {
  await seedNew(harness, [issueA(), issueA({ nodeId: "I_F", number: 30, url: "https://ghes.example/acme/web/issues/30", title: "別の課題F" })]);
  await harness.runTranslation();
  await openIssue(page, "I_A");
  const main = page.getByTestId("issue-page");
  await expect(main).toHaveAttribute("data-view-mode", "parallel");
  await expect(page.getByTestId("view-mode-parallel")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("view-mode-vi")).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByTestId("content-toggle-ja")).toHaveCount(0);

  await page.getByRole("button", { name: "Chỉ tiếng Việt" }).click();
  await expect(main).toHaveAttribute("data-view-mode", "vi");
  await expect(page.getByTestId("view-mode-vi")).toHaveAttribute("aria-pressed", "true");

  await page.reload();
  await expect(page.getByTestId("issue-page")).toHaveAttribute("data-view-mode", "vi");

  await page.goto("/issues/I_F");
  await expect(page.getByTestId("issue-page")).toHaveAttribute("data-view-mode", "vi");

  await page.getByRole("button", { name: "Song song" }).click();
  await expect(page.getByTestId("issue-page")).toHaveAttribute("data-view-mode", "parallel");
  const cols = page.getByTestId("content-ja");
  const n = await cols.count();
  expect(n).toBeGreaterThan(0);
  for (let i = 0; i < n; i++) await expect(cols.nth(i)).toBeVisible();
});

test("AC-27 Chế độ Chỉ tiếng Việt", async ({ page, harness }) => {
  await seedNew(harness, [issueA({ comments: [comment("C_1", C1_BODY, NOW), comment("C_9", "  ", "2026-12-01T03:00:05Z")] })]);
  await harness.runTranslation();
  await harness.seedIssues([
    issueA({
      updatedAt: "2026-12-01T03:10:00Z",
      comments: [comment("C_1", C1_BODY, NOW), comment("C_9", "  ", "2026-12-01T03:00:05Z"), comment("C_3", "追加コメント", "2026-12-01T03:10:00Z")],
    }),
  ]);
  await harness.runPoll();
  await openIssue(page, "I_A");
  await page.getByRole("button", { name: "Chỉ tiếng Việt" }).click();
  await page.reload();
  await expect(page.getByTestId("issue-page")).toHaveAttribute("data-view-mode", "vi");
  // (192) Đã dịch xong thì không còn khối "Tiêu đề" lặp: body và 3 comment.
  await expect(page.getByTestId("content")).toHaveCount(4);
  await expect(blocks(page, "title")).toHaveCount(0);

  await expect(page.getByText("Tiếng Việt", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Bản gốc tiếng Nhật", { exact: true })).toHaveCount(0);
  await expect(page.getByTestId("issue-title-ja")).toBeVisible();

  const comments = blocks(page, "comment");
  const closedBlocks = [blocks(page, "body"), comments.nth(0)];
  for (const b of closedBlocks) {
    await expect(b).toHaveAttribute("data-ja-open", "false");
    await expect(ja(b)).toBeHidden();
    const toggle = b.getByTestId("content-toggle-ja");
    await expect(toggle).toHaveText("Xem bản gốc");
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    const controls = await toggle.getAttribute("aria-controls");
    expect(controls).toBeTruthy();
    await expect(ja(b)).toHaveAttribute("id", controls ?? "");
  }
  await expect(comments.nth(1).getByTestId("content-toggle-ja")).toHaveCount(0);
  const c3 = comments.nth(2);
  await expect(c3).toHaveAttribute("data-ja-open", "true");
  await expect(ja(c3)).toBeVisible();
  await expect(c3.getByTestId("content-toggle-ja")).toHaveText("Ẩn bản gốc");
  await expect(c3.getByTestId("content-toggle-ja")).toHaveAttribute("aria-expanded", "true");

  const c1 = comments.nth(0);
  await c1.getByRole("button", { name: "Xem bản gốc" }).click();
  await expect(c1).toHaveAttribute("data-ja-open", "true");
  await expect(ja(c1)).toBeVisible();
  await expect(c1.getByTestId("content-toggle-ja")).toHaveText("Ẩn bản gốc");
  await expect(c1.getByTestId("content-toggle-ja")).toHaveAttribute("aria-expanded", "true");

  await c1.getByRole("button", { name: "Ẩn bản gốc" }).click();
  await expect(ja(c1)).toBeHidden();

  await c1.getByRole("button", { name: "Xem bản gốc" }).click();
  await expect(ja(c1)).toBeVisible();
  await page.reload();
  await expect(blocks(page, "comment").nth(0)).toHaveAttribute("data-ja-open", "false");
});

test("AC-28 Lỗi khi tự cập nhật", async ({ page, harness }) => {
  await seedNew(harness, [issueA()]);
  await harness.runTranslation();
  await openIssue(page, "I_A");
  await expect(vi(blocks(page, "body"))).toContainText(`[vi] ${BODY}`);
  await page.route("**/api/issues/**", (r) => r.abort());
  await harness.signalChange(["translator.issues"]);
  const refresh = page.getByTestId("issue-refresh-error");
  await expect(refresh).toBeVisible(T10);
  await expect(refresh).toHaveAttribute("role", "status");
  await expect(refresh).toContainText("Không cập nhật được, đang thử lại…");
  await expect(page.getByTestId("issue-title-vi")).toHaveText(`[vi] ${TITLE}`);
  await expect(vi(blocks(page, "body"))).toContainText(`[vi] ${BODY}`);
  await expect(vi(blocks(page, "comment"))).toContainText(`[vi] ${C1_BODY}`);
  await expect(page.getByTestId("issue-load-error")).toHaveCount(0);
  await page.unroute("**/api/issues/**");
  await harness.signalChange(["translator.issues"]);
  await expect(refresh).toHaveCount(0, T10);
});

test("AC-29 Định dạng giờ", async ({ page, harness }) => {
  await seedNew(harness, [
    issueA({
      comments: [
        comment("C_a", "コメントa", "2026-12-01T01:05:00Z"),
        comment("C_b", "コメントb", "2026-11-28T07:20:00Z"),
        comment("C_c", "コメントc", "2025-12-31T16:30:00Z"),
      ],
    }),
  ]);
  await openIssue(page, "I_A");
  const times = page.getByTestId("content-created-at");
  await expect(times).toHaveCount(3);
  const got = await times.evaluateAll((els) => els.map((e) => ({ tag: e.tagName, datetime: e.getAttribute("datetime"), text: (e.textContent ?? "").trim() })));
  expect(got.map((g) => g.tag)).toEqual(["TIME", "TIME", "TIME"]);
  // thứ tự theo createdAt tăng dần: Cc, Cb, Ca
  expect(got.map((g) => g.text)).toEqual(["31/12/2025 23:30", "28/11 14:20", "08:05"]);
  expect(got.map((g) => new Date(g.datetime ?? "").toISOString())).toEqual(["2025-12-31T16:30:00.000Z", "2026-11-28T07:20:00.000Z", "2026-12-01T01:05:00.000Z"]);
});

test("AC-30 Đường lạ", async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await page.goto("/khong-co/trang-nay");
  await expect(page.getByText("Không tìm thấy trang")).toBeVisible();
  await expect(page.getByRole("link", { name: "Về trang chính" })).toHaveAttribute("href", "/");
});

test("AC-31 App shell", async ({ page, harness }) => {
  await seedNew(harness, [issueA()]);
  await harness.runTranslation();
  const sidebar = page.getByTestId("app-sidebar");
  const navInbox = page.getByTestId("nav-inbox");
  const trail = (re: RegExp) => page.getByRole("main").getByText(re);

  await page.clock.setFixedTime(NOW);
  await page.goto("/");
  await expect(sidebar).toBeVisible();
  await expect(sidebar.getByText("Bridge Tools", { exact: true })).toBeVisible();
  const nav = page.getByRole("navigation", { name: "Điều hướng" });
  const tools = nav.getByRole("list", { name: "Issue Translator" });
  await expect(tools).toBeVisible();
  await expect(nav.getByText("Issue Translator", { exact: true }).filter({ visible: true })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Issue Translator" })).toHaveCount(0);
  const inbox = tools.getByRole("link", { name: "Inbox", exact: true });
  await expect(inbox).toHaveAttribute("href", "/");
  await expect(navInbox).toHaveAttribute("href", "/");
  await expect(navInbox).toHaveAttribute("aria-current", "page");

  await openIssue(page, "I_A");
  await expect(trail(/^Inbox\s*\/\s*acme\/web#12$/)).toBeVisible();
  // (192) "Inbox" trên đường dẫn là link về danh sách.
  await expect(page.getByRole("main").getByRole("link", { name: "Inbox", exact: true })).toHaveAttribute("href", "/");
  await expect(navInbox).toHaveAttribute("aria-current", "page");

  await page.goto("/issues/khong-co-issue-nay");
  await expect(page.getByTestId("issue-not-found")).toBeVisible();
  await expect(navInbox).toHaveAttribute("aria-current", "page");
  await expect(trail(/^Inbox\s*\/\s*Issue$/)).toBeVisible();

  await page.goto("/khong-co/trang-nay");
  await expect(page.getByText("Không tìm thấy trang")).toBeVisible();
  await expect(sidebar).toBeVisible();
  await expect(navInbox).not.toHaveAttribute("aria-current", /.*/);
});

test("AC-32 Shell ở cửa sổ hẹp", async ({ page, harness }) => {
  await seedNew(harness, [issueA()]);
  await harness.runTranslation();
  await page.setViewportSize({ width: 720, height: 900 });
  await openIssue(page, "I_A");
  const sidebar = page.getByTestId("app-sidebar");
  await expect(sidebar).toBeVisible();
  // (192) Cửa sổ hẹp: thanh trên có tên app, menu nằm trong ngăn kéo.
  await expect(sidebar.getByText("Bridge Tools", { exact: true }).filter({ visible: true })).toBeVisible();
  await expect(sidebar.getByRole("link", { name: "Inbox", exact: true })).toBeHidden();
  await expect(page.getByText("Issue Translator", { exact: true })).toBeHidden();
  await page.getByRole("button", { name: "Mở menu" }).click();
  await expect(page.getByTestId("nav-drawer").getByRole("link", { name: "Inbox", exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("nav-drawer")).toBeHidden();
  const title = page.getByTestId("issue-title-vi");
  await expect(title).toBeVisible();
  const sb = await sidebar.boundingBox();
  const tb = await title.boundingBox();
  expect(sb && tb).toBeTruthy();
  expect((sb?.y ?? 0) + (sb?.height ?? 0)).toBeLessThanOrEqual((tb?.y ?? 0) + 0.5);
});
