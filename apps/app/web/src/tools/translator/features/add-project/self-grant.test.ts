import { describe, expect, it } from "vitest";
import { addErrorCopy, inspectErrorCopy } from "./add-project-error.ts";
import { selfGrantBlockState, selfGrantCopy, selfGrantErrorCopy, selfGrantName, selfGrantStatusLine, type SelfGrantErrorCode } from "./self-grant.ts";

const OPS = ["gh ", "`", "pnpm", "GH_HOST", "config.json", "xem log của app", "hạn chế"];
const CODES: readonly SelfGrantErrorCode[] = ["tracked_not_granted", "owner_not_allowed", "not_tracked", "already_tracked", "unknown"];

describe("119 AC-14 selfGrantName", () => {
  it("title có chữ → title", () => {
    expect(selfGrantName("Bảng thứ hai", "https://ghes.example/orgs/fake/projects/2")).toBe("Bảng thứ hai");
  });
  it("title null hoặc rỗng → owner/number đọc từ URL (orgs, users, có /views/…)", () => {
    expect(selfGrantName(null, "https://ghes.example/orgs/fake/projects/2")).toBe("fake/2");
    expect(selfGrantName("  ", " https://ghes.example/users/someone/projects/7/views/1 ")).toBe("someone/7");
  });
  it("không đọc được URL → null", () => {
    expect(selfGrantName(null, "abc")).toBeNull();
    expect(selfGrantName(null, "https://ghes.example/acme/web/issues/1")).toBeNull();
  });
});

describe("119 UI-1 copy khối wizard-self-grant", () => {
  it("tiêu đề theo tên, không tên → câu chung", () => {
    expect(selfGrantCopy.title("Bảng thứ hai")).toBe("Board “Bảng thứ hai” đã được theo dõi trong app.");
    expect(selfGrantCopy.title(null)).toBe("Board này đã được theo dõi trong app.");
  });
  it("thân, nút, không lệnh vận hành, không chữ hạn chế", () => {
    const all = [selfGrantCopy.body1, selfGrantCopy.body2, selfGrantCopy.button, selfGrantCopy.pending, selfGrantCopy.title("x")].join(" ");
    expect(selfGrantCopy.button).toBe("Xem board này");
    expect(selfGrantCopy.pending).toBe("Đang mở…");
    for (const w of OPS) expect(all, w).not.toContain(w);
  });
  it("dòng role=status theo trạng thái", () => {
    expect(selfGrantStatusLine(false)).toBe("Board đã có trong app, bạn tự mở được quyền xem.");
    expect(selfGrantStatusLine(true)).toBe("Đang mở quyền xem…");
  });
  it("data-state: đang gửi > lỗi > sẵn sàng", () => {
    expect(selfGrantBlockState(false, null)).toBe("ready");
    expect(selfGrantBlockState(true, null)).toBe("granting");
    expect(selfGrantBlockState(false, "not_tracked")).toBe("error");
    expect(selfGrantBlockState(true, "unknown")).toBe("granting");
  });
});

describe("119 UI-3 selfGrantErrorCopy", () => {
  it("bước Project: đúng chuỗi e2e, tracked_not_granted chứa nguyên câu 118", () => {
    expect(selfGrantErrorCopy("tracked_not_granted", "project").text).toBe(
      "Không mở được quyền xem: admin vừa đổi cài đặt của board này. Bạn chưa được cấp quyền xem board này. Nhờ admin cấp quyền xem cho bạn.",
    );
    expect(selfGrantErrorCopy("tracked_not_granted", "project").text).toContain(inspectErrorCopy({ code: "tracked_not_granted" }, { host: "h", login: null, owners: null }, "member").hint);
    expect(selfGrantErrorCopy("not_tracked", "project").text).toBe("Không mở được quyền xem: board vừa bị gỡ khỏi app. Bấm Kiểm tra lại nếu muốn thêm board này như board mới.");
    expect(selfGrantErrorCopy("owner_not_allowed", "project").text).toBe(
      "Không mở được quyền xem: owner của board vừa bị bỏ khỏi danh sách admin cho phép. Nhờ admin cấp quyền xem board này cho bạn.",
    );
    expect(selfGrantErrorCopy("already_tracked", "project").text).toBe("Bạn đã được cấp quyền xem board này.");
    expect(selfGrantErrorCopy("unknown", "project").text).toBe("Không mở được quyền xem. Lỗi không rõ. Thử lại; nếu vẫn lỗi, báo admin.");
  });
  it("bước Xác nhận: chỉ not_tracked khác", () => {
    expect(selfGrantErrorCopy("not_tracked", "confirm").text).toBe("Không mở được quyền xem: board vừa bị gỡ khỏi app. Bấm Thêm project nếu muốn thêm board này như board mới.");
    for (const code of CODES.filter((c) => c !== "not_tracked")) expect(selfGrantErrorCopy(code, "confirm")).toEqual(selfGrantErrorCopy(code, "project"));
  });
  it("chỉ unknown giữ nút; already_tracked có link Backlog", () => {
    for (const code of CODES) expect(selfGrantErrorCopy(code, "project").keepButton, code).toBe(code === "unknown");
    expect(selfGrantErrorCopy("already_tracked", "project").backlogLink).toBe(true);
    expect(selfGrantErrorCopy("not_tracked", "project").backlogLink).toBe(false);
  });
  it("copy member mọi mã không có lệnh vận hành, không chữ hạn chế", () => {
    for (const step of ["project", "confirm"] as const) for (const code of CODES) for (const w of OPS) expect(selfGrantErrorCopy(code, step).text, `${code} ${w}`).not.toContain(w);
  });
});

describe("119 UI-2 addErrorCopy self_grantable", () => {
  it("câu đua bước Xác nhận, không link, không chữ hạn chế", () => {
    const c = addErrorCopy({ code: "self_grantable", title: "Bảng thứ hai" }, "member");
    expect(c).toEqual({
      title: "Không thêm được project.",
      hint: "Board vừa được người khác thêm vào app nên không cần thêm nữa. Bạn tự mở được quyền xem board này mà không cần nhờ admin.",
      backlogSeq: null,
    });
    for (const w of OPS) expect(c.hint).not.toContain(w);
  });
  it("tracked_not_granted của inspect giữ đúng chuỗi 118", () => {
    const c = inspectErrorCopy({ code: "tracked_not_granted" }, { host: "h", login: null, owners: ["fake"] }, "member");
    expect(c.title).toBe("Board này đã được theo dõi trong app.");
    expect(c.hint).toBe("Bạn chưa được cấp quyền xem board này. Nhờ admin cấp quyền xem cho bạn.");
  });
});
