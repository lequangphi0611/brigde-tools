import { describe, expect, it } from "vitest";
import { metadata, prompt, toolResult, toolUse, typedPrompt } from "./testing/transcript-samples.ts";
import { parseTranscriptLine, type SessionEvent } from "./transcript-line.ts";

const eventsOf = (line: string, subagent = false): readonly SessionEvent[] => {
  const l = parseTranscriptLine(line, subagent);
  if (l.kind !== "message" && l.kind !== "metadata") throw new Error(l.kind);
  return l.events;
};

describe("prompt người gõ (200 AC-3)", () => {
  it("Claude Code ghi rõ origin human: marked; không ghi: inferred", () => {
    expect(eventsOf(typedPrompt("sửa lỗi này"))).toEqual([{ kind: "prompt", text: "sửa lỗi này", evidence: "marked" }]);
    expect(eventsOf(prompt("sửa lỗi này"))).toEqual([{ kind: "prompt", text: "sửa lỗi này", evidence: "inferred" }]);
  });

  it("nội dung dạng khối: ghép khối chữ, bỏ khối Claude Code chèn và ảnh", () => {
    const line = prompt("", { message: { role: "user", content: [{ type: "text", text: "xem ảnh" }, { type: "image", source: {} }, { type: "text", text: "<system-reminder>x</system-reminder>" }] } });
    expect(eventsOf(line)).toEqual([{ kind: "prompt", text: "xem ảnh", evidence: "inferred" }]);
  });

  it.each([
    ["isMeta", { isMeta: true }],
    ["tóm tắt compact", { isCompactSummary: true }],
    ["chỉ hiện trong transcript", { isVisibleInTranscriptOnly: true }],
    ["lượt hẹn giờ", { turnOrigin: "scheduled" }],
    ["tác vụ hẹn giờ", { scheduledTaskId: "t1" }],
    ["origin khác human", { origin: { kind: "task-notification" } }],
  ])("%s là chữ máy tạo", (_n, o) => expect(eventsOf(prompt("tiếp tục", o))).toEqual([{ kind: "machine_text" }]));

  it.each([
    "<local-command-stdout>x</local-command-stdout>",
    "<bash-stdout>x</bash-stdout>",
    "<ide_opened_file>x</ide_opened_file>",
    '<teammate-message id="a">x</teammate-message>',
    "<task-notification>x</task-notification>",
    "This session is being continued from a previous conversation that ran out of context.",
  ])("chữ bọc của Claude Code là chữ máy tạo: %s", (text) => expect(eventsOf(prompt(text))).toEqual([{ kind: "machine_text" }]));

  it("lệnh người dùng tự chạy bằng ! là chữ máy tạo, kèm lệnh", () => expect(eventsOf(prompt("<bash-input>ls</bash-input>"))).toEqual([{ kind: "machine_text", command: "ls" }]));

  it("user ngắt Claude (212): có cờ, để câu gõ ngay sau đó được chú ý", () => {
    for (const t of ["[Request interrupted by user]", "[Request interrupted by user for tool use]"]) expect(eventsOf(prompt(t))).toEqual([{ kind: "machine_text", interrupted: true }]);
  });

  it("lệnh /… là slash_command, kể cả khi dòng có isMeta", () => {
    const text = "<command-message>review</command-message>\n<command-name>/review</command-name>\n<command-args>12</command-args>";
    expect(eventsOf(prompt(text))).toEqual([{ kind: "slash_command", name: "review", args: "12" }]);
    expect(eventsOf(prompt(text, { isMeta: true }))).toEqual([{ kind: "slash_command", name: "review", args: "12" }]);
  });

  it("lệnh /… chạy tại chỗ nằm ở dòng system", () => {
    const system = (content: unknown, subtype = "local_command") => metadata("system", { subtype, content });
    expect(eventsOf(system("<command-name>/model</command-name>"))).toEqual([{ kind: "slash_command", name: "model" }]);
    expect(eventsOf(system("<local-command-stdout>x</local-command-stdout>"))).toEqual([]);
    expect(eventsOf(system("<command-name>/model</command-name>", "khac"))).toEqual([]);
  });

  it("người gõ nhắc tới thẻ giữa câu vẫn là prompt", () => {
    expect(eventsOf(prompt("giải thích <system-reminder> là gì"))[0]?.kind).toBe("prompt");
    expect(eventsOf(prompt("tag <command-name>/x</command-name> nghĩa là gì"))[0]?.kind).toBe("prompt");
  });

  it("subagent: chữ vai user do Claude viết, không phải prompt", () => {
    expect(eventsOf(prompt("tìm file"), true)).toEqual([]);
    expect(eventsOf(prompt("tìm file", { isSidechain: true }))).toEqual([]);
  });

  it("prompt rỗng không thành sự kiện", () => expect(eventsOf(prompt("  "))).toEqual([]));

  it("prompt xếp hàng lúc Claude đang chạy", () => {
    const queued = (a: object, o: object = {}) => metadata("attachment", { uuid: "q", attachment: { type: "queued_command", ...a }, ...o });
    expect(eventsOf(queued({ prompt: "chạy test luôn" }))).toEqual([{ kind: "prompt", text: "chạy test luôn", evidence: "queued" }]);
    expect(eventsOf(queued({ prompt: [{ type: "text", text: "chạy test luôn" }], commandMode: "prompt" }))[0]?.kind).toBe("prompt");
    expect(eventsOf(queued({ prompt: "x", commandMode: "task-notification" }))).toEqual([{ kind: "machine_text" }]);
    expect(eventsOf(queued({ prompt: "x" }, { origin: { kind: "peer" } }))).toEqual([{ kind: "machine_text" }]);
    expect(eventsOf(queued({ prompt: "<task-notification>x" }))).toEqual([{ kind: "machine_text" }]);
    expect(eventsOf(queued({}))).toEqual([]);
    expect(eventsOf(metadata("attachment", { attachment: { type: "file" } }))).toEqual([]);
  });
});

