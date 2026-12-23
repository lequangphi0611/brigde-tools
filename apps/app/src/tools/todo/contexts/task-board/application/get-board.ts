import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import type { TodoTask } from "../domain/todo-task.ts";
import { boardStickyOf, type BoardSticky } from "./board-views.ts";
import type { TaskBoardRepository } from "./task-board-repository.port.ts";

export interface Board {
  readonly stickies: BoardSticky[];
}

/** Bảng của chính người gọi (145). */
export class GetBoard {
  constructor(private readonly deps: { readonly repository: TaskBoardRepository; readonly unitOfWork: UnitOfWork }) {}

  get(userId: number): Board {
    const { repository } = this.deps;
    return this.deps.unitOfWork.run(() => {
      const bySticky = new Map<number, TodoTask[]>();
      for (const task of repository.listTasks(userId)) {
        const list = bySticky.get(task.stickyId);
        if (list) list.push(task);
        else bySticky.set(task.stickyId, [task]);
      }
      return { stickies: repository.listStickies(userId).map((s) => boardStickyOf(s, bySticky.get(s.id) ?? [])) };
    });
  }
}
