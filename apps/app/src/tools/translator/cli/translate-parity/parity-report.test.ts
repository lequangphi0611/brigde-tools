import { TranslationFailure } from "@app/core-translate";
import { describe, expect, it } from "vitest";
import {
  buildReport,
  countJaLeft,
  formatReportJson,
  formatSideBySide,
  median,
  reportDirName,
  sideResultFail,
  sideResultOk,
  summarize,
  type CallRecord,
  type ParityRun,
  type SampleResult,
  type SideResult,
} from "./parity-report.ts";

const TOKEN = "sk-test-TOKEN-070";
const BASE_URL = "https://litellm.corp-test.local/gw";

const okSide = (texts: Record<string, string>, calls: CallRecord[], model: string | null = "fake-model"): SideResult =>
  sideResultOk({ segments: Object.entries(texts).map(([id, text]) => ({ id, text })), model }, calls.reduce((n, c) => n + c.ms, 0), calls);

const sample = (file: string, source: Array<[string, string]>, cli: SideResult, api: SideResult): SampleResult => ({
  file,
  segments: source.length,
  srcChars: source.reduce((n, [, t]) => n + t.length, 0),
  jaChars: 0,
  source: source.map(([id, text]) => ({ id, text })),
  sides: { "claude-cli": cli, "anthropic-api": api },
});

const run = (samples: SampleResult[], extra: Partial<ParityRun> = {}): ParityRun => ({
  startedAt: "2026-12-11T03:04:05.000Z",
  finishedAt: "2026-12-11T03:10:00.000Z",
  interrupted: false,
  cliConfiguredModel: "sonnet",
  apiRequestedModel: "corp/Fast-Alias@2",
  apiMaxOutputTokens: 16_384,
  ignored: 1,
  samples,
  ...extra,
});

describe("median (070 D-7, AC-9)", () => {
  it("lẻ → phần tử giữa; chẵn → trung bình hai phần tử giữa làm tròn xuống; rỗng → null; không đổi mảng vào", () => {
    const xs = [300, 100, 200];
    expect(median(xs)).toBe(200);
    expect(xs).toEqual([300, 100, 200]);
    expect(median([50, 70])).toBe(60);
    expect(median([1, 2])).toBe(1);
    expect(median([7])).toBe(7);
    expect(median([])).toBeNull();
  });
});

describe("số liệu độ trễ T3 (AC-9)", () => {
  it("ms theo mẫu và theo lần gọi cho mỗi phía", () => {
    const a = sample("a.json", [["title", "題"]], okSide({ title: "[vi] 題" }, [{ ms: 100, result: "ok" }]), okSide({ title: "[vi] 題" }, [{ ms: 50, result: "ok", requests: 1 }]));
    const b = sample(
      "b.json",
      [["title", "題"]],
      okSide({ title: "[vi] 題" }, [{ ms: 300, result: "ok" }, { ms: 200, result: "ok" }]),
      okSide({ title: "[vi] 題" }, [{ ms: 70, result: "ok", requests: 1 }]),
    );
    const s = summarize([a, b], 1);
    expect(s["claude-cli"].msPerCall).toEqual({ median: 200, max: 300 });
    expect(s["claude-cli"].msPerSample).toEqual({ median: 300, max: 500 });
    expect(s["anthropic-api"].msPerCall).toEqual({ median: 60, max: 70 });
    expect(s["anthropic-api"].msPerSample).toEqual({ median: 60, max: 70 });
  });

  it("lần gọi / mẫu aborted không vào T3, T1, T2", () => {
    const aborted = sideResultFail("anthropic-api", Object.assign(new Error("aborted"), { name: "AbortError" }), 9_999, [{ ms: 9_999, result: "aborted", requests: 1 }]);
    const ok = okSide({ title: "x" }, [{ ms: 10, result: "ok", requests: 1 }]);
    const s = summarize([sample("a.json", [["title", "題"]], ok, ok), sample("b.json", [["title", "題"]], ok, aborted)], 0);
    const api = s["anthropic-api"];
    expect([api.translated, api.ok, api.fail, api.aborted, api.passRate]).toEqual([1, 1, 0, 1, 1]);
    expect(api.errors).toEqual({});
    expect(api.msPerSample).toEqual({ median: 10, max: 10 });
    expect(api.msPerCall).toEqual({ median: 10, max: 10 });
  });
});

