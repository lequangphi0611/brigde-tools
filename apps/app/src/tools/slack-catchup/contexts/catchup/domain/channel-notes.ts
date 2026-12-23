import type { SummaryChunk } from "./summary-chunks.ts";

/**
 * Ý của một channel (146, ADR-0063): đầu ra của bước tóm từng channel. AI trả các ý, mỗi ý có nhóm, chữ và mã tin gốc, kèm phán quyết
 * cho từng thread có trong phần. Code kiểm lại (ADR-0046): mã tin phải có trong phần đã gửi, nhóm phải thuộc 5 nhóm của memo. Thuần.
 */
export const NOTE_GROUPS = ["waiting_on_me", "decided", "deadline_scope_change", "open_issue", "fyi"] as const;
export type NoteGroup = (typeof NOTE_GROUPS)[number];

export const THREAD_VERDICTS = ["has_points", "nothing"] as const;
export type ThreadVerdict = (typeof THREAD_VERDICTS)[number];

/** Độ dài tối đa của chữ một ý (code point), kể cả dấu "…" khi bị cắt. */
export const MAX_POINT_TEXT = 1_000;
/** Số ý tối đa nhận từ một lần gọi; phần dư bị bỏ và đếm. */
export const MAX_POINTS_PER_CALL = 200;
/** Số mã tin tối đa của một ý; phần dư bị bỏ. */
export const MAX_CODES_PER_POINT = 20;

/**
 * JSON Schema cố định của đầu ra AI: mọi khoá bắt buộc, không khoá thừa (hợp `output_config` của gateway). Provider không kiểm theo
 * schema: `parseChunkOutput` kiểm lại.
 */
export const CHANNEL_NOTES_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["points", "threads"],
  properties: {
    points: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["group", "text", "messageCodes"],
        properties: {
          group: { type: "string", enum: [...NOTE_GROUPS] },
          text: { type: "string" },
          messageCodes: { type: "array", items: { type: "string" } },
        },
      },
    },
    threads: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["threadCode", "verdict"],
        properties: {
          threadCode: { type: "string" },
          verdict: { type: "string", enum: [...THREAD_VERDICTS] },
        },
      },
    },
  },
} as const;

/** Một ý đã kiểm, chưa có mã ý (mã ý `p<n>` do bước tóm gán theo thứ tự trên cả channel). */
export interface CheckedPoint {
  readonly group: NoteGroup;
  readonly text: string;
  /** Mã tin có thật trong phần đã gửi, không trùng, theo thứ tự AI đưa. */
  readonly messageCodes: readonly string[];
}

export interface ChunkCheck {
  readonly points: readonly CheckedPoint[];
  /** Phán quyết đã chỉnh: thread có ý dẫn tới tin của nó thì là `has_points` dù AI ghi `nothing`. */
  readonly verdicts: ReadonlyMap<string, ThreadVerdict>;
  /** Thread trong phần mà AI không phán quyết. */
  readonly missingThreads: readonly string[];
  /** Mã tin không có trong phần (đã bỏ khỏi ý). */
  readonly invalidCodes: number;
  /** Ý bị bỏ: nhóm lạ, chữ rỗng, không còn mã hợp lệ, hoặc vượt `MAX_POINTS_PER_CALL`. */
  readonly droppedPoints: number;
  /** Phán quyết cho thread không có trong phần (đã bỏ). */
  readonly unknownThreads: number;
}

export type ChunkCheckResult = { readonly ok: true; readonly check: ChunkCheck } | { readonly ok: false; readonly error: "bad_output" };

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isGroup = (v: unknown): v is NoteGroup => typeof v === "string" && (NOTE_GROUPS as readonly string[]).includes(v);
const isVerdict = (v: unknown): v is ThreadVerdict => typeof v === "string" && (THREAD_VERDICTS as readonly string[]).includes(v);

function clip(text: string): string {
  const chars = [...text];
  return chars.length > MAX_POINT_TEXT ? `${chars.slice(0, MAX_POINT_TEXT - 1).join("")}…` : text;
}

/**
 * Kiểm đầu ra của một lần gọi với phần đã gửi. `threadCodes` = thread AI phải phán quyết ở lần gọi này (cả phần, hoặc chỉ các thread
 * thiếu khi hỏi lại). Sai dạng ở mức gốc (không phải object, `points`/`threads` không phải mảng) → `bad_output`; sai ở từng mục → bỏ mục
 * đó và đếm.
 */
export function parseChunkOutput(output: unknown, chunk: SummaryChunk, threadCodes: readonly string[] = chunk.threadCodes): ChunkCheckResult {
  const rawPoints: unknown = isRecord(output) ? output["points"] : undefined;
  const rawThreads: unknown = isRecord(output) ? output["threads"] : undefined;
  if (!Array.isArray(rawPoints) || !Array.isArray(rawThreads)) return { ok: false, error: "bad_output" };
  const codes = new Set(chunk.messages.map((m) => m.code));
  const threadOf = new Map(chunk.messages.map((m) => [m.code, m.threadCode] as const));
  const asked = new Set(threadCodes);

  let invalidCodes = 0;
  let droppedPoints = 0;
  const points: CheckedPoint[] = [];
  for (const [i, raw] of (rawPoints as unknown[]).entries()) {
    const group = isRecord(raw) ? raw["group"] : undefined;
    const rawText = isRecord(raw) ? raw["text"] : undefined;
    const rawCodes = isRecord(raw) ? raw["messageCodes"] : undefined;
    if (i >= MAX_POINTS_PER_CALL || !isGroup(group) || typeof rawText !== "string" || !Array.isArray(rawCodes)) {
      droppedPoints++;
      continue;
    }
    const text = rawText.trim();
    const kept: string[] = [];
    for (const c of rawCodes as unknown[]) {
      if (typeof c === "string" && codes.has(c)) {
        if (!kept.includes(c) && kept.length < MAX_CODES_PER_POINT) kept.push(c);
      } else invalidCodes++;
    }
    if (text === "" || kept.length === 0) {
      droppedPoints++;
      continue;
    }
    points.push({ group, text: clip(text), messageCodes: kept });
  }

  let unknownThreads = 0;
  const verdicts = new Map<string, ThreadVerdict>();
  for (const raw of rawThreads as unknown[]) {
    const threadCode = isRecord(raw) ? raw["threadCode"] : undefined;
    const verdict = isRecord(raw) ? raw["verdict"] : undefined;
    if (typeof threadCode !== "string" || !isVerdict(verdict) || !asked.has(threadCode)) {
      unknownThreads++;
      continue;
    }
    if (verdicts.get(threadCode) !== "has_points") verdicts.set(threadCode, verdict);
  }
  for (const p of points) {
    for (const c of p.messageCodes) {
      const t = threadOf.get(c);
      if (t !== undefined && t !== null && asked.has(t)) verdicts.set(t, "has_points");
    }
  }
  const missingThreads = threadCodes.filter((t) => !verdicts.has(t));
  return { ok: true, check: { points, verdicts, missingThreads, invalidCodes, droppedPoints, unknownThreads } };
}
