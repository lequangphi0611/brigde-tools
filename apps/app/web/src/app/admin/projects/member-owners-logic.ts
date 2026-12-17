/** Lỗi lưu danh sách owner (118 UI-7): `line` = dòng sai đã trim (để trích trong câu). */
export type OwnersSaveError = { readonly code: "invalid_owner"; readonly index: number; readonly line: string } | { readonly code: "too_many" } | { readonly code: "unknown" };

export type OwnersSaveResult = { readonly kind: "ok"; readonly owners: readonly string[] } | { readonly kind: "error"; readonly error: OwnersSaveError };

/** Các dòng của ô nhập, gửi đúng như đã gõ (kể cả dòng trống) để `index` của `invalid_owner` trỏ đúng dòng (GATE 2 điểm 3). */
export const linesOf = (text: string): string[] => text.split(/\r?\n/);

/**
 * Phản hồi `PUT /api/projects/member-owners` → kết quả. `status` null = lỗi mạng. 200 `{ owners }` → ok; 400 `invalid_owner` có `index`
 * nằm trong các dòng đã gửi → lỗi theo dòng; 400 `too_many` → quá 50; còn lại (mạng, `invalid_input`, 5xx, hình lạ) → `unknown`.
 */
export function saveResultOf(status: number | null, json: unknown, lines: readonly string[]): OwnersSaveResult {
  const body = typeof json === "object" && json !== null ? (json as Record<string, unknown>) : {};
  if (status === 200) {
    const owners = body["owners"];
    if (Array.isArray(owners) && owners.every((o) => typeof o === "string")) return { kind: "ok", owners: owners as string[] };
    return { kind: "error", error: { code: "unknown" } };
  }
  if (status === 400 && body["error"] === "invalid_owner") {
    const index = body["index"];
    if (typeof index === "number" && Number.isInteger(index) && index >= 0 && index < lines.length) {
      return { kind: "error", error: { code: "invalid_owner", index, line: (lines[index] ?? "").trim() } };
    }
  }
  if (status === 400 && body["error"] === "too_many") return { kind: "error", error: { code: "too_many" } };
  return { kind: "error", error: { code: "unknown" } };
}

/** Câu lỗi lưu (bảng "Copy lỗi lưu" của UI-7). */
export function saveErrorText(error: OwnersSaveError): string {
  switch (error.code) {
    case "invalid_owner":
      return `Dòng ${error.index + 1} (“${error.line}”) không phải login GitHub hợp lệ: chỉ gồm chữ, số, dấu chấm, gạch ngang, gạch dưới, bắt đầu bằng chữ hoặc số, tối đa 100 ký tự.`;
    case "too_many":
      return "Danh sách quá 50 owner. Bớt owner rồi lưu lại.";
    default:
      return "Không lưu được danh sách owner, hãy thử lại.";
  }
}

/** Câu "đã lưu" (`member-owners-saved`) theo số owner server trả về. */
export const savedText = (count: number): string => (count > 0 ? `Đã lưu. Member tự thêm được board của ${count} owner.` : "Đã lưu. Member không tự thêm được board nào.");

/** `data-state` của khối `member-owners`: theo danh sách **đã lưu**. */
export function ownersBlockState(load: "loading" | "error" | "ok", owners: readonly string[] | null): "loading" | "error" | "empty" | "set" {
  if (load === "loading") return "loading";
  if (load === "error" || owners === null) return "error";
  return owners.length === 0 ? "empty" : "set";
}

/**
 * Chữ trong ô nhập (118 UI-7): điền sẵn danh sách đã lưu nối `\n`; dữ liệu server đổi khi ô chưa sửa → theo server, ô đã sửa → giữ chữ
 * đang gõ (ghi sau thắng như màn Thành viên). `base` = danh sách mà chữ được dựng từ.
 */
export interface OwnersDraft {
  readonly text: string;
  readonly dirty: boolean;
  readonly base: string;
}

export function draftOf(owners: readonly string[]): OwnersDraft {
  const text = owners.join("\n");
  return { text, dirty: false, base: text };
}

export function syncDraft(draft: OwnersDraft, owners: readonly string[]): OwnersDraft {
  return draft.dirty || draft.base === owners.join("\n") ? draft : draftOf(owners);
}

export const editDraft = (draft: OwnersDraft, text: string): OwnersDraft => ({ ...draft, text, dirty: true });
