import { describe, expect, it } from "vitest";
import {
  afterRemove,
  domainBlockView,
  domainErrorView,
  confirmButtonShown,
  gatewayErrorView,
  gatewayView,
  hostHint,
  hostPlaceholder,
  isOrgHost,
  parseSettings,
  removalImpact,
  removedNote,
  removeOutcomeOf,
  visibleDomainError,
  visibleWorkspaceError,
  workspaceErrorView,
  workspaceStateLabel,
  workspaceStateOf,
} from "./source-settings-logic.ts";
import type { GatewayDto, SettingsDto } from "./api.ts";

const WS = { id: 1, name: "Dự án A", host: "duan-a.slack.com", connections: 0, memoRunning: false };
const ORG = "tencongty.enterprise.slack.com";
const PLAIN = "tencongty.slack.com";
const view = (domain: string | null, workspaces = [] as SettingsDto["workspaces"]): SettingsDto => ({
  domain,
  workspaces,
  gateway: { status: "no_gateway", current: null, confirmed: null },
});
const current = { fingerprint: "aaaaaaaa", maskedBaseUrl: "https://l…" };
const confirmed = { fingerprint: "bbbbbbbb", confirmedAt: "2026-12-10T01:23:00.000Z" };

describe("parseSettings", () => {
  const body = {
    domain: PLAIN,
    workspaces: [{ ...WS, addedAt: "2026-12-10T00:00:00.000Z" }],
    gateway: { status: "changed", current, confirmed },
  };
  it("đọc SettingsView, chỉ giữ trường trang dùng", () => {
    expect(parseSettings(body)).toEqual({ domain: PLAIN, workspaces: [WS], gateway: { status: "changed", current, confirmed } });
  });
  it.each([
    null,
    {},
    { ...body, domain: 1 },
    { ...body, workspaces: [{ id: "1" }] },
    { ...body, workspaces: [{ ...WS, connections: undefined }] },
    { ...body, workspaces: [{ ...WS, connections: -1 }] },
    { ...body, workspaces: [{ ...WS, connections: 1.5 }] },
    { ...body, workspaces: [{ ...WS, memoRunning: "false" }] },
    { ...body, gateway: { status: "la", current: null, confirmed: null } },
    { ...body, gateway: { status: "not_confirmed", current: null, confirmed: null } },
    { ...body, gateway: { status: "confirmed", current, confirmed: null } },
  ])("thân sai dạng %j → null", (json) => {
    expect(parseSettings(json)).toBeNull();
  });
});

describe("phần domain (AC-12, AC-13)", () => {
  it("chưa đặt / đổi được / bị khoá khi còn workspace", () => {
    expect(domainBlockView(view(null))).toEqual({ state: "not_set", form: "new" });
    expect(domainBlockView(view(PLAIN))).toEqual({ state: "set", form: "change" });
    expect(domainBlockView(view(PLAIN, [WS]))).toEqual({ state: "set", form: null });
  });
  it("mã lỗi → câu; mã lạ → failed; chỉ invalid_domain là lỗi của ô", () => {
    expect(domainErrorView("invalid_domain")).toMatchObject({ code: "invalid_domain", field: true });
    expect(domainErrorView("workspaces_exist")).toMatchObject({ code: "workspaces_exist", field: false });
    for (const code of ["network", "internal", "ma_la", "invalid_input"]) {
      expect(domainErrorView(code)).toEqual({ code: "failed", field: false, message: "Không lưu được domain. Kiểm tra app còn chạy rồi thử lại." });
    }
  });
  it("workspaces_exist ẩn khi danh sách trống, lỗi khác giữ", () => {
    expect(visibleDomainError(domainErrorView("workspaces_exist"), 0)).toBeNull();
    expect(visibleDomainError(domainErrorView("workspaces_exist"), 1)).not.toBeNull();
    expect(visibleDomainError(domainErrorView("network"), 0)).not.toBeNull();
    expect(visibleDomainError(null, 0)).toBeNull();
  });
});

