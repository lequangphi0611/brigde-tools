import { parseQuestionRequest, QUESTION_TYPES, type QuestionRequest } from "./chat-question.ts";
import type { AiDraftEntry, AiDraftOperation } from "./date-guess.ts";

/** Loại câu trả lời của AI soạn nháp (095 D-4). */
export const DRAFT_AI_KINDS = ["operations", "clarify", "off_topic", "question", "log_request"] as const;
export type DraftAiKind = (typeof DRAFT_AI_KINDS)[number];

/** Độ dài tối đa của lời AI hiển thị (code point), kể cả dấu "…" khi bị cắt. */
export const MAX_AI_MESSAGE_LENGTH = 1000;

const nullable = (type: string) => ({ type: [type, "null"] });

/**
 * JSON Schema cố định của đầu ra AI (095 D-4, ADR-0046; 101 D-1 thêm khoá `question`; 202 thêm `entry.dateQuote`): mọi khoá bắt buộc, giá trị có thể `null`, không
 * khoá thừa (hợp `output_config` của gateway). Provider không kiểm theo schema: `parseDraftAiOutput` kiểm lại.
 */
export const DRAFT_AI_OUTPUT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["kind", "message", "operations", "question"],
  properties: {
    kind: { type: "string", enum: [...DRAFT_AI_KINDS] },
    message: { type: "string" },
    operations: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["op", "entryId", "entry"],
        properties: {
          op: { type: "string", enum: ["add", "update", "delete"] },
          entryId: nullable("integer"),
          entry: {
            type: ["object", "null"],
            additionalProperties: false,
            required: ["dateQuote", "date", "logTicket", "workRef", "durationMinutes", "description"],
            properties: {
              // Trước `date`, để AI trích chữ rồi mới suy ra ngày (202).
              dateQuote: nullable("string"),
              date: { type: "string" },
              logTicket: nullable("string"),
              workRef: nullable("string"),
              durationMinutes: nullable("integer"),
              description: { type: "string" },
            },
          },
        },
      },
    },
    question: {
      type: ["object", "null"],
      additionalProperties: false,
      required: ["type", "from", "to", "ticket", "project"],
      properties: {
        type: { type: "string", enum: [...QUESTION_TYPES] },
        from: nullable("string"),
        to: nullable("string"),
        ticket: nullable("string"),
        project: nullable("string"),
      },
    },
  },
} as const;

/** Đầu ra AI đã kiểm. `operations` rỗng khi `kind ≠ operations`; `question` chỉ khác `null` khi `kind = question` (101 D-1). */
export interface DraftAiOutput {
  readonly kind: DraftAiKind;
  readonly message: string;
  /** Chưa chốt ngày: qua `resolveDraftDates` (202) rồi mới tới `applyDraftOperations`. */
  readonly operations: readonly AiDraftOperation[];
  readonly question: QuestionRequest | null;
}

export type DraftAiOutputParse = { readonly ok: true; readonly output: DraftAiOutput } | { readonly ok: false; readonly error: "bad_output" };

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isStringOrNull = (v: unknown): v is string | null => v === null || typeof v === "string";
const isNumberOrNull = (v: unknown): v is number | null => v === null || (typeof v === "number" && Number.isFinite(v));

/** `dateQuote` vắng hoặc sai kiểu không làm hỏng lượt: coi như vắng, `resolveDraftDates` xếp ngày vào loại đoán (202 D-2). */
function entryOf(v: unknown): AiDraftEntry | null {
  if (!isRecord(v)) return null;
  const { date, dateQuote, logTicket, workRef, durationMinutes, description } = v;
  if (typeof date !== "string" || !isStringOrNull(logTicket) || !isStringOrNull(workRef) || !isNumberOrNull(durationMinutes) || typeof description !== "string") return null;
  return { date, ...(isStringOrNull(dateQuote) ? { dateQuote } : {}), logTicket, workRef, durationMinutes, description };
}

