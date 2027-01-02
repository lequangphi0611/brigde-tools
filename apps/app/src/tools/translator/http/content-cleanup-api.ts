import type { Context } from "hono";
import { z } from "zod";
import { jsonBodyOf, type ApiRouter } from "../../../server/api-route.ts";
import type { SetContentCleanupResult } from "../contexts/tracking/application/set-content-cleanup.ts";
import { CLEANUP_DAYS } from "../contexts/tracking/domain/content-cleanup.ts";
import type { ContentCleanupQuery } from "../queries/content-cleanup.ts";

/** Phần của `Deps` mà việc dọn nội dung issue đã đóng dùng (230, ADR-0089). */
export interface ContentCleanupApiDeps {
  readonly query: Pick<ContentCleanupQuery, "get" | "preview">;
  /** `null` = tắt. Nhánh thật dọn ngay sau khi bật hay chỉnh (app fake: harness gọi). */
  readonly set: (rule: { readonly afterDays: number; readonly previewId: string | null } | null, by: number) => SetContentCleanupResult;
}

const days = z.number().int().min(CLEANUP_DAYS.min).max(CLEANUP_DAYS.max);
const previewDays = z.string().regex(/^[0-9]{1,3}$/).transform(Number).pipe(days);
const body = z.union([
  z.object({ enabled: z.literal(false) }).strict(),
  z.object({ enabled: z.literal(true), afterDays: days, previewId: z.string().max(64).optional() }).strict(),
]);
export const CONTENT_CLEANUP_MAX_BODY_BYTES = 1024;

/** Ba route chỉ admin. `GET` không xoá gì; bật hay hạ số ngày phải kèm `previewId` của danh sách vừa xem. */
export function registerContentCleanupApi(api: ApiRouter, deps: ContentCleanupApiDeps, userIdOf: (c: Context) => number): void {
  api.route("GET", "/api/issue-cleanup", { tool: "translator", access: "read", adminOnly: true }, (c) => c.json(deps.query.get()));
  api.route("GET", "/api/issue-cleanup/preview", { tool: "translator", access: "read", adminOnly: true }, (c) => {
    const parsed = previewDays.safeParse(c.req.query("days") ?? String(CLEANUP_DAYS.suggested));
    return parsed.success ? c.json(deps.query.preview(parsed.data)) : c.json({ error: "invalid_input" }, 400);
  });
  api.route("PUT", "/api/issue-cleanup", { tool: "translator", access: "write", maxBodyBytes: CONTENT_CLEANUP_MAX_BODY_BYTES, notUserAction: true }, async (c) => {
    const parsed = body.safeParse(await jsonBodyOf(c));
    if (!parsed.success) return c.json({ error: "invalid_input" }, 400);
    const input = parsed.data;
    const result = deps.set(input.enabled ? { afterDays: input.afterDays, previewId: input.previewId ?? null } : null, userIdOf(c));
    return result.kind === "ok" ? c.json(deps.query.get()) : c.json({ error: result.kind }, 409);
  });
}