describe("chữ Nhật còn sót (AC-10)", () => {
  it("countJaLeft bỏ phần giữ nguyên (code block, URL)", () => {
    expect(countJaLeft(["Đã 確認.\n```\nテスト\n```\nXem [link](https://example.jp/テスト) `テスト`"])).toBe(2);
    expect(countJaLeft(["a 確", "b 認"])).toBe(2);
    expect(countJaLeft(["không còn chữ Nhật"])).toBe(0);
  });

  it("jaLeft của phía và jaLeftSamples; outcome vẫn ok", () => {
    const api = okSide({ title: "Tiêu đề", body: "Đã 確認.\n```\nテスト\n```" }, [{ ms: 5, result: "ok", requests: 1 }]);
    const cli = okSide({ title: "Tiêu đề", body: "Đã xác nhận.\n```\nテスト\n```" }, [{ ms: 5, result: "ok" }]);
    expect([api.outcome, api.jaLeft, cli.jaLeft]).toEqual(["ok", 2, 0]);
    const s = summarize([sample("a.json", [["title", "題"], ["body", "確認"]], cli, api)], 0);
    expect(s["anthropic-api"].jaLeftSamples).toBe(1);
    expect(s["claude-cli"].jaLeftSamples).toBe(0);
  });
});

describe("kết quả lỗi một phía (AC-8, AC-12 phần báo cáo)", () => {
  it("TranslationFailure → translate:<reason> + detail; diagnostic chỉ giữ ở phía API; không giữ message", () => {
    const apiErr = new TranslationFailure("process_failed", `gateway nói ${TOKEN} ${BASE_URL}`, "rate_limited", "status=402 type=billing_error mode=output_config");
    const cliErr = new TranslationFailure("bad_output", "Claude CLI trả kết quả không hợp lệ", "missing_segment", "lỗi ở C:\\Users\\x litellm.corp-test.local");
    const api = sideResultFail("anthropic-api", apiErr, 12, [{ ms: 12, result: "rate_limited", requests: 1 }]);
    const cli = sideResultFail("claude-cli", cliErr, 30, [{ ms: 30, result: "ok" }]);
    expect(api).toEqual({ outcome: "fail", code: "translate:process_failed", detail: "rate_limited", diagnostic: "status=402 type=billing_error mode=output_config", ms: 12, calls: [{ ms: 12, result: "rate_limited", requests: 1 }], model: null, jaLeft: 0 });
    expect(cli).toEqual({ outcome: "fail", code: "translate:bad_output", detail: "missing_segment", ms: 30, calls: [{ ms: 30, result: "ok" }], model: null, jaLeft: 0 });
  });

  it("AbortError → aborted; lỗi khác → internal", () => {
    expect(sideResultFail("claude-cli", Object.assign(new Error("x"), { name: "AbortError" }), 1, []).code).toBe("aborted");
    expect(sideResultFail("claude-cli", new Error(`bí mật ${TOKEN}`), 1, []).code).toBe("internal");
    expect(JSON.stringify(sideResultFail("claude-cli", new Error(`bí mật ${TOKEN}`), 1, []))).not.toContain(TOKEN);
  });

  it("summary.errors đếm theo code/detail, passRate hai số thập phân", () => {
    const fail = (detail: string) => sideResultFail("anthropic-api", new TranslationFailure("bad_output", undefined, detail), 1, []);
    const timeout = sideResultFail("anthropic-api", new TranslationFailure("timeout"), 1, []);
    const ok = okSide({ title: "x" }, []);
    const s = summarize(
      [
        sample("a.json", [["title", "題"]], ok, fail("missing_segment")),
        sample("b.json", [["title", "題"]], ok, fail("missing_segment")),
        sample("c.json", [["title", "題"]], ok, timeout),
      ],
      0,
    );
    expect(s["anthropic-api"].errors).toEqual({ "translate:bad_output/missing_segment": 2, "translate:timeout": 1 });
    expect(Object.keys(s["anthropic-api"].errors)).toEqual(["translate:bad_output/missing_segment", "translate:timeout"]);
    expect(s["anthropic-api"].passRate).toBe(0);
    const third = summarize([sample("a.json", [], ok, ok), sample("b.json", [], ok, timeout), sample("c.json", [], ok, timeout)], 0);
    expect(third["anthropic-api"].passRate).toBe(0.33);
    expect(third["claude-cli"].passRate).toBe(1);
  });
});

