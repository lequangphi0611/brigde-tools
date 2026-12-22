import { describe, expect, it } from "vitest";
import { sharedKeyFeatureLabel } from "../../ai-connection/shared-key-features.ts";
import { copy } from "./ai-settings-copy.ts";
import { scopeBlockView, scopeDisplay, scopeErrorView, scopeNoAppKey } from "./shared-key-scope-logic.ts";

/** 115 UI-1: logic thuần của khối "Phạm vi key chung" trên Cài đặt AI, copy nguyên văn. */

const ON = { features: [{ feature: "worklog", shared: true }] } as const;
const OFF = { features: [{ feature: "worklog", shared: false }] } as const;
const SET_KEY = { state: "set", masked: "sk-…AAAA", model: "m", authHeader: "bearer", updatedAt: "2026-12-16T00:00:00.000Z" } as const;

describe("115 copy khối Phạm vi key chung (UI-1)", () => {
  it("tiêu đề, câu dẫn, trạng thái, tải, lỗi nguyên văn", () => {
    const c = copy.sharedScope;
    expect(c.title).toBe("Phạm vi key chung");
    expect(c.lead1).toBe("Chọn tính năng AI nào được dùng key chung của app cho người dùng chưa lưu key AI riêng. Đổi là lưu ngay, áp cho lần gọi AI kế tiếp.");
    expect(c.lead2).toBe(
      "Tắt một tính năng thì người dùng chưa có key riêng (kể cả admin) không dùng được tính năng đó bằng key chung và được hướng dẫn tới trang Key AI. Người đã có key riêng không bị ảnh hưởng. Job dịch issue của app không thuộc phạm vi này.",
    );
    expect([c.on, c.off]).toEqual(["Dùng key chung", "Không dùng key chung"]);
    expect(c.saving).toBe("Đang lưu phạm vi key chung…");
    expect(c.loading).toBe("Đang tải phạm vi key chung…");
    expect(c.loadErrorTitle).toBe("Không tải được phạm vi key chung");
    expect(c.loadErrorBody).toBe("Các khối khác của trang vẫn dùng được. Kiểm tra app còn chạy rồi thử lại.");
    expect(c.retry).toBe("Thử lại");
    expect(c.noAppKey).toBe("Key của app chưa dùng được (chưa lưu hoặc cần nhập lại) nên hiện chưa ai dùng key chung. Phạm vi đã chọn vẫn được giữ.");
  });

  it("nhãn theo mã: worklog → Worklog Assistant; mã lạ (kể cả tên thuộc tính của Object) → chính mã", () => {
    expect(sharedKeyFeatureLabel("worklog")).toEqual({ text: "Worklog Assistant", known: true });
    // 116 UI-3
    expect(sharedKeyFeatureLabel("member-translate")).toEqual({ text: "Issue Translator (Dịch ngay của thành viên)", known: true });
    expect(sharedKeyFeatureLabel("x-moi")).toEqual({ text: "x-moi", known: false });
    expect(sharedKeyFeatureLabel("constructor")).toEqual({ text: "constructor", known: false });
  });
});

describe("116 UI-3 hàng member-translate", () => {
  it("nhãn + mô tả chính xác; worklog giữ nguyên", () => {
    const v = scopeBlockView({ features: [{ feature: "worklog", shared: true }, { feature: "member-translate", shared: true }] }, null);
    expect(v.rows.map((r) => [r.feature, r.label, r.mono, r.description])).toEqual([
      ["worklog", "Worklog Assistant", false, "Soạn log bằng chat, câu hỏi của AI, học từ lần sửa, Cải thiện instruction."],
      [
        "member-translate",
        "Issue Translator (Dịch ngay của thành viên)",
        false,
        "Dịch ngay của thành viên trên board được xem, cả dịch lại nội dung dịch lỗi. Dịch ngay của admin và job tự dịch vẫn dùng key của app.",
      ],
    ]);
  });
});

describe("115 view khối Phạm vi key chung", () => {
  it("đã lưu bật: checked = saved, nhãn 'Dùng key chung', có mô tả, không bận", () => {
    expect(scopeBlockView(ON, null)).toEqual({
      busy: false,
      rows: [
        {
          feature: "worklog",
          label: "Worklog Assistant",
          mono: false,
          description: "Soạn log bằng chat, câu hỏi của AI, học từ lần sửa, Cải thiện instruction.",
          saved: true,
          checked: true,
          status: "Dùng key chung",
          disabled: false,
        },
      ],
    });
  });

  it("đang lưu tắt: checked = giá trị mới, saved giữ giá trị server, mọi công tắc vô hiệu", () => {
    const v = scopeBlockView(ON, { feature: "worklog", shared: false });
    expect(v.busy).toBe(true);
    expect(v.rows[0]).toMatchObject({ saved: true, checked: false, status: "Không dùng key chung", disabled: true });
  });

  it("đang lưu tính năng khác: hàng này giữ giá trị đã lưu nhưng vẫn vô hiệu", () => {
    const v = scopeBlockView({ features: [{ feature: "worklog", shared: false }, { feature: "x", shared: true }] }, { feature: "x", shared: false });
    expect(v.rows[0]).toMatchObject({ checked: false, saved: false, disabled: true });
    expect(v.rows[1]).toMatchObject({ feature: "x", label: "x", mono: true, description: null, checked: false, saved: true });
  });

  it("đã lưu tắt", () => {
    expect(scopeBlockView(OFF, null).rows[0]).toMatchObject({ saved: false, checked: false, status: "Không dùng key chung", disabled: false });
  });

  it("lỗi lưu: unknown_feature câu riêng; mạng, invalid_input, mã khác → failed", () => {
    expect(scopeErrorView("worklog", "network")).toEqual({ error: "failed", feature: "worklog", text: "Không lưu được thay đổi cho Worklog Assistant, hãy thử lại." });
    expect(scopeErrorView("worklog", "invalid_input")).toMatchObject({ error: "failed" });
    expect(scopeErrorView("worklog", "forbidden")).toMatchObject({ error: "failed" });
    expect(scopeErrorView("worklog", "unknown_feature")).toEqual({
      error: "unknown_feature",
      feature: "worklog",
      text: "App không còn tính năng Worklog Assistant trong danh mục. Tải lại trang.",
    });
    expect(scopeErrorView("cu", "unknown_feature").text).toBe("App không còn tính năng cu trong danh mục. Tải lại trang.");
  });

  it("đang tải / lỗi tải; có dữ liệu thì giữ dù lần làm mới lỗi", () => {
    expect(scopeDisplay(undefined, false)).toEqual({ kind: "loading" });
    expect(scopeDisplay(undefined, true)).toEqual({ kind: "error" });
    expect(scopeDisplay(ON, true)).toEqual({ kind: "ready", view: ON });
  });

  it("dòng key app chưa dùng được: chưa lưu hoặc cần nhập lại", () => {
    expect(scopeNoAppKey({ state: "not_set" })).toBe(true);
    expect(scopeNoAppKey({ ...SET_KEY, state: "needs_reentry" })).toBe(true);
    expect(scopeNoAppKey(SET_KEY)).toBe(false);
  });
});
