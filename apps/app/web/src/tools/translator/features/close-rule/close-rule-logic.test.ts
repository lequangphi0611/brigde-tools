import { describe, expect, it } from "vitest";
import { canRemoveFromBacklog } from "../project-removal/index.ts";
import {
  canEditCloseRuleFromBacklog,
  closeRuleDialogView,
  closeRuleErrorIsFinal,
  inspectResultOf,
  refreshOnClose,
  saveResultOf,
  type CloseRuleInspect,
  type CloseRuleSaveErrorCode,
} from "./close-rule-logic.ts";

const OK_BODY = {
  seq: 2,
  title: "Bảng thứ hai",
  rule: { statusField: "Status", closedStatuses: ["Done"] },
  fields: [{ name: "Status", options: ["Todo", "Doing", "Done", "Verified"] }],
  suggestion: { statusField: "Status", closedStatuses: ["Done"] },
};
const READY: CloseRuleInspect = inspectResultOf(200, OK_BODY);
const OPS_WORDS = ["config.json", "GH_HOST", "pnpm", "gh auth", "xem log của app", "`"];
const MEMBER_COUNT = /\d+\s*member/i;

function expectNoOps(text: string): void {
  for (const w of OPS_WORDS) expect(text, w).not.toContain(w);
  expect(text).not.toMatch(MEMBER_COUNT);
}

describe("inspectResultOf (D-5)", () => {
  it("200 đúng hình → ready", () => {
    expect(READY).toEqual({ kind: "ready", data: OK_BODY });
    expect(inspectResultOf(200, { ...OK_BODY, title: null, rule: { statusField: null, closedStatuses: [] } }).kind).toBe("ready");
  });
  it("200 hỏng → error unknown", () => {
    expect(inspectResultOf(200, { ...OK_BODY, fields: [{ name: "Status" }] })).toEqual({ kind: "error", code: "unknown", reason: null });
    expect(inspectResultOf(200, { ...OK_BODY, rule: { statusField: 1, closedStatuses: [] } }).kind).toBe("error");
    expect(inspectResultOf(200, undefined).kind).toBe("error");
  });
  it("409 với ba lý do → denied (kể cả shared_with_others); lý do lạ → error", () => {
    for (const reason of ["config_project", "not_adder", "shared_with_others"] as const) {
      expect(inspectResultOf(409, { error: reason })).toEqual({ kind: "denied", reason });
    }
    expect(inspectResultOf(409, { error: "khác" })).toEqual({ kind: "error", code: "unknown", reason: null });
  });
  it("404 project_not_found → gone; 404 khác → error", () => {
    expect(inspectResultOf(404, { error: "project_not_found" })).toEqual({ kind: "gone" });
    expect(inspectResultOf(404, {}).kind).toBe("error");
  });
  it("502 github_failed → error có lý do; mạng hỏng / 5xx / 400 → unknown", () => {
    expect(inspectResultOf(502, { error: "github_failed", reason: "network" })).toEqual({ kind: "error", code: "github_failed", reason: "network" });
    expect(inspectResultOf(502, { error: "github_failed" })).toEqual({ kind: "error", code: "github_failed", reason: null });
    expect(inspectResultOf(null, undefined)).toEqual({ kind: "error", code: "unknown", reason: null });
    expect(inspectResultOf(500, {})).toEqual({ kind: "error", code: "unknown", reason: null });
    expect(inspectResultOf(400, { error: "invalid_input" })).toEqual({ kind: "error", code: "unknown", reason: null });
  });
});

