import { githubReasonHint, githubReasonHintMember, MEMBER_UNKNOWN_HINT, splitCode, type CopyRole, type TextPart } from "../../shared/github-hint.ts";
import type { BacklogRowDto, BacklogState } from "./api.ts";

/** Mã lỗi hiển thị ở `backlog-row-error` (`data-error-code`). */
export type LoadErrorCode = "github_failed" | "issue_unavailable" | "issue_not_found" | "unknown";

const KNOWN: readonly LoadErrorCode[] = ["github_failed", "issue_unavailable", "issue_not_found"];

/** Mã lỗi của server (`error`) → mã hiển thị. Mã lạ, `invalid_input`, 5xx → `unknown`. */
export function toLoadErrorCode(serverError: unknown): LoadErrorCode {
  return KNOWN.find((c) => c === serverError) ?? "unknown";
}

export interface LoadErrorCopy {
  readonly title: string;
  readonly hint: readonly TextPart[];
}

/**
 * Tiêu đề + câu giải thích lỗi tải nội dung. `admin`: copy đã chốt ở GATE 2, spec 023 (không đổi chữ nào); `host` chỉ dùng cho
 * `github_failed` của admin. `member` (117, UI-3): không lệnh vận hành, không log, không "bạn không có quyền đọc".
 */
export function loadErrorCopy(code: LoadErrorCode, reason: string | undefined, host: string, role: CopyRole): LoadErrorCopy {
  if (role === "member") {
    switch (code) {
      case "github_failed":
        return { title: "App không tải được nội dung từ GitHub.", hint: splitCode(githubReasonHintMember(reason)) };
      case "issue_unavailable":
        return {
          title: "GitHub không trả issue này cho app.",
          hint: splitCode("Issue có thể đã bị xoá hoặc chuyển sang repo khác. Nếu bạn vẫn mở được issue trên GitHub, báo admin."),
        };
      case "unknown":
        return { title: "Không tải được nội dung.", hint: splitCode(MEMBER_UNKNOWN_HINT) };
      case "issue_not_found":
        break; // như admin (gồm ca board bị thu hồi: `load` ngoài phạm vi)
    }
  }
  switch (code) {
    case "github_failed":
      return { title: "Không tải được nội dung từ GitHub.", hint: splitCode(githubReasonHint(reason, host)) };
    case "issue_unavailable":
      return { title: "GitHub không trả issue này.", hint: splitCode("Issue có thể đã bị xoá, chuyển sang repo bạn không có quyền, hoặc bạn không có quyền đọc.") };
    case "issue_not_found":
      return { title: "App không còn issue này.", hint: splitCode("Tải lại trang để xem danh sách mới.") };
    case "unknown":
      return { title: "Không tải được nội dung.", hint: splitCode("Lỗi không rõ. Thử lại; nếu vẫn lỗi, xem log của app.") };
  }
}

export type RowTitle =
  | { readonly kind: "link"; readonly vi: string | null; readonly ja: string }
  | { readonly kind: "plain"; readonly ja: string }
  | { readonly kind: "no-card" };

/**
 * Ô title của dòng: đã tải → link (Việt nếu có bản dịch); chỉ có mốc → chữ Nhật không link (có nút "Tải nội dung"; 117: mọi vai trò,
 * member cũng có nút); chưa có thẻ → `no-card`.
 */
export function rowTitle(row: BacklogRowDto): RowTitle {
  if (row.titleSource === null) return { kind: "no-card" };
  if (row.contentsLoaded) return { kind: "link", vi: row.titleTranslation?.text ?? null, ja: row.titleSource };
  return { kind: "plain", ja: row.titleSource };
}

export const rowRef = (row: Pick<BacklogRowDto, "repo" | "number">): string | null => (row.repo !== null && row.number !== null ? `${row.repo}#${row.number}` : null);

export interface RowTag {
  readonly tag: "closed" | "unlisten" | "baseline";
  readonly label: string;
}

/** Nhãn của dòng, theo thứ tự `closed` → `unlisten` → `baseline`. */
export function rowTags(row: Pick<BacklogRowDto, "closedOnBoard" | "listening" | "contentsLoaded">): RowTag[] {
  return [
    ...(row.closedOnBoard ? [{ tag: "closed", label: "Đóng trên board" } as const] : []),
    ...(!row.listening ? [{ tag: "unlisten", label: "Không theo dõi" } as const] : []),
    ...(!row.contentsLoaded ? [{ tag: "baseline", label: "Chỉ có mốc" } as const] : []),
  ];
}

export function emptyCopy(state: BacklogState): string {
  return state === "open" ? "Không có issue đang mở trên board." : state === "closed" ? "Không có issue đã đóng trên board." : "Board chưa có issue nào.";
}

/** 134: danh sách rỗng khi có bộ lọc Status / Chưa assign ai / Việc có thể nhận (không tìm chữ). */
export const FILTERED_EMPTY = { title: "Không có issue khớp bộ lọc.", detail: "Bỏ bớt bộ lọc để xem thêm." } as const;

export const projectRefLabel = (p: { readonly owner: string; readonly number: number }): string => `${p.owner}/${p.number}`;

export const projectName = (p: { readonly title: string | null; readonly owner: string; readonly number: number }): string =>
  p.title !== null && p.title.trim() !== "" ? p.title : projectRefLabel(p);

/** Dòng phụ dưới tên board. `time` đã định dạng sẵn (qua `formatTime`). */
export function scanLine(p: { readonly owner: string; readonly number: number }, lastPolledAt: string | null, time = ""): string {
  return lastPolledAt === null ? `${projectRefLabel(p)} · Chưa quét` : `${projectRefLabel(p)} · Quét lần cuối lúc ${time}`;
}

export const truncatedLine = (shown: number, total: number): string => `Đang hiện ${shown} / ${total} issue.`;

export const STATE_OPTIONS: ReadonlyArray<{ readonly state: BacklogState; readonly label: string; readonly testId: string }> = [
  { state: "open", label: "Mở", testId: "backlog-state-open" },
  { state: "closed", label: "Đóng", testId: "backlog-state-closed" },
  { state: "all", label: "Tất cả", testId: "backlog-state-all" },
];
