import { describe, expect, it } from "vitest";
import { autoSwitchStep, dataFilters, filtersFromSearch, projectNotFound, listKind, projectLabel, searchFromFilters, tabKeyTarget, truncatedLine, VIEW_TABS } from "./inbox-search.ts";
import { fetchIssueList, issueListQueryKey } from "./api.ts";

describe("filtersFromSearch / searchFromFilters", () => {
  it("URL trống → mặc định, và ngược lại không ghi gì lên URL", () => {
    const f = filtersFromSearch({});
    expect(f).toEqual({ state: "open", project: undefined, q: "", view: "relevant" });
    expect(searchFromFilters(f)).toEqual({});
  });
  it("chỉ ghi giá trị khác mặc định", () => {
    expect(searchFromFilters({ state: "all", project: 2, q: " #12 ", view: "relevant" })).toEqual({ state: "all", q: "#12" }); // project không bao giờ lên URL (048)
    expect(searchFromFilters({ state: "open", project: undefined, q: "   ", view: "relevant" })).toEqual({});
    expect(searchFromFilters({ state: "closed", project: undefined, q: "", view: "relevant" })).toEqual({ state: "closed" });
  });
  it("đọc lại đủ bộ lọc", () => {
    expect(filtersFromSearch({ state: "closed", project: 3, q: "ログイン" })).toEqual({ state: "closed", project: 3, q: "ログイン", view: "relevant" });
  });
});

describe("listKind", () => {
  const rows = [{}];
  const all = { filter: { view: "all" as const } };
  const relevant = { filter: { view: "relevant" as const } };
  it("có dòng → list", () => expect(listKind({ ...relevant, issues: rows, counts: { open: 1, closed: 0 } }, "")).toBe("list"));
  it("phạm vi không có issue nào, không tìm → empty", () => expect(listKind({ ...all, issues: [], counts: { open: 0, closed: 0 } }, "")).toBe("empty"));
  it("mọi issue đều đóng (mặc định Mở) → no-results", () => {
    expect(listKind({ ...all, issues: [], counts: { open: 0, closed: 2 } }, "")).toBe("no-results");
    expect(listKind({ ...relevant, issues: [], counts: { open: 0, closed: 2 } }, "")).toBe("no-results");
  });
  it("có từ khoá mà rỗng → no-results kể cả phạm vi rỗng", () => {
    expect(listKind({ ...all, issues: [], counts: { open: 0, closed: 0 } }, "x")).toBe("no-results");
    expect(listKind({ ...relevant, issues: [], counts: { open: 0, closed: 0 } }, "x")).toBe("no-results");
  });
  it("111 AC-6 chỉ có dòng ghim → list; cả hai rỗng → như 107", () => {
    expect(listKind({ ...relevant, issues: [], pinned: rows, counts: { open: 1, closed: 0 } }, "")).toBe("list");
    expect(listKind({ ...relevant, issues: [], pinned: [], counts: { open: 0, closed: 0 } }, "")).toBe("relevant-empty");
    expect(listKind({ ...all, issues: [], pinned: [], counts: { open: 0, closed: 2 } }, "")).toBe("no-results");
  });
  it("107 AC-4 tab Liên quan không có issue nào, không tìm → relevant-empty", () =>
    expect(listKind({ ...relevant, issues: [], counts: { open: 0, closed: 0 } }, "")).toBe("relevant-empty"));
});

describe("107 AC-4 tab Inbox trên URL và dữ liệu", () => {
  const f = (view: "relevant" | "all", over: object = {}) => ({ state: "open" as const, project: undefined, q: "", view, ...over });
  it("filtersFromSearch: vắng → relevant; view all → all", () => {
    expect(filtersFromSearch({}).view).toBe("relevant");
    expect(filtersFromSearch({ view: "all" }).view).toBe("all");
    expect(filtersFromSearch({ view: "relevant" }).view).toBe("relevant");
  });
  it("searchFromFilters: relevant không lên URL; all = { view: \"all\" }; giữ state, q", () => {
    expect(searchFromFilters(f("relevant"))).toEqual({});
    expect(searchFromFilters(f("all"))).toEqual({ view: "all" });
    expect(searchFromFilters(f("all", { state: "closed", q: " 課題 " }))).toEqual({ state: "closed", q: "課題", view: "all" });
    expect(searchFromFilters(f("relevant", { state: "closed", q: "課題" }))).toEqual({ state: "closed", q: "課題" });
  });
  it("dataFilters lấy view từ filter của dữ liệu", () => {
    expect(dataFilters({ filter: { state: "open", project: 1, q: null, view: "all" } }).view).toBe("all");
    expect(dataFilters({ filter: { state: "open", project: 1, q: null, view: "relevant" } }).view).toBe("relevant");
  });
  it("issueListQueryKey khác nhau giữa hai view", () => {
    expect(issueListQueryKey(f("relevant"))).not.toEqual(issueListQueryKey(f("all")));
  });
  it("fetchIssueList gửi view=all chỉ khi view all", async () => {
    const urls: string[] = [];
    const orig = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      urls.push(String(input));
      return new Response(JSON.stringify({}), { status: 200, headers: { "content-type": "application/json" } });
    }) as typeof fetch;
    try {
      await fetchIssueList(f("all"));
      await fetchIssueList(f("relevant", { state: "closed", q: "x" }));
    } finally {
      globalThis.fetch = orig;
    }
    expect(new URL(urls[0]!, "http://h").searchParams.get("view")).toBe("all");
    const second = new URL(urls[1]!, "http://h").searchParams;
    expect(second.has("view")).toBe(false);
    expect([second.get("state"), second.get("q")]).toEqual(["closed", "x"]);
  });
  it("thanh tab: thứ tự, chữ, id; phím ←/→ vòng, Home/End", () => {
    expect(VIEW_TABS.map((t) => [t.view, t.label, t.id])).toEqual([
      ["relevant", "Liên quan tới tôi", "inbox-view-relevant"],
      ["all", "Tất cả", "inbox-view-all"],
    ]);
    expect(tabKeyTarget("ArrowRight", "relevant")).toBe("all");
    expect(tabKeyTarget("ArrowRight", "all")).toBe("relevant");
    expect(tabKeyTarget("ArrowLeft", "relevant")).toBe("all");
    expect(tabKeyTarget("ArrowLeft", "all")).toBe("relevant");
    expect(tabKeyTarget("Home", "all")).toBe("relevant");
    expect(tabKeyTarget("End", "relevant")).toBe("all");
    expect(tabKeyTarget("j", "relevant")).toBeNull();
    expect(tabKeyTarget("Enter", "all")).toBeNull();
  });
});

