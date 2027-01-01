import type { PollProjectConfig } from "./poll-cycle.ts";

/** Project đang theo dõi (013a): cấu hình quét + khoá ổn định + số hiệu. */
export interface ActiveProject extends PollProjectConfig {
  /** Khoá `<ownerType>:<owner>/<number>` (`TrackedProject.id`). */
  readonly id: string;
  /** Số hiệu project (`TrackedProject.seq`). */
  readonly seq: number;
  /** Admin đang tạm dừng quét board này (018); vắng = không. */
  readonly paused?: true;
  /** Đang chờ vòng quét bù (018); vắng = không. */
  readonly catchingUp?: true;
  /** Lần admin bấm quét lại gần nhất, kể cả khi đã quét bù xong (018); vắng = chưa từng. */
  readonly resumedAt?: string;
  /** Chưa lấy mốc; vắng = đã lấy. */
  readonly awaitingBaseline?: true;
}

/**
 * Port (013a, thay `ConfiguredProject` của 022): project đang theo dõi, theo `seq`. Đồng bộ, không I/O; adapter đọc bảng
 * `tracked_project` nên phản ánh mọi thay đổi (đồng bộ cấu hình, wizard 013b) ngay lần gọi sau. Rỗng = chưa có project.
 */
export interface ConfiguredProjects {
  list(): ActiveProject[];
}
