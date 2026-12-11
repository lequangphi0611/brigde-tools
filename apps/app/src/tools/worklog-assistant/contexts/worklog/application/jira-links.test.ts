import { AesGcmSecretCipher } from "../../../../../shared/infrastructure/secrets/aes-gcm-secret-cipher.ts";
import { InMemoryMasterKeyStore } from "../../../../../shared/infrastructure/secrets/in-memory-master-key-store.ts";
import { describe, expect, it } from "vitest";
import { FakeJiraGateway } from "../../../test-harness/fake-jira-gateway.ts";
import { jiraConnectionFixture } from "../infrastructure/testing/jira-connection-fixture.ts";
import type { AppAccountNames } from "./app-account-names.port.ts";
import { DeleteJiraToken, GetJiraConnection, SaveJiraToken } from "./jira-connection.ts";
import { ListJiraLinks, RemoveJiraLink } from "./jira-links.ts";

const kernel = () => {
  const masterKeys = new InMemoryMasterKeyStore();
  return { masterKeys, cipher: new AesGcmSecretCipher(masterKeys) };
};

const URL_A = "https://jira.example.test";
const T_MAI = "e2e-pat-mai-0123456789abcdefWXYZ";
const T_AN = "e2e-pat-an-0123456789abcdefQRST";
const T_KHOA = "e2e-pat-khoa-0123456789abcdefABCD";
const J_MAI = { key: "JIRAUSER10101", name: "mai.jira-zq", displayName: "Mai Nguyen (Jira)" };
const J_AN = { key: "JIRAUSER10102", name: "an.jira-zq" };
const J_KHOA = { key: "JIRAUSER10103", name: "khoa.jira-zq", displayName: "Khoa" };

function setup() {
  const f = jiraConnectionFixture(kernel());
  const jira = new FakeJiraGateway();
  jira.setMyself(T_MAI, { user: J_MAI });
  jira.setMyself(T_AN, { user: J_AN });
  jira.setMyself(T_KHOA, { user: J_KHOA });
  f.setJiraUrl(URL_A);
  const asked: number[][] = [];
  const names: AppAccountNames = { usernamesOf: (ids) => (asked.push([...ids]), new Map([[7, "mai"], [8, "an"]])) };
  const list = new ListJiraLinks({ ...f.deps, accountNames: names });
  return {
    ...f,
    asked,
    save: new SaveJiraToken({ ...f.deps, gateway: jira }),
    del: new DeleteJiraToken(f.deps),
    get: new GetJiraConnection(f.deps),
    list,
    remove: new RemoveJiraLink({ ...f.deps, list }),
  };
}

describe("ListJiraLinks (089 D-4, AC-21)", () => {
  it("rỗng → []", () => {
    expect(setup().list.list()).toEqual([]);
  });

  it("mọi liên kết theo thời điểm liên kết; tên tài khoản qua AppAccountNames (thiếu → #<id>); trạng thái token; không key/name/dạng che", async () => {
    const s = setup();
    s.clock.set("2026-12-11T01:00:00.000Z");
    await s.save.save(7, T_MAI);
    s.clock.set("2026-12-11T02:00:00.000Z");
    await s.save.save(8, T_AN);
    s.clock.set("2026-12-11T03:00:00.000Z");
    await s.save.save(9, T_KHOA);
    s.del.delete(8);
    s.masterKeys.lose();
    const rows = s.list.list();
    expect(rows).toEqual([
      { userId: 7, username: "mai", displayName: J_MAI.displayName, linkedAt: "2026-12-11T01:00:00.000Z", token: "needs_reentry" },
      { userId: 8, username: "an", displayName: null, linkedAt: "2026-12-11T02:00:00.000Z", token: "not_connected" },
      { userId: 9, username: "#9", displayName: "Khoa", linkedAt: "2026-12-11T03:00:00.000Z", token: "needs_reentry" },
    ]);
    expect(s.asked).toEqual([[7, 8, 9]]);
    expect(JSON.stringify(rows)).not.toMatch(/JIRAUSER|jira-zq|…|0123456789abcdef|jira\.example/);
  });

  it("token connected khi kết nối bình thường", async () => {
    const s = setup();
    await s.save.save(7, T_MAI);
    expect(s.list.list()).toMatchObject([{ userId: 7, token: "connected" }]);
  });
});

describe("RemoveJiraLink (089 D-4, AC-21)", () => {
  it("xoá liên kết và PAT trong một transaction; log LINK_REMOVED pat=deleted; trả danh sách mới", async () => {
    const s = setup();
    await s.save.save(7, T_MAI);
    await s.save.save(8, T_AN);
    s.lines.length = 0;
    const r = s.remove.remove(7, 1);
    expect(r).toEqual({ ok: true, links: [expect.objectContaining({ userId: 8 })] });
    expect(s.repository.linkOf(7)).toBeNull();
    expect(s.repository.patOf(7)).toBeNull();
    expect(s.get.read(7)).toEqual({ ok: true, view: { state: "not_connected", link: null } });
    expect(s.lines).toEqual(["[jira] LINK_REMOVED user=7 by=1 pat=deleted"]);
  });

  it("liên kết không có PAT → pat=none; không có liên kết → link_not_found, không log", async () => {
    const s = setup();
    await s.save.save(7, T_MAI);
    s.del.delete(7);
    s.lines.length = 0;
    expect(s.remove.remove(7, 1)).toEqual({ ok: true, links: [] });
    expect(s.lines).toEqual(["[jira] LINK_REMOVED user=7 by=1 pat=none"]);
    expect(s.remove.remove(7, 1)).toEqual({ ok: false, error: "link_not_found" });
    expect(s.lines).toHaveLength(1);
  });

  it("sau khi gỡ, key Jira tự do: người khác liên kết được", async () => {
    const s = setup();
    await s.save.save(7, T_MAI);
    expect(await s.save.save(8, T_MAI)).toEqual({ ok: false, error: "identity_linked_elsewhere" });
    s.remove.remove(7, 1);
    expect((await s.save.save(8, T_MAI)).ok).toBe(true);
  });

  it("lỗi giữa transaction → không xoá gì (liên kết và PAT cùng còn)", async () => {
    const s = setup();
    await s.save.save(7, T_MAI);
    const repo = s.repository;
    const original = repo.deleteLink.bind(repo);
    repo.deleteLink = () => {
      throw new Error("boom");
    };
    expect(() => s.remove.remove(7, 1)).toThrow("boom");
    repo.deleteLink = original;
    expect(repo.linkOf(7)).not.toBeNull();
    expect(repo.patOf(7)).not.toBeNull();
  });
});