describe("nhãn", () => {
  it("truncatedLine", () => expect(truncatedLine(100, 150)).toBe("Đang hiện 100 / 150 issue. Dùng ô tìm để thu hẹp."));
  it("projectLabel: tên hoặc owner/số", () => {
    expect(projectLabel({ title: "Fake Project", owner: "fake", number: 1 })).toBe("Fake Project");
    expect(projectLabel({ title: null, owner: "fake", number: 2 })).toBe("fake/2");
  });
});

describe("dataFilters / projectNotFound (dữ liệu placeholder của key cũ)", () => {
  const base = { projects: [], issues: [], counts: { open: 0, closed: 0 } };
  it("chọn project từ Mọi project khi data cũ có project null: không báo not-found", () => {
    const old = { ...base, project: null, filter: { state: "open" as const, project: null, q: null, view: "all" as const } };
    expect(projectNotFound(old)).toBeNull();
    expect(dataFilters(old)).toEqual({ state: "open", project: undefined, q: "", view: "all" });
  });
  it("Xem mọi project từ not-found: data cũ vẫn là not-found của project 7 cho tới khi data mới về", () => {
    const old = { ...base, project: null, filter: { state: "open" as const, project: 7, q: null, view: "all" as const } };
    expect(projectNotFound(old)).toBe(7);
    expect(dataFilters(old).project).toBe(7);
  });
  it("đổi Mở → Đóng: trạng thái hiển thị theo state của data", () => {
    const old = { ...base, project: null, filter: { state: "open" as const, project: null, q: "abc", view: "relevant" as const } };
    expect(dataFilters(old)).toEqual({ state: "open", project: undefined, q: "abc", view: "relevant" });
  });
});

describe("107b AC-19 autoSwitchStep (tự chuyển sang tab Tất cả sau khi đổi tìm)", () => {
  const pending = { q: "課題B", state: "open" as const };
  const shown = (over: { rows?: number; relevantTab?: boolean; view?: "relevant" | "all"; q?: string | null; state?: "open" | "closed" | "all" } = {}) => ({
    relevantTab: over.relevantTab ?? true,
    issues: Array.from({ length: over.rows ?? 0 }, () => ({})),
    filter: { state: over.state ?? "open", q: over.q === undefined ? "課題B" : over.q, view: over.view ?? "relevant" },
  });
  it("không có lần đổi tìm đang chờ → idle (mở URL, đổi lọc trạng thái, đổi tab không kích)", () => {
    expect(autoSwitchStep(null, shown())).toBe("idle");
    expect(autoSwitchStep(null, shown(), 3)).toBe("idle");
  });
  it("dữ liệu chưa phải kết quả của lần tìm (đang tải, placeholder, q/state khác) → wait", () => {
    expect(autoSwitchStep(pending, null)).toBe("wait");
    expect(autoSwitchStep(pending, shown({ q: "課題" }))).toBe("wait");
    expect(autoSwitchStep(pending, shown({ q: null }))).toBe("wait");
    expect(autoSwitchStep(pending, shown({ state: "all" }))).toBe("wait");
  });
  it("tab Liên quan có dòng → stay (không hỏi tab Tất cả)", () => {
    expect(autoSwitchStep(pending, shown({ rows: 1 }))).toBe("stay");
    expect(autoSwitchStep(pending, shown({ rows: 1 }), 5)).toBe("stay");
  });
  it("tab Liên quan rỗng, chưa biết tab Tất cả → check-all", () => {
    expect(autoSwitchStep(pending, shown())).toBe("check-all");
  });
  it("tab Tất cả có ít nhất một dòng → switch; cũng rỗng → stay", () => {
    expect(autoSwitchStep(pending, shown(), 1)).toBe("switch");
    expect(autoSwitchStep(pending, shown(), 0)).toBe("stay");
  });
  it("người chưa khớp (không thanh tab, server trả view all) hay dữ liệu đã ở tab Tất cả → stay", () => {
    expect(autoSwitchStep(pending, shown({ relevantTab: false, view: "all" }), 3)).toBe("stay");
    expect(autoSwitchStep(pending, shown({ view: "all" }), 3)).toBe("stay");
  });
  it("xoá từ khoá → stay", () => {
    expect(autoSwitchStep({ q: "", state: "open" }, shown({ q: null }), 3)).toBe("stay");
  });
});
