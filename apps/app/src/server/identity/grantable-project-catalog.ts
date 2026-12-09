import type { GrantableProjectCatalog } from "../../contexts/identity-access/application/grantable-project-catalog.port.ts";

/** Nguồn project đang theo dõi của translator (cấu trúc; composition root truyền `TrackingRepository`). */
export interface TrackedProjectSource {
  listProjects(): ReadonlyArray<{ readonly id: string; readonly owner: string; readonly number: number; readonly title: string | null }>;
}

/**
 * Adapter `GrantableProjectCatalog` (058, D-4): bọc nguồn của translator theo cấu trúc, để Identity không import tool.
 * Project đang theo dõi theo `seq`; tool khác → `[]`.
 */
export function createGrantableProjectCatalog(sources: { translator: TrackedProjectSource }): GrantableProjectCatalog {
  return {
    projectsOf(tool) {
      if (tool !== "translator") return [];
      return sources.translator.listProjects().map((p) => ({ id: p.id, title: p.title, ref: `${p.owner}/${p.number}` }));
    },
  };
}
