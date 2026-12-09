import { describe, expect, it } from "vitest";
import { cardRefText, projectDisplayName, switchErrorCopy, tileAccessibleName, tileRefText, tileTarget } from "./viewing-project-labels.ts";

const titled = { title: "Fake Project", owner: "fake", number: 1 };
const untitled = { title: null, owner: "fake", number: 3 };

describe("viewing-project-labels (048)", () => {
  it("tên và ref", () => {
    expect(projectDisplayName(titled)).toBe("Fake Project");
    expect(projectDisplayName(untitled)).toBe("fake/3");
    expect(projectDisplayName({ ...untitled, title: "  " })).toBe("fake/3");
    expect(tileRefText(titled)).toBe("fake/1");
    expect(tileRefText(untitled)).toBeNull();
    expect(cardRefText(titled)).toBe("fake/1");
    expect(cardRefText(untitled)).toBe("Chưa có tên trên GitHub");
  });

  it("đích và tên truy cập của ô sidebar", () => {
    expect(tileTarget(2, true)).toBe("/projects");
    expect(tileTarget(1, true)).toBe("/projects/new");
    expect(tileAccessibleName(titled, 2, true)).toBe("Project đang xem Fake Project fake/1, đổi project");
    expect(tileAccessibleName(untitled, 1, true)).toBe("Project đang xem fake/3, thêm project");
  });

  it("copy lỗi", () => {
    expect(switchErrorCopy("not_found").detail).toBe("Danh sách bên dưới đã được làm mới.");
    expect(switchErrorCopy("error")).toEqual({ title: "Không đổi được project: app không phản hồi.", detail: null });
  });
});

describe("031 AC-8 tileTarget theo vai trò", () => {
  it("admin giữ quy tắc 048; member luôn tới /projects", () => {
    expect(tileTarget(1, false)).toBe("/projects");
    expect(tileTarget(2, false)).toBe("/projects");
    expect(tileTarget(1, true)).toBe("/projects/new");
    expect(tileAccessibleName({ title: "Bảng", owner: "fake", number: 2 }, 1, false)).toBe("Project đang xem Bảng fake/2, đổi project");
  });
});
