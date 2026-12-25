import type { ToolDefinition } from "../shared/router/tool-definition.ts";
import { adminTool } from "./admin/tool.ts";
import { translatorTool } from "../tools/translator/tool.ts";
import { worklogAssistantTool } from "../tools/worklog-assistant/tool.ts";
import { todoTool } from "../tools/todo/tool.ts";
import { slackCatchupTool } from "../tools/slack-catchup/tool.ts";

/** Các tool trong shell, theo thứ tự hiện ở sidebar. Thêm tool: thêm một dòng ở đây và nối route trong `router.tsx`. */
export const tools: readonly ToolDefinition[] = [translatorTool, worklogAssistantTool, todoTool, slackCatchupTool, adminTool];
