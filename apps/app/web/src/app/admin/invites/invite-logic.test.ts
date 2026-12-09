import { describe, expect, it } from "vitest";
import { canCreate, createInviteBody, DEFAULT_EXPIRY, expiryOptions, expiryValue, parseExpiry, projectLabel, rowActions, statusLabel, toolDisplayName } from "./invite-logic.ts";

describe("058 AC-14 logic thuần màn Link mời", () => {
  it("lựa chọn hạn dùng 1 / 7 / 30 / không hạn, mặc định 7", () => {
    expect(expiryOptions).toEqual([1, 7, 30, null]);
    expect(DEFAULT_EXPIRY).toBe(7);
    expect(expiryOptions.map(expiryValue)).toEqual(["1", "7", "30", "none"]);
    expect(parseExpiry("none")).toBeNull();
    expect(parseExpiry("30")).toBe(30);
    expect(parseExpiry("lạ")).toBe(DEFAULT_EXPIRY);
  });

  it("thân tạo link giữ thứ tự project đã chọn, bỏ tool không chọn gì", () => {
    expect(createInviteBody({ translator: ["org:fake/2", "org:fake/1"], other: [] }, 7)).toEqual({
      tools: [{ tool: "translator", projects: ["org:fake/2", "org:fake/1"] }],
      expiresInDays: 7,
    });
    expect(createInviteBody({ translator: ["org:fake/1"] }, null).expiresInDays).toBeNull();
  });

  it("canCreate: cần chọn ít nhất một project, đều nằm trong danh mục của đúng tool", () => {
    const cat = [{ tool: "translator", scope: "project" as const, projects: [{ id: "org:fake/1", title: null, ref: "r" }] }];
    expect(canCreate({}, cat)).toBe(false);
    expect(canCreate({ translator: [] }, cat)).toBe(false);
    expect(canCreate({ translator: ["org:fake/1"] }, [])).toBe(false);
    expect(canCreate({ translator: ["org:fake/1"] }, cat)).toBe(true);
    expect(canCreate({ translator: ["org:fake/9"] }, cat)).toBe(false);
    expect(canCreate({ other: ["org:fake/1"] }, cat)).toBe(false);
  });

  it("tên tool tra từ registry, rơi về id", () => {
    const reg = [{ id: "translator", name: "Issue Translator" }];
    expect(toolDisplayName(reg, "translator")).toBe("Issue Translator");
    expect(toolDisplayName(reg, "lạ")).toBe("lạ");
  });

  it("nhãn trạng thái", () => {
    expect(statusLabel("active")).toBe("Đang mời");
    expect(statusLabel("stopped")).toBe("Đã dừng");
    expect(statusLabel("expired")).toBe("Hết hạn");
  });

  it("chỉ link đang mời có sao chép và dừng", () => {
    expect(rowActions("active")).toEqual({ copy: true, stop: true });
    expect(rowActions("stopped")).toEqual({ copy: false, stop: false });
    expect(rowActions("expired")).toEqual({ copy: false, stop: false });
  });

  it("nhãn project: title ?? ref; đã thôi theo dõi thì kèm ghi chú", () => {
    expect(projectLabel({ id: "org:fake/1", title: "Fake Project", ref: "fake/1", tracked: true })).toBe("Fake Project");
    expect(projectLabel({ id: "org:fake/1", title: null, ref: "fake/1", tracked: true })).toBe("fake/1");
    expect(projectLabel({ id: "org:fake/2", title: null, ref: "fake/2", tracked: false })).toBe("fake/2 (đã thôi theo dõi)");
  });
});

describe("059 joinedLabel", () => {
  it("0 → Chưa ai vào; n → n người đã vào", async () => {
    const { joinedLabel } = await import("./invite-logic.ts");
    expect(joinedLabel(0)).toBe("Chưa ai vào");
    expect(joinedLabel(1)).toBe("1 người đã vào");
  });
});
