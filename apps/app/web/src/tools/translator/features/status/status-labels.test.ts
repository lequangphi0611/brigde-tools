import { describe, expect, it } from "vitest";
import type { EnvironmentDto, StatusDto } from "./api.ts";
import { errorHint } from "../../shared/error-hint.ts";
import {
  backupLastMissing,
  backupProblem,
  claudeBadge,
  claudeProblem,
  engineBadge,
  engineLeadFor,
  engineNote,
  engineNoteFor,
  engineState,
  githubBadge,
  githubProblem,
  githubState,
  overdueTitle,
  pollBadge,
  pollFailSentence,
  pollReasonLine,
  pollState,
  projectDisplayName,
  projectRef,
  projectSeqLabel,
  showPollProjects,
  queueReasonHint,
  queueReasonLabel,
  queueReasonRows,
  splitCode,
} from "./status-labels.ts";

const env = (over: Partial<EnvironmentDto> = {}): EnvironmentDto => ({
  state: "never",
  checkedAt: null,
  ghHost: "ghes.example",
  github: null,
  claudeCli: null,
  claudeCliConfigPath: "/c.json",
  aiProvider: "claude-cli",
  aiApi: null,
  aiCheckedProvider: null,
  ...over,
});
const poll = (over: Partial<StatusDto["poll"]> = {}): StatusDto["poll"] => ({ intervalMin: 5, last: null, lastSuccessAt: null, overdue: false, configured: true, projects: [], ...over });

describe("splitCode", () => {
  it("tách đoạn mã giữa hai backtick", () => {
    expect(splitCode("a `b` c")).toEqual([
      { text: "a ", code: false },
      { text: "b", code: true },
      { text: " c", code: false },
    ]);
    expect(splitCode("`x`")).toEqual([{ text: "x", code: true }]);
  });
  it("không backtick hoặc backtick lẻ: chữ thường nguyên văn", () => {
    expect(splitCode("abc")).toEqual([{ text: "abc", code: false }]);
    expect(splitCode("a `b")).toEqual([{ text: "a `b", code: false }]);
  });
});

describe("githubProblem", () => {
  it("not_authenticated và scope_missing kèm lệnh với host", () => {
    expect(githubProblem("not_authenticated", "h.example").hint.command).toBe("gh auth login --hostname h.example");
    expect(githubProblem("scope_missing", "h.example").hint.command).toBe("gh auth refresh -s read:project --hostname h.example");
  });
  it("network nêu host trong câu, không có lệnh", () => {
    const p = githubProblem("network", "h.example");
    expect(p.hint.command).toBeNull();
    expect(p.hint.text).toContain("`h.example`");
  });
  it("mã lạ và bad_output rơi về câu process_failed", () => {
    expect(githubProblem("zzz", "h").sentence).toBe("Lệnh `gh` bị lỗi");
    expect(githubProblem("toString", "h").sentence).toBe("Lệnh `gh` bị lỗi");
  });
});

describe("trạng thái và huy hiệu GitHub / Claude", () => {
  it("chưa kiểm, đang kiểm lần đầu, ok, lỗi", () => {
    expect(githubState(env())).toBe("unknown");
    expect(githubBadge(env()).label).toBe("Chưa kiểm");
    expect(githubBadge(env({ state: "checking" })).label).toBe("Đang kiểm…");
    expect(githubBadge(env({ github: { status: "ok", login: "u" } }))).toEqual({ tone: "ok", label: "Đã đăng nhập" });
    expect(githubState(env({ github: { status: "fail", reason: "network" } }))).toBe("fail");
    expect(claudeBadge(env({ claudeCli: { status: "ok", version: null } }))).toEqual({ tone: "ok", label: "Chạy được" });
    expect(claudeBadge(env({ claudeCli: { status: "not_runnable", reason: "timeout" } })).tone).toBe("failed");
  });
});

