import { describe, expect, it } from "vitest";
import { summarize, type SampleResult, type SideResult } from "./parity-report.ts";
import { formatParityStatusLine, isParityStatusCode, statusFieldsOf } from "./status-line.ts";

const side = (ms: number, outcome: "ok" | "fail" = "ok", requests?: number): SideResult => ({
  outcome,
  ...(outcome === "fail" ? { code: "translate:timeout" } : {}),
  ms,
  calls: [{ ms, result: outcome === "ok" ? "ok" : "timeout", ...(requests !== undefined ? { requests } : {}) }],
  model: null,
  jaLeft: 0,
});
const sample = (file: string, cli: SideResult, api: SideResult): SampleResult => ({ file, segments: 1, srcChars: 1, jaChars: 1, source: [], sides: { "claude-cli": cli, "anthropic-api": api } });

describe("dòng trạng thái translate-parity (070 D-9)", () => {
  it("OK với số liệu theo thứ tự cố định, khớp summary (ms theo mẫu)", () => {
    const summary = summarize(
      [
        sample("a.json", side(100), side(50, "ok", 2)),
        sample("b.json", side(500), side(70, "fail", 1)),
        { file: "c.json", segments: 0, srcChars: 0, jaChars: 0, inputError: "input_encoding", source: [] },
      ],
      1,
    );
    const line = formatParityStatusLine({ outcome: "OK", fields: { ...statusFieldsOf(summary), data: "APP_DATA_DIR" } });
    expect(line).toBe(
      "translate-parity OK samples=3 ignored=1 inputErr=1 cliOk=2 cliFail=0 apiOk=1 apiFail=1 cliMsMed=300 cliMsMax=500 apiMsMed=60 apiMsMax=70 fallback=1 data=APP_DATA_DIR",
    );
  });

  it("không có mẫu nào có kết quả → không có trường ms", () => {
    const line = formatParityStatusLine({ outcome: "FAIL", code: "interrupted", fields: statusFieldsOf(summarize([], 0)) });
    expect(line).toBe("translate-parity FAIL interrupted samples=0 ignored=0 inputErr=0 cliOk=0 cliFail=0 apiOk=0 apiFail=0 fallback=0");
  });

  it.each([
    "usage",
    "samples_not_found",
    "no_samples",
    "too_many_samples",
    "translate:not_configured",
    "data_dir_invalid",
    "storage:db_missing",
    "storage:schema_outdated",
    "credential:key_not_set",
    "credential:base_url_needs_reentry",
    "output_exists",
    "output_write",
    "interrupted",
    "internal",
  ])("mã %s hợp lệ", (code) => {
    expect(isParityStatusCode(code)).toBe(true);
    expect(formatParityStatusLine({ outcome: "FAIL", code, fields: {} })).toBe(`translate-parity FAIL ${code}`);
  });

  it("FAIL kèm field và code an toàn", () => {
    expect(formatParityStatusLine({ outcome: "FAIL", code: "translate:not_configured", fields: { field: "timeoutSeconds", data: "fallback" } })).toBe(
      "translate-parity FAIL translate:not_configured field=timeoutSeconds data=fallback",
    );
    expect(formatParityStatusLine({ outcome: "FAIL", code: "output_write", fields: { code: "EACCES" } })).toBe("translate-parity FAIL output_write code=EACCES");
  });

  it("giá trị lạ làm hàm ném (không lộ model, URL, tên file, nội dung)", () => {
    const bad: Array<Parameters<typeof formatParityStatusLine>[0]> = [
      { outcome: "FAIL", code: "translate:process_failed", fields: {} },
      { outcome: "FAIL", code: "https://litellm.corp-test.local", fields: {} },
      { outcome: "FAIL", code: "credential:Key", fields: {} },
      { outcome: "FAIL", fields: {} },
      { outcome: "OK", code: "usage", fields: {} },
      { outcome: "OK", fields: { samples: -1 } },
      { outcome: "OK", fields: { cliMsMed: 1.5 } },
      { outcome: "OK", fields: { samples: "2" as unknown as number } },
      { outcome: "OK", fields: { field: "token" } },
      { outcome: "OK", fields: { code: "sk-test TOKEN" } },
      { outcome: "OK", fields: { code: "corp/Fast-Alias@2" } },
      { outcome: "OK", fields: { data: "C:/Users/x" as "fallback" } },
      { outcome: "OK", fields: { model: "corp/x" } as never },
      { outcome: "MAYBE" as "OK", fields: {} },
    ];
    for (const input of bad) expect(() => formatParityStatusLine(input)).toThrow(Error);
  });
});
