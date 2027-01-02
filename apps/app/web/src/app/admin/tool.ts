import type { ToolDefinition } from "../../shared/router/tool-definition.ts";
import { IconData, IconKey, IconFolder, IconLink, IconNavFlag, IconSend, IconShield, IconSpeed, IconUsage, IconUsers, IconWarn } from "../../shared/ui/Icons.tsx";
import { useAttentionBadge } from "../operations/attention/use-attention-badge.ts";
import { useProjectsNewBadge } from "./projects/use-project-manage.ts";

/** `IconWarn` cỡ icon của menu (16px, nét 1,5). */
const IconNavError = () => IconWarn({ size: 16, strokeWidth: 1.3125 });

/** Khu Quản trị (058): tool hệ thống (`system`), chỉ admin thấy, không cấp được qua link hay quyền. */
export const adminTool: ToolDefinition = {
  id: "admin",
  name: "Quản trị",
  icon: IconShield,
  system: true,
  nav: [
    { label: "Link mời", icon: IconLink, to: "/admin/invites", testId: "nav-admin-invites", activeOn: ["/admin/invites"], section: "admin" },
    { label: "Thành viên", icon: IconUsers, to: "/admin/members", testId: "nav-admin-members", activeOn: ["/admin/members"], section: "admin" },
    { label: "Cài đặt AI", icon: IconKey, to: "/admin/ai-settings", testId: "nav-admin-ai-settings", activeOn: ["/admin/ai-settings"], section: "admin" },
    // 118: trang Project (danh sách owner member được thêm board). 120a: danh sách board + huy hiệu số board mới do người khác thêm
    // (tông `info`, testid `admin-projects-new-badge`: không mang tiền tố `nav-admin-`, e2e 068 AC-1).
    { label: "Project", icon: IconFolder, to: "/admin/projects", testId: "nav-admin-projects", activeOn: ["/admin/projects"], section: "admin", useBadge: useProjectsNewBadge },
    // 224: nhóm Vận hành (trang ở `app/operations`), Nhắn tin luôn cuối; testid không mang tiền tố `nav-admin-` (e2e 068, 120a khoá đúng 4 mục).
    { label: "Cần xử lý", icon: IconNavFlag, to: "/admin/attention", testId: "nav-attention", activeOn: ["/admin/attention"], section: "ops", useBadge: useAttentionBadge },
    { label: "Mức sử dụng", icon: IconUsage, to: "/admin/usage", testId: "nav-usage", activeOn: ["/admin/usage"], section: "ops" },
    { label: "Lỗi", icon: IconNavError, to: "/admin/errors", testId: "nav-errors", activeOn: ["/admin/errors", "/admin/errors/$userId"], section: "ops" },
    { label: "Tốc độ", icon: IconSpeed, to: "/admin/speed", testId: "nav-speed", activeOn: ["/admin/speed"], section: "ops" },
    { label: "Dữ liệu", icon: IconData, to: "/admin/data", testId: "nav-data", activeOn: ["/admin/data"], section: "ops" },
    { label: "Nhắn tin", icon: IconSend, to: "/admin/messages", testId: "nav-messages", activeOn: ["/admin/messages"], section: "ops" },
  ],
};
