import { describe, expect, it } from "vitest";
import { focusPanelOnIssueChange } from "./panel-focus.ts";

const at = (over: Partial<{ inPanel: boolean; lost: boolean; rowIssueId: string | null }>) => ({ inPanel: false, lost: false, rowIssueId: null, ...over });

describe("focusPanelOnIssueChange (112 D-5)", () => {
  it("mở issue từ chính dòng của nó (bấm link dòng, Tải nội dung) → vào panel", () => {
    expect(focusPanelOnIssueChange(at({ rowIssueId: "I_D" }), "I_D")).toBe(true);
  });
  it("j/k khi focus ở dòng khác → giữ focus", () => {
    expect(focusPanelOnIssueChange(at({ rowIssueId: "I_F" }), "I_D")).toBe(false);
  });
  it("focus ở chỗ khác ngoài dòng (ô mở bằng URL, nút lọc) → giữ focus", () => {
    expect(focusPanelOnIssueChange(at({}), "I_D")).toBe(false);
  });
  it("focus đã ở panel → không dời", () => {
    expect(focusPanelOnIssueChange(at({ inPanel: true }), "I_D")).toBe(false);
  });
  it("focus đã rơi (body) → vào panel", () => {
    expect(focusPanelOnIssueChange(at({ lost: true }), "I_D")).toBe(true);
  });
});
