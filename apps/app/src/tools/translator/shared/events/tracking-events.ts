/**
 * Event của context Tracking (published language, ADR-0011). Chỉ chứa ID, `reason` và thời điểm, không chứa nội dung issue.
 */
/**
 * `catch_up`: nội dung không mới với ai nhưng chưa có bản dịch: đổi trong lúc board tạm dừng quét (018), hay lấy lại khi issue đã dọn nội dung mở lại (230).
 * Có dịch, không toast, không làm issue thành chưa đọc.
 */
export type ContentChangeReason = "new_issue" | "new_comment" | "edited" | "catch_up";

export interface IssueDiscovered {
  readonly type: "IssueDiscovered";
  readonly projectId: string;
  readonly issueId: string;
  readonly occurredAt: string;
}

export interface ContentChanged {
  readonly type: "ContentChanged";
  readonly projectId: string;
  readonly issueId: string;
  readonly contentIds: readonly string[];
  readonly reason: ContentChangeReason;
  readonly occurredAt: string;
}

/**
 * 105 (ADR-0050): tập assignee quan sát ở lần quét board đã đổi (không phải lần quan sát đầu). `added`: login được thêm (chữ như
 * GitHub trả), rỗng khi issue đóng hiệu lực hoặc một trong hai tập bị cắt; `removed`: login bị bỏ (rỗng khi một trong hai tập bị
 * cắt). Cả hai rỗng vẫn phát (tập đổi do cắt): để làm mới chuông. `projectId` = project gốc của issue.
 */
export interface IssueAssigneesChanged {
  readonly type: "IssueAssigneesChanged";
  readonly projectId: string;
  readonly issueId: string;
  readonly added: readonly string[];
  readonly removed: readonly string[];
  readonly occurredAt: string;
}

/**
 * 118 (ADR-0055 QĐ 4): project vừa được thêm từ UI (hàng mới hoặc theo dõi lại hàng đã bỏ), phát trong transaction của `AddProject`
 * cho mọi người thêm. `addedBy`: `userId` của người thêm (mờ với Tracking). Composition root nối sang Identity để cấp board cho người
 * thêm (`GrantProjectToAdder`); handler ném → rollback cả việc thêm.
 */
export interface ProjectAdded {
  readonly type: "ProjectAdded";
  readonly projectId: string;
  readonly addedBy: number;
  readonly reactivated: boolean;
  readonly occurredAt: string;
}

/**
 * 120a (ADR-0056 QĐ 1, QĐ 2): board vừa được gỡ từ UI (`RemoveProject`), phát trong transaction của việc gỡ. `removedBy`: `userId`
 * của người gỡ (mờ với Tracking). `purgedIssueIds`: issue đã bị xoá hẳn khỏi Tracking (chỉ thuộc board này); Translation phía app và
 * Notification dọn dữ liệu của các issue đó, Identity (qua composition root) thu hồi quyền board. Handler ném → rollback cả việc gỡ.
 */
export interface ProjectRemoved {
  readonly type: "ProjectRemoved";
  readonly projectId: string;
  readonly removedBy: number;
  readonly purgedIssueIds: readonly string[];
  readonly occurredAt: string;
}

/**
 * 119 (ADR-0057 QĐ 4): member vừa tự cấp quyền xem một board đang theo dõi (`SelfGrantProject`), phát trong transaction của việc tự cấp
 * (cùng hàng lịch sử `project_self_grant`). `userId`: người tự cấp (mờ với Tracking). Composition root nối sang Identity cấp board cho
 * người đó (`GrantProjectToAdder`, dùng lại của 118); handler ném → rollback cả lịch sử.
 */
export interface ProjectSelfGranted {
  readonly type: "ProjectSelfGranted";
  readonly projectId: string;
  readonly userId: number;
  readonly occurredAt: string;
}

/** 018 (ADR-0088): admin tạm dừng quét một board. `issueIds`: issue đang nằm trên board mà không board nào khác đang quét. */
export interface BoardScanPaused {
  readonly type: "BoardScanPaused";
  readonly projectId: string;
  readonly issueIds: readonly string[];
  readonly occurredAt: string;
}

/**
 * 018 (ADR-0088): các issue này không còn phải chờ board tạm dừng; job của chúng có thể đang không bị giữ. Phát khi quét bù xong (mọi issue của board),
 * khi vòng quét thường thấy issue còn nằm ở một board không quét, khi gỡ board tạm dừng (issue được giữ lại), và khi người dùng tự mở hay tải lại issue.
 */
export interface PausedIssuesReleased {
  readonly type: "PausedIssuesReleased";
  readonly projectId: string;
  readonly issueIds: readonly string[];
  readonly occurredAt: string;
}

/** 230 (ADR-0089): nội dung của các issue này vừa bị dọn, chỉ còn `keptContentIds` (title). Phát trong transaction của việc dọn; handler ném thì cả lô hoàn lại. */
export interface IssueContentsCleaned {
  readonly type: "IssueContentsCleaned";
  readonly issueIds: readonly string[];
  readonly keptContentIds: readonly string[];
  readonly occurredAt: string;
}

export type TrackingEvent =
  | IssueDiscovered
  | ContentChanged
  | IssueAssigneesChanged
  | ProjectAdded
  | ProjectRemoved
  | ProjectSelfGranted
  | BoardScanPaused
  | PausedIssuesReleased
  | IssueContentsCleaned;
