/**
 * GitHub identity của người dùng hiện tại (104, ADR-0049 quyết định 8): kernel thuần mà tool nhận qua tham số
 * (`githubIdentityOf` của `registerTranslatorApi`), không import Identity. `unmatched` gồm cả "không có trên GitHub" lẫn
 * "chưa kiểm được".
 */
export type GitHubIdentity = { readonly state: "matched"; readonly login: string } | { readonly state: "unmatched" };
