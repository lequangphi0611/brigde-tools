import { z } from "zod";
import type { Clock } from "../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../shared/ports/unit-of-work.port.ts";
import type { ActiveRuleSetReader } from "../contexts/worklog/application/active-rule-set-reader.port.ts";
import type { EditExampleRepository } from "../contexts/worklog/application/edit-example-repository.port.ts";
import type { RuleSetVersionReader } from "../contexts/worklog/application/rule-set-version-reader.port.ts";
import type { EditExampleContent } from "../contexts/worklog/domain/edit-example.ts";
import { isJiraIssueKey } from "../contexts/worklog/domain/jira-issue-key.ts";
import { parseVnDate } from "../contexts/worklog/domain/vn-date.ts";

/** Trần thân `POST /__test__/worklog-assistant/edit-examples` (099 D-8): 2 MiB; quá → `413 payload_too_large`. */
export const MAX_EDIT_EXAMPLE_SEED_BODY_BYTES = 2 * 1024 * 1024;

const codePoints = (s: string): number => [...s].length;
const TEXT = (max: number) => z.string().refine((v) => codePoints(v) <= max);
const WORK_REF = z.string().refine((v) => codePoints(v) >= 1 && codePoints(v) <= 300);
const ISSUE_KEY = z.string().refine((v) => isJiraIssueKey(v));
const MINUTES = z.number().int().min(1).max(1440);
const POSITIVE = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);

const seedItemSchema = z
  .object({
    userText: z.string().refine((v) => codePoints(v) >= 1 && codePoints(v) <= 2000 && v.trim() !== ""),
    aiEntry: z.object({ logTicket: ISSUE_KEY.nullable(), workRef: WORK_REF.nullable(), durationMinutes: MINUTES.nullable(), description: TEXT(1000) }).strict(),
    logged: z
      .object({ date: z.string().refine((v) => parseVnDate(v) !== null), logTicket: ISSUE_KEY, workRef: WORK_REF.nullable(), durationMinutes: MINUTES, description: TEXT(1000) })
      .strict(),
    ruleSetId: POSITIVE.optional(),
    ruleVersion: POSITIVE.optional(),
    createdAt: z.string().refine((v) => !Number.isNaN(Date.parse(v))).optional(),
  })
  .strict()
  .refine((e) => (e.ruleSetId === undefined) === (e.ruleVersion === undefined));
const seedBodySchema = z.object({ username: z.string().min(1).max(100), examples: z.array(seedItemSchema).min(1).max(60) }).strict();

export type EditExampleSeedResult =
  | { readonly ok: true; readonly ids: readonly number[] }
  | { readonly ok: false; readonly error: "invalid_body" | "user_not_found" | "no_rule_set" };

export interface EditExampleSeedDeps {
  /** Id tài khoản theo tên đăng nhập (không phân biệt hoa thường như đăng nhập); không có → `null`. */
  readonly userIdOf: (username: string) => number | null;
  readonly rules: ActiveRuleSetReader;
  readonly ruleVersions: Pick<RuleSetVersionReader, "of">;
  readonly examples: Pick<EditExampleRepository, "add">;
  readonly unitOfWork: UnitOfWork;
  readonly clock: Clock;
}

/**
 * Gieo ví dụ sửa cho một tài khoản (099 D-8, hợp đồng `POST /__test__/worklog-assistant/edit-examples` ở `testing-harness.md`): kiểm
 * thân strict, đọc bộ đang dùng một lần cho cả request (chỉ khi có phần tử vắng `ruleSetId`), rồi `add` từng phần tử theo thứ tự trong
 * **một** `UnitOfWork` (cùng luật cắt 50). Mọi lỗi: không ghi gì.
 */
export function seedEditExamples(deps: EditExampleSeedDeps, raw: unknown): EditExampleSeedResult {
  const body = seedBodySchema.safeParse(raw);
  if (!body.success) return { ok: false, error: "invalid_body" };
  const userId = deps.userIdOf(body.data.username);
  if (userId === null) return { ok: false, error: "user_not_found" };
  for (const e of body.data.examples) {
    if (e.ruleSetId !== undefined && e.ruleVersion !== undefined && deps.ruleVersions.of(userId, e.ruleSetId, e.ruleVersion) === null) {
      return { ok: false, error: "invalid_body" };
    }
  }
  const needsActive = body.data.examples.some((e) => e.ruleSetId === undefined);
  const active = needsActive ? deps.rules.current(userId) : null;
  if (needsActive && active === null) return { ok: false, error: "no_rule_set" };
  const base = deps.clock.now().getTime();
  const contents: EditExampleContent[] = body.data.examples.map((e, i) => ({
    ruleSetId: e.ruleSetId ?? active!.ruleSetId,
    ruleVersion: e.ruleVersion ?? active!.version,
    userText: e.userText,
    aiEntry: { logTicket: e.aiEntry.logTicket, workRef: e.aiEntry.workRef, durationMinutes: e.aiEntry.durationMinutes, description: e.aiEntry.description },
    logged: { date: parseVnDate(e.logged.date)!, logTicket: e.logged.logTicket, workRef: e.logged.workRef, durationMinutes: e.logged.durationMinutes, description: e.logged.description },
    createdAt: new Date(e.createdAt !== undefined ? Date.parse(e.createdAt) : base + i * 1000).toISOString(),
  }));
  const ids = deps.unitOfWork.run(() => contents.map((c) => deps.examples.add(userId, c, null)));
  return { ok: true, ids };
}

/**
 * Đọc thân JSON có trần byte: `Content-Length` quá trần → từ chối ngay; không có thì đọc luồng và dừng khi vượt trần (không đọc hết).
 * `too_large` → 413; thân không phải JSON → `undefined` (route trả 400).
 */
export async function readJsonCapped(request: Request, maxBytes: number): Promise<{ readonly tooLarge: true } | { readonly tooLarge: false; readonly value: unknown }> {
  const declared = Number(request.headers.get("content-length") ?? "NaN");
  if (Number.isFinite(declared) && declared > maxBytes) return { tooLarge: true };
  if (request.body === null) return { tooLarge: false, value: undefined };
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => {});
      return { tooLarge: true };
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) {
    bytes.set(c, at);
    at += c.byteLength;
  }
  try {
    return { tooLarge: false, value: JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)) as unknown };
  } catch {
    return { tooLarge: false, value: undefined };
  }
}
