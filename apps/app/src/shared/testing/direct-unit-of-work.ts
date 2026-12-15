import type { UnitOfWork } from "../ports/unit-of-work.port.ts";

/** `UnitOfWork` chạy thẳng cho test dùng kho bộ nhớ (không có transaction để mở): chỉ gọi `fn`. */
export const directUnitOfWork: UnitOfWork = { run: <T>(fn: () => T): T => fn() };
