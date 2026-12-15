import { createHash } from "node:crypto";
import { mentionedLoginKeys } from "./mentions.ts";

export type ContentKind = "title" | "body" | "comment";

export const titleContentId = (issueId: string): string => `title:${issueId}`;
export const bodyContentId = (issueId: string): string => `body:${issueId}`;
export const commentContentId = (commentNodeId: string): string => `comment:${commentNodeId}`;

/** sha256 hex của text nguyên văn (không chuẩn hoá). */
export function contentHash(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

/** Một phần nội dung của issue (entity `Content`); `text` là bản gốc tiếng Nhật nguyên văn. */
export interface Content {
  readonly id: string;
  readonly kind: ContentKind;
  readonly ghId: string | null; // node id comment; null cho title/body
  readonly author: string | null;
  readonly text: string;
  readonly hash: string;
  readonly ghCreatedAt: string | null; // null cho title/body
  readonly ghUpdatedAt: string;
  /** 105 (D-4): khoá login được `@` trong body/comment (`mentionedLoginKeys`); title luôn rỗng. */
  readonly mentions: readonly string[];
}

/** Chỉ mục mention của một content (105, D-4): body và comment theo `mentionedLoginKeys`, title rỗng. */
export function mentionsOf(kind: ContentKind, text: string): readonly string[] {
  return kind === "title" ? [] : mentionedLoginKeys(text);
}
