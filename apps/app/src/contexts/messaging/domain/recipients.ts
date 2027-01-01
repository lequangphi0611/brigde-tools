/** Một tài khoản dưới mắt context này (223): id và id tool là dữ liệu mờ từ Identity & Access. */
export interface Person {
  readonly userId: number;
  readonly username: string;
  readonly isAdmin: boolean;
  readonly locked: boolean;
  /** Tool được cấp. Admin có mọi tool ngầm định nên không xét trường này. */
  readonly tools: readonly string[];
}

/** Nhóm nhận: chọn từng người, mọi người được cấp một tool, hoặc tất cả. */
export type MessageTarget =
  | { readonly kind: "people"; readonly userIds: readonly number[] }
  | { readonly kind: "tool"; readonly tool: string }
  | { readonly kind: "everyone" };

export type SkipReason = "self" | "locked" | "not_found";

export interface SkippedRecipient {
  readonly userId: number;
  /** `null` khi không có tài khoản đó. */
  readonly username: string | null;
  readonly reason: SkipReason;
}

export interface ResolvedRecipients {
  readonly userIds: readonly number[];
  /** Chỉ có khi chọn đích danh: nhóm thì người không gửi được vốn không thuộc nhóm. */
  readonly skipped: readonly SkippedRecipient[];
}

/** Người gửi được lúc này: không phải chính người gửi, không bị khoá. */
export const canReceive = (person: Person, senderId: number): boolean => person.userId !== senderId && !person.locked;

export const usesTool = (person: Person, tool: string): boolean => person.isAdmin || person.tools.includes(tool);

/** Ai nhận tin, chốt lúc gửi (ADR-0087). Thuần; id trùng được gộp. */
export function resolveRecipients(target: MessageTarget, people: readonly Person[], senderId: number): ResolvedRecipients {
  if (target.kind !== "people") {
    const inGroup = people.filter((p) => canReceive(p, senderId) && (target.kind === "everyone" || usesTool(p, target.tool)));
    return { userIds: inGroup.map((p) => p.userId), skipped: [] };
  }
  const byId = new Map(people.map((p) => [p.userId, p]));
  const userIds: number[] = [];
  const skipped: SkippedRecipient[] = [];
  for (const userId of new Set(target.userIds)) {
    const person = byId.get(userId);
    if (person && canReceive(person, senderId)) userIds.push(userId);
    else skipped.push({ userId, username: person?.username ?? null, reason: !person ? "not_found" : userId === senderId ? "self" : "locked" });
  }
  return { userIds, skipped };
}
