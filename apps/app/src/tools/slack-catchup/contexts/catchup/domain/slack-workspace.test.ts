import { describe, expect, it } from "vitest";
import { parseSlackAllowedDomain, slackWorkspaceMatch, type SlackAllowedDomain } from "./slack-workspace.ts";

describe("domain Slack được phép (145 AC-5)", () => {
  it("nhận tên hoặc tên.slack.com, không phân biệt hoa thường", () => {
    expect(parseSlackAllowedDomain(" TenCongTy ")).toBe("tencongty");
    expect(parseSlackAllowedDomain("ten-cong-ty.slack.com")).toBe("ten-cong-ty");
  });

  it("từ chối dạng khác", () => {
    for (const d of ["", "https://a.slack.com", "a.b", "-a", "a-", "a.enterprise.slack.com", "a b", "a/slack.com"]) {
      expect(parseSlackAllowedDomain(d)).toBeNull();
    }
  });
});

describe("kiểm workspace của token (145 AC-5)", () => {
  const domain = parseSlackAllowedDomain("tencongty") as SlackAllowedDomain;

  it("host đúng bằng domain.slack.com thì khớp", () => {
    expect(slackWorkspaceMatch("https://tencongty.slack.com/", domain)).toEqual({ kind: "match" });
    expect(slackWorkspaceMatch("https://TenCongTy.slack.com", domain)).toEqual({ kind: "match" });
  });

  it("host gần giống không khớp, chỉ báo dạng host", () => {
    expect(slackWorkspaceMatch("https://tencongty2.slack.com/", domain)).toEqual({ kind: "mismatch", hostKind: "slack" });
    expect(slackWorkspaceMatch("https://tencongty.enterprise.slack.com/", domain)).toEqual({ kind: "mismatch", hostKind: "enterprise" });
    expect(slackWorkspaceMatch("https://tencongty.slack.com.evil.io/", domain)).toEqual({ kind: "mismatch", hostKind: "other" });
    expect(slackWorkspaceMatch("http://tencongty.slack.com/", domain)).toEqual({ kind: "mismatch", hostKind: "slack" });
  });

  it("không có url hoặc url hỏng thì không đọc được", () => {
    expect(slackWorkspaceMatch(null, domain)).toEqual({ kind: "unreadable" });
    expect(slackWorkspaceMatch("không phải url", domain)).toEqual({ kind: "unreadable" });
  });
});
