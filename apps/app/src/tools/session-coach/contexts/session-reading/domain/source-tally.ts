import type { BadShapeReason, LineHeader, SessionEvent, TranscriptLine } from "./transcript-line.ts";

/**
 * Cộng số của một nguồn (200). Chỉ giữ số đếm, `uuid` và id lời gọi tool; không giữ chữ nào của transcript.
 */
export interface VersionCounts {
  readonly version: string;
  readonly lines: number;
  readonly unknownType: number;
  readonly badShape: number;
  readonly badJson: number;
}

export interface CountedCode {
  readonly code: string;
  readonly count: number;
}

export interface TallyReport {
  readonly sessions: number;
  readonly forkedFiles: number;
  /** `YYYY-MM-DD` UTC. */
  readonly from: string | null;
  readonly to: string | null;
  readonly activeDays: number;
  readonly entrypoints: readonly CountedCode[];
  readonly prompts: { readonly marked: number; readonly inferred: number; readonly queued: number; readonly machine: number; readonly slashCommands: number; readonly viaSdk: number };
  readonly tools: {
    readonly bash: number;
    readonly powershell: number;
    readonly other: number;
    readonly results: number;
    readonly unlinked: number;
    /** Lời gọi có id đã gặp mà dòng không phải dòng chép: dòng được chép lại với `uuid` mới, số đếm đang bị thổi lên. */
    readonly repeatedIds: number;
    readonly shellErrors: number;
    readonly shellErrorsWithExitCode: number;
  };
  readonly lines: {
    readonly total: number;
    readonly messages: number;
    readonly metadata: number;
    readonly copied: number;
    readonly older: number;
    readonly unknownType: number;
    readonly badShape: number;
    readonly badJson: number;
    readonly tooLong: number;
    readonly partialTails: number;
  };
  /**
   * Định dạng đã đổi: có dòng lạ mà cả nguồn không có dòng hội thoại nào (kể cả dòng cũ, dòng chép), hoặc trong khoảng ngày không có dòng
   * hội thoại nào còn dòng lạ thì sai dạng hay chiếm đa số.
   */
  readonly unrecognized: boolean;
  readonly versions: readonly VersionCounts[];
  readonly unknownTypes: readonly CountedCode[];
  readonly badShapes: readonly CountedCode[];
}

/** Giá trị `entrypoint` in ra được. Trường này lấy từ biến môi trường mà chương trình chủ đặt tuỳ ý, nên giá trị lạ chỉ là `other`. */
const ENTRYPOINTS: ReadonlySet<string> = new Set(["cli", "sdk-cli", "sdk-ts", "sdk-py", "mcp", "claude-vscode", "claude-desktop", "claude-code-github-action", "remote"]);
const VERSION = /^\d{1,5}\.\d{1,5}\.\d{1,5}(?:-[a-z]{1,10}(?:\.\d{1,10})?)?$/;
const TYPE_CODE = /^[a-z][a-z0-9_-]{0,39}$/;
const EXIT_CODE = /^\s*(?:Error:\s*)?Exit code \d+/;

const codes = (m: ReadonlyMap<string, number>): CountedCode[] => [...m].map(([code, count]) => ({ code, count })).sort((a, b) => b.count - a.count || (a.code < b.code ? -1 : 1));
const bump = (m: Map<string, number>, key: string, by = 1): void => void m.set(key, (m.get(key) ?? 0) + by);

/** Kết quả ghi nhận một dòng: `counted` là dòng nằm trong khoảng ngày và không phải dòng chép. */
export type Recorded = { readonly counted: false } | { readonly counted: true; readonly header: LineHeader; readonly events: readonly SessionEvent[] };

interface FileState {
  readonly subagent: boolean;
  version: string;
  hasMessage: boolean;
  forked: boolean;
  entrypoint: string | null;
}

const IGNORED: Recorded = { counted: false };

export class SourceTally {
  private readonly sinceMs: number;
  private readonly seen = new Set<string>();
  private readonly tools = new Map<string, "bash" | "powershell" | "other">();
  private readonly results: Array<{ id: string; error: boolean; exitCode: boolean }> = [];
  private readonly days = new Set<string>();
  private readonly versions = new Map<string, { lines: number; unknownType: number; badShape: number; badJson: number }>();
  private readonly unknownTypes = new Map<string, number>();
  private readonly badShapes = new Map<string, number>();
  private readonly entrypoints = new Map<string, number>();
  private readonly prompts = { marked: 0, inferred: 0, queued: 0, machine: 0, slashCommands: 0, viaSdk: 0 };
  private readonly toolUses = { bash: 0, powershell: 0, other: 0 };
  private readonly n = { total: 0, messages: 0, metadata: 0, copied: 0, older: 0, unknownType: 0, badShape: 0, badJson: 0, tooLong: 0, partialTails: 0 };
  private sessions = 0;
  private repeatedIds = 0;
  private sawConversation = false;
  private sawStrange = false;
  private forkedFiles = 0;
  private file: FileState | null = null;

  constructor(sinceMs: number) {
    this.sinceMs = sinceMs;
  }