describe("claudeProblem", () => {
  it("config_invalid nêu field và quy tắc", () => {
    const p = claudeProblem({ status: "config_problem", code: "config_invalid", field: "timeoutSeconds" });
    expect(p.sentence).toContain("`timeoutSeconds`");
    expect(p.hint.text).toContain("từ 10 đến 1800");
    expect(p.hint.text?.endsWith("Sửa xong bấm “Kiểm lại”.")).toBe(true);
  });
  it("config_invalid không field hoặc field lạ", () => {
    expect(claudeProblem({ status: "config_problem", code: "config_invalid" }).sentence).toBe("File cấu hình Claude CLI sai định dạng");
    expect(claudeProblem({ status: "config_problem", code: "config_invalid", field: "toString" }).hint.text).toBe("Sửa xong bấm “Kiểm lại”.");
  });
  it("forbidden_flag nêu args; not_runnable theo lý do", () => {
    expect(claudeProblem({ status: "config_problem", code: "forbidden_flag", field: "args" }).sentence).toContain("args");
    expect(claudeProblem({ status: "not_runnable", reason: "not_found" }).sentence).toBe("Không chạy được lệnh trong cấu hình");
    expect(claudeProblem({ status: "not_runnable", reason: "timeout" }).sentence).toContain("quá thời gian");
    expect(claudeProblem({ status: "not_runnable", reason: "process_failed" }).sentence).toContain("thoát với lỗi");
  });
  it("config_missing và config_not_json", () => {
    expect(claudeProblem({ status: "config_problem", code: "config_missing" }).sentence).toBe("Chưa có file cấu hình Claude CLI");
    expect(claudeProblem({ status: "config_problem", code: "config_not_json" }).sentence).toContain("không phải JSON");
  });
});

describe("poll", () => {
  const at = "2026-12-01T03:00:00.000Z";
  it("chưa poll, ok, trễ, lỗi; lỗi thắng trễ", () => {
    expect(pollState(poll())).toBe("unknown");
    expect(pollBadge(poll()).label).toBe("Chưa poll");
    expect(pollState(poll({ last: { finishedAt: at, status: "OK" } }))).toBe("ok");
    expect(pollBadge(poll({ last: { finishedAt: at, status: "BASELINE" } })).label).toBe("Lấy mốc");
    expect(pollState(poll({ last: { finishedAt: at, status: "OK" }, overdue: true }))).toBe("overdue");
    expect(pollBadge(poll({ last: { finishedAt: at, status: "OK" }, overdue: true })).tone).toBe("warning");
    expect(pollState(poll({ last: { finishedAt: at, status: "FAIL", reason: "internal" }, overdue: true }))).toBe("fail");
  });
  it("chưa có project: idle thắng mọi nhánh, huy hiệu trung tính", () => {
    const stale = { last: { finishedAt: at, status: "FAIL" as const, reason: "internal" }, overdue: true, configured: false };
    expect(pollState(poll(stale))).toBe("idle");
    expect(pollBadge(poll(stale))).toEqual({ tone: "neutral", label: "Chưa có project" });
  });
  it("câu lỗi theo mã", () => {
    expect(pollFailSentence("github:network", "h")).toBe("Chu kỳ cuối lỗi: Không kết nối được `GH_HOST`");
    expect(pollFailSentence("storage", "h")).toContain("cơ sở dữ liệu");
    expect(pollFailSentence("internal", "h")).toContain("nội bộ");
    expect(pollFailSentence(undefined, "h")).toBe("Chu kỳ cuối lỗi");
  });
  it("dòng mã: chỉ mã github nhắc khối GitHub", () => {
    expect(pollReasonLine("github:network")).toContain("xem gợi ý ở khối GitHub");
    expect(pollReasonLine("internal")).toBe("Mã lỗi `internal`. App tự thử lại ở chu kỳ sau.");
  });
  it("tiêu đề trễ = 3 × chu kỳ", () => expect(overdueTitle(5)).toBe("Không có chu kỳ mới trong hơn 15 phút"));
});

