/**
 * Phạm vi project của người dùng trong một tool (030, D-1): admin thấy mọi project (`all`), member chỉ những
 * project được cấp (`only`). Kernel cạnh `viewer.ts`; id project là chuỗi mờ (translator: `TrackedProject.id`).
 */
export type ProjectScope = { readonly kind: "all" } | { readonly kind: "only"; readonly projectIds: ReadonlySet<string> };

/** Project có nằm trong phạm vi không. */
export function inScope(scope: ProjectScope, projectId: string): boolean {
  return scope.kind === "all" || scope.projectIds.has(projectId);
}
