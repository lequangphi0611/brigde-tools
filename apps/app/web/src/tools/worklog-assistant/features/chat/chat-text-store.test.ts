import { describe, expect, it } from "vitest";
import { createChatTextStore } from "./chat-text-store.ts";

function memory(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    storage: {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
      removeItem: (k: string) => void data.delete(k),
    },
  };
}
const KEY = "bridge-tools.worklog-chat-text";

describe("192 AC-12 câu chat đang gõ", () => {
  it("đọc lại đúng chữ của đúng người; người khác không thấy", () => {
    const m = memory();
    const store = createChatTextStore(() => m.storage);
    store.write("mai", "午前はログイン画面");
    expect(store.read("mai")).toBe("午前はログイン画面");
    expect(store.read("an")).toBe("");
    expect(store.read(null)).toBe("");
  });

  it("chữ trống, gửi xong hay xoá thì không còn gì lưu", () => {
    const m = memory();
    const store = createChatTextStore(() => m.storage);
    store.write("mai", "a");
    store.write("mai", "");
    expect(m.data.has(KEY)).toBe(false);
    store.write("mai", "đã gõ");
    store.sent("câu khác");
    expect(store.read("mai")).toBe("đã gõ");
    store.sent("đã gõ");
    expect(m.data.has(KEY)).toBe(false);
    store.write("mai", "b");
    store.clear();
    expect(m.data.has(KEY)).toBe(false);
  });

  it("người khác đăng nhập (phiên trước hết hạn) thì bỏ hẳn, chính người đó thì giữ", () => {
    const m = memory();
    const store = createChatTextStore(() => m.storage);
    store.write("mai", "đang gõ dở");
    store.claim("mai");
    expect(store.read("mai")).toBe("đang gõ dở");
    store.claim("an");
    expect(m.data.has(KEY)).toBe(false);
  });

  it("chưa biết người dùng thì không lưu", () => {
    const m = memory();
    createChatTextStore(() => m.storage).write(null, "a");
    expect(m.data.size).toBe(0);
  });

  it("giá trị lưu hỏng hay storage ném lỗi: coi như trống, không vỡ", () => {
    for (const raw of ["{", "null", '"x"', '{"user":"mai","text":5}']) {
      expect(createChatTextStore(() => memory({ [KEY]: raw }).storage).read("mai"), raw).toBe("");
    }
    const broken = createChatTextStore(() => {
      throw new Error("SecurityError");
    });
    expect(() => {
      broken.write("mai", "a");
      broken.sent("a");
      broken.clear();
    }).not.toThrow();
    expect(broken.read("mai")).toBe("");
  });
});
