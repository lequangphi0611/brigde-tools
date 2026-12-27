import { jsonl, metadata, toolResult, toolUse, typedPrompt } from "./transcript-samples.ts";

type Json = Record<string, unknown>;
export const START = Date.parse("2026-12-20T01:00:00.000Z");
const MINUTE = 60_000;

let serial = 0;
/** Viết một transcript giả theo đồng hồ (211): mỗi lời gọi đẩy đồng hồ tới trước. Mọi thứ là bịa. */
export class SessionLog {
  private readonly key = `k${serial++}`;
  readonly lines: string[] = [];
  private id = 0;
  branch: string | null = "feat/a";
  /** `at`: phút kể từ `START`. */
  at: number;
  readonly session: string;
  private readonly extra: Json;

  constructor(session: string, at = 0, extra: Json = {}) {
    this.session = session;
    this.at = at;
    this.extra = extra;
  }

  private head(): Json {
    return { sessionId: this.session, timestamp: new Date(START + this.at * MINUTE).toISOString(), ...(this.branch === null ? {} : { gitBranch: this.branch }), ...this.extra };
  }

  wait(minutes: number): this {
    this.at += minutes;
    return this;
  }

  /** User gõ sau `after` phút. */
  user(text = "làm việc này giúp tôi", after = 0): this {
    this.at += after;
    this.lines.push(typedPrompt(text, this.head()));
    return this;
  }

  /** Claude nghĩ và nói trong `minutes` phút. */
  claude(minutes = 1): this {
    this.at += minutes;
    this.lines.push(JSON.stringify({ type: "assistant", uuid: `${this.key}-${this.lines.length}`, message: { role: "assistant", content: [{ type: "text", text: "được" }] }, ...this.head() }));
    return this;
  }

  call(tool: string, input: Json, minutes: number, result: { text?: string; error?: boolean; extra?: Json } | null = {}): this {
    const id = `${this.key}-t${this.id++}`;
    this.lines.push(toolUse(id, tool, input, this.head()));
    this.at += minutes;
    if (result !== null) this.lines.push(toolResult(id, result.text ?? "ok", result.error === true, { ...this.head(), ...result.extra }));
    return this;
  }

  bash(command: string, minutes: number, text = "ok", o: { error?: boolean; extra?: Json; input?: Json } = {}): this {
    return this.call("Bash", { command, ...o.input }, minutes, { text, error: o.error === true, ...(o.extra === undefined ? {} : { extra: o.extra }) });
  }

  red(command: string, minutes: number): this {
    return this.bash(command, minutes, "Exit code 1\n1 failed", { error: true });
  }

  edit(file = "/w/app/a.ts"): this {
    return this.call("Edit", { file_path: file }, 0.01);
  }

  machine(text: string, after = 0): this {
    this.at += after;
    this.lines.push(typedPrompt(text, { ...this.head(), origin: { kind: "task-notification" } }));
    return this;
  }

  finished(taskId: string, after = 0): this {
    return this.machine(`<task-notification>\n<task-id>${taskId}</task-id>\n<status>completed</status>\n</task-notification>`, after);
  }

  pullRequestLink(n: number, o: Json = {}): this {
    this.lines.push(metadata("pr-link", { sessionId: this.session, timestamp: new Date(START + this.at * MINUTE).toISOString(), prNumber: n, prUrl: `https://github.com/acme/shop/pull/${n}`, prRepository: "acme/shop", ...o }));
    return this;
  }

  text(): string {
    return jsonl(...this.lines);
  }
}
