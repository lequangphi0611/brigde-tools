import { createHash } from "node:crypto";
import { z } from "zod";
import type { DossierFacts } from "../../shared/dossier/dossier-facts.ts";
import { DOSSIER_VERSION, type SessionDossier } from "../../shared/dossier/session-dossier.ts";
import { decodeSetting } from "../session-scan/hook-setting.ts";
import type { ReviewRecipient } from "./review-runtime.ts";
import { SETUP_FILE } from "./setup-file.ts";

/** Mọi file của lệnh. `review-1a2b3c4d.md` là bản sắp gửi; `.json` cùng tên là dữ liệu đi kèm, chỉ dùng trên máy này. */
export const REVIEW_FILES = /^review-(?:setup\.txt|state(?:-broken)?\.json|sessions\.md|[0-9a-f]{8}(?:-findings)?\.md|[0-9a-f]{8}\.json)$/;
export const STATE_FILE = "review-state.json";
/** Sổ ghi không đọc được thì được giữ lại ở đây trước khi mở sổ mới. */
export const BROKEN_STATE_FILE = "review-state-broken.json";
export const SESSIONS_FILE = "review-sessions.md";
export const previewFile = (code: string): string => `review-${code}.md`;
export const recordFile = (code: string): string => `review-${code}.json`;
export const findingsFile = (code: string): string => `review-${code}-findings.md`;
/** `--delete` giữ hai file này: cài đặt là công admin gõ, sổ ghi là bằng chứng đã gửi gì đi đâu. */
export const kept = (name: string): boolean => name === SETUP_FILE || name === STATE_FILE || name === BROKEN_STATE_FILE;

const RECORD_VERSION = 1;

/** Hồ sơ đã dựng, chờ admin xem rồi gửi. `text` là bản gốc của file `.md`, để biết admin có sửa gì trước khi gửi. */
export interface ReviewRecord {
  readonly version: typeof RECORD_VERSION;
  readonly session: string;
  readonly project: string;
  readonly startedAt: string;
  /** Dấu của nơi nhận đã báo cho admin lúc dựng. */
  readonly recipient: string;
  readonly parts: ReviewRecipient["parts"];
  readonly text: string;
  readonly dossier: SessionDossier;
  readonly facts: DossierFacts;
  readonly aliases: ReadonlyArray<readonly [string, string]>;
}

export const recordText = (r: Omit<ReviewRecord, "version">): string => `${JSON.stringify({ version: RECORD_VERSION, ...r })}\n`;

const recordShape = z.object({
  version: z.literal(RECORD_VERSION),
  session: z.string(),
  project: z.string(),
  startedAt: z.string(),
  recipient: z.string(),
  parts: z.object({ way: z.string(), address: z.string(), model: z.string(), account: z.string() }),
  text: z.string(),
  dossier: z.object({ version: z.literal(DOSSIER_VERSION), ms: z.number(), assessed: z.boolean(), entries: z.array(z.object({ id: z.string(), kind: z.enum(["time", "spoken"]) }).passthrough()) }).passthrough(),
  facts: z.object({ workMs: z.number(), commands: z.array(z.object({ label: z.string() }).passthrough()), agents: z.array(z.object({}).passthrough()), noteSessions: z.record(z.string(), z.array(z.number())) }).passthrough(),
  aliases: z.array(z.tuple([z.string(), z.string()])),
});

/** `null`: file hỏng, hoặc do bản cũ của lệnh ghi. File do chính lệnh này ghi nên chỉ kiểm phần khung. */
export function readRecord(bytes: Uint8Array): ReviewRecord | null {
  try {
    const parsed = recordShape.safeParse(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)));
    return parsed.success ? (parsed.data as unknown as ReviewRecord) : null;
  } catch {
    return null;
  }
}

export type SentText = { readonly ok: true; readonly text: string; /** Số ký tự admin đã xoá. */ readonly removed: number } | { readonly ok: false; readonly reason: "encoding" | "added" | "empty" };

/** Từ, và từng dấu câu riêng: xoá "của Hoa Mai" trước dấu "»" thì dấu đó dính vào từ trước. */
const wordsOf = (line: string): readonly string[] => line.match(/[\p{L}\p{M}\p{N}]+|[^\s\p{L}\p{M}\p{N}]/gu) ?? [];

