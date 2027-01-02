import type { GitHubFailureReason, ProjectScan } from "../../../shared/ports/github-gateway.port.ts";

/** Số đếm của một chu kỳ; `PollCycle` tự đếm (không dùng `detailStats` của adapter). */
export interface PollStats {
  readonly issues: number;
  readonly closed: number;
  readonly skipped: ProjectScan["skipped"];
  readonly pages: number;
  /** 054a: số lần gọi thêm để phân trang danh sách con (`ProjectScan.subIssuePages`). */
  readonly subIssuePages: number;
  readonly details: number;
  readonly missing: number;
  readonly newIssues: number;
  readonly newComments: number;
  readonly edited: number;
  readonly closedChanged: number;
  readonly failed: number;
}

export type PollWarning = "status_field_missing" | "status_field_not_single_select";

export type PollFailureCause =
  | { readonly type: "github"; readonly reason: GitHubFailureReason }
  | { readonly type: "storage"; readonly sqliteCode?: number }
  | { readonly type: "internal" };

/**
 * Báo cáo chu kỳ (JSON được; trả qua `POST /__test__/poll`). 120a (ADR-0056 QĐ 4): `SKIP` = project bị gỡ/bỏ trong lúc chu kỳ chờ
 * GitHub, pha ghi không ghi gì; không phải lỗi, không có `ProjectPollRecord`. 018: `paused` = vừa bị tạm dừng quét, xử lý như vậy; `catchUp` = vòng
 * quét bù sau khi quét lại.
 */
export type PollReport =
  | { readonly status: "BASELINE" | "OK" | "PARTIAL"; readonly stats: PollStats; readonly warn?: PollWarning; readonly catchUp?: true; readonly ms: number }
  | { readonly status: "FAIL"; readonly cause: PollFailureCause; readonly ms?: number }
  | { readonly status: "SKIP"; readonly reason: "removed" | "paused"; readonly ms: number };

/** Kết quả chu kỳ của một project trong một vòng (013a). `finishedAt` = lúc chu kỳ của project đó xong (ISO, từ `Clock`). */
export interface ProjectPollReport {
  readonly seq: number;
  readonly projectId: string;
  readonly finishedAt: string;
  readonly report: PollReport;
}

/**
 * Báo cáo một vòng poll (013a, `PollRound`): các trường ngoài `projects` là `PollReport` của project "nặng" nhất
 * (FAIL > PARTIAL > BASELINE > OK, trong cùng mức lấy `seq` nhỏ nhất); một project thì đúng bằng `PollReport` của nó.
 */
export type PollRoundReport = PollReport & { readonly projects: readonly ProjectPollReport[] };