describe("lời gọi và kết quả tool (200 AC-3)", () => {
  it("giữ id, tên, đầu vào; kết quả giữ cờ lỗi và chữ", () => {
    expect(eventsOf(toolUse("t1", "Bash", { command: "ls" }))).toEqual([{ kind: "claude_text", text: "ok" }, { kind: "tool_use", toolUseId: "t1", tool: "Bash", input: { command: "ls" } }]);
    expect(eventsOf(toolResult("t1", "Exit code 1\nx", true))).toEqual([{ kind: "tool_result", toolUseId: "t1", isError: true, text: "Exit code 1\nx" }]);
    expect(eventsOf(toolResult("t1", "ok"))).toEqual([{ kind: "tool_result", toolUseId: "t1", isError: false, text: "ok" }]);
  });

  it("subagent vẫn có lời gọi và kết quả tool", () => {
    expect(eventsOf(toolUse("t1", "Bash", {}), true)).toHaveLength(1);
    expect(eventsOf(toolResult("t1", "ok"), true)).toHaveLength(1);
  });

  it("chữ Claude nói với người dùng (212): không gồm phần suy nghĩ, câu báo lỗi do Claude Code viết, chữ trong file agent", () => {
    const say = (content: unknown, o: object = {}) => toolUse("t", "X", {}, { message: { role: "assistant", content, ...("model" in o ? o : {}) }, ...o });
    expect(eventsOf(say([{ type: "thinking", thinking: "nghĩ" }, { type: "text", text: "đã sửa" }]))).toEqual([{ kind: "claude_text", text: "đã sửa" }]);
    expect(eventsOf(say("đã sửa"))).toEqual([{ kind: "claude_text", text: "đã sửa" }]);
    expect(eventsOf(say([{ type: "text", text: "API Error: 500" }], { isApiErrorMessage: true }))).toEqual([]);
    expect(eventsOf(say([{ type: "text", text: "No response requested." }], { model: "<synthetic>" }))).toEqual([]);
    expect(eventsOf(say([{ type: "text", text: "đã sửa" }]), true)).toEqual([]);
    expect(eventsOf(say([{ type: "text", text: "đã sửa" }], { isSidechain: true }))).toEqual([]);
  });

  it("kết quả dạng khối; chữ đi cùng kết quả không phải prompt", () => {
    const content = [{ type: "tool_result", tool_use_id: "t1", content: [{ type: "text", text: "a" }, { type: "image" }, { type: "text", text: "b" }] }, { type: "text", text: "thêm" }];
    expect(eventsOf(prompt("", { message: { content } }))).toEqual([{ kind: "tool_result", toolUseId: "t1", isError: false, text: "a\nb" }]);
  });
});

