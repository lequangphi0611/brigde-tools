import { describe, expect, it } from "vitest";
import type { CleanupPreviewDto, CleanupRunDto, CleanupViewDto, KeptReason } from "./cleanup-api.ts";
import { askGitHubText, checkDays, dialogKind, dialogTitle, issueListPage, keptRows, noIssuesText, runView, savedText, stateView, summaryLine } from "./cleanup-logic.ts";

const KB = 1024;
const MB = KB ** 2;
const NOW = new Date("2026-09-24T03:00:00Z");

const rule = { afterDays: 30, enabledAt: "2026-09-10T02:14:00Z", enabledBy: "quan-tri", includesCache: true };
const run = (over: Partial<CleanupRunDto> = {}): CleanupRunDto => ({
  startedAt: "2026-09-24T02:02:00Z",
  finishedAt: "2026-09-24T02:03:00Z",
  cleaned: 12,
  bytes: 84 * KB,
  cacheEntries: 96,
  cacheBytes: 61 * KB,
  unconfirmed: 0,
  githubFailed: null,
  ...over,
});
const view = (over: Partial<CleanupViewDto> = {}): CleanupViewDto => ({ rule, days: { min: 14, max: 365, suggested: 30 }, running: false, cleanedIssues: 0, lastRun: null, ...over });
const KEPT: Record<KeptReason, number> = { pinned: 0, interested: 0, unread: 0, involved: 0, updated: 0, used: 0, translating: 0 };
const preview = (over: Partial<CleanupPreviewDto> = {}): CleanupPreviewDto => ({ afterDays: 30, previewId: "p", issues: [], bytes: 0, cache: { entries: 0, bytes: 0 }, kept: KEPT, ...over });
const issue = (n: number, askGitHub = false) => ({
  id: `I_${n}`,
  repo: "acme/web",
  number: n,
  url: "https://example.test",
  title: "t",
  titleTranslation: null,
  closedSince: "2026-03-12T03:00:00Z",
  bytes: 1,
  askGitHub,
});

describe("số ngày (230)", () => {
  const days = { min: 14, max: 365 };
  it("chỉ nhận số nguyên trong khoảng", () => {
    for (const text of ["13", "366", "30.5", "abc", "", "-30", "1e2"]) expect(checkDays(text, null, days), text).toEqual({ kind: "error", text: "Nhập số nguyên từ 14 đến 365." });
    expect(checkDays(" 14 ", null, days)).toEqual({ kind: "ok", days: 14 });
    expect(checkDays("365", 30, days)).toEqual({ kind: "ok", days: 365 });
  });
  it("trùng số đang dùng thì không gửi", () => {
    expect(checkDays("30", 30, days)).toEqual({ kind: "error", text: "Đang dùng 30 ngày. Nhập số khác để đổi." });
  });
});

describe("hộp xem trước (230)", () => {
  it("loại hộp theo luật đang có: bật, hạ số ngày; tăng thì không cần xem", () => {
    expect(dialogKind(null, 30)).toBe("enable");
    expect(dialogKind(60, 30)).toBe("lower");
    expect(dialogKind(30, 60)).toBeNull();
  });
  it("tiêu đề theo loại", () => {
    expect(dialogTitle("enable", 30, null)).toBe("Bật tự dọn với 30 ngày?");
    expect(dialogTitle("lower", 30, 60)).toBe("Đổi từ 60 xuống 30 ngày?");
    expect(dialogTitle("cache", 30, 30)).toBe("Dọn cả Bản dịch lưu sẵn?");
  });
  it("câu tổng bỏ vế bằng 0", () => {
    const both = preview({ issues: [issue(1), issue(2)], bytes: Math.round(6.1 * MB), cache: { entries: 4180, bytes: Math.round(2.9 * MB) } });
    expect(summaryLine(both)).toBe("Dọn ngay bây giờ: 2 issue (6,1 MB chữ) và 4.180 đoạn trong Bản dịch lưu sẵn (2,9 MB chữ).");
    expect(summaryLine(preview({ cache: { entries: 96, bytes: 61 * KB } }))).toBe("Dọn ngay bây giờ: 96 đoạn trong Bản dịch lưu sẵn (61 KB chữ).");
    expect(summaryLine(preview({ issues: [issue(1)], bytes: 2 * KB }))).toBe("Dọn ngay bây giờ: 1 issue (2 KB chữ).");
    expect(summaryLine(preview())).toBe("Bây giờ chưa có gì để dọn.");
  });
  it("câu hỏi lại GitHub chỉ khi có issue phải hỏi", () => {
    expect(askGitHubText(preview({ issues: [issue(1)] }))).toBeNull();
    expect(askGitHubText(preview({ issues: [issue(1, true), issue(2)] }))).toContain("Trong đó 1 issue app không còn quét");
  });
  it("không có issue: nói vì sao", () => {
    expect(noIssuesText(preview({ issues: [issue(1)] }))).toBeNull();
    expect(noIssuesText(preview())).toContain("nên trong 30 ngày đầu danh sách thường trống");
    expect(noIssuesText(preview({ kept: { ...KEPT, pinned: 8 } }))).toBe("Không có issue nào bị dọn: 8 issue đã đóng đủ 30 ngày đều đang được giữ.");
  });
  it("lý do giữ: bỏ lý do bằng 0, xếp giảm dần", () => {
    const kept = keptRows(preview({ kept: { pinned: 7, interested: 21, unread: 2, involved: 40, updated: 18, used: 5, translating: 3 } }));
    expect(kept.title).toBe("96 issue đã đóng đủ lâu nhưng được giữ");
    expect(kept.rows.map((r) => r.reason)).toEqual(["involved", "interested", "updated", "pinned", "used", "translating", "unread"]);
    expect(kept.rows[0]).toEqual({ reason: "involved", label: "Có người được nhắc tên hoặc đã bình luận", count: "40", note: "Người đó bấm Bỏ quan tâm thì issue thôi được giữ." });
    expect(keptRows(preview({ kept: { ...KEPT, pinned: 1 } })).rows.map((r) => r.reason)).toEqual(["pinned"]);
    expect(keptRows(preview()).rows).toEqual([]);
  });
  it("chia trang 100 dòng, trang vượt quá thì lùi về trang cuối", () => {
    const items = Array.from({ length: 1284 }, (_, i) => i);
    expect(issueListPage(items, 0)).toMatchObject({ page: 0, pages: 13 });
    expect(issueListPage(items, 0).items).toHaveLength(100);
    expect(issueListPage(items, 12).items).toHaveLength(84);
    expect(issueListPage(items, 40).page).toBe(12);
    expect(issueListPage([1], 3)).toEqual({ page: 0, pages: 1, items: [1] });
  });
});

