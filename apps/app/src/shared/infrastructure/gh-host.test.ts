import { describe, expect, it } from "vitest";
import { MemorySettingStore } from "../testing/memory-setting-store.ts";
import { acceptGhHost, GH_HOST_SETTING_KEY, resolveGhHost } from "./gh-host.ts";

describe("resolveGhHost (181 AC-1, AC-2, AC-3)", () => {
  it("chỉ config: nguồn config", () => {
    for (const env of [undefined, "", "  "]) expect(resolveGhHost(env, "ghes.example")).toEqual({ host: "ghes.example", source: "config", mismatch: false });
  });
  it("env thắng và giữ nguyên giá trị; khác config (bỏ khoảng trắng, không kể hoa thường) thì mismatch", () => {
    expect(resolveGhHost("https://odd/", undefined)).toEqual({ host: "https://odd/", source: "env", mismatch: false });
    expect(resolveGhHost(" GHES.Example ", "ghes.example")).toEqual({ host: " GHES.Example ", source: "env", mismatch: false });
    expect(resolveGhHost("a.example", "b.example")).toEqual({ host: "a.example", source: "env", mismatch: true });
  });
  it("không có ở đâu: null", () => {
    expect(resolveGhHost(undefined, undefined)).toBeNull();
    expect(resolveGhHost("", undefined)).toBeNull();
    expect(resolveGhHost(" \t ", undefined)).toBeNull();
  });
});

describe("acceptGhHost (181 AC-7)", () => {
  function run(stored: string | null, host: string, hasData: boolean, renamedFrom?: string) {
    const settings = new MemorySettingStore();
    if (stored !== null) settings.values.set(GH_HOST_SETTING_KEY, stored);
    const ok = acceptGhHost({ settings, host, hasData: () => hasData, ...(renamedFrom ? { renamedFrom } : {}) });
    return { ok, stored: settings.values.get(GH_HOST_SETTING_KEY) ?? null };
  }
  it("chưa ghi nhận: ghi nhận, không lỗi", () => expect(run(null, "a.example", true)).toEqual({ ok: true, stored: "a.example" }));
  it("cùng máy chủ khác hoa thường: ok", () => expect(run("a.example", " A.Example ", true)).toMatchObject({ ok: true }));
  it("khác, có dữ liệu: từ chối, không ghi", () => expect(run("a.example", "b.example", true)).toEqual({ ok: false, stored: "a.example" }));
  it("khác, chưa có dữ liệu: đổi tự do", () => expect(run("a.example", "b.example", false)).toEqual({ ok: true, stored: "b.example" }));
  it("đổi tên đúng máy chủ cũ: ghi máy chủ mới", () => expect(run("a.example", "b.example", true, "A.EXAMPLE")).toEqual({ ok: true, stored: "b.example" }));
  it("ghHostRenamedFrom không khớp: từ chối", () => expect(run("a.example", "b.example", true, "c.example")).toEqual({ ok: false, stored: "a.example" }));
});
