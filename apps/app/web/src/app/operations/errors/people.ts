/** Người trong các câu của nhóm Vận hành: nối tên, và ai nhận được tin. */
import type { AffectedPersonDto } from "./api.ts";
import { errorsCopy as copy } from "./errors-copy.ts";

/** "Jira", "Jira và AI", "Jira, Slack và AI". */
export const joinNames = (names: readonly string[]): string => (names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")}${copy.and}${names.at(-1)}`);

/** Người nhận tin: trừ chính người đang xem và tài khoản khoá. */
export const recipientsOf = (people: readonly AffectedPersonDto[], viewer: string | null): ReadonlyArray<{ readonly userId: number; readonly username: string }> =>
  people.filter((p) => !p.locked && p.username !== viewer).map(({ userId, username }) => ({ userId, username }));