describe("số liệu riêng phía API: lùi JSON qua prompt, max_tokens, model (AC-11 phần số liệu)", () => {
  it("fallbackCalls, trung vị ms tách theo số request, stopMaxTokens, modelsReported", () => {
    const fb = okSide({ title: "x" }, [{ ms: 900, result: "ok", requests: 2 }], "corp/model-a");
    const one = okSide({ title: "x" }, [{ ms: 100, result: "ok", requests: 1 }, { ms: 300, result: "ok", requests: 1 }], "corp/model-b");
    const maxTok = sideResultFail("anthropic-api", new TranslationFailure("bad_output", undefined, undefined, "stop=max_tokens mode=output_config"), 50, [{ ms: 50, result: "bad_output", requests: 1 }]);
    const cli = okSide({ title: "x" }, [{ ms: 1, result: "ok" }]);
    const s = summarize([sample("a.json", [], cli, fb), sample("b.json", [], cli, one), sample("c.json", [], cli, maxTok)], 0)["anthropic-api"];
    expect(s.fallbackCalls).toBe(1);
    expect(s.msMedian2Requests).toBe(900);
    expect(s.msMedian1Request).toBe(100); // [50, 100, 300]
    expect(s.stopMaxTokens).toBe(1);
    expect(s.modelsReported).toEqual(["corp/model-a", "corp/model-b"]);
  });

  it("không có lần gọi nào → trung vị null, đếm 0", () => {
    const s = summarize([], 0)["anthropic-api"];
    expect([s.fallbackCalls, s.msMedian1Request, s.msMedian2Requests, s.stopMaxTokens, s.passRate, s.msPerSample]).toEqual([0, null, null, 0, null, null]);
  });
});

describe("report.json (AC-16 phần định dạng, D-6)", () => {
  const a = sample(
    "a.json",
    [["title", "題"], ["body", "本文"]],
    okSide({ title: "[vi] 題", body: "[vi] 本文" }, [{ ms: 100, result: "ok" }], "sonnet-reported"),
    sideResultFail("anthropic-api", new TranslationFailure("process_failed", `x ${TOKEN}`, "rate_limited", "status=402 type=billing_error mode=output_config"), 40, [{ ms: 40, result: "rate_limited", requests: 1 }]),
  );
  const bad: SampleResult = { file: "c.json", segments: 0, srcChars: 0, jaChars: 0, inputError: "input_encoding", source: [] };

  it("JSON hợp lệ không BOM, version 1, đủ trường D-6; mẫu lỗi đầu vào không có phía nào; không có nguồn", () => {
    const text = formatReportJson(run([a, bad]));
    expect(text.charCodeAt(0)).not.toBe(0xfeff);
    expect(text.endsWith("\n")).toBe(true);
    const r = JSON.parse(text);
    expect(Object.keys(r)).toEqual(["version", "startedAt", "finishedAt", "interrupted", "cli", "api", "summary", "samples"]);
    expect(r).toMatchObject({
      version: 1,
      startedAt: "2026-12-11T03:04:05.000Z",
      finishedAt: "2026-12-11T03:10:00.000Z",
      interrupted: false,
      cli: { configuredModel: "sonnet" },
      api: { requestedModel: "corp/Fast-Alias@2", maxOutputTokens: 16_384 },
      summary: { samples: 2, ignored: 1, inputErrors: 1 },
    });
    expect(r.samples[0]).toEqual({
      file: "a.json",
      segments: 2,
      srcChars: 3,
      jaChars: 0,
      "claude-cli": { outcome: "ok", ms: 100, calls: [{ ms: 100, result: "ok" }], model: "sonnet-reported", jaLeft: 3, translations: { title: "[vi] 題", body: "[vi] 本文" } },
      "anthropic-api": {
        outcome: "fail",
        code: "translate:process_failed",
        detail: "rate_limited",
        diagnostic: "status=402 type=billing_error mode=output_config",
        ms: 40,
        calls: [{ ms: 40, result: "rate_limited", requests: 1 }],
        model: null,
        jaLeft: 0,
      },
    });
    expect(r.samples[1]).toEqual({ file: "c.json", segments: 0, srcChars: 0, jaChars: 0, inputError: "input_encoding" });
    expect(text).not.toContain(TOKEN);
  });

  it("diagnostic của phía CLI không bao giờ vào báo cáo, kể cả khi bên gọi lỡ đặt", () => {
    const leaky: SideResult = { outcome: "fail", code: "translate:process_failed", diagnostic: "litellm.corp-test.local", ms: 1, calls: [], model: null, jaLeft: 0 };
    const text = formatReportJson(run([sample("a.json", [], leaky, leaky)]));
    expect(text.match(/litellm\.corp-test\.local/g)).toHaveLength(1); // chỉ phía API
    expect(JSON.parse(text).samples[0]["claude-cli"].diagnostic).toBeUndefined();
  });

  it("interrupted được ghi", () => {
    expect(buildReport(run([], { interrupted: true })).interrupted).toBe(true);
  });
});

