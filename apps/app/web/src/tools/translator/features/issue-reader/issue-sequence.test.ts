import { describe, expect, it } from "vitest";
import { backlogSequence, inboxSequence, nextIssueId, queueSequence } from "./issue-sequence.ts";

describe("nextIssueId", () => {
  const ids = ["A", "D", "F"];
  it("j đi xuống, k đi lên", () => {
    expect(nextIssueId(ids, "D", "next")).toBe("F");
    expect(nextIssueId(ids, "D", "prev")).toBe("A");
  });
  it("hết đầu/cuối thì null, không vòng", () => {
    expect(nextIssueId(ids, "F", "next")).toBeNull();
    expect(nextIssueId(ids, "A", "prev")).toBeNull();
  });
  it("issue đang xem không còn trong dãy → null", () => {
    expect(nextIssueId(ids, "X", "next")).toBeNull();
    expect(nextIssueId([], "A", "prev")).toBeNull();
  });
});

describe("dãy theo từng danh sách", () => {
  it("Inbox: mọi dòng theo thứ tự", () => {
    expect(inboxSequence([{ id: "A" }, { id: "D" }, { id: "F" }])).toEqual(["A", "D", "F"]);
  });
  it("Backlog: bỏ dòng chưa tải nội dung", () => {
    expect(
      backlogSequence([
        { id: "A", contentsLoaded: true },
        { id: "E", contentsLoaded: false },
        { id: "D", contentsLoaded: true },
      ]),
    ).toEqual(["A", "D"]);
  });
  it("Hàng đợi: đang dịch → chờ → lỗi, bỏ trùng issue", () => {
    expect(queueSequence({ running: [{ issueId: "A" }], waiting: [{ issueId: "D" }, { issueId: "A" }], failed: [{ issueId: "G" }, { issueId: "D" }] })).toEqual(["A", "D", "G"]);
  });
});
