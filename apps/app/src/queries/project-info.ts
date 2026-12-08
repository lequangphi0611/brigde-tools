import type { TrackedProject } from "../tools/translator/contexts/tracking/domain/issue.ts";

/** Thông tin hiển thị của một project đang theo dõi, dùng chung cho read model Inbox, Backlog và viewing-project. */
export interface ProjectInfo {
  readonly seq: number;
  readonly title: string | null;
  readonly owner: string;
  readonly ownerType: "org" | "user";
  readonly number: number;
}

export const projectInfo = (p: TrackedProject): ProjectInfo => ({
  seq: p.seq, title: p.title, owner: p.owner, ownerType: p.ownerType, number: p.number,
});
