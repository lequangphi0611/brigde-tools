import { AesGcmSecretCipher } from "../../../../../shared/infrastructure/secrets/aes-gcm-secret-cipher.ts";
import { InMemoryMasterKeyStore } from "../../../../../shared/infrastructure/secrets/in-memory-master-key-store.ts";
import { describe, expect, it } from "vitest";
import { FakeJiraGateway } from "../../../test-harness/fake-jira-gateway.ts";
import { jiraConnectionFixture } from "../infrastructure/testing/jira-connection-fixture.ts";
import { JiraCredentials } from "./jira-credentials.ts";
import { SaveJiraToken } from "./jira-connection.ts";

const kernel = () => {
  const masterKeys = new InMemoryMasterKeyStore();
  return { masterKeys, cipher: new AesGcmSecretCipher(masterKeys) };
};

const URL_A = "https://jira.example.test";
const T_MAI = "e2e-pat-mai-0123456789abcdefWXYZ";
const T_MAI2 = "e2e-pat-mai2-0123456789abcdefMNOP";
const J_MAI = { key: "JIRAUSER10101", name: "mai.jira-zq", displayName: "Mai Nguyen (Jira)" };
const MAI = 7;

async function setup() {
  const f = jiraConnectionFixture(kernel());
  const jira = new FakeJiraGateway();
  jira.setMyself(T_MAI, { user: J_MAI });
  jira.setMyself(T_MAI2, { user: J_MAI });
  f.setJiraUrl(URL_A);
  const save = new SaveJiraToken({ ...f.deps, gateway: jira });
  return { ...f, jira, save, credentials: new JiraCredentials(f.deps) };
}

describe("JiraCredentials (089 D-7, AC-21)", () => {
  it("chưa đặt địa chỉ → jira_url_not_set; chưa có PAT → not_connected; không gọi Jira, không log", async () => {
    const s = await setup();
    expect(s.credentials.forUser(MAI)).toEqual({ ok: false, reason: "not_connected" });
    s.settings.values.clear();
    expect(s.credentials.forUser(MAI)).toEqual({ ok: false, reason: "jira_url_not_set" });
    expect(s.jira.stats().myselfCalls).toBe(0);
    expect(s.lines).toEqual([]);
  });

  it("connected → ok với địa chỉ đã gắn, token rõ, key/name liên kết; không log", async () => {
    const s = await setup();
    await s.save.save(MAI, T_MAI);
    s.lines.length = 0;
    const c = s.credentials.forUser(MAI);
    expect(c).toMatchObject({ ok: true, userId: MAI, baseUrl: URL_A, token: T_MAI, link: { jiraKey: J_MAI.key, jiraName: J_MAI.name } });
    expect(s.lines).toEqual([]);
  });

  it("092 (D-5, AC-15) link.linkedAt = lần liên kết đầu (Clock lúc lưu); thay PAT giữ linkedAt, đổi patRef", async () => {
    const s = await setup();
    s.clock.set("2026-09-15T03:00:00Z");
    await s.save.save(MAI, T_MAI);
    const first = s.credentials.forUser(MAI);
    expect(first).toMatchObject({ ok: true, link: { linkedAt: "2026-09-15T03:00:00.000Z" } });
    s.clock.set("2026-12-10T03:00:00Z");
    await s.save.save(MAI, T_MAI2);
    const second = s.credentials.forUser(MAI);
    expect(second).toMatchObject({ ok: true, token: T_MAI2, link: { linkedAt: "2026-09-15T03:00:00.000Z" } });
    if (!first.ok || !second.ok) throw new Error("connected");
    expect(second.patRef).not.toBe(first.patRef);
  });

  it("không cache: thay PAT có hiệu lực ngay; xoá PAT → not_connected", async () => {
    const s = await setup();
    await s.save.save(MAI, T_MAI);
    await s.save.save(MAI, T_MAI2);
    expect(s.credentials.forUser(MAI)).toMatchObject({ ok: true, token: T_MAI2 });
    s.repository.deletePat(MAI);
    expect(s.credentials.forUser(MAI)).toEqual({ ok: false, reason: "not_connected" });
  });

  it.each([
    ["url_changed", (s: Awaited<ReturnType<typeof setup>>) => s.setJiraUrl("https://jira-b.example.test/jira")],
    ["secret_unreadable", (s: Awaited<ReturnType<typeof setup>>) => s.masterKeys.replaceWithOtherKey()],
  ])("needs_reentry (%s) → needs_reentry", async (_name, act) => {
    const s = await setup();
    await s.save.save(MAI, T_MAI);
    act(s);
    expect(s.credentials.forUser(MAI)).toEqual({ ok: false, reason: "needs_reentry" });
  });

  it("reportUnauthorized: forUser trả needs_reentry tới lần lưu kế tiếp; log một lần khi chuyển trạng thái", async () => {
    const s = await setup();
    await s.save.save(MAI, T_MAI);
    s.lines.length = 0;
    const c = s.credentials.forUser(MAI);
    if (!c.ok) throw new Error("not ok");
    s.credentials.reportUnauthorized(c);
    s.credentials.reportUnauthorized(c);
    expect(s.credentials.forUser(MAI)).toEqual({ ok: false, reason: "needs_reentry" });
    expect(s.lines).toEqual(["[jira] PAT_NEEDS_REENTRY user=7 cause=jira_rejected"]);
    await s.save.save(MAI, T_MAI2);
    expect(s.credentials.forUser(MAI)).toMatchObject({ ok: true, token: T_MAI2 });
  });

  it("reportUnauthorized cho PAT đã bị thay sau khi lấy → không đánh dấu PAT mới", async () => {
    const s = await setup();
    await s.save.save(MAI, T_MAI);
    const old = s.credentials.forUser(MAI);
    if (!old.ok) throw new Error("not ok");
    await s.save.save(MAI, T_MAI2);
    s.lines.length = 0;
    s.credentials.reportUnauthorized(old);
    expect(s.credentials.forUser(MAI)).toMatchObject({ ok: true, token: T_MAI2 });
    expect(s.lines).toEqual([]);
  });

  it("reportIdentity: cùng key → same, làm mới tên; khác key → changed, đánh dấu identity_changed + log", async () => {
    const s = await setup();
    s.clock.set("2026-12-11T01:00:00.000Z");
    await s.save.save(MAI, T_MAI);
    const c = s.credentials.forUser(MAI);
    if (!c.ok) throw new Error("not ok");
    s.clock.set("2026-12-11T03:00:00.000Z");
    s.lines.length = 0;
    expect(s.credentials.reportIdentity(c, { key: J_MAI.key, name: "mai.new", displayName: null })).toBe("same");
    expect(s.repository.linkOf(MAI)).toMatchObject({ jiraName: "mai.new", displayName: null, refreshedAt: "2026-12-11T03:00:00.000Z", linkedAt: "2026-12-11T01:00:00.000Z" });
    expect(s.lines).toEqual([]);
    expect(s.credentials.reportIdentity(c, { key: "JIRAUSER99999", name: "x", displayName: "X" })).toBe("changed");
    expect(s.repository.linkOf(MAI)).toMatchObject({ jiraKey: J_MAI.key, jiraName: "mai.new" });
    expect(s.credentials.forUser(MAI)).toEqual({ ok: false, reason: "needs_reentry" });
    expect(s.lines).toEqual(["[jira] PAT_NEEDS_REENTRY user=7 cause=identity_changed"]);
  });
});
