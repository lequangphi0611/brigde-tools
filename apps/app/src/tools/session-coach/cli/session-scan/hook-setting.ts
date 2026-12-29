import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import type { HookRunRule } from "../../contexts/session-reading/domain/tool-refusal.ts";
import { OUTPUT_DIR } from "./scan-output.ts";

/** Tên không trùng khuôn file của `HomeScanOutput`, nên `--delete-samples` không xoá. */
export const HOOK_SETTING_FILE = "hook-runs.json";
const MAX_BYTES = 64 * 1024;
const MAX_RULES = 20;
const MAX_WORDS = 20;
const MAX_CHARS = 200;

export type HookSetting =
  | { readonly status: "none" }
  | { readonly status: "ok"; readonly rules: readonly HookRunRule[] }
  | { readonly status: "invalid"; readonly reason: "unreadable" | "too_large" | "encoding" | "json" | "shape" };

const PROBLEM: Readonly<Record<Extract<HookSetting, { status: "invalid" }>["reason"], string>> = {
  json: 'không phải JSON hợp lệ. Hay gặp: thừa dấu phẩy ở cuối, dùng nháy cong “ ” thay vì nháy thẳng "',
  shape: "thiếu marker, passed hoặc failed (viết thường), hoặc có giá trị trống hay dài quá 200 ký tự",
  encoding: "không phải UTF-8. Mở bằng Notepad, chọn Save as, Encoding là UTF-8",
  too_large: "quá lớn (trên 64 KB)",
  unreadable: "không mở được; kiểm quyền đọc, hoặc đóng chương trình đang giữ nó",
};

export const hookSettingHelp = (reason: keyof typeof PROBLEM): string => `File ${OUTPUT_DIR}/${HOOK_SETTING_FILE} trong thư mục người dùng ${PROBLEM[reason]}.
Dạng đúng:
  { "marker": "[đã chạy hộ]", "passed": ["đạt"], "failed": ["hỏng"] }
  marker  chữ hook luôn in khi nó chạy lệnh thay cho Claude; passed, failed: từ đứng sau marker, trên cùng dòng.
  Nhiều hook thì đặt nhiều mục trong [ ]. Không có hook loại này thì xoá file.
`;

const isText = (v: unknown): v is string => typeof v === "string" && v.trim() !== "" && v.length <= MAX_CHARS;

function wordsOf(v: unknown): readonly string[] | null {
  const list: readonly unknown[] = Array.isArray(v) ? v : [v];
  return list.length > 0 && list.length <= MAX_WORDS && list.every(isText) ? list : null;
}

/** Thuần, để test. Chữ của người dùng không bao giờ ra ngoài hàm này qua đường báo lỗi. */
export function parseHookSetting(text: string): HookSetting {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { status: "invalid", reason: "json" };
  }
  const items: readonly unknown[] = Array.isArray(raw) ? raw : [raw];
  if (items.length === 0 || items.length > MAX_RULES) return { status: "invalid", reason: "shape" };
  const rules: HookRunRule[] = [];
  for (const item of items) {
    if (typeof item !== "object" || item === null) return { status: "invalid", reason: "shape" };
    const { marker, passed, failed } = item as Readonly<Record<string, unknown>>;
    const [ok, bad] = [wordsOf(passed), wordsOf(failed)];
    if (!isText(marker) || ok === null || bad === null) return { status: "invalid", reason: "shape" };
    rules.push({ marker, passed: ok, failed: bad });
  }
  return { status: "ok", rules };
}

/** Notepad và PowerShell 5.1 ghi UTF-8 có BOM hoặc UTF-16. Bảng mã khác thì ném lỗi: đọc sai câu đánh dấu mà im lặng thì mọi số của hook đều sai. */
export function decodeSetting(bytes: Uint8Array): string {
  const encoding = bytes[0] === 0xff && bytes[1] === 0xfe ? "utf-16le" : bytes[0] === 0xfe && bytes[1] === 0xff ? "utf-16be" : "utf-8";
  return new TextDecoder(encoding, { fatal: true }).decode(bytes);
}

export async function readHookSetting(home: string): Promise<HookSetting> {
  const file = path.join(home, OUTPUT_DIR, HOOK_SETTING_FILE);
  try {
    if ((await stat(file)).size > MAX_BYTES) return { status: "invalid", reason: "too_large" };
    return parseHookSetting(decodeSetting(await readFile(file)));
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    if (e instanceof TypeError) return { status: "invalid", reason: "encoding" };
    return code === "ENOENT" || code === "ENOTDIR" ? { status: "none" } : { status: "invalid", reason: "unreadable" };
  }
}
