import { byPosition } from "../../domain/position.ts";
import type { Sticky } from "../../domain/sticky.ts";
import type { TodoTask } from "../../domain/todo-task.ts";
import type { TaskBoardRepository } from "../task-board-repository.port.ts";

/** Repository trong bộ nhớ cho unit test use case. */
export class InMemoryTaskBoardRepository implements TaskBoardRepository {
  private readonly stickies: Array<Sticky & { userId: number; clientKey: string }> = [];
  private readonly tasks: Array<TodoTask & { userId: number }> = [];
  /** Số lần ghi `done_at`. */
  doneWrites = 0;
  /** Số lần ghi `deleted_at`. */
  deletedWrites = 0;

  listStickies(userId: number): Sticky[] {
    return this.stickies.filter((s) => s.userId === userId && s.deletedAt === null).sort(byPosition).map(stickyOf);
  }
  findSticky(userId: number, stickyId: number): Sticky | null {
    return this.listStickies(userId).find((s) => s.id === stickyId) ?? null;
  }
  findStickyIncludingDeleted(userId: number, stickyId: number): Sticky | null {
    const found = this.stickies.find((s) => s.userId === userId && s.id === stickyId);
    return found ? stickyOf(found) : null;
  }
  findStickyByClientKey(userId: number, clientKey: string): Sticky | null {
    const found = this.stickies.find((s) => s.userId === userId && s.clientKey === clientKey);
    return found ? stickyOf(found) : null;
  }
  createSticky(userId: number, sticky: Parameters<TaskBoardRepository["createSticky"]>[1]): Sticky {
    const position = Math.max(0, ...this.stickies.filter((s) => s.userId === userId).map((s) => s.position)) + 1;
    const row = { ...sticky, userId, id: this.stickies.length + 1, position, deletedAt: null };
    this.stickies.push(row);
    return stickyOf(row);
  }
  updateSticky(userId: number, stickyId: number, sticky: Parameters<TaskBoardRepository["updateSticky"]>[2]): void {
    if (this.findSticky(userId, stickyId)) this.patchSticky(stickyId, sticky);
  }
  setStickyDeletedAt(userId: number, stickyId: number, deletedAt: string | null): void {
    if (!this.findStickyIncludingDeleted(userId, stickyId)) return;
    this.deletedWrites++;
    this.patchSticky(stickyId, { deletedAt });
  }
  listTasks(userId: number): TodoTask[] {
    return this.tasks
      .filter((t) => t.userId === userId && t.deletedAt === null && this.findSticky(userId, t.stickyId) !== null)
      .sort(byPosition)
      .map(taskOf);
  }
  listTasksOfSticky(userId: number, stickyId: number): TodoTask[] {
    return this.listTasks(userId).filter((t) => t.stickyId === stickyId);
  }
  findTask(userId: number, taskId: number): TodoTask | null {
    return this.listTasks(userId).find((t) => t.id === taskId) ?? null;
  }
  findTaskIncludingDeleted(userId: number, taskId: number): TodoTask | null {
    const found = this.tasks.find((t) => t.userId === userId && t.id === taskId);
    return found ? taskOf(found) : null;
  }
  findTaskByClientKey(userId: number, clientKey: string): TodoTask | null {
    const found = this.tasks.find((t) => t.userId === userId && t.clientKey === clientKey);
    return found ? taskOf(found) : null;
  }
  countOpenTasks(userId: number, stickyId: number): number {
    return this.listTasksOfSticky(userId, stickyId).filter((t) => t.doneAt === null).length;
  }
  createTask(userId: number, stickyId: number, task: Parameters<TaskBoardRepository["createTask"]>[2]): TodoTask {
    const position = Math.max(0, ...this.tasks.filter((t) => t.userId === userId && t.stickyId === stickyId).map((t) => t.position)) + 1;
    const row = { ...task, userId, stickyId, id: this.tasks.length + 1, doneAt: null, position, deletedAt: null };
    this.tasks.push(row);
    return taskOf(row);
  }
  renameTask(userId: number, taskId: number, title: string): void {
    if (this.findTask(userId, taskId)) this.patchTask(taskId, { title });
  }
  setTaskDoneAt(userId: number, taskId: number, doneAt: string | null): void {
    if (!this.findTask(userId, taskId)) return;
    this.doneWrites++;
    this.patchTask(taskId, { doneAt });
  }
  setTaskDeletedAt(userId: number, taskId: number, deletedAt: string | null): void {
    if (!this.findTaskIncludingDeleted(userId, taskId)) return;
    this.deletedWrites++;
    this.patchTask(taskId, { deletedAt });
  }
  /** Chỉ cho test: chuyển việc sang sticky khác (lát 146b mới có use case). */
  moveTask(taskId: number, stickyId: number): void {
    this.patchTask(taskId, { stickyId });
  }

  private patchSticky(id: number, patch: Partial<Sticky>): void {
    const i = this.stickies.findIndex((s) => s.id === id);
    this.stickies[i] = { ...this.stickies[i]!, ...patch };
  }
  private patchTask(id: number, patch: Partial<TodoTask>): void {
    const i = this.tasks.findIndex((t) => t.id === id);
    this.tasks[i] = { ...this.tasks[i]!, ...patch };
  }
}

const stickyOf = ({ id, name, color, createdAt, position, deletedAt }: Sticky): Sticky => ({ id, name, color, createdAt, position, deletedAt });
const taskOf = ({ id, stickyId, title, clientKey, createdAt, doneAt, position, deletedAt }: TodoTask): TodoTask => ({ id, stickyId, title, clientKey, createdAt, doneAt, position, deletedAt });