describe("phần dòng thời gian cần (211 AC-1, AC-4, AC-5)", () => {
  const launched = (o: object, text = "ok", isError = false) => (eventsOf(toolResult("t1", text, isError, o as Record<string, unknown>))[0] as Extract<SessionEvent, { kind: "tool_result" }>).launched;

  it("kết quả của agent và lệnh chạy nền kèm id; kết quả thường thì không", () => {
    expect(launched({ toolUseResult: { status: "completed", agentId: "a1" } })).toEqual({ id: "a1", background: false });
    expect(launched({ toolUseResult: { status: "async_launched", agentId: "a1" } })).toEqual({ id: "a1", background: true });
    expect(launched({ toolUseResult: { backgroundTaskId: "b1" } })).toEqual({ id: "b1", background: true });
    expect(launched({}, "Command running in background with ID: b2. Output is being written to: /x")).toEqual({ id: "b2", background: true });
    expect(launched({}, "Command did not complete within its 120s timeout and was moved to the background (ID: b3).")).toEqual({ id: "b3", background: true });
    for (const r of [{}, { toolUseResult: "Error: x" }, { toolUseResult: { agentId: "../x" } }, { toolUseResult: { stdout: "" } }]) expect(launched(r)).toBeUndefined();
    expect(launched({}, "Command running in background with ID: b2", true)).toBeUndefined();
  });

  it("thông báo việc nền: có status mới là xong; dòng của Monitor thì chưa", () => {
    const note = (inner: string) => `<task-notification>\n<task-id>b1</task-id>\n${inner}\n</task-notification>`;
    expect(eventsOf(prompt(note("<status>completed</status>")))).toEqual([{ kind: "machine_text", task: { id: "b1" } }]);
    expect(eventsOf(prompt(note("<status>failed</status>"), { origin: { kind: "task-notification" } }))).toEqual([{ kind: "machine_text", task: { id: "b1" } }]);
    expect(eventsOf(prompt(note("<summary>Monitor event: x</summary>")))).toEqual([{ kind: "machine_text" }]);
    expect(eventsOf(metadata("attachment", { attachment: { type: "queued_command", commandMode: "task-notification", prompt: note("<status>completed</status>") } }))).toEqual([{ kind: "machine_text", task: { id: "b1" } }]);
  });

  it("session gắn với PR, nhánh git, dòng của bên nào", () => {
    expect(eventsOf(metadata("pr-link", { prNumber: 3, prUrl: "https://x/a/b/pull/3" }))).toEqual([{ kind: "pull_request", pullRequest: "https://x/a/b/pull/3" }]);
    expect(eventsOf(metadata("pr-link", { prNumber: 3, prRepository: "a/b" }))).toEqual([{ kind: "pull_request", pullRequest: "a/b#3" }]);
    expect(eventsOf(metadata("pr-link"))).toEqual([]);
    expect(parseTranscriptLine(prompt("a", { gitBranch: "feat/x" }), false)).toMatchObject({ from: "user", header: { branch: "feat/x" } });
    for (const gitBranch of ["", "HEAD", 3, undefined]) expect(parseTranscriptLine(prompt("a", { gitBranch }), false)).toMatchObject({ header: { branch: null } });
    expect(parseTranscriptLine(toolUse("t", "Read", {}), false)).toMatchObject({ from: "assistant" });
  });
});

describe("dòng lạ (200 AC-4)", () => {
  it.each(["{", "", "[]", "3", "null", '"x"'])("không phải JSON object: %j", (t) => expect(parseTranscriptLine(t, false)).toEqual({ kind: "bad_json" }));

  it("type chưa biết giữ tên và phiên bản", () => {
    expect(parseTranscriptLine(metadata("moi-la", { version: "3.0.0" }), false)).toMatchObject({ kind: "unknown_type", type: "moi-la", header: { version: "3.0.0" } });
    expect(parseTranscriptLine("{}", false)).toMatchObject({ kind: "unknown_type", type: null });
  });

  it.each([
    [{ type: "user" }, "no_message"],
    [{ type: "assistant", message: { content: 3 } }, "content_type"],
    [{ type: "user", message: {} }, "content_type"],
    [{ type: "user", message: { content: ["x"] } }, "unknown_blocks"],
    [{ type: "user", message: { content: [{ type: "la" }] } }, "unknown_blocks"],
    [{ type: "assistant", message: { content: [{ type: "tool_call" }] } }, "unknown_blocks"],
    [{ type: "user", message: { content: [{ type: "tool_result" }] } }, "tool_result_fields"],
    [{ type: "assistant", message: { content: [{ type: "tool_use", id: "t1", name: "Bash" }] } }, "tool_use_fields"],
  ])("dòng hội thoại đổi dạng %j: %s", (o, reason) => {
    expect(parseTranscriptLine(JSON.stringify(o), false)).toMatchObject({ kind: "bad_shape", reason });
  });

  it("khối assistant chưa biết nằm cạnh khối đã biết không làm hỏng dòng", () => {
    expect(eventsOf(JSON.stringify({ type: "assistant", message: { content: [{ type: "thinking" }, { type: "khoi-moi" }] } }))).toEqual([]);
  });
});

it("đầu dòng: thiếu hay sai kiểu thì null, không ném lỗi", () => {
  expect(parseTranscriptLine(metadata("summary", { uuid: 3, timestamp: "xx", version: "", forkedFrom: { sessionId: "a" } }), false)).toMatchObject({
    header: { uuid: null, at: null, sessionId: null, cwd: null, version: null, entrypoint: null, sidechain: false, forked: true },
  });
});