describe("queueReasonRows", () => {
  it("mã đã biết theo thứ tự cố định, mã lạ xếp sau, bỏ số 0", () => {
    expect(queueReasonRows({ timeout: 2, zeta: 1, input_too_large: 1, alpha: 3, bad_output: 0 })).toEqual([
      { code: "input_too_large", count: 1 },
      { code: "timeout", count: 2 },
      { code: "alpha", count: 3 },
      { code: "zeta", count: 1 },
    ]);
    expect(queueReasonRows({ timeout: 1, output_too_large: 2, input_too_large: 3 }).map((r) => r.code)).toEqual(["input_too_large", "output_too_large", "timeout"]);
    expect(queueReasonHint("output_too_large")).toBe(errorHint("output_too_large"));
    expect(queueReasonHint("timeout")).toBe(errorHint("timeout"));
    expect(queueReasonLabel("output_too_large")).toBe("Bản dịch vượt giới hạn độ dài");
    expect(queueReasonRows({})).toEqual([]);
  });
});

describe("lần gọi model cuối (Claude CLI, 009)", () => {
  const run = (outcome: string) => ({ at: "2026-12-01T03:00:00.000Z", outcome, provider: null });
  it("trạng thái: chưa gọi, ok, input_too_large là ok, lỗi khác là fail", () => {
    expect(engineState(null)).toBe("unknown");
    expect(engineState(run("ok"))).toBe("ok");
    expect(engineState(run("input_too_large"))).toBe("ok");
    expect(engineState(run("output_too_large"))).toBe("ok");
    expect(engineState(run("timeout"))).toBe("fail");
  });
  it("huy hiệu: input_too_large trung tính", () => {
    expect(engineBadge(run("ok"))).toEqual({ tone: "ok", label: "Thành công" });
    expect(engineBadge(run("input_too_large"))).toEqual({ tone: "neutral", label: "Nội dung quá dài" });
    expect(engineBadge(run("output_too_large"))).toEqual({ tone: "neutral", label: "Bản dịch vượt giới hạn độ dài" });
    expect(engineBadge(run("timeout")).tone).toBe("failed");
  });
  it("ghi chú theo mã", () => {
    expect(engineNote("timeout")).toBe(`Job tự thử lại theo lịch. ${errorHint("timeout")}`);
    expect(engineNote("output_too_large")).toContain("Claude CLI vẫn chạy bình thường");
    expect(engineNote("input_too_large")).toContain("Claude CLI vẫn chạy bình thường");
  });
});

describe("116 UI-4 ba mã lỗi key ở Tình trạng", () => {
  const KEY_REJECTED = "Key AI riêng của người yêu cầu bị LiteLLM từ chối (hết hạn, bị thu hồi hoặc không có quyền gọi model). Job không tự thử lại: người đó thay key ở trang Key AI rồi bấm Dịch ngay.";
  const RATE_LIMITED = "Key AI riêng của người yêu cầu bị giới hạn số yêu cầu hoặc hết hạn mức trên LiteLLM. Job không tự thử lại: người đó bấm Dịch ngay lại sau.";
  const KEY_UNAVAILABLE = "Lúc chạy, người yêu cầu không có key riêng dùng được và key chung không dùng được cho họ (chưa lưu, cần nhập lại, hoặc đã tắt ở khối Phạm vi key chung). Job không tự thử lại.";
  it("nhãn + gợi ý (QUEUE_REASONS) và thứ tự sau mã cũ, trước mã lạ", () => {
    expect([queueReasonLabel("key_rejected"), queueReasonLabel("rate_limited"), queueReasonLabel("key_unavailable")]).toEqual([
      "Key bị từ chối",
      "Key bị giới hạn hoặc hết hạn mức",
      "Không có key AI dùng được",
    ]);
    expect([queueReasonHint("key_rejected"), queueReasonHint("rate_limited"), queueReasonHint("key_unavailable")]).toEqual([KEY_REJECTED, RATE_LIMITED, KEY_UNAVAILABLE]);
    expect(queueReasonRows({ zeta: 1, key_unavailable: 1, rate_limited: 2, key_rejected: 3, timeout: 1 }).map((r) => r.code)).toEqual([
      "timeout",
      "key_rejected",
      "rate_limited",
      "key_unavailable",
      "zeta",
    ]);
  });
  it("engineNote / engineNoteFor không in \"Job tự thử lại theo lịch\" cho ba mã (cả hai provider); engineLeadFor theo nhãn", () => {
    for (const [code, hint] of [["key_rejected", KEY_REJECTED], ["rate_limited", RATE_LIMITED], ["key_unavailable", KEY_UNAVAILABLE]] as const) {
      expect(engineNote(code)).toBe(hint);
      for (const provider of ["anthropic-api", "claude-cli", null] as const) {
        expect(engineNoteFor(provider, code)).not.toContain("Job tự thử lại theo lịch");
        expect(engineNoteFor(provider, code)).toBe(hint);
      }
    }
    expect(engineLeadFor("anthropic-api", "key_rejected")).toBe("Key bị từ chối · mã `key_rejected`");
  });
});

