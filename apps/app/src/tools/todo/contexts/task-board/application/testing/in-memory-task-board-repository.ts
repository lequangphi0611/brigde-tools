import { byPosition } from "../../domain/position.ts";
import type { BoardLayout, Spot } from "../../domain/spot.ts";
import type { ChildSticky, Sticky, TopicSticky } from "../../domain/sticky.ts";
import type { TodoTask } from "../../domain/todo-task.ts";
import { lineageOf, onBoardTree, pathOnBoard } from "../../domain/tree.ts";
import type { TaskBoardRepository } from "../task-board-repository.port.ts";

/** Repository trong bộ nhớ cho unit test use case. */
export class InMemoryTaskBoardRepository implements TaskBoardRepository {
  private readonly stickies: Array<Sticky & { userId: number; clientKey: string }> = [];
  private readonly tasks: Array<TodoTask & { userId: number }> = [];
  private readonly layouts = new Map<number, BoardLayout>();
  /** Số lần ghi `done_at`. */
  doneWrites = 0;
  /** Số lần ghi `deleted_at`. */
  deletedWrites = 0;

  listStickies(userId: number): Sticky[] {
    return this.readBoard(userId).stickies;
  }
  findSticky(userId: number, stickyId: number): Sticky | null {
    const path = this.pathOf(userId, stickyId);
    return path && pathOnBoard(path) ? path.stickies[0]! : null;
  }
  listTopicStickies(userId: number): TopicSticky[] {
    return this.stickies.filter((s) => s.userId === userId && s.deletedAt === null && s.parent === null).sort(byPosition).map(stickyOf) as TopicSticky[];
  }
  childStickyOf(userId: number, taskId: number): ChildSticky | null {
    const found = this.stickies.find((s) => s.userId === userId && s.parent?.id === taskId && s.deletedAt === null);
    return found ? (stickyOf(found) as ChildSticky) : null;
  }
  createChildSticky(userId: number, taskId: number, createdAt: string): ChildSticky {
    if (!this.findTask(userId, taskId) || this.childStickyOf(userId, taskId)) throw new Error("createChildSticky: không mở được");
    const id = this.stickies.length + 1;
    const row = { id, userId, clientKey: `child-${id}`, parent: { kind: "task" as const, id: taskId }, name: null, color: null, createdAt, position: this.lastPosition(userId), deletedAt: null, spot: null };
    this.stickies.push(row);
    return stickyOf(row) as ChildSticky;
  }
  listAncestorTasks(userId: number, stickyId: number): TodoTask[] {
    return this.pathOf(userId, stickyId)?.tasks ?? [];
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
    const row = { ...sticky, parent: null, userId, id: this.stickies.length + 1, position: this.lastPosition(userId), deletedAt: null, spot: null };
    this.stickies.push(row);
    return stickyOf(row) as TopicSticky;
  }
  updateSticky(userId: number, stickyId: number, sticky: Parameters<TaskBoardRepository["updateSticky"]>[2]): void {
    if (this.findSticky(userId, stickyId)?.parent === null) this.patchSticky(stickyId, sticky);
  }
  setStickyDeletedAt(userId: number, stickyId: number, deletedAt: string | null): void {
    if (!this.findStickyIncludingDeleted(userId, stickyId)) return;
    this.deletedWrites++;
    this.patchSticky(stickyId, { deletedAt });
  }
  listTasks(userId: number): TodoTask[] {
    return this.readBoard(userId).tasks;
  }
  listTasksOfSticky(userId: number, stickyId: number): TodoTask[] {
    return this.tasks
      .filter((t) => t.userId === userId && t.stickyId === stickyId && t.deletedAt === null)
      .sort(byPosition)
      .map(taskOf);
  }
  findTask(userId: number, taskId: number): TodoTask | null {
    const task = this.findTaskIncludingDeleted(userId, taskId);
    return task && task.deletedAt === null && this.findSticky(userId, task.stickyId) ? task : null;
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

  getLayout(userId: number): BoardLayout {
    return this.layouts.get(userId) ?? "grid";
  }
  setLayout(userId: number, layout: BoardLayout): void {
    this.layouts.set(userId, layout);
  }
  setStickySpot(userId: number, stickyId: number, spot: Spot): void {
    if (this.findStickyIncludingDeleted(userId, stickyId)) this.patchSticky(stickyId, { spot });
  }

  readBoard(userId: number): { stickies: Sticky[]; tasks: TodoTask[] } {
    const stickies = this.stickies.filter((s) => s.userId === userId).sort(byPosition).map(stickyOf);
    return onBoardTree(stickies, this.tasks.filter((t) => t.userId === userId).sort(byPosition).map(taskOf));
  }
  private pathOf(userId: number, stickyId: number) {
    return lineageOf(stickyId, (id) => this.findStickyIncludingDeleted(userId, id), (id) => this.findTaskIncludingDeleted(userId, id));
  }
  private lastPosition(userId: number): number {
    return Math.max(0, ...this.stickies.filter((s) => s.userId === userId).map((s) => s.position)) + 1;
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

  private patchSticky(id: number, patch: Partial<Pick<TopicSticky, "name" | "color" | "position" | "deletedAt" | "spot">>): void {
    const i = this.stickies.findIndex((s) => s.id === id);
    this.stickies[i] = { ...this.stickies[i]!, ...patch } as (typeof this.stickies)[number];
  }
  private patchTask(id: number, patch: Partial<TodoTask>): void {
    const i = this.tasks.findIndex((t) => t.id === id);
    this.tasks[i] = { ...this.tasks[i]!, ...patch };
  }
}

const stickyOf = ({ id, name, color, parent, createdAt, position, deletedAt, spot }: Sticky): Sticky => ({ id, name, color, parent, createdAt, position, deletedAt, spot }) as Sticky;
const taskOf = ({ id, stickyId, title, clientKey, createdAt, doneAt, position, deletedAt }: TodoTask): TodoTask => ({ id, stickyId, title, clientKey, createdAt, doneAt, position, deletedAt });
