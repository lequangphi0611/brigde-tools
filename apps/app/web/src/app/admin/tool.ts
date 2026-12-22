import type { ToolDefinition } from "../../shared/router/tool-definition.ts";
import { IconKey, IconLink, IconList, IconShield, IconUsers } from "../../shared/ui/Icons.tsx";
import { useProjectsNewBadge } from "./projects/use-project-manage.ts";

/** Khu Quản trị (058): tool hệ thống (`system`), chỉ admin thấy, không cấp được qua link hay quyền. */
export const adminTool: ToolDefinition = {
  id: "admin",
  name: "Quản trị",
  icon: IconShield,
  system: true,
  nav: [
    { label: "Link mời", icon: IconLink, to: "/admin/invites", testId: "nav-admin-invites", activeOn: ["/admin/invites"] },
    { label: "Thành viên", icon: IconUsers, to: "/admin/members", testId: "nav-admin-members", activeOn: ["/admin/members"] },
    { label: "Cài đặt AI", icon: IconKey, to: "/admin/ai-settings", testId: "nav-admin-ai-settings", activeOn: ["/admin/ai-settings"] },
    // 118: trang Project (danh sách owner member được thêm board). 120a: danh sách board + huy hiệu số board mới do người khác thêm
    // (tông `info`, testid `admin-projects-new-badge`: không mang tiền tố `nav-admin-`, e2e 068 AC-1).
    { label: "Project", icon: IconList, to: "/admin/projects", testId: "nav-admin-projects", activeOn: ["/admin/projects"], useBadge: useProjectsNewBadge },
  ],
};
