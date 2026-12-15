import { describe, expect, it } from "vitest";
import { directUnitOfWork } from "../../../../../shared/testing/direct-unit-of-work.ts";
import { MemorySettingStore } from "../../../../../shared/testing/memory-setting-store.ts";
import { GetJiraSetup, JIRA_BASE_URL_SETTING_KEY, JIRA_FLAVOR_SETTING_KEY, readJiraFlavor, SetJiraBaseUrl } from "./jira-setup.ts";

function setup() {
  const settings = new MemorySettingStore();
  const lines: string[] = [];
  const log = (l: string) => lines.push(l);
  return { settings, lines, get: new GetJiraSetup({ settings }), set: new SetJiraBaseUrl({ settings, log, unitOfWork: directUnitOfWork }) };
}

describe("GetJiraSetup / SetJiraBaseUrl (088 D-5, AC-1, AC-2, AC-8, AC-9, AC-10, AC-16)", () => {
  it("khoá setting là worklog.jiraBaseUrl", () => {
    expect(JIRA_BASE_URL_SETTING_KEY).toBe("worklog.jiraBaseUrl");
  });

  it("chưa đặt: member thấy configured=false, admin thấy baseUrl null", () => {
    const s = setup();
    expect(s.get.forMember()).toEqual({ jira: { configured: false } });
    expect(s.get.forAdmin()).toEqual({ baseUrl: null, insecure: false });
  });

  it("đặt địa chỉ hợp lệ: lưu dạng chuẩn hoá, ghi đè, trả { baseUrl, insecure }, log URL_SET không có URL", () => {
    const s = setup();
    expect(s.set.set("  https://jira.example.test/jira/  ", 3)).toEqual({ ok: true, baseUrl: "https://jira.example.test/jira", insecure: false });
    expect(s.settings.values.get("worklog.jiraBaseUrl")).toBe("https://jira.example.test/jira");
    expect(s.get.forMember()).toEqual({ jira: { configured: true } });
    expect(s.get.forAdmin()).toEqual({ baseUrl: "https://jira.example.test/jira", insecure: false });
    expect(s.set.set("http://jira-b.example.test", 3)).toEqual({ ok: true, baseUrl: "http://jira-b.example.test", insecure: true });
    expect(s.get.forAdmin()).toEqual({ baseUrl: "http://jira-b.example.test", insecure: true });
    expect(s.lines).toEqual(["[jira] URL_SET by=3 scheme=https", "[jira] URL_SET by=3 scheme=http"]);
    expect(s.lines.join("\n")).not.toMatch(/jira\.example|jira-b|example\.test/);
  });

  it("địa chỉ không hợp lệ: không lưu, không log, giữ địa chỉ cũ", () => {
    const s = setup();
    s.set.set("https://jira.example.test", 1);
    const writes = s.settings.writes;
    expect(s.set.set("https://jira.example.test/rest/api/2", 1)).toEqual({ ok: false, error: "invalid_jira_url", reason: "has_rest_path" });
    expect(s.set.set("", 1)).toEqual({ ok: false, error: "invalid_jira_url", reason: "empty" });
    expect(s.settings.writes).toBe(writes);
    expect(s.lines).toHaveLength(1);
    expect(s.get.forAdmin()).toEqual({ baseUrl: "https://jira.example.test", insecure: false });
  });

  it("giá trị đã lưu hỏng (không qua parse) đọc như chưa đặt", () => {
    const s = setup();
    s.settings.values.set("worklog.jiraBaseUrl", "ftp://x");
    expect(s.get.forMember()).toEqual({ jira: { configured: false } });
    expect(s.get.forAdmin()).toEqual({ baseUrl: null, insecure: false });
  });
});

describe("Loại Jira (102 D-2, AC-10)", () => {
  /** UnitOfWork ghi nhận số lần `run` và ghi bên trong. */
  function uowSetup() {
    const settings = new MemorySettingStore();
    const lines: string[] = [];
    const runs: number[] = [];
    const unitOfWork = {
      run: <T>(fn: () => T): T => {
        const before = settings.writes;
        const out = fn();
        runs.push(settings.writes - before);
        return out;
      },
    };
    return { settings, lines, runs, get: new GetJiraSetup({ settings }), set: new SetJiraBaseUrl({ settings, log: (l) => lines.push(l), unitOfWork }) };
  }

  it("khoá setting worklog.jiraFlavor; vắng hoặc hỏng đọc như server", () => {
    const s = uowSetup();
    expect(JIRA_FLAVOR_SETTING_KEY).toBe("worklog.jiraFlavor");
    expect(s.get.flavor()).toEqual({ flavor: "server" });
    for (const bad of ["dc", "Cloud", "", " cloud"]) {
      s.settings.values.set(JIRA_FLAVOR_SETTING_KEY, bad);
      expect(readJiraFlavor(s.settings)).toBe("server");
    }
    s.settings.values.set(JIRA_FLAVOR_SETTING_KEY, "cloud");
    expect(s.get.flavor()).toEqual({ flavor: "cloud" });
  });

  it("lưu địa chỉ + loại trong một UnitOfWork; FLAVOR_SET chỉ khi loại đổi; flavor vắng giữ loại", () => {
    const s = uowSetup();
    expect(s.set.set("https://e2e-cloud.example.test", 2, "cloud")).toEqual({ ok: true, baseUrl: "https://e2e-cloud.example.test", insecure: false });
    expect(s.runs).toEqual([2]);
    expect(s.settings.values.get(JIRA_FLAVOR_SETTING_KEY)).toBe("cloud");
    expect(s.lines).toEqual(["[jira] URL_SET by=2 scheme=https", "[jira] FLAVOR_SET by=2 flavor=cloud"]);
    s.set.set("https://e2e-cloud.example.test", 2, "cloud");
    s.set.set("https://e2e-cloud.example.test", 2);
    expect(s.get.flavor()).toEqual({ flavor: "cloud" });
    s.set.set("https://e2e-cloud.example.test", 3, "server");
    expect(s.lines.slice(2)).toEqual(["[jira] URL_SET by=2 scheme=https", "[jira] URL_SET by=2 scheme=https", "[jira] URL_SET by=3 scheme=https", "[jira] FLAVOR_SET by=3 flavor=server"]);
    expect(s.get.forAdmin()).toEqual({ baseUrl: "https://e2e-cloud.example.test", insecure: false });
  });

  it("loại vắng (mặc định server) rồi đặt server tường minh: không FLAVOR_SET; loại hỏng rồi đặt server: không FLAVOR_SET", () => {
    const s = uowSetup();
    s.set.set("https://jira.example.test", 1, "server");
    s.settings.values.set(JIRA_FLAVOR_SETTING_KEY, "dc");
    s.set.set("https://jira.example.test", 1, "server");
    expect(s.lines).toEqual(["[jira] URL_SET by=1 scheme=https", "[jira] URL_SET by=1 scheme=https"]);
  });

  it("địa chỉ sai: không ghi địa chỉ lẫn loại, không log", () => {
    const s = uowSetup();
    expect(s.set.set("ftp://x", 1, "cloud")).toMatchObject({ ok: false, error: "invalid_jira_url" });
    expect(s.settings.writes).toBe(0);
    expect(s.runs).toEqual([]);
    expect(s.lines).toEqual([]);
  });
});
