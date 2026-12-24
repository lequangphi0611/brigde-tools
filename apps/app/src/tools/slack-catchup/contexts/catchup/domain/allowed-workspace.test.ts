import { describe, expect, it } from "vitest";
import { addWorkspaceRefusal, hostWithinDomain, MAX_WORKSPACES, MAX_WORKSPACE_NAME, parseWorkspaceName } from "./allowed-workspace.ts";
import { parseSlackAllowedDomain } from "./slack-workspace.ts";

const host = (raw: string) => parseSlackAllowedDomain(raw)!;
const ORG = host("congty.enterprise.slack.com");
const PLAIN = host("congty");

describe("173 AC-3 tên workspace", () => {
  it("bỏ khoảng trắng thừa, giữ tiếng Việt và tiếng Nhật", () => {
    expect(parseWorkspaceName("  Dự án   A ")).toBe("Dự án A");
    expect(parseWorkspaceName("開発")).toBe("開発");
    expect(parseWorkspaceName("x".repeat(MAX_WORKSPACE_NAME))).toHaveLength(MAX_WORKSPACE_NAME);
  });

  it("rỗng, quá dài, ký tự điều khiển hay ký tự ẩn → null", () => {
    for (const raw of ["", "   ", "x".repeat(MAX_WORKSPACE_NAME + 1), "a\nb", "a\u0000b", "a\u202eb", "a\u200bb"]) expect([raw, parseWorkspaceName(raw)]).toEqual([raw, null]);
  });
});

describe("173 AC-3 host trong domain được phép", () => {
  it("domain thường: chỉ chính nó", () => {
    expect(hostWithinDomain(PLAIN, PLAIN)).toBe(true);
    expect(hostWithinDomain(PLAIN, host("congty2"))).toBe(false);
    expect(hostWithinDomain(PLAIN, ORG)).toBe(false);
  });

  it("domain tổ chức: chính nó hoặc <workspace>.slack.com, không phải tổ chức khác", () => {
    expect(hostWithinDomain(ORG, ORG)).toBe(true);
    expect(hostWithinDomain(ORG, host("duan-a"))).toBe(true);
    expect(hostWithinDomain(ORG, host("khac.enterprise.slack.com"))).toBe(false);
  });
});

describe("173 AC-3 thêm vào danh sách", () => {
  const existing = [{ name: "Dự án A", host: host("duan-a") }];

  it("thêm được", () => {
    expect(addWorkspaceRefusal(ORG, existing, { name: "Dự án B", host: host("duan-b") })).toBeNull();
  });

  it("ngoài domain, trùng host, trùng tên không phân biệt hoa thường", () => {
    expect(addWorkspaceRefusal(PLAIN, [], { name: "B", host: host("duan-b") })).toBe("host_outside_domain");
    expect(addWorkspaceRefusal(ORG, existing, { name: "B", host: host("duan-a") })).toBe("workspace_exists");
    expect(addWorkspaceRefusal(ORG, existing, { name: "DỰ ÁN A", host: host("duan-b") })).toBe("workspace_name_taken");
  });

  it("đủ số tối đa", () => {
    const full = Array.from({ length: MAX_WORKSPACES }, (_, i) => ({ name: `W${i}`, host: host(`w${i}`) }));
    expect(addWorkspaceRefusal(ORG, full, { name: "Thêm", host: host("them") })).toBe("workspace_limit");
    expect(addWorkspaceRefusal(ORG, full.slice(1), { name: "Thêm", host: host("them") })).toBeNull();
  });
});