describe("khối (230)", () => {
  it("trạng thái và câu luật", () => {
    expect(stateView(view({ rule: null }))).toMatchObject({ state: "off", badge: "Đang tắt" });
    expect(stateView(view())).toMatchObject({ state: "on", badge: "Đang bật" });
    expect(stateView(view({ running: true }))).toMatchObject({ state: "running", badge: "Đang dọn" });
    expect(stateView(view({ rule: { ...rule, includesCache: false } })).text).toBe("Dọn issue đã đóng đủ 30 ngày, mỗi ngày một lượt.");
  });
  it("lượt gần nhất: tắt thì không hiện", () => {
    expect(runView(view({ rule: null, lastRun: run() }), NOW)).toBeNull();
    expect(runView(view({ running: true }), NOW)?.result).toBe("running");
    expect(runView(view(), NOW)).toEqual({ result: "none", text: "Chưa dọn lượt nào. Lượt đầu chạy trong khoảng một giờ tới." });
  });
  it("có kết quả, vế bằng 0 bỏ, thêm issue giữ lại", () => {
    const text = (over: Partial<CleanupRunDto>) => runView(view({ lastRun: run(over) }), NOW)?.text;
    expect(text({})).toMatch(/^Lượt gần nhất lúc \d\d:02 ngày 24\/09: dọn 12 issue \(84 KB chữ\) và 96 đoạn trong Bản dịch lưu sẵn \(61 KB chữ\)\.$/);
    expect(text({ cacheEntries: 0, cacheBytes: 0 })).toMatch(/: dọn 12 issue \(84 KB chữ\)\.$/);
    expect(text({ unconfirmed: 3 })).toContain(" Giữ lại 3 issue vì GitHub báo đang mở, vừa thay đổi, hoặc không đọc được.");
    const empty = runView(view({ lastRun: run({ cleaned: 0, bytes: 0, cacheEntries: 0, cacheBytes: 0 }) }), NOW);
    expect(empty?.result).toBe("empty");
    expect(empty?.text).toContain("không có gì tới hạn.");
    const held = runView(view({ lastRun: run({ cleaned: 0, bytes: 0, cacheEntries: 0, cacheBytes: 0, unconfirmed: 3 }) }), NOW);
    expect(held?.text).toContain("không dọn gì. Giữ lại 3 issue");
    expect(held?.text).not.toContain("không có gì tới hạn");
  });
  it("lượt dở: chưa dọn được gì thì không nói đã dọn", () => {
    const partial = runView(view({ lastRun: run({ githubFailed: "network" }) }), NOW);
    expect(partial?.result).toBe("partial");
    expect(partial?.text).toContain("chưa xong vì không hỏi được GitHub. Đã dọn 12 issue");
    const nothing = runView(view({ lastRun: run({ githubFailed: "network", cleaned: 0, cacheEntries: 0 }) }), NOW);
    expect(nothing?.text).not.toContain("Đã dọn");
  });
  it("câu kết quả theo việc vừa làm", () => {
    expect(savedText("enable", 30)).toBe("Đã bật tự dọn với 30 ngày.");
    expect(savedText("lower", 30)).toBe("Đã đổi sang 30 ngày.");
    expect(savedText("raise", 90)).toBe("Đã đổi sang 90 ngày.");
    expect(savedText("cache", 30)).toBe("Đã gồm cả Bản dịch lưu sẵn.");
    expect(savedText("off", 30)).toBe("Đã tắt tự dọn. Nội dung đã dọn không tự quay lại.");
  });
});
