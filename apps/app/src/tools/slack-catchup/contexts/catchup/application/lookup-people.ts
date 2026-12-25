import type { SlackGateway, SlackUserToken } from "../../../shared/ports/slack-gateway.port.ts";
import { SLACK_CALL_TIMEOUT_MS } from "./slack-channel-reader.ts";
import type { ReadStop, SlackCallBudget } from "./slack-retry.ts";

/**
 * Tên hiển thị của người viết tin (172; 176 dùng lại): một lần `users.info` cho mỗi mã người, qua `SlackCallBudget`. Lỗi của một người
 * chỉ làm thiếu tên người đó. Tên được làm sạch (bỏ ký tự điều khiển, gộp khoảng trắng) và cắt ở `MAX_PERSON_NAME` trước khi vào nội
 * dung gửi AI. Không lưu, không log.
 */
export const MAX_PERSON_NAME = 80;
/** Số người tra tên tối đa một lần tạo memo; người dư không có tên (AI chỉ thấy mã). */
export const MAX_PEOPLE_LOOKUP = 300;

export interface PeopleLookup {
  readonly people: ReadonlyMap<string, string>;
  /** Người không lấy được tên: lỗi, không có tên, hoặc vượt `MAX_PEOPLE_LOOKUP`. */
  readonly missing: number;
  readonly calls: number;
  /** Dừng giữa chừng vì hết hạn tổng hoặc bị huỷ; `null` = tra hết. */
  readonly stopped: ReadStop | null;
}

const USER_ID = /^[UW][A-Z0-9]{2,20}$/;

/** Bỏ ký tự điều khiển, gộp khoảng trắng, cắt độ dài; rỗng → `null`. */
export function cleanPersonName(name: string | null): string | null {
  if (name === null) return null;
  const clean = name.replace(/[\u0000-\u001f\u007f-\u009f]/g, " ").replace(/\s+/g, " ").trim();
  if (clean === "") return null;
  const chars = [...clean];
  return chars.length > MAX_PERSON_NAME ? `${chars.slice(0, MAX_PERSON_NAME - 1).join("")}…` : clean;
}

export async function lookupPeople(gateway: Pick<SlackGateway, "userInfo">, budget: SlackCallBudget, token: SlackUserToken, userIds: readonly string[]): Promise<PeopleLookup> {
  const ids = [...new Set(userIds)].filter((id) => USER_ID.test(id));
  const people = new Map<string, string>();
  const start = budget.stats.calls;
  let missing = 0;
  for (const [i, id] of ids.entries()) {
    if (i >= MAX_PEOPLE_LOOKUP) {
      missing += ids.length - i;
      break;
    }
    const timeoutMs = Math.max(1, Math.min(SLACK_CALL_TIMEOUT_MS, budget.remainingMs()));
    const r = await budget.call(() => gateway.userInfo(token, id, { timeoutMs, signal: budget.signal }));
    if (r.kind === "stopped") return { people, missing: missing + ids.length - i, calls: budget.stats.calls - start, stopped: r.reason };
    const name = r.kind === "ok" ? cleanPersonName(r.value.name) : null;
    if (name === null) missing++;
    else people.set(id, name);
  }
  return { people, missing, calls: budget.stats.calls - start, stopped: null };
}
