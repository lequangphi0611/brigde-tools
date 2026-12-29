/** Phát hiện (203, ADR-0082): một chỗ quy trình bị nghẽn, hoặc một điều user phải sửa hay nhắc Claude nhiều lần, kèm đúng một cách sửa. */
export type FindingKind = "bottleneck" | "repeated_correction";

/** Nơi đặt cách sửa. Hook và quyền không có ở đây: giai đoạn sau, luôn duyệt từng cái. */
export type FixPlace = "claude_md" | "skill" | "agent_brief" | "env" | "command" | "habit";

/** Thay đổi còn lại lâu dài và ảnh hưởng mọi session sau: chỉ khuyên khi code thấy chỗ này lặp lại. */
export const LASTING: ReadonlySet<FixPlace> = new Set(["claude_md", "skill", "env", "agent_brief"]);

/** Điều AI nêu, đã qua phần kiểm của code. Mọi chữ là của AI trừ `evidence`; không có con số đo nào. */
export interface DraftFinding {
  /** `f1`…`f3`. */
  readonly id: string;
  readonly kind: FindingKind;
  readonly title: string;
  readonly why: string;
  readonly otherwise: string;
  /** Mã dòng có thật trong bản đã gửi, gồm cả câu giống nó ở session khác mà code tự nối thêm. */
  readonly evidence: readonly string[];
  readonly fix: { readonly place: FixPlace; readonly text: string };
}

/** `repeated`: code thấy ở từ 3 session, tính cả session này. */
export interface CoachFinding extends DraftFinding {
  readonly seen: readonly string[];
  readonly repeated: boolean;
  readonly sureness: "fair" | "some" | "low";
  readonly recheck: string;
}

/**
 * Vì sao một điều AI nêu không được đưa cho user. `bad_shape`: thiếu phần bắt buộc; `no_evidence`: không dẫn dòng nào có thật, hay dòng không hợp
 * với loại phát hiện; `waiting_for_user`: chỉ dựa vào lúc chờ user hay nghỉ; `mostly_unknown`: phần lớn thời gian dẫn ra là "chưa rõ"; `too_small`;
 * `unsafe_fix`: có link, lệnh tải về rồi chạy, nới quyền, bỏ kiểm; `duplicate`; `over_limit`: quá 3; `rejected`: người phản biện bác, hoặc không trả
 * lời về nó.
 */
export type DropReason = "bad_shape" | "no_evidence" | "waiting_for_user" | "mostly_unknown" | "too_small" | "unsafe_fix" | "duplicate" | "over_limit" | "rejected";

export const MAX_FINDINGS = 3;
export const REPEATED_SESSIONS = 3;
