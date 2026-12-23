import type { ToolDefinition } from "../../shared/router/tool-definition.ts";
import { IconCheck, IconList } from "../../shared/ui/Icons.tsx";

/** Tool Todo trong shell (145, ADR-0017): bảng sticky riêng của từng người, tool cấp không theo project (`scope: "none"` ở danh mục backend). */
export const todoTool: ToolDefinition = {
  id: "todo",
  name: "Todo",
  icon: IconCheck,
  nav: [{ label: "Bảng việc", icon: IconList, to: "/todo", testId: "nav-todo-board", activeOn: ["/todo"] }],
};