describe("saveResultOf (D-5)", () => {
  it("200 → saved", () => {
    expect(saveResultOf(200, { seq: 2, rule: { statusField: "Status", closedStatuses: ["Done", "Verified"] }, changed: true })).toEqual({
      kind: "saved",
      rule: { statusField: "Status", closedStatuses: ["Done", "Verified"] },
      changed: true,
    });
    expect(saveResultOf(200, { seq: 2, rule: { statusField: null, closedStatuses: [] }, changed: false })).toEqual({
      kind: "saved",
      rule: { statusField: null, closedStatuses: [] },
      changed: false,
    });
  });
  it("409 shared_with_others / not_adder / config_project, 404, 400 closed_without_field → mã tương ứng", () => {
    expect(saveResultOf(409, { error: "shared_with_others" })).toEqual({ kind: "failed", code: "shared_with_others" });
    expect(saveResultOf(409, { error: "not_adder" })).toEqual({ kind: "failed", code: "not_adder" });
    expect(saveResultOf(409, { error: "config_project" })).toEqual({ kind: "failed", code: "config_project" });
    expect(saveResultOf(404, { error: "project_not_found" })).toEqual({ kind: "failed", code: "project_not_found" });
    expect(saveResultOf(400, { error: "closed_without_field" })).toEqual({ kind: "failed", code: "closed_without_field" });
  });
  it("mạng hỏng, 5xx, invalid_input, 200 hỏng, phản hồi lạ → unknown", () => {
    expect(saveResultOf(null, undefined)).toEqual({ kind: "failed", code: "unknown" });
    expect(saveResultOf(500, {})).toEqual({ kind: "failed", code: "unknown" });
    expect(saveResultOf(400, { error: "invalid_input" })).toEqual({ kind: "failed", code: "unknown" });
    expect(saveResultOf(200, { seq: 2, rule: { statusField: "Status" }, changed: true })).toEqual({ kind: "failed", code: "unknown" });
    expect(saveResultOf(409, { error: "khác" })).toEqual({ kind: "failed", code: "unknown" });
  });
});

describe("closeRuleErrorIsFinal", () => {
  it("409 và 404 kết thúc; closed_without_field, unknown giữ nút Lưu", () => {
    const final: CloseRuleSaveErrorCode[] = ["shared_with_others", "not_adder", "config_project", "project_not_found"];
    for (const c of final) expect(closeRuleErrorIsFinal(c), c).toBe(true);
    expect(closeRuleErrorIsFinal("closed_without_field")).toBe(false);
    expect(closeRuleErrorIsFinal("unknown")).toBe(false);
  });
});

describe("canEditCloseRuleFromBacklog (UI-2)", () => {
  it("chỉ member là người thêm; cùng kết quả canRemoveFromBacklog", () => {
    const cases = [
      { isAdmin: false, addedByMe: true },
      { isAdmin: false, addedByMe: false },
      { isAdmin: false, addedByMe: undefined },
      { isAdmin: true, addedByMe: true },
      { isAdmin: true, addedByMe: false },
    ];
    for (const c of cases) expect(canEditCloseRuleFromBacklog(c), JSON.stringify(c)).toBe(canRemoveFromBacklog(c));
    expect(canEditCloseRuleFromBacklog({ isAdmin: false, addedByMe: true })).toBe(true);
    expect(canEditCloseRuleFromBacklog({ isAdmin: true, addedByMe: true })).toBe(false);
  });
});

describe("refreshOnClose", () => {
  it("chỉ khi board không còn: inspect gone hoặc lưu trả project_not_found", () => {
    expect(refreshOnClose({ kind: "gone" }, null)).toBe(true);
    expect(refreshOnClose(READY, "project_not_found")).toBe(true);
    expect(refreshOnClose(READY, "shared_with_others")).toBe(false);
    expect(refreshOnClose(READY, null)).toBe(false);
    expect(refreshOnClose(null, null)).toBe(false);
  });
});

