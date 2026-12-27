/** Nhánh chung: nhiều việc khác nhau cùng ở đó, nên không nói lên session đang làm việc nào. */
const SHARED_BRANCHES: ReadonlySet<string> = new Set(["main", "master", "develop", "development", "dev", "trunk", "staging", "production"]);

/** Nhánh của một việc; `null` khi không biết nhánh hoặc đang ở nhánh chung. */
export const taskBranch = (branch: string | null): string | null => (branch === null || SHARED_BRANCHES.has(branch.toLowerCase()) ? null : branch);