/** Vị trí ngay sau chỗ `word` khớp, tính từ `at`; `-1` khi không có. Từ có thể đã bị xoá bớt đầu hay đuôi, hoặc là hai từ dính nhau vì phần ở giữa đã xoá. */
function after(word: string, whole: readonly string[], at: number): number {
  for (let i = at; i < whole.length; i++) {
    const w = whole[i] as string;
    if (w.startsWith(word) || w.endsWith(word)) return i + 1;
    if (!word.startsWith(w)) continue;
    const left = word.slice(w.length);
    const end = whole.findIndex((x, j) => j > i && x.endsWith(left));
    if (end >= 0) return end + 1;
  }
  return -1;
}

/**
 * Mọi từ còn lại đều có trong bản gốc, đúng thứ tự. Không xét theo dòng: xoá từ giữa dòng này tới giữa dòng kia là việc bình thường. Chữ chèn vào thì
 * phải trùng một từ phía sau, và khi đó mọi từ nằm giữa sẽ thiếu, nên vẫn bị thấy.
 */
function onlyRemoved(part: string, whole: string): boolean {
  const all = wordsOf(whole);
  let at = 0;
  for (const word of wordsOf(part)) {
    at = after(word, all, at);
    if (at < 0) return false;
  }
  return true;
}

/**
 * Chữ sẽ gửi: đúng thứ đang nằm trong file admin vừa xem (203 AC-3). Bỏ bớt chữ thì được, vì đó là cách nhanh nhất khi thấy chữ không nên gửi. Thêm
 * chữ thì không: ghi chú tay sẽ bị gửi đi theo. Kiểu xuống dòng và bảng mã do Notepad đổi thì không tính.
 */
export function sentText(bytes: Uint8Array, original: string): SentText {
  let text: string;
  try {
    text = decodeSetting(bytes).replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").trimEnd();
  } catch {
    return { ok: false, reason: "encoding" };
  }
  const whole = original.trimEnd();
  if (text === whole) return { ok: true, text: original, removed: 0 };
  if (text === "") return { ok: false, reason: "empty" };
  return onlyRemoved(text, whole) ? { ok: true, text: `${text}\n`, removed: Math.max(1, whole.length - text.length) } : { ok: false, reason: "added" };
}

/** Một lần gửi: lúc nào, dự án nào, tới đâu, bao nhiêu ký tự. Ghi **trước** khi gửi; `result` cập nhật sau. */
export interface SendEntry {
  readonly at: string;
  readonly session: string;
  readonly project: string;
  readonly recipient: string;
  readonly sha256: string;
  readonly chars: number;
  readonly result: string;
}

export interface ReviewState {
  /** Nơi nhận admin đã đồng ý ở lần gửi gần nhất; `null` khi chưa gửi lần nào. */
  readonly recipient: string | null;
  /** Các phần của nơi nhận đó; `null` khi chưa gửi lần nào. */
  readonly parts: ReviewRecipient["parts"] | null;
  readonly sends: readonly SendEntry[];
}

const stateShape = z.object({
  recipient: z.string().nullable(),
  parts: z.object({ way: z.string(), address: z.string(), model: z.string(), account: z.string() }).nullable(),
  sends: z.array(z.object({ at: z.string(), session: z.string(), project: z.string(), recipient: z.string(), sha256: z.string(), chars: z.number(), result: z.string() })),
});

export const EMPTY_STATE: ReviewState = { recipient: null, parts: null, sends: [] };

/** `null`: file hỏng; khi đó không biết admin đã đồng ý nơi nào. */
export function readState(bytes: Uint8Array | null): ReviewState | null {
  if (bytes === null) return EMPTY_STATE;
  try {
    const parsed = stateShape.safeParse(JSON.parse(decodeSetting(bytes).replace(/^\uFEFF/, "")));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export const stateText = (s: ReviewState): string => `${JSON.stringify(s, null, 2)}\n`;
export const digest = (text: string): string => createHash("sha256").update(text, "utf8").digest("hex").slice(0, 16);
/** Session đã soi xong thì không tự chọn lại. */
export const reviewed = (s: ReviewState): ReadonlySet<string> => new Set(s.sends.filter((e) => e.result === "ok").map((e) => e.session));