describe("phần workspace (AC-14, AC-15)", () => {
  it("trạng thái và nhãn", () => {
    expect(workspaceStateOf(view(null))).toBe("needs_domain");
    expect(workspaceStateOf(view(ORG))).toBe("empty");
    expect(workspaceStateOf(view(ORG, [WS]))).toBe("list");
    expect(workspaceStateLabel(0)).toBe("Chưa có");
    expect(workspaceStateLabel(2)).toBe("2 workspace");
  });
  it("placeholder và gợi ý theo loại domain", () => {
    expect(hostPlaceholder(ORG)).toBe("duan-a.slack.com");
    expect(hostPlaceholder(PLAIN)).toBe(PLAIN);
    expect(hostHint(ORG)).toContain(`Không ghi địa chỉ tổ chức ${ORG}`);
    expect(hostHint(PLAIN)).toContain(`Ghi đúng ${PLAIN}:`);
  });
  it("dòng mang đúng địa chỉ tổ chức Enterprise thì cảnh báo", () => {
    expect(isOrgHost(ORG, ORG)).toBe(true);
    expect(isOrgHost(WS.host, ORG)).toBe(false);
    expect(isOrgHost(PLAIN, PLAIN)).toBe(false);
    expect(isOrgHost(ORG, null)).toBe(false);
  });
  it.each([
    ["invalid_workspace_name", "name", "Tên gợi nhớ phải có"],
    ["workspace_name_taken", "name", "Đã có workspace mang tên này"],
    ["invalid_workspace_host", "host", "Địa chỉ không hợp lệ"],
    ["workspace_exists", "host", "Địa chỉ này đã có"],
    ["workspace_limit", "form", "Đã đủ 10 workspace"],
    ["domain_not_set", "form", "Chưa thêm được: domain Slack chưa được đặt"],
  ])("%s → vị trí %s", (code, field, start) => {
    const e = workspaceErrorView(code, PLAIN);
    expect(e).toMatchObject({ code, field });
    expect(e.message.startsWith(start)).toBe(true);
  });
  it("host_outside_domain: câu theo loại domain", () => {
    expect(workspaceErrorView("host_outside_domain", PLAIN)).toMatchObject({ field: "host" });
    expect(workspaceErrorView("host_outside_domain", PLAIN).message).toContain(`Domain đang lưu là ${PLAIN}`);
    expect(workspaceErrorView("host_outside_domain", ORG).message).toContain("tổ chức khác");
  });
  it("mã lạ, mạng → failed trên nút", () => {
    for (const code of ["network", "ma_la", "invalid_input"]) {
      expect(workspaceErrorView(code, PLAIN)).toEqual({ code: "failed", field: "form", message: "Không thêm được workspace. Kiểm tra app còn chạy rồi thử lại." });
    }
  });
});

describe("lỗi thêm workspace theo domain lúc gửi", () => {
  it.each(["host_outside_domain", "domain_not_set"])("%s ẩn khi domain đã khác", (code) => {
    const domain = code === "domain_not_set" ? null : PLAIN;
    expect(visibleWorkspaceError({ code, domain }, domain)).toMatchObject({ code });
    expect(visibleWorkspaceError({ code, domain }, ORG)).toBeNull();
  });
  it("câu dựng theo domain lúc lỗi; lỗi khác không phụ thuộc domain", () => {
    expect(visibleWorkspaceError({ code: "host_outside_domain", domain: PLAIN }, PLAIN)?.message).toContain(PLAIN);
    expect(visibleWorkspaceError({ code: "workspace_exists", domain: PLAIN }, ORG)).toMatchObject({ field: "host" });
    expect(visibleWorkspaceError(null, PLAIN)).toBeNull();
  });
});

describe("kết quả xoá (AC-16, AC-17)", () => {
  it("200 / 409 workspace_in_use / 404 workspace_not_found / còn lại", () => {
    expect(removeOutcomeOf(200, {})).toBe("removed");
    expect(removeOutcomeOf(409, { error: "workspace_in_use" })).toBe("workspace_in_use");
    expect(removeOutcomeOf(404, { error: "workspace_not_found" })).toBe("workspace_not_found");
    expect(removeOutcomeOf(404, { error: "not_found" })).toBe("failed");
    expect(removeOutcomeOf(500, { error: "internal" })).toBe("failed");
    expect(removeOutcomeOf(409, { error: "ma_la" })).toBe("failed");
  });
});

