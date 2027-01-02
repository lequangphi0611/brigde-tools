import { measuredCall, type ExternalCalls, type ExternalOutcome } from "../../../../../../shared/ports/external-calls.port.ts";
import { GitHubFailure, type GitHubGateway } from "../../../../shared/ports/github-gateway.port.ts";

/** GitHub dùng chung một tài khoản của app, nên mất đăng nhập hay thiếu quyền cũng là hỏng với mọi người. Board không có thì GitHub vẫn chạy tốt. */
const outcomeOf = (e: unknown): ExternalOutcome => (e instanceof GitHubFailure && e.reason === "project_not_found" ? "ok" : "failed");

/** Cổng GitHub có đo thời gian (222). Một lần gọi cổng tính một lần, dù bên trong đọc nhiều trang. Kết quả và lỗi đi qua nguyên vẹn. */
export function measuredGitHub(github: GitHubGateway, calls: ExternalCalls): GitHubGateway {
  const measure = <T>(call: () => Promise<T>): Promise<T> => measuredCall(calls, "github", "translator", call, { value: () => "ok", error: outcomeOf });
  return {
    scanProject: (project, options) => measure(() => github.scanProject(project, options)),
    fetchIssueDetails: (nodeIds) => measure(() => github.fetchIssueDetails(nodeIds)),
    fetchIssueStates: (nodeIds) => measure(() => github.fetchIssueStates(nodeIds)),
    fetchIssueByNumber: (ref) => measure(() => github.fetchIssueByNumber(ref)),
    checkAccess: () => measure(() => github.checkAccess()),
    describeProject: (project) => measure(() => github.describeProject(project)),
    findUser: (login) => measure(() => github.findUser(login)),
  };
}