function operationOf(v: unknown): AiDraftOperation | null {
  if (!isRecord(v) || !("entryId" in v) || !("entry" in v)) return null;
  const { op, entryId } = v;
  if (op === "add") {
    if (entryId !== null) return null; // `add` luôn `entryId: null` (schema); có id → AI nhầm thao tác, bỏ cả lượt
    const entry = entryOf(v.entry);
    return entry === null ? null : { op, entry };
  }
  if (typeof entryId !== "number" || !Number.isSafeInteger(entryId)) return null;
  if (op === "update") {
    const entry = entryOf(v.entry);
    return entry === null ? null : { op, entryId, entry };
  }
  if (op === "delete") return v.entry === null || isRecord(v.entry) ? { op, entryId } : null;
  return null;
}

/** Lời AI hiển thị (095 D-4): NFC, bỏ ký tự điều khiển (trừ `\n`, `\t`), `\r\n` → `\n`, trim, cắt còn 1000 code point (kể cả "…"). */
export function cleanAiMessage(raw: string): string {
  const text = raw.replace(/\r\n/g, "\n").replace(/[^\P{Cc}\n\t]/gu, "").normalize("NFC").trim();
  const chars = [...text];
  return chars.length <= MAX_AI_MESSAGE_LENGTH ? text : `${chars.slice(0, MAX_AI_MESSAGE_LENGTH - 1).join("")}…`;
}

/**
 * Kiểm đầu ra AI bằng code (095 D-4): khoá bắt buộc thiếu hoặc sai kiểu → `bad_output` (khoá thừa bị bỏ qua). `kind ≠ operations` → bỏ qua
 * `operations` (không kiểm). `kind = operations` mà rỗng → coi như `clarify`. Giá trị của dòng (ticket, thời lượng, ngày) do
 * `applyDraftOperations` kiểm. Khoá `question` (101 D-1): chỉ đọc khi `kind = question` (vắng/sai → `unsupported`, không `bad_output`);
 * kind khác bỏ qua kể cả khi vắng (đầu ra kiểu 095 vẫn hợp lệ). Thuần.
 */
export function parseDraftAiOutput(output: unknown): DraftAiOutputParse {
  if (!isRecord(output)) return { ok: false, error: "bad_output" };
  const { kind, message, operations, question } = output;
  if (typeof kind !== "string" || !(DRAFT_AI_KINDS as readonly string[]).includes(kind) || typeof message !== "string") return { ok: false, error: "bad_output" };
  const cleaned = cleanAiMessage(message);
  if (kind === "question") return { ok: true, output: { kind, message: cleaned, operations: [], question: parseQuestionRequest(question) } };
  if (kind !== "operations") return { ok: true, output: { kind: kind as DraftAiKind, message: cleaned, operations: [], question: null } };
  if (!Array.isArray(operations)) return { ok: false, error: "bad_output" };
  const ops: AiDraftOperation[] = [];
  for (const raw of operations) {
    const op = operationOf(raw);
    if (op === null) return { ok: false, error: "bad_output" };
    ops.push(op);
  }
  if (ops.length === 0) return { ok: true, output: { kind: "clarify", message: cleaned, operations: [], question: null } };
  return { ok: true, output: { kind: "operations", message: cleaned, operations: ops, question: null } };
}

/** Câu cố định của code cho các kind không dùng chữ AI (095 D-4, UI-3). `question` không có câu cố định: code trả lời (101 D-4). */
export const FIXED_AI_REPLIES = {
  off_topic: "Mình chỉ giúp soạn log work từ lời kể của bạn.",
  log_request: "Mình mở hộp xác nhận để bạn kiểm rồi log lên Jira.",
} as const;

/** Câu dự phòng khi AI để `message` rỗng (không để tin AI trống). */
export const EMPTY_AI_MESSAGE_FALLBACK = {
  operations: "Mình đã cập nhật nháp.",
  clarify: "Bạn kể rõ hơn giúp mình nhé.",
} as const;

/**
 * Chữ hiển thị của tin AI (095 D-4): `operations`, `clarify` → lời AI (rỗng → câu dự phòng); `off_topic`, `log_request` → câu cố định.
 * Không dùng cho `question`: chữ là câu trả lời của code (`answerTextOf`, 101 D-4), `message` của AI bị bỏ.
 */
export function displayTextOf(output: { readonly kind: Exclude<DraftAiKind, "question">; readonly message: string }): string {
  switch (output.kind) {
    case "operations":
    case "clarify":
      return output.message === "" ? EMPTY_AI_MESSAGE_FALLBACK[output.kind] : output.message;
    default:
      return FIXED_AI_REPLIES[output.kind];
  }
}
