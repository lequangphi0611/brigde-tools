import type { PollProjectConfig } from "./poll-cycle.ts";

/** Project đang theo dõi (013a): cấu hình quét + khoá ổn định + số hiệu. */
export interface ActiveProject extends PollProjectConfig {
  /** Khoá `<ownerType>:<owner>/<number>` (`TrackedProject.id`). */
  readonly id: string;
  /** Số hiệu project (`TrackedProject.seq`). */
  readonly seq: number;
  /** Admin đang tạm dừng quét board này (018); vắng = không. */
  readonly paused?: true;
  /** Đang chờ vòng quét bù, từ lúc admin bấm quét lại (018); vắng = không. */
  readonly catchingUpSince?: string;
}

/**
 * Port (013a, thay `ConfiguredProject` của 022): project đang theo dõi, theo `seq`. Đồng bộ, không I/O; adapter đọc bảng
 * `tracked_project` nên phản ánh mọi thay đổi (đồng bộ cấu hình, wizard 013b) ngay lần gọi sau. Rỗng = chưa có project.
 */
export interface ConfiguredProjects {
  list(): ActiveProject[];
}
