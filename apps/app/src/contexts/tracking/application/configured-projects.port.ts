import type { PollProjectConfig } from "./poll-cycle.ts";

/** Project đang theo dõi (013a): cấu hình quét + khoá ổn định + số hiệu. */
export interface ActiveProject extends PollProjectConfig {
  /** Khoá `<ownerType>:<owner>/<number>` (`TrackedProject.id`). */
  readonly id: string;
  /** Số hiệu project (`TrackedProject.seq`). */
  readonly seq: number;
}

/**
 * Port (013a, thay `ConfiguredProject` của 022): project đang theo dõi, theo `seq`. Đồng bộ, không I/O; adapter đọc bảng
 * `tracked_project` nên phản ánh mọi thay đổi (đồng bộ cấu hình, wizard 013b) ngay lần gọi sau. Rỗng = chưa có project.
 */
export interface ConfiguredProjects {
  list(): ActiveProject[];
}
