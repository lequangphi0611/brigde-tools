import { describe, expect, it } from "vitest";
import { slackMessageLink, slackMessageTime } from "./slack-message-link.ts";

describe("link tin gốc do code dựng (172 AC-7)", () => {
  it("tin lẻ và tin gốc: /archives/<channel>/p<ts bỏ dấu chấm>; trả lời trong thread thêm thread_ts và cid", () => {
    expect(slackMessageLink("https://acme.slack.com/", "C0123ABCD", "1700000000.000100", null)).toBe("https://acme.slack.com/archives/C0123ABCD/p1700000000000100");
    expect(slackMessageLink("https://acme.slack.com/", "C0123ABCD", "1700000000.000100", "1700000000.000100")).toBe("https://acme.slack.com/archives/C0123ABCD/p1700000000000100");
    expect(slackMessageLink("https://acme.slack.com/", "G0123ABCD", "1700000005.000200", "1700000000.000100")).toBe(
      "https://acme.slack.com/archives/G0123ABCD/p1700000005000200?thread_ts=1700000000.000100&cid=G0123ABCD",
    );
  });

  it("workspace enterprise: link dùng đúng host enterprise (bổ sung 2026-12-24)", () => {
    expect(slackMessageLink("https://acme.enterprise.slack.com/", "C0123ABCD", "1700000000.000100", null)).toBe("https://acme.enterprise.slack.com/archives/C0123ABCD/p1700000000000100");
    for (const url of ["https://a.b.enterprise.slack.com/", "https://acme.enterprise.slack.com.evil.example/"]) {
      expect(slackMessageLink(url, "C0123ABCD", "1.2", null)).toBeNull();
    }
  });

  it("địa chỉ workspace không phải https://<tên>.slack.com, mã channel hay ts sai dạng → null", () => {
    for (const url of ["http://acme.slack.com/", "https://acme.slack.com.evil.example/", "https://slack.com/", "https://acme.slack.com:8443/", "không phải url"]) {
      expect(slackMessageLink(url, "C0123ABCD", "1.2", null)).toBeNull();
    }
    expect(slackMessageLink("https://acme.slack.com/", "D0123ABCD", "1.2", null)).toBeNull();
    expect(slackMessageLink("https://acme.slack.com/", "C0123ABCD", "1.2&x=1", null)).toBeNull();
    expect(slackMessageLink("https://acme.slack.com/", "C0123ABCD", "1.2", "x")).toBeNull();
  });
});

describe("177 giờ gửi tin từ ts", () => {
  it("giây epoch thành ISO UTC; sai dạng → null", () => {
    expect(slackMessageTime("1795485600.000100")).toBe("2026-11-24T02:00:00.000Z");
    for (const ts of ["", "1795485600", "x.1", "1795485600.000100&a=1"]) expect(slackMessageTime(ts)).toBeNull();
  });
});
