import { formatTime } from "../../../../shared/lib/format-time.ts";

export type JobState = "queued" | "running" | "retrying" | "failed";
export interface JobView {
  readonly state: JobState;
  readonly lastError: string | null;
  readonly nextAttemptAt: string | null;
}
export interface TranslationView {
  readonly text: string;
  readonly stale: boolean;
  readonly translatedAt: string;
}

const REASONS: Record<string, string> = {
  timeout: "quá thời gian",
  process_failed: "Claude CLI lỗi",
  bad_output: "kết quả dịch không hợp lệ",
  input_too_large: "nội dung quá dài",
  output_too_large: "bản dịch vượt giới hạn độ dài",
  not_configured: "Claude CLI chưa được cấu hình",
  internal: "lỗi nội bộ",
  // 116: lỗi key của job (ADR-0054)
  key_rejected: "key bị từ chối",
  rate_limited: "key bị giới hạn hoặc hết hạn mức",
  key_unavailable: "không có key AI dùng được",
};

export const errorReasonLabel = (code: string | null): string => (code !== null && Object.hasOwn(REASONS, code) ? (REASONS[code] as string) : "lỗi không rõ");

export interface StatusLabel {
  /** Giá trị `data-status`. */
  readonly status: JobState | "untranslated";
  readonly tone: "translating" | "failed" | "neutral";
  readonly text: string;
  readonly errorCode: string | null;
  readonly nextAttemptAt: string | null;
}

/** Nhãn job của một nội dung (bảng "Trạng thái dịch của nội dung" trong spec 008). `untranslated` khi không có bản dịch lẫn job. */
export function statusBadge(translation: TranslationView | null, job: JobView | null, now: Date = new Date()): StatusLabel | null {
  if (!job) {
    return translation ? null : { status: "untranslated", tone: "neutral", text: "Chưa dịch", errorCode: null, nextAttemptAt: null };
  }
  switch (job.state) {
    case "queued":
      return { status: "queued", tone: "translating", text: "Đang chờ dịch", errorCode: null, nextAttemptAt: null };
    case "running":
      return { status: "running", tone: "translating", text: "Đang dịch", errorCode: null, nextAttemptAt: null };
    case "retrying": {
      const reason = `Dịch lỗi (${errorReasonLabel(job.lastError)})`;
      const text = job.nextAttemptAt ? `${reason}, thử lại lúc ${formatTime(job.nextAttemptAt, now)}` : `${reason}, thử lại sớm`;
      return { status: "retrying", tone: "failed", text, errorCode: job.lastError, nextAttemptAt: job.nextAttemptAt };
    }
    case "failed":
      return { status: "failed", tone: "failed", text: `Dịch lỗi (${errorReasonLabel(job.lastError)})`, errorCode: job.lastError, nextAttemptAt: null };
  }
}

/** Câu thay thế bản Việt khi chưa có bản dịch; `null` khi đã có bản dịch (kể cả cũ). */
export function placeholderText(translation: TranslationView | null, job: JobView | null): string | null {
  if (translation) return translation.stale ? "Nội dung gốc đã sửa sau lần dịch này." : null;
  if (!job) return "Nội dung này chưa được dịch.";
  return job.state === "failed" ? "Sẽ dịch lại khi nội dung trên GitHub thay đổi." : "Bản dịch sẽ hiện ở đây khi dịch xong.";
}