describe("gỡ workspace (178: AC-6 tới AC-10)", () => {
  const used = { ...WS, connections: 2 };
  const busy = { ...WS, memoRunning: true };

  it("loại hộp theo số người kết nối và memo đang chạy", () => {
    expect(removalImpact(WS)).toEqual({ kind: "none" });
    expect(removalImpact(used)).toEqual({ kind: "loss", people: 2, memoRunning: false });
    expect(removalImpact(busy)).toEqual({ kind: "loss", people: 0, memoRunning: true });
  });

  it("404, hoặc lỗi mà cấu hình mới không còn workspace → đã bị xoá trước", () => {
    expect(afterRemove("workspace_not_found", undefined, 1)).toEqual({ kind: "gone" });
    expect(afterRemove("failed", view(ORG), 1)).toEqual({ kind: "gone" });
    expect(afterRemove("workspace_in_use", view(ORG), 1)).toEqual({ kind: "gone" });
  });

  it("409 và cấu hình mới có thứ sẽ mất → hỏi lại với số liệu mới", () => {
    for (const fresh of [used, busy]) {
      expect(afterRemove("workspace_in_use", view(ORG, [fresh]), 1)).toEqual({ kind: "ask_again", workspace: fresh });
    }
  });

  it("còn lại → báo lỗi tại hộp; không tải lại được thì không đoán", () => {
    expect(afterRemove("workspace_in_use", view(ORG, [WS]), 1)).toEqual({ kind: "error", error: "workspace_in_use" });
    expect(afterRemove("workspace_in_use", undefined, 1)).toEqual({ kind: "error", error: "workspace_in_use" });
    expect(afterRemove("failed", view(ORG, [used]), 1)).toEqual({ kind: "error", error: "failed" });
    expect(afterRemove("failed", undefined, 1)).toEqual({ kind: "error", error: "failed" });
  });

  it("câu báo xong theo những gì hộp đã nói", () => {
    const tokens = "Đã xoá workspace “Dự án A” và token của mọi người ở đó khỏi app. Token trên Slack vẫn dùng được: nhắn họ tự thu hồi.";
    const memo = " Memo đang đọc workspace này đã dừng.";
    expect(removedNote("Dự án A", removalImpact(WS))).toBe("Đã xoá workspace “Dự án A”.");
    expect(removedNote("Dự án A", removalImpact(used))).toBe(tokens);
    expect(removedNote("Dự án A", removalImpact({ ...used, memoRunning: true }))).toBe(tokens + memo);
    expect(removedNote("Dự án A", removalImpact(busy))).toBe("Đã xoá workspace “Dự án A”." + memo);
  });
});

describe("phần địa chỉ AI (AC-18)", () => {
  it.each([
    ["no_gateway", "Chưa có địa chỉ AI", "neutral", false, false, false],
    ["not_confirmed", "Chưa xác nhận", "neutral", true, false, false],
    ["changed", "Đã đổi, cần xác nhận lại", "warning", true, true, true],
    ["confirmed", "Đã xác nhận", "ok", false, false, true],
  ] as const)("%s", (status, label, tone, confirm, confirmedFingerprint, confirmedAt) => {
    expect(gatewayView(status)).toMatchObject({ label, tone, confirm, confirmedFingerprint, confirmedAt });
  });
});

describe("lỗi xác nhận (AC-19)", () => {
  const gw = (status: GatewayDto["status"], fingerprint: string | null): GatewayDto => ({
    status,
    current: fingerprint === null ? null : { fingerprint, maskedBaseUrl: "x" },
    confirmed: null,
  });
  it("gateway_changed: nêu dấu vân mới; chưa tải lại được thì câu không có dấu vân", () => {
    const e = { code: "gateway_changed", sent: "aaaaaaaa" };
    expect(gatewayErrorView(e, gw("not_confirmed", "cccccccc"))?.message).toContain("Dấu vân mới là cccccccc.");
    expect(gatewayErrorView(e, gw("not_confirmed", "aaaaaaaa"))?.message).toContain("Không tải được dấu vân mới");
  });
  it("gateway_changed ẩn khi đã confirmed", () => {
    expect(gatewayErrorView({ code: "gateway_changed", sent: "a" }, gw("confirmed", "c"))).toBeNull();
  });
  it("no_gateway, mã lạ, không lỗi", () => {
    expect(gatewayErrorView({ code: "no_gateway", sent: "a" }, gw("no_gateway", null))).toEqual({ code: "no_gateway", message: "Chưa xác nhận: địa chỉ AI vừa không còn dùng được." });
    expect(gatewayErrorView({ code: "ma_la", sent: "a" }, gw("not_confirmed", "a"))).toEqual({ code: "failed", message: "Không xác nhận được. Kiểm tra app còn chạy rồi thử lại." });
    expect(gatewayErrorView(null, gw("not_confirmed", "a"))).toBeNull();
  });
  it("gateway_changed mà trạng thái mới là no_gateway → lỗi no_gateway", () => {
    expect(gatewayErrorView({ code: "gateway_changed", sent: "a" }, gw("no_gateway", null))).toEqual({
      code: "no_gateway",
      message: "Chưa xác nhận: địa chỉ AI vừa không còn dùng được.",
    });
  });
  it("confirmed ẩn mọi lỗi", () => {
    for (const code of ["gateway_changed", "no_gateway", "network"]) {
      expect(gatewayErrorView({ code, sent: "a" }, gw("confirmed", "c"))).toBeNull();
    }
  });
  it("gateway_changed: prop còn cũ thì dùng dấu vân mới đọc từ cache", () => {
    const e = { code: "gateway_changed", sent: "aaaaaaaa", fresh: "cccccccc" };
    expect(gatewayErrorView(e, gw("not_confirmed", "aaaaaaaa"))?.message).toContain("Dấu vân mới là cccccccc.");
  });
  it("nút xác nhận còn hay mất theo trạng thái", () => {
    expect((["no_gateway", "not_confirmed", "changed", "confirmed"] as const).map(confirmButtonShown)).toEqual([false, true, true, false]);
  });
});