describe("side-by-side.txt (AC-16 phần định dạng, D-6)", () => {
  const a = sample(
    "a.json",
    [["title", "題"], ["body", "本文"]],
    okSide({ title: "[vi-cli] Đề", body: "[vi-cli] Thân" }, [{ ms: 100, result: "ok" }]),
    okSide({ title: "[vi-api] Đề", body: "[vi-api] Thân 確認" }, [{ ms: 40, result: "ok", requests: 1 }]),
  );
  const b = sample(
    "b.json",
    [["title", "件名"], ["body", "内容"], ["comment-1", "一"], ["comment-2", "二"]],
    sideResultFail("claude-cli", new TranslationFailure("bad_output", undefined, "missing_segment", "stderr bí mật"), 300, [{ ms: 300, result: "ok" }]),
    okSide({ title: "t", body: "b", "comment-1": "c1", "comment-2": "c2" }, [{ ms: 70, result: "ok", requests: 2 }]),
  );
  const bad: SampleResult = { file: "c.json", segments: 0, srcChars: 0, jaChars: 0, inputError: "input_bad_shape", source: [] };

  it("BOM UTF-8, tóm tắt ở đầu, mỗi mẫu một khối ##### <file> (i/N), mỗi đoạn ba mục, dòng kết quả và dòng Chấm", () => {
    const text = formatSideBySide(run([a, b, bad]));
    expect(text.charCodeAt(0)).toBe(0xfeff);
    expect(text.indexOf("Tóm tắt")).toBeLessThan(text.indexOf("##### a.json (1/3)"));
    expect(text).toContain("##### b.json (2/3)");
    expect(text).toContain("##### c.json (3/3)\n(lỗi đầu vào: input_bad_shape)");
    expect(text).toContain("--- title | nguồn ---\n題\n--- title | claude-cli ---\n[vi-cli] Đề\n--- title | anthropic-api ---\n[vi-api] Đề\n");
    expect(text).toContain("--- comment-2 | nguồn ---\n二\n--- comment-2 | claude-cli ---\n(lỗi: translate:bad_output missing_segment)\n--- comment-2 | anthropic-api ---\nc2\n");
    expect(text).toContain("Kết quả: claude-cli ok 100 ms jaLeft=0 | anthropic-api ok 40 ms jaLeft=2\nChấm (tốt hơn / ngang / kém hơn):");
    expect(text).toContain("Kết quả: claude-cli translate:bad_output/missing_segment 300 ms jaLeft=0 | anthropic-api ok 70 ms jaLeft=0\nChấm (tốt hơn / ngang / kém hơn):");
    expect(text.match(/^Chấm \(tốt hơn \/ ngang \/ kém hơn\):$/gm)).toHaveLength(2);
    for (const id of ["title", "body", "comment-1", "comment-2"]) {
      for (const part of ["nguồn", "claude-cli", "anthropic-api"]) expect(text).toContain(`--- ${id} | ${part} ---`);
    }
    expect(text).not.toContain("stderr bí mật");
    expect(text).toContain("Lùi JSON qua prompt: 1 lần gọi");
  });
});

describe("reportDirName (AC-16)", () => {
  it("giờ UTC dạng YYYYMMDDTHHmmssZ", () => {
    expect(reportDirName(new Date("2026-12-11T03:04:05Z"))).toBe("20261211T030405Z");
    expect(reportDirName(new Date("2026-12-11T10:04:05.987+07:00"))).toBe("20261211T030405Z");
    expect(() => reportDirName(new Date(Number.NaN))).toThrow();
  });
});