  beginFile(subagent: boolean): void {
    this.endFile();
    this.file = { subagent, version: "none", hasMessage: false, forked: false, entrypoint: null };
  }

  /** Đóng file đang đọc; gọi lặp lại không sao. */
  endFile(): void {
    const f = this.file;
    this.file = null;
    if (f === null) return;
    if (f.forked) this.forkedFiles++;
    if (f.subagent || !f.hasMessage) return;
    this.sessions++;
    bump(this.entrypoints, f.entrypoint === null ? "none" : ENTRYPOINTS.has(f.entrypoint) ? f.entrypoint : "other");
  }

  tooLong(): void {
    this.n.total++;
    this.n.tooLong++;
  }

  partialTail(): void {
    this.n.partialTails++;
  }

  add(line: TranscriptLine): Recorded {
    const f = this.file;
    if (f === null) throw new Error("beginFile chưa được gọi");
    this.n.total++;
    if (line.kind === "message") this.sawConversation = true;
    else if (line.kind !== "metadata") this.sawStrange = true;
    if (line.kind === "bad_json") {
      this.n.badJson++;
      this.versionOf(f).badJson++;
      return IGNORED;
    }
    const h = line.header;
    if (h.version !== null) f.version = VERSION.test(h.version) ? h.version : "other";
    if (h.forked) f.forked = true;
    if (h.at !== null && h.at < this.sinceMs) {
      this.n.older++;
      return IGNORED;
    }
    if (h.uuid !== null) {
      if (this.seen.has(h.uuid)) {
        this.n.copied++;
        return IGNORED;
      }
      this.seen.add(h.uuid);
    }
    const v = this.versionOf(f);
    if (line.kind === "unknown_type") {
      this.n.unknownType++;
      v.unknownType++;
      bump(this.unknownTypes, line.type !== null && TYPE_CODE.test(line.type) ? line.type : "other");
      return IGNORED;
    }
    if (line.kind === "bad_shape") {
      this.n.badShape++;
      v.badShape++;
      bump(this.badShapes, line.reason satisfies BadShapeReason);
      return IGNORED;
    }
    if (line.kind === "message") {
      this.n.messages++;
      f.hasMessage = true;
      f.entrypoint ??= h.entrypoint;
      if (h.at !== null) this.days.add(new Date(h.at).toISOString().slice(0, 10));
    } else this.n.metadata++;
    for (const e of line.events) this.count(e, h);
    return { counted: true, header: h, events: line.events };
  }

  private versionOf(f: FileState): { lines: number; unknownType: number; badShape: number; badJson: number } {
    let v = this.versions.get(f.version);
    if (v === undefined) this.versions.set(f.version, (v = { lines: 0, unknownType: 0, badShape: 0, badJson: 0 }));
    v.lines++;
    return v;
  }

  private count(e: SessionEvent, h: LineHeader): void {
    switch (e.kind) {
      case "prompt":
        this.prompts[e.evidence]++;
        if (h.entrypoint?.startsWith("sdk") === true) this.prompts.viaSdk++;
        return;
      case "slash_command":
        this.prompts.slashCommands++;
        return;
      case "machine_text":
        this.prompts.machine++;
        return;
      case "pull_request":
      case "claude_text":
        return;
      case "tool_use": {
        const tool = e.tool === "Bash" ? "bash" : e.tool === "PowerShell" ? "powershell" : "other";
        this.toolUses[tool]++;
        if (this.tools.has(e.toolUseId)) this.repeatedIds++;
        this.tools.set(e.toolUseId, tool);
        return;
      }
      case "tool_result":
        this.results.push({ id: e.toolUseId, error: e.isError, exitCode: e.isError && EXIT_CODE.test(e.text) });
    }
  }

  report(): TallyReport {
    this.endFile();
    // Nối trên cả nguồn, sau khi đọc hết: nhánh tách giữa lượt có thể để lời gọi ở file khác, đọc sau.
    let unlinked = 0;
    let shellErrors = 0;
    let withExitCode = 0;
    for (const r of this.results) {
      const tool = this.tools.get(r.id);
      if (tool === undefined) unlinked++;
      else if (r.error && tool !== "other") {
        shellErrors++;
        if (r.exitCode) withExitCode++;
      }
    }
    const days = [...this.days].sort();
    const { messages, metadata, unknownType, badShape, badJson } = this.n;
    return {
      sessions: this.sessions,
      forkedFiles: this.forkedFiles,
      from: days[0] ?? null,
      to: days.at(-1) ?? null,
      activeDays: days.length,
      entrypoints: codes(this.entrypoints),
      prompts: { ...this.prompts },
      tools: { ...this.toolUses, results: this.results.length, unlinked, repeatedIds: this.repeatedIds, shellErrors, shellErrorsWithExitCode: withExitCode },
      lines: { ...this.n },
      unrecognized: this.sawStrange && (!this.sawConversation || (messages === 0 && (badShape > 0 || unknownType + badJson > metadata))),
      versions: [...this.versions].map(([version, v]) => ({ version, ...v })).sort((a, b) => a.version.localeCompare(b.version, "en", { numeric: true })),
      unknownTypes: codes(this.unknownTypes),
      badShapes: codes(this.badShapes),
    };
  }
}
