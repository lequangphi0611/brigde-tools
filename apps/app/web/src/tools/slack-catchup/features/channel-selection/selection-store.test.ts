import { describe, expect, it } from "vitest";
import { createSelectionStore } from "./selection-store.ts";

const entry = { workspaceId: 1, channelId: "C1", name: "du-an-a", workspaceName: "Dự án A" };

describe("175f AC-19 store lựa chọn", () => {
  it("đổi channel hay ngày tăng revision; thêm trùng và bỏ thứ không có thì không", () => {
    const store = createSelectionStore();
    store.add(entry);
    store.add(entry);
    store.remove([{ workspaceId: 2, channelId: "C1" }]);
    expect(store.get().revision).toBe(1);
    store.setFrom("2026-11-24");
    store.setTo("");
    store.remove([entry]);
    expect(store.get()).toMatchObject({ selected: [], from: "2026-11-24", to: "", revision: 4 });
  });

  it("cập nhật tên lần thấy cuối không tính là đổi lựa chọn", () => {
    const store = createSelectionStore();
    store.add(entry);
    store.remember([{ ...entry, name: "doi-ten" }]);
    expect(store.get()).toMatchObject({ selected: [{ name: "doi-ten" }], revision: 1 });
  });

  it("cùng người thì giữ; người khác hay đăng xuất thì bỏ hết", () => {
    const store = createSelectionStore();
    store.claim("an");
    store.add(entry);
    store.setTo("2026-11-28");
    store.claim("an");
    expect(store.get().selected).toHaveLength(1);
    store.claim("binh");
    expect(store.get()).toMatchObject({ selected: [], from: "", to: null });
    store.add(entry);
    store.signOut();
    store.claim("binh");
    expect(store.get().selected).toEqual([]);
  });
});
