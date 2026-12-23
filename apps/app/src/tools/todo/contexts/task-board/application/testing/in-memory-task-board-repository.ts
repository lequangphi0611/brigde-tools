import type { Sticky } from "../../domain/sticky.ts";
import type { TodoTask } from "../../domain/todo-task.ts";
import type { TaskBoardRepository } from "../task-board-repository.port.ts";

/** Repository trong bộ nhớ cho unit test use case. */
export class InMemoryTaskBoardRepository implements TaskBoardRepository {
  private readonly stickies: Array<Sticky & { userId: number; clientKey: string }> = [];
  private readonly tasks: Array<TodoTask & { userId: number }> = [];
  /** Số lần ghi `done_at`. */
  doneWrites = 0;

  listStickies(userId: number): Sticky[] {
    return this.stickies.filter((s) => s.userId === userId).map(stickyOf);
  }
  findSticky(userId: number, stickyId: number): Sticky | null {
    const found = this.stickies.find((s) => s.userId === userId && s.id === stickyId);
    return found ? stickyOf(found) : null;
  }
  findStickyByClientKey(userId: number, clientKey: string): Sticky | null {
    const found = this.stickies.find((s) => s.userId === userId && s.clientKey === clientKey);
    return found ? stickyOf(found) : null;
  }
  createSticky(userId: number, sticky: Parameters<TaskBoardRepository["createSticky"]>[1]): Sticky {
    const id = this.stickies.length + 1;
    const row = { ...sticky, userId, id, position: id, deletedAt: null };
    this.stickies.push(row);
    return stickyOf(row);
  }
  listTasks(userId: number): TodoTask[] {
    return this.tasks.filter((t) => t.userId === userId).map(taskOf);
  }
  listTasksOfSticky(userId: number, stickyId: number): TodoTask[] {
    return this.listTasks(userId).filter((t) => t.stickyId === stickyId);
  }
  findTask(userId: number, taskId: number): TodoTask | null {
    return this.listTasks(userId).find((t) => t.id === taskId) ?? null;
  }
  findTaskByClientKey(userId: number, clientKey: string): TodoTask | null {
    return this.listTasks(userId).find((t) => t.clientKey === clientKey) ?? null;
  }
  countOpenTasks(userId: number, stickyId: number): number {
    return this.listTasksOfSticky(userId, stickyId).filter((t) => t.doneAt === null).length;
  }
  createTask(userId: number, stickyId: number, task: Parameters<TaskBoardRepository["createTask"]>[2]): TodoTask {
    const id = this.tasks.length + 1;
    const row = { ...task, userId, stickyId, id, doneAt: null, position: id, deletedAt: null };
    this.tasks.push(row);
    return taskOf(row);
  }
  setTaskDoneAt(userId: number, taskId: number, doneAt: string | null): void {
    const i = this.tasks.findIndex((t) => t.userId === userId && t.id === taskId);
    if (i < 0) return;
    this.doneWrites++;
    this.tasks[i] = { ...this.tasks[i]!, doneAt };
  }
}

const stickyOf = ({ id, name, color, createdAt, position, deletedAt }: Sticky): Sticky => ({ id, name, color, createdAt, position, deletedAt });
const taskOf = ({ id, stickyId, title, clientKey, createdAt, doneAt, position, deletedAt }: TodoTask): TodoTask => ({ id, stickyId, title, clientKey, createdAt, doneAt, position, deletedAt });
