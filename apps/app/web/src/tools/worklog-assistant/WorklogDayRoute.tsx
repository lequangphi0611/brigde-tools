import { DayLogDialog } from "./features/chat/index.ts";
import { WorklogDayPage } from "./features/day/index.ts";

/** Trang ngày ghép ở mức tool: `chat` dùng `day`, nên `day` không import ngược hộp log của `chat`. */
export function WorklogDayRoute() {
  return <WorklogDayPage LogDialog={DayLogDialog} />;
}
