import { byPosition } from "../../domain/position.ts";
import type { Sticky, TopicSticky } from "../../domain/sticky.ts";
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
  createSticky(userId: number, sticky: Parameters<TaskBoardRepository["createSticky"]>[1]): TopicSticky {
    const position = Math.max(0, ...this.stickies.filter((s) => s.userId === userId).map((s) => s.position)) + 1;
    const row = { ...sticky, parent: null, userId, id: this.stickies.length + 1, position, deletedAt: null };
    this.stickies.push(row);
    return stickyOf(row) as TopicSticky;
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
  placeTask(userId: number, taskId: number, stickyId: number, beforeId: number | null): void {
    const scope = this.tasks.filter((t) => t.userId === userId && t.stickyId === stickyId);
    const position = this.makeRoom(scope, beforeId);
    if (position !== null) this.patchTask(taskId, { stickyId, position });
  }
  placeSticky(userId: number, stickyId: number, beforeId: number | null): void {
    const scope = this.stickies.filter((s) => s.userId === userId);
    const position = this.makeRoom(scope, beforeId);
    if (position !== null) this.patchSticky(stickyId, { position });
  }

  /** Chỗ trống trước `beforeId` (dời mọi hàng từ đó, kể cả đã xoá), hoặc sau mọi hàng. */
  private makeRoom(scope: ReadonlyArray<{ id: number; position: number }>, beforeId: number | null): number | null {
    if (beforeId === null) return Math.max(0, ...scope.map((r) => r.position)) + 1;
    const anchor = scope.find((r) => r.id === beforeId);
    if (!anchor) return null;
    const position = anchor.position;
    for (const row of scope.filter((r) => r.position >= position)) {
      if ("stickyId" in row) this.patchTask(row.id, { position: row.position + 1 });
      else this.patchSticky(row.id, { position: row.position + 1 });
    }
    return position;
  }

  private patchSticky(id: number, patch: Partial<Pick<TopicSticky, "name" | "color" | "position" | "deletedAt">>): void {
    const i = this.stickies.findIndex((s) => s.id === id);
    this.stickies[i] = { ...this.stickies[i]!, ...patch } as (typeof this.stickies)[number];
  }
  private patchTask(id: number, patch: Partial<TodoTask>): void {
    const i = this.tasks.findIndex((t) => t.id === id);
    this.tasks[i] = { ...this.tasks[i]!, ...patch };
  }
}

const stickyOf = ({ id, name, color, parent, createdAt, position, deletedAt }: Sticky): Sticky => ({ id, name, color, parent, createdAt, position, deletedAt }) as Sticky;
const taskOf = ({ id, stickyId, title, clientKey, createdAt, doneAt, position, deletedAt }: TodoTask): TodoTask => ({ id, stickyId, title, clientKey, createdAt, doneAt, position, deletedAt });
