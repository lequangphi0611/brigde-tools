import { describe, expect, it } from "vitest";
import type { IssueSubIssuesDto, RelatedIssueDto } from "./api.ts";
import { collapsedRows, relatedIssueRef, relatedTitle, showParent, showRelations, showSubIssues, SUB_ISSUE_COLLAPSE_AT, subIssueRowView } from "./issue-relations.ts";

const inApp = (over: Partial<Extract<RelatedIssueDto, { kind: "in_app" }>> = {}): RelatedIssueDto => ({
  kind: "in_app",
  id: "I_B",
  repo: "fake/repo",
  number: 2,
  url: "https://ghes.example/fake/repo/issues/2",
  titleSource: "入力チェック",
  titleTranslation: { text: "Kiểm tra đầu vào", stale: false },
  closed: false,
  status: "Doing",
  assignees: ["alice"],
  contentsLoaded: true,
  subIssueCount: 1,
  ...over,
});
const offBoard = (over: Partial<Extract<RelatedIssueDto, { kind: "off_board" }>> = {}): RelatedIssueDto => ({
  kind: "off_board",
  repo: "fake/repo",
  number: 10,
  url: "https://ghes.example/fake/repo/issues/10",
  title: "CSV出力",
  closed: false,
  ...over,
});
const view = (over: Partial<IssueSubIssuesDto> = {}): IssueSubIssuesDto => ({ issueId: "I_A", parent: null, subIssues: null, ...over });

describe("054b AC-13: trình bày dòng quan hệ", () => {
  it("title Việt khi có bản dịch (kể cả stale), không thì titleSource; off_board luôn title Nhật", () => {
    expect(relatedTitle(inApp())).toEqual({ text: "Kiểm tra đầu vào", lang: "vi", tooltip: "Kiểm tra đầu vào\n入力チェック" });
    expect(relatedTitle(inApp({ titleTranslation: { text: "Bản cũ", stale: true } }))).toMatchObject({ text: "Bản cũ", lang: "vi" });
    expect(relatedTitle(inApp({ titleTranslation: null }))).toEqual({ text: "入力チェック", lang: "ja", tooltip: "入力チェック" });
    expect(relatedTitle(offBoard())).toEqual({ text: "CSV出力", lang: "ja", tooltip: "CSV出力" });
  });

  it("nhãn số in_app: #n khi cùng repo (không phân biệt hoa thường), owner/repo#n khi khác hoặc không biết repo đang xem", () => {
    expect(relatedIssueRef(inApp(), "fake/repo")).toBe("#2");
    expect(relatedIssueRef(inApp(), "Fake/Repo")).toBe("#2");
    expect(relatedIssueRef(inApp({ repo: "Fake/REPO" }), "fake/repo")).toBe("#2");
    expect(relatedIssueRef(inApp({ repo: "fake/other", number: 11 }), "fake/repo")).toBe("fake/other#11");
    expect(relatedIssueRef(inApp(), null)).toBe("fake/repo#2");
  });

  it("nhãn số off_board: luôn owner/repo#n, kể cả cùng repo với issue đang xem", () => {
    expect(relatedIssueRef(offBoard(), "fake/repo")).toBe("fake/repo#10");
    expect(relatedIssueRef(offBoard({ repo: "fake/other", number: 11 }), "fake/repo")).toBe("fake/other#11");
    expect(relatedIssueRef(offBoard(), null)).toBe("fake/repo#10");
  });

  it("dòng in_app: status null thì không có Status; assignees rỗng thì không có assignee; nhiều người nối bằng ', '", () => {
    expect(subIssueRowView(inApp(), "fake/repo")).toEqual({
      ref: "#2",
      title: { text: "Kiểm tra đầu vào", lang: "vi", tooltip: "Kiểm tra đầu vào\n入力チェック" },
      closed: false,
      contentsLoaded: true,
      status: "Doing",
      assignees: "alice",
    });
    const bare = subIssueRowView(inApp({ status: null, assignees: [], closed: true, contentsLoaded: false }), "fake/repo");
    expect(bare).toMatchObject({ status: null, assignees: null, closed: true, contentsLoaded: false });
    expect(subIssueRowView(inApp({ assignees: ["alice", "bob"] }), "fake/repo").assignees).toBe("alice, bob");
  });

  it("thẻ off_board: không Status, không assignee, không trạng thái tải", () => {
    expect(subIssueRowView(offBoard({ closed: true }), "fake/repo")).toEqual({
      ref: "fake/repo#10",
      title: { text: "CSV出力", lang: "ja", tooltip: "CSV出力" },
      closed: true,
      contentsLoaded: null,
      status: null,
      assignees: null,
    });
  });
});

describe("054b AC-13: khi nào khối hiện", () => {
  const empty = { total: 0, items: [], hidden: 0, inaccessible: 0 };
  it("không cha và (subIssues null hoặc total 0) → không hiện gì", () => {
    expect(showRelations(view())).toBe(false);
    expect(showRelations(view({ subIssues: empty }))).toBe(false);
  });
  it("có cha (kể cả hidden) → hiện dòng cha, không khối con khi total 0", () => {
    const v = view({ parent: { kind: "hidden" }, subIssues: empty });
    expect(showRelations(v)).toBe(true);
    expect(showParent(v)).toBe(true);
    expect(showSubIssues(v)).toBe(false);
    expect(showParent(view({ parent: offBoard() }))).toBe(true);
  });
  it("total > 0 → hiện khối, kể cả khi mọi con bị ẩn (items rỗng)", () => {
    const v = view({ subIssues: { total: 2, items: [], hidden: 2, inaccessible: 0 } });
    expect(showSubIssues(v)).toBe(true);
    expect(showRelations(v)).toBe(true);
    expect(showParent(v)).toBe(false);
  });
});

describe("054b UI-5: thu gọn khi nhiều sub-issue", () => {
  const items = (n: number) => Array.from({ length: n }, (_, i) => i);
  it("≤ 10 dòng: hiện hết, không thu gọn", () => {
    expect(collapsedRows(items(SUB_ISSUE_COLLAPSE_AT), false)).toEqual({ rows: items(10), hiddenRows: 0, collapsible: false });
    expect(collapsedRows(items(3), true)).toEqual({ rows: items(3), hiddenRows: 0, collapsible: false });
  });
  it("> 10 dòng: mặc định 10 dòng đầu, mở thì hết; số dòng còn lại tính theo items", () => {
    expect(collapsedRows(items(12), false)).toEqual({ rows: items(10), hiddenRows: 2, collapsible: true });
    expect(collapsedRows(items(12), true)).toEqual({ rows: items(12), hiddenRows: 2, collapsible: true });
    expect(collapsedRows(items(55), false).hiddenRows).toBe(45);
  });
});
