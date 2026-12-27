import type { BoardDto } from "./api.ts";
import { withPlacedSticky, withPlacedTask } from "./board-logic.ts";
import type { ArrangeCommand } from "./board-stores.ts";
import { withDoing, withImportant } from "./signal-logic.ts";
import { withPlacedToday, withTodayChoice } from "./today-logic.ts";

/** Bảng như sẽ thấy khi lệnh đang gửi thành công. */
export function withCommand(board: BoardDto, command: ArrangeCommand): BoardDto {
  switch (command.kind) {
    case "sticky":
      return withPlacedSticky(board, command);
    case "task":
      return command.move ? board : withPlacedTask(board, command);
    case "today-item":
      return withTodayChoice(board, command);
    case "today-place":
      return withPlacedToday(board, command);
    case "important":
      return withImportant(board, command.taskId, command.important);
    case "doing":
      return withDoing(board, command.taskId, command.doing);
    case "child":
      return board;
  }
}
