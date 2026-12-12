import { describe, expect, it } from "vitest";
import { canCreate, createInviteBody, grantLine, DEFAULT_EXPIRY, expiryOptions, expiryValue, parseExpiry, projectLabel, rowActions, statusLabel, toolDisplayName } from "./invite-logic.ts";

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

  it("088 AC-5 tool không theo project: gửi { tool } không projects; kèm translator thì gồm cả hai", () => {
    expect(createInviteBody({ "worklog-assistant": true }, 7)).toEqual({ tools: [{ tool: "worklog-assistant" }], expiresInDays: 7 });
    expect(createInviteBody({ translator: ["org:fake/1"], "worklog-assistant": true }, 7).tools).toEqual([
      { tool: "translator", projects: ["org:fake/1"] },
      { tool: "worklog-assistant" },
    ]);
    expect(createInviteBody({ translator: [] }, 7).tools).toEqual([]);
  });

  it("088 AC-5 canCreate: chọn riêng tool không theo project là đủ; tool phải có scope none trong danh mục", () => {
    const cat = [
      { tool: "translator", scope: "project" as const, projects: [{ id: "org:fake/1", title: null, ref: "r" }] },
      { tool: "worklog-assistant", scope: "none" as const, projects: [] },
    ];
    expect(canCreate({ "worklog-assistant": true }, cat)).toBe(true);
    expect(canCreate({ "worklog-assistant": true, translator: [] }, cat)).toBe(true);
    expect(canCreate({ "worklog-assistant": true, translator: ["org:fake/1"] }, cat)).toBe(true);
    expect(canCreate({ "worklog-assistant": true, translator: ["org:fake/9"] }, cat)).toBe(false);
    expect(canCreate({ "worklog-assistant": true }, cat.slice(0, 1))).toBe(false);
    expect(canCreate({ translator: true }, cat)).toBe(false);
    expect(canCreate({ "worklog-assistant": ["org:fake/1"] }, cat)).toBe(false);
  });

  it("088 AC-5 dòng quyền của hàng link: tool không project chỉ in tên tool", () => {
    const name = (id: string) => (id === "translator" ? "Issue Translator" : id === "worklog-assistant" ? "Worklog Assistant" : id);
    expect(grantLine({ tool: "worklog-assistant", projects: [] }, name)).toBe("Worklog Assistant");
    expect(grantLine({ tool: "worklog-assistant" }, name)).toBe("Worklog Assistant");
    expect(grantLine({ tool: "translator", projects: [{ id: "org:fake/1", title: "Fake Project", ref: "fake/1", tracked: true }, { id: "org:fake/2", title: null, ref: "fake/2", tracked: false }] }, name)).toBe(
      "Issue Translator · Fake Project, fake/2 (đã thôi theo dõi)",
    );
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