describe("closeRuleDialogView (UI-3)", () => {
  const base = { name: "Bảng thứ hai", saveError: null, saved: null, stale: null } as const;

  it("loading: tiêu đề, chỉ Huỷ", () => {
    const v = closeRuleDialogView({ ...base, role: "admin", inspect: null });
    expect(v).toMatchObject({ state: "loading", title: "Quy tắc đóng của board Bảng thứ hai", canSave: false, cancelLabel: "Huỷ", reason: null });
  });

  it("ready: câu thân theo vai trò; admin có câu thứ hai", () => {
    const admin = closeRuleDialogView({ ...base, role: "admin", inspect: READY });
    expect(admin).toMatchObject({ state: "ready", canSave: true, cancelLabel: "Huỷ", formDisabled: false, error: null });
    expect(admin.body).toBe(
      "App coi issue là đã đóng khi issue bị đóng trên GitHub, hoặc khi nằm ở một cột bạn chọn dưới đây. Issue đã đóng không được dịch hay báo, kể cả comment mới. Quy tắc dùng chung cho mọi người xem board này.",
    );
    const member = closeRuleDialogView({ ...base, role: "member", inspect: READY });
    expect(member.body).toBe(
      "App coi issue là đã đóng khi issue bị đóng trên GitHub, hoặc khi nằm ở một cột bạn chọn dưới đây. Issue đã đóng không được dịch hay báo, kể cả comment mới.",
    );
    expect(member.current).toEqual({ field: "Status", closed: "Done" });
  });

  it("ready: quy tắc đang lưu nguyên văn, kể cả không dùng field", () => {
    const none = inspectResultOf(200, { ...OK_BODY, rule: { statusField: null, closedStatuses: [] } });
    expect(closeRuleDialogView({ ...base, role: "member", inspect: none }).current).toEqual({ field: "Không dùng field", closed: "Chỉ dùng trạng thái đóng của issue" });
  });

  it("ready: câu cảnh báo tên lạ theo loại", () => {
    const options = closeRuleDialogView({ ...base, role: "admin", inspect: READY, stale: { kind: "options", field: "Status", options: ["Done", "Đã xong"] } });
    expect(options.stale).toEqual({
      kind: "options",
      title: "Quy tắc đang lưu có tên không còn trên board",
      text: "Cột “Done”, “Đã xong” không còn trong field “Status” (có thể đã đổi tên hoặc bị xoá trên GitHub), nên đã bỏ chọn. Lưu thì quy tắc theo đúng những gì đang chọn dưới đây.",
    });
    const field = closeRuleDialogView({ ...base, role: "member", inspect: READY, stale: { kind: "field", field: "Trạng thái" } });
    expect(field.stale?.text).toBe(
      "Field “Trạng thái” không còn trên board (có thể đã đổi tên hoặc bị xoá trên GitHub), nên chưa field nào được chọn. Lưu thì quy tắc theo đúng những gì đang chọn dưới đây.",
    );
    expect(closeRuleDialogView({ ...base, role: "admin", inspect: READY }).stale).toBeNull();
  });

  it("lỗi khi lưu: mã kết thúc bỏ nút Lưu, Huỷ thành Đóng, form tắt; mã khác giữ", () => {
    const shared = closeRuleDialogView({ ...base, role: "member", inspect: READY, saveError: "shared_with_others" });
    expect(shared).toMatchObject({ state: "ready", canSave: false, cancelLabel: "Đóng", formDisabled: true });
    expect(shared.error).toEqual({
      code: "shared_with_others",
      text: "Không lưu được: board vừa được cấp cho người khác hoặc thêm vào link mời còn hiệu lực, nên chỉ admin sửa được quy tắc đóng. Nhờ admin sửa.",
    });
    expect(closeRuleDialogView({ ...base, role: "member", inspect: READY, saveError: "not_adder" }).error?.text).toBe(
      "Không lưu được: bạn không phải người thêm board này. Nhờ admin sửa quy tắc đóng nếu cần.",
    );
    expect(closeRuleDialogView({ ...base, role: "admin", inspect: READY, saveError: "config_project" }).error?.text).toBe(
      "Không lưu được: board này khai báo trong config.json, chỉ sửa được quy tắc đóng trong file.",
    );
    expect(closeRuleDialogView({ ...base, role: "member", inspect: READY, saveError: "config_project" }).error?.text).toBe(
      "Không lưu được: board này do admin khai báo trong cấu hình của app.",
    );
    const gone = closeRuleDialogView({ ...base, role: "admin", inspect: READY, saveError: "project_not_found" });
    expect(gone).toMatchObject({ canSave: false, cancelLabel: "Đóng" });
    expect(gone.error?.text).toBe("Board không còn trong danh sách đang theo dõi, có thể vừa được gỡ ở nơi khác.");
    const noField = closeRuleDialogView({ ...base, role: "admin", inspect: READY, saveError: "closed_without_field" });
    expect(noField).toMatchObject({ canSave: true, cancelLabel: "Huỷ", formDisabled: false });
    expect(noField.error?.text).toBe("Không lưu được: chọn một field trạng thái trước khi chọn cột đã đóng.");
    const unknown = closeRuleDialogView({ ...base, role: "member", inspect: READY, saveError: "unknown" });
    expect(unknown).toMatchObject({ canSave: true, cancelLabel: "Huỷ" });
    expect(unknown.error?.text).toBe("Không lưu được quy tắc, hãy thử lại.");
  });

  it("denied: tiêu đề, câu theo lý do và vai trò, không Lưu, Đóng", () => {
    const shared = closeRuleDialogView({ ...base, role: "member", inspect: { kind: "denied", reason: "shared_with_others" } });
    expect(shared).toMatchObject({
      state: "denied",
      reason: "shared_with_others",
      title: "Không sửa được quy tắc đóng của board Bảng thứ hai",
      canSave: false,
      cancelLabel: "Đóng",
      body: "Board này đã được cấp cho người khác hoặc có trong link mời còn hiệu lực, nên chỉ admin sửa được quy tắc đóng. Nhờ admin sửa nếu cần đổi cột đã đóng.",
    });
    expect(closeRuleDialogView({ ...base, role: "member", inspect: { kind: "denied", reason: "not_adder" } }).body).toBe(
      "Bạn không phải người thêm board này nên không sửa được quy tắc đóng. Nhờ admin sửa nếu cần đổi cột đã đóng.",
    );
    expect(closeRuleDialogView({ ...base, role: "admin", inspect: { kind: "denied", reason: "config_project" } }).body).toBe(
      "Board này khai báo trong file cấu hình của app (config.json) nên không sửa quy tắc đóng ở đây được. Sửa statusField, closedStatuses của board trong file rồi khởi động lại app; app đọc lại quy tắc khi khởi động.",
    );
    expect(closeRuleDialogView({ ...base, role: "member", inspect: { kind: "denied", reason: "config_project" } }).body).toBe(
      "Board này do admin khai báo trong cấu hình của app nên chỉ admin sửa được quy tắc đóng.",
    );
  });

  it("gone: tiêu đề riêng, câu 120a, Đóng", () => {
    expect(closeRuleDialogView({ ...base, role: "admin", inspect: { kind: "gone" } })).toMatchObject({
      state: "gone",
      title: "Board không còn được theo dõi",
      body: "Board này không còn trong danh sách đang theo dõi, có thể vừa được gỡ ở nơi khác.",
      canSave: false,
      cancelLabel: "Đóng",
    });
  });

  it("error: câu theo mã, lý do và vai trò", () => {
    const adminNet = closeRuleDialogView({ ...base, role: "admin", inspect: { kind: "error", code: "github_failed", reason: "not_authenticated" } });
    expect(adminNet).toMatchObject({ state: "error", canSave: false, cancelLabel: "Huỷ", title: "Quy tắc đóng của board Bảng thứ hai" });
    expect(adminNet.loadError).toEqual({
      code: "github_failed",
      reason: "not_authenticated",
      title: "Không đọc được field của board từ GitHub",
      body: "`gh` chưa đăng nhập vào máy chủ GitHub. Chạy `gh auth login --hostname GH_HOST` rồi thử lại.",
    });
    expect(closeRuleDialogView({ ...base, role: "admin", inspect: { kind: "error", code: "github_failed", reason: "project_not_found" } }).loadError?.body).toBe(
      "GitHub không thấy board này: board có thể đã bị xoá, đổi số, hoặc tài khoản `gh` của app không còn quyền xem board. Kiểm tra board trên GitHub rồi thử lại.",
    );
    const member = closeRuleDialogView({ ...base, role: "member", inspect: { kind: "error", code: "github_failed", reason: "network" } });
    expect(member.loadError).toMatchObject({ title: "App không đọc được field của board từ GitHub", reason: "network" });
    expect(closeRuleDialogView({ ...base, role: "member", inspect: { kind: "error", code: "github_failed", reason: "project_not_found" } }).loadError?.body).toBe(
      "GitHub không thấy board này: board có thể đã bị xoá hoặc app không còn quyền xem board. Báo admin.",
    );
    expect(closeRuleDialogView({ ...base, role: "admin", inspect: { kind: "error", code: "unknown", reason: null } }).loadError).toEqual({
      code: "unknown",
      reason: null,
      title: "Không tải được quy tắc đóng của board",
      body: "Kiểm tra app còn chạy rồi thử lại.",
    });
  });

  it("saved: câu theo changed, tóm tắt quy tắc mới, chỉ Đóng", () => {
    const changed = closeRuleDialogView({ ...base, role: "admin", inspect: READY, saved: { rule: { statusField: "Status", closedStatuses: ["Done", "Verified"] }, changed: true } });
    expect(changed).toMatchObject({ state: "saved", canSave: false, cancelLabel: "Đóng", title: "Quy tắc đóng của board Bảng thứ hai" });
    expect(changed.saved).toEqual({
      changed: true,
      text: "Đã lưu quy tắc đóng.",
      field: "Status",
      closed: "Done, Verified",
      apply: "Backlog, Inbox và việc dịch, báo đổi theo quy tắc mới sau lần quét board kế tiếp (vài giây tới vài phút).",
    });
    const same = closeRuleDialogView({ ...base, role: "member", inspect: READY, saved: { rule: { statusField: null, closedStatuses: [] }, changed: false } });
    expect(same.saved).toEqual({ changed: false, text: "Quy tắc không đổi.", field: "Không dùng field", closed: "Chỉ dùng trạng thái đóng của issue", apply: null });
  });

  it("copy member không có lệnh vận hành, config.json, GH_HOST, số member", () => {
    const inspects: CloseRuleInspect[] = [
      null as unknown as CloseRuleInspect,
      READY,
      { kind: "denied", reason: "config_project" },
      { kind: "denied", reason: "not_adder" },
      { kind: "denied", reason: "shared_with_others" },
      { kind: "gone" },
      ...["not_authenticated", "scope_missing", "gh_not_found", "network", "timeout", "process_failed", "bad_output", "project_not_found", "khác"].map(
        (reason): CloseRuleInspect => ({ kind: "error", code: "github_failed", reason }),
      ),
      { kind: "error", code: "unknown", reason: null },
    ];
    const codes: CloseRuleSaveErrorCode[] = ["shared_with_others", "not_adder", "config_project", "project_not_found", "closed_without_field", "unknown"];
    for (const inspect of inspects) {
      const v = closeRuleDialogView({ ...base, role: "member", inspect, stale: { kind: "options", field: "Status", options: ["Done"] } });
      expectNoOps(JSON.stringify(v));
    }
    for (const code of codes) expectNoOps(JSON.stringify(closeRuleDialogView({ ...base, role: "member", inspect: READY, saveError: code })));
    expectNoOps(JSON.stringify(closeRuleDialogView({ ...base, role: "member", inspect: READY, saved: { rule: { statusField: "Status", closedStatuses: ["Done"] }, changed: true } })));
  });
});
