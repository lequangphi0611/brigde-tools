import { describe, expect, it } from "vitest";
import type { JiraBaseUrl } from "../../../shared/ports/jira-gateway.port.ts";
import { connectionStateOf, type ConnectionFacts } from "./jira-connection.ts";

const A = "https://jira.example.test" as JiraBaseUrl;
const B = "https://jira-b.example.test/jira" as JiraBaseUrl;

const facts = (over: Partial<NonNullable<ConnectionFacts["pat"]>> | null, linked = true): ConnectionFacts => ({
  currentBaseUrl: A,
  linked,
  pat: over === null ? null : { jiraBaseUrl: A, readable: true, rejectedReason: null, ...over },
});

describe("connectionStateOf (089 D-1, AC-18)", () => {
  it("không có PAT → not_connected (có hay không liên kết)", () => {
    expect(connectionStateOf(facts(null))).toEqual({ state: "not_connected" });
    expect(connectionStateOf(facts(null, false))).toEqual({ state: "not_connected" });
  });

  it("PAT mở được, cùng địa chỉ, chưa đánh dấu, có liên kết → connected", () => {
    expect(connectionStateOf(facts({}))).toEqual({ state: "connected" });
  });

  it("PAT không có liên kết (dữ liệu lệch invariant) → not_connected, không bao giờ connected", () => {
    expect(connectionStateOf(facts({}, false))).toEqual({ state: "not_connected" });
  });

  it.each([
    ["url_changed", { jiraBaseUrl: B }],
    ["secret_unreadable", { readable: false }],
    ["jira_rejected", { rejectedReason: "jira_rejected" as const }],
    ["identity_changed", { rejectedReason: "identity_changed" as const }],
  ])("%s → needs_reentry", (reason, over) => {
    expect(connectionStateOf(facts(over))).toEqual({ state: "needs_reentry", reason });
  });

  it("thứ tự ưu tiên: url_changed → secret_unreadable → jira_rejected/identity_changed", () => {
    expect(connectionStateOf(facts({ jiraBaseUrl: B, readable: false, rejectedReason: "jira_rejected" }))).toEqual({ state: "needs_reentry", reason: "url_changed" });
    expect(connectionStateOf(facts({ readable: false, rejectedReason: "identity_changed" }))).toEqual({ state: "needs_reentry", reason: "secret_unreadable" });
    expect(connectionStateOf(facts({ rejectedReason: "jira_rejected" }))).toEqual({ state: "needs_reentry", reason: "jira_rejected" });
  });

  it("so địa chỉ bằng chuỗi đã chuẩn hoá: khác scheme hay đường dẫn là đổi địa chỉ", () => {
    expect(connectionStateOf({ ...facts({}), currentBaseUrl: "http://jira.example.test" as JiraBaseUrl })).toEqual({ state: "needs_reentry", reason: "url_changed" });
    expect(connectionStateOf({ ...facts({}), currentBaseUrl: "https://jira.example.test/jira" as JiraBaseUrl })).toEqual({ state: "needs_reentry", reason: "url_changed" });
  });
});

// ---- 102: flavor_changed (D-5, AC-9) ----
describe("connectionStateOf theo loại Jira (102 D-5, AC-9)", () => {
  const base = (over: Partial<NonNullable<ConnectionFacts["pat"]>>, extra: Partial<ConnectionFacts> = {}): ConnectionFacts => ({
    currentBaseUrl: A,
    linked: true,
    pat: { jiraBaseUrl: A, readable: true, rejectedReason: null, ...over },
    ...extra,
  });

  it("vắng mọi loại = server; cùng loại cloud → connected", () => {
    expect(connectionStateOf(base({}))).toEqual({ state: "connected" });
    expect(connectionStateOf(base({ flavor: "cloud" }, { currentFlavor: "cloud", linkFlavor: "cloud" }))).toEqual({ state: "connected" });
    expect(connectionStateOf(base({ flavor: "server" }, { currentFlavor: "server", linkFlavor: "server" }))).toEqual({ state: "connected" });
  });

  it("thông tin đã lưu khác loại hiện tại, hoặc liên kết khác loại → flavor_changed", () => {
    expect(connectionStateOf(base({}, { currentFlavor: "cloud" }))).toEqual({ state: "needs_reentry", reason: "flavor_changed" });
    expect(connectionStateOf(base({ flavor: "cloud" }, { currentFlavor: "server", linkFlavor: "cloud" }))).toEqual({ state: "needs_reentry", reason: "flavor_changed" });
    expect(connectionStateOf(base({ flavor: "cloud" }, { currentFlavor: "cloud", linkFlavor: "server" }))).toEqual({ state: "needs_reentry", reason: "flavor_changed" });
    expect(connectionStateOf(base({ flavor: "server" }, { currentFlavor: "server", linkFlavor: "cloud" }))).toEqual({ state: "needs_reentry", reason: "flavor_changed" });
  });

  it("thứ tự: url_changed → flavor_changed → secret_unreadable → jira_rejected → identity_changed", () => {
    const all = { readable: false, rejectedReason: "identity_changed" as const };
    expect(connectionStateOf(base({ ...all, jiraBaseUrl: B }, { currentFlavor: "cloud" }))).toEqual({ state: "needs_reentry", reason: "url_changed" });
    expect(connectionStateOf(base(all, { currentFlavor: "cloud" }))).toEqual({ state: "needs_reentry", reason: "flavor_changed" });
    expect(connectionStateOf(base({ ...all, flavor: "cloud" }, { currentFlavor: "cloud", linkFlavor: "cloud" }))).toEqual({ state: "needs_reentry", reason: "secret_unreadable" });
    expect(connectionStateOf(base({ flavor: "cloud", rejectedReason: "jira_rejected" }, { currentFlavor: "cloud", linkFlavor: "cloud" }))).toEqual({ state: "needs_reentry", reason: "jira_rejected" });
    expect(connectionStateOf(base({ flavor: "cloud", rejectedReason: "identity_changed" }, { currentFlavor: "cloud", linkFlavor: "cloud" }))).toEqual({ state: "needs_reentry", reason: "identity_changed" });
  });

  it("không có PAT hoặc không liên kết → not_connected bất kể loại", () => {
    expect(connectionStateOf({ currentBaseUrl: A, currentFlavor: "cloud", linked: true, linkFlavor: "server", pat: null })).toEqual({ state: "not_connected" });
    expect(connectionStateOf(base({ flavor: "server" }, { currentFlavor: "cloud", linked: false }))).toEqual({ state: "not_connected" });
  });
});