describe("danh sách project trong khối Poll (013a)", () => {
  const proj = (seq: number, title: string | null = null) => ({ seq, title, owner: "fake", ownerType: "org" as const, number: seq, last: null });
  it("chỉ hiện khi có từ 2 project đã cấu hình", () => {
    expect(showPollProjects(poll({ projects: [proj(1)] }))).toBe(false);
    expect(showPollProjects(poll({ projects: [proj(1), proj(2)] }))).toBe(true);
    expect(showPollProjects(poll({ configured: false, projects: [proj(1), proj(2)] }))).toBe(false);
    expect(showPollProjects(poll())).toBe(false);
  });
  it("tên: title nguyên văn, thiếu thì owner/number", () => {
    expect(projectDisplayName(proj(1, "Bảng thứ hai"))).toBe("Bảng thứ hai");
    expect(projectDisplayName(proj(2, null))).toBe("fake/2");
    expect(projectDisplayName(proj(3, "  "))).toBe("fake/3");
    expect(projectRef(proj(2))).toBe("fake/2");
    expect(projectSeqLabel(2)).toBe("#2");
  });
});

describe("156 AC-11 hộp sao lưu lỗi", () => {
  const folder = "C:\\data\\backups";

  it("ổ gần đầy: việc cần làm, không đường dẫn", () => {
    expect(backupProblem("low_disk", folder)).toEqual({
      sentence: "Không sao lưu được dữ liệu: ổ đĩa gần đầy",
      hint: {
        text: "Xoá bớt file không cần trên ổ chứa dữ liệu của app (là ổ ghi ở dòng “File log” cuối trang) cho tới khi trống ít nhất 2 GB. Đừng xoá gì trong thư mục dữ liệu của app. App tự thử lại mỗi giờ; sao lưu được thì hộp này tự mất.",
        command: null,
      },
    });
  });

  it("dữ liệu hỏng: câu dẫn + đường dẫn backups; không biết thư mục thì bỏ cả hai", () => {
    const text =
      "Chưa khởi động lại app hay máy, chưa deploy: app có thể không mở lại được. Chép thư mục `backups` ra chỗ khác trước, rồi làm theo mục “Khôi phục từ bản sao” trong `docs\\operations\\README.md` ở thư mục bản cài.";
    expect(backupProblem("corrupt", folder)).toEqual({
      sentence: "Không sao lưu được: dữ liệu của app bị hỏng",
      hint: { text, commandLead: "Thư mục cần chép, trên máy chạy app:", command: folder },
    });
    expect(backupProblem("corrupt", null).hint).toEqual({ text, command: null });
  });

  it.each(["busy", "open_failed", "write_failed", "internal", "ly_do_la"])("%s: câu lỗi khác hiện mã lỗi", (reason) => {
    expect(backupProblem(reason, folder)).toEqual({
      sentence: "Lần sao lưu dữ liệu gần nhất bị lỗi",
      hint: {
        text: `Mã lỗi \`${reason}\`. App tự thử lại mỗi giờ. Nếu vài giờ nữa hộp này vẫn còn, mở file log (đường dẫn ở cuối trang), tìm dòng \`[backup]\` và tra mã lỗi trong \`docs\\operations\\README.md\` ở thư mục bản cài.`,
        command: null,
      },
    });
  });

  it("chưa có bản sao: câu riêng cho ca dữ liệu hỏng", () => {
    expect(backupLastMissing("write_failed")).toBe("Chưa có bản sao định kỳ nào.");
    expect(backupLastMissing("corrupt")).toBe("Chưa có bản sao định kỳ nào; thư mục trên có thể còn bản sao lúc deploy.");
  });
});
