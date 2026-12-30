import { APP_TOOL, type GrantableTool } from "../contexts/identity-access/domain/tool-access.ts";
import type { SharedKeyFeatureId } from "../contexts/ai-secrets/domain/secret-state.ts";

/**
 * Danh mục tool của nền tảng (030, D-1). Nền tảng khai, Identity chỉ nhận như dữ liệu (không import tool).
 * Thêm tool mới: khai ở đây cùng lúc với `register<Tool>Api`.
 */
export { APP_TOOL };

/** Tool cấp được cho member. `scope: "project"`: cấp kèm danh sách project; `scope: "none"`: cấp cả tool (088: Worklog Assistant; 145: Todo). */
export const GRANTABLE_TOOLS: readonly GrantableTool[] = [
  { id: "translator", scope: "project" },
  { id: "worklog-assistant", scope: "none" },
  { id: "todo", scope: "none" },
];

/** Tool hệ thống: chỉ admin, không bao giờ cấp được (058: khu Quản trị `admin`). */
export const SYSTEM_TOOLS: readonly string[] = ["admin"];

/**
 * (173) Tool có màn hình riêng nhưng mới chỉ cho admin: không cấp được cho member (không ở `GRANTABLE_TOOLS`), cổng phân quyền chặn member như
 * tool hệ thống. Khác `SYSTEM_TOOLS`: khi mở cho member thì chuyển tool sang `GRANTABLE_TOOLS`.
 */
export const ADMIN_ONLY_TOOLS: readonly string[] = ["slack-catchup"];

/** (116, ADR-0053) Tool được khai route `scoped`: tool cấp được có `scope: "project"` (hôm nay chỉ `translator`). */
export const SCOPED_TOOLS: readonly string[] = GRANTABLE_TOOLS.filter((t) => t.scope === "project").map((t) => t.id);

/** (220, ADR-0086) Tool được đếm lượt dùng: mọi tool có màn hình riêng. Không gồm `app` (Tài khoản) và khu Quản trị. */
export const USAGE_TOOLS: readonly string[] = [...GRANTABLE_TOOLS.map((t) => t.id), ...ADMIN_ONLY_TOOLS];

/** Mọi `tool` hợp lệ trong metadata route. */
export const KNOWN_TOOLS: readonly string[] = [APP_TOOL, ...GRANTABLE_TOOLS.map((t) => t.id), ...SYSTEM_TOOLS, ...ADMIN_ONLY_TOOLS];

/** Tool mà member không bao giờ qua được cổng phân quyền: tool hệ thống và tool mới chỉ cho admin (173). */
export const isAdminOnlyTool = (tool: string): boolean => SYSTEM_TOOLS.includes(tool) || ADMIN_ONLY_TOOLS.includes(tool);

/** (115) Mã tính năng key chung của Worklog Assistant: mọi lần gọi AI của tool (chat 095, câu hỏi 101, học từ sửa 099, Cải thiện instruction 098). */
export const WORKLOG_AI_FEATURE: SharedKeyFeatureId = "worklog";

/**
 * (116, ADR-0054) Mã tính năng key chung của job dịch do member yêu cầu (Dịch ngay / Dịch lại trên board được xem): job có luật key
 * `requester` gọi `resolveForUser(userId, "member-translate")`. Dịch ngay của admin và job tự dịch (poll) không thuộc mục này.
 */
export const MEMBER_TRANSLATE_AI_FEATURE: SharedKeyFeatureId = "member-translate";

/**
 * (115, D-1; ADR-0052 Bổ sung 115) Danh mục tính năng AI của người dùng có thể dùng key chung (thứ tự = thứ tự hiển thị trên Cài đặt AI).
 * Nền tảng khai, Kho bí mật AI nhận như dữ liệu (như `GRANTABLE_TOOLS` → Identity). Job dịch của app (poll, Dịch ngay của admin) không
 * thuộc danh mục. 116 thêm đúng một mục (dịch do member yêu cầu) + nhãn web; tính năng mới bật mặc định (lưu cái bị tắt).
 */
export const SHARED_KEY_FEATURES: readonly SharedKeyFeatureId[] = [WORKLOG_AI_FEATURE, MEMBER_TRANSLATE_AI_FEATURE];

/**
 * (176) Mã tính năng key chung của Slack Catchup: key riêng của người tạo memo, chưa có thì key chung của app (ADR-0052). **Chưa** nằm trong
 * `SHARED_KEY_FEATURES` nên Cài đặt AI chưa có công tắc: tool mới chỉ cho admin, và thêm mục sẽ đổi hành vi đã khoá ở e2e 115. Khi cấp tool
 * cho member thì chuyển mã này vào danh mục.
 */
export const SLACK_CATCHUP_AI_FEATURE: SharedKeyFeatureId = "slack-catchup";

/**
 * (122, ADR-0059) Giá trị `tool` hợp lệ của Mục Có gì mới: `app` (chung: khu Tài khoản, khu Quản trị, shell) + id tool cấp được.
 * Không có `admin`: mục về khu Quản trị là `tool: "app"` + đối tượng `admin`. Nền tảng khai, context Có gì mới nhận như dữ liệu.
 */
export const WHATS_NEW_TOOLS: readonly string[] = [APP_TOOL, ...GRANTABLE_TOOLS.map((t) => t.id)];
