import { describe, expect, it } from "vitest";
import { parseSlackAllowedDomain, slackHostForDisplay, slackWorkspaceMatch, type SlackAllowedDomain } from "./slack-workspace.ts";

describe("domain Slack được phép (170 AC-5)", () => {
  it("nhận tên, tên.slack.com hoặc tên.enterprise.slack.com, không phân biệt hoa thường; giữ host đầy đủ", () => {
    expect(parseSlackAllowedDomain(" TenCongTy ")).toBe("tencongty.slack.com");
    expect(parseSlackAllowedDomain("ten-cong-ty.slack.com")).toBe("ten-cong-ty.slack.com");
    expect(parseSlackAllowedDomain("TenCongTy.Enterprise.Slack.com")).toBe("tencongty.enterprise.slack.com");
  });

  it("từ chối dạng khác", () => {
    for (const d of ["", "https://a.slack.com", "a.b", "-a", "a-", "x.a.enterprise.slack.com", "a.enterprise", ".enterprise.slack.com", "enterprise.slack.com.evil", "a b", "a/slack.com"]) {
      expect(parseSlackAllowedDomain(d)).toBeNull();
    }
  });
});

describe("kiểm workspace của token (170 AC-5)", () => {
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

  it("domain enterprise khớp đúng host enterprise, không khớp host thường hay host gần giống (bổ sung 2026-12-24)", () => {
    const ent = parseSlackAllowedDomain("tencongty.enterprise.slack.com") as SlackAllowedDomain;
    expect(slackWorkspaceMatch("https://tencongty.enterprise.slack.com/", ent)).toEqual({ kind: "match" });
    expect(slackWorkspaceMatch("https://tencongty.slack.com/", ent)).toEqual({ kind: "mismatch", hostKind: "slack" });
    expect(slackWorkspaceMatch("https://tencongty2.enterprise.slack.com/", ent)).toEqual({ kind: "mismatch", hostKind: "enterprise" });
    expect(slackWorkspaceMatch("https://tencongty.enterprise.slack.com.evil.io/", ent)).toEqual({ kind: "mismatch", hostKind: "other" });
  });

  it("không có url hoặc url hỏng thì không đọc được", () => {
    expect(slackWorkspaceMatch(null, domain)).toEqual({ kind: "unreadable" });
    expect(slackWorkspaceMatch("không phải url", domain)).toEqual({ kind: "unreadable" });
  });
});

describe("host để người chạy tự xem (--show-host, 2026-12-24)", () => {
  it("chỉ host, chữ thường; url hỏng hay ký tự lạ thì null", () => {
    expect(slackHostForDisplay("https://Acme-WS.slack.com/")).toBe("acme-ws.slack.com");
    expect(slackHostForDisplay(null)).toBeNull();
    expect(slackHostForDisplay("không phải url")).toBeNull();
    expect(slackHostForDisplay("https://xn--bcher-kva.example/")).toBe("xn--bcher-kva.example");
  });
});
