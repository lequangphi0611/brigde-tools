import { describe, expect, it } from "vitest";
import { AesGcmSecretCipher } from "../../../../../shared/infrastructure/secrets/aes-gcm-secret-cipher.ts";
import { InMemoryMasterKeyStore } from "../../../../../shared/infrastructure/secrets/in-memory-master-key-store.ts";
import type { SealContext, SecretCipher } from "../../../../../shared/ports/secret-cipher.port.ts";
import type { JiraAuth, JiraBaseUrl, JiraCallOptions, JiraGateway, JiraWhoAmI } from "../../../shared/ports/jira-gateway.port.ts";
import { FakeJiraGateway } from "../../../test-harness/fake-jira-gateway.ts";
import { jiraConnectionFixture } from "../infrastructure/testing/jira-connection-fixture.ts";
import { CheckJiraConnection } from "./check-jira-connection.ts";
import { GetJiraConnection, SaveJiraToken } from "./jira-connection.ts";
import { JiraCredentials } from "./jira-credentials.ts";
import { ListJiraLinks } from "./jira-links.ts";
import { jiraCloudContext, jiraPatContext } from "./jira-pat-seal.ts";
import { JIRA_FLAVOR_SETTING_KEY } from "./jira-setup.ts";

/** Test application của Jira Cloud (102 AC-10): lưu email + API token, mở theo loại, đổi loại, relink, kiểm kết nối. */

const URL_A = "https://e2e-cloud.example.test";
const EMAIL_MAI = "mai@example.test";
const EMAIL_AN = "an@example.test";
const API_MAI = "cloud-api-mai-0123456789abcdefWXYZ";
const API_MAI2 = "cloud-api-mai2-0123456789abcdefMNOP";
const API_AN = "cloud-api-an-0123456789abcdefQRST";
const ACC_MAI = "712020:e2e-mai-0001";
const ACC_AN = "712020:e2e-an-0002";
const ACC_OTHER = "712020:e2e-khac-0003";
const PAT_MAI = "e2e-pat-mai-0123456789abcdefPATX";
const J_SRV_MAI = { key: "mai.k", name: "mai.jira-zq", displayName: "Mai (Server)" };
const MAI = 7;
const AN = 8;
/** Mọi giá trị không bao giờ được vào log hay kết quả. */
const SECRETS = [EMAIL_MAI, EMAIL_AN, API_MAI, API_MAI2, API_AN, PAT_MAI, "0123456789abcdef", ACC_MAI, ACC_AN, ACC_OTHER, "e2e-cloud.example.test", "mai.k"];

const kernel = () => {
  const masterKeys = new InMemoryMasterKeyStore();
  return { masterKeys, cipher: new AesGcmSecretCipher(masterKeys) };
};

/** Bọc cipher để đếm/ghi ngữ cảnh mỗi lần `open`. */
function spyCipher(inner: SecretCipher): { cipher: SecretCipher; opened: SealContext[] } {
  const opened: SealContext[] = [];
  return {
    opened,
    cipher: {
      seal: (plain, ctx) => inner.seal(plain, ctx),
      open: (sealed, ctx) => {
        opened.push(ctx);
        return inner.open(sealed, ctx);
      },
    } as SecretCipher,
  };
}

/** Bọc cổng để ghi lại địa chỉ + giá trị xác thực mỗi lần `whoAmI`. */
function recording(inner: JiraGateway): { gateway: JiraGateway; who: Array<{ url: string; auth: JiraAuth }> } {
  const who: Array<{ url: string; auth: JiraAuth }> = [];
  const gateway: JiraGateway = {
    checkServer: (u, o) => inner.checkServer(u, o),
    whoAmI: (u: JiraBaseUrl, a: JiraAuth, o: JiraCallOptions): Promise<JiraWhoAmI> => {
      who.push({ url: u, auth: a });
      return inner.whoAmI(u, a, o);
    },
    listWorklogs: (u, a, w, o) => inner.listWorklogs(u, a, w, o),
    readIssue: (u, a, k, o) => inner.readIssue(u, a, k, o),
    addWorklog: (u, a, k, r, o) => inner.addWorklog(u, a, k, r, o),
    readWorklog: (u, a, k, id, o) => inner.readWorklog(u, a, k, id, o),
    updateWorklogStarted: (u, a, k, id, s, o) => inner.updateWorklogStarted(u, a, k, id, s, o),
    deleteWorklog: (u, a, k, id, o) => inner.deleteWorklog(u, a, k, id, o),
  };
  return { gateway, who };
}

function setup(flavor: "server" | "cloud" = "cloud") {
  const k = kernel();
  const spy = spyCipher(k.cipher);
  const f = jiraConnectionFixture({ masterKeys: k.masterKeys, cipher: spy.cipher });
  const jira = new FakeJiraGateway();
  jira.setMyself(API_MAI, { cloudUser: { accountId: ACC_MAI, email: EMAIL_MAI, displayName: "Mai Nguyễn" } });
  jira.setMyself(API_MAI2, { cloudUser: { accountId: ACC_MAI, email: EMAIL_MAI, displayName: "Mai Nguyễn" } });
  jira.setMyself(API_AN, { cloudUser: { accountId: ACC_AN, email: EMAIL_AN, displayName: "An Trần" } });
  jira.setMyself(PAT_MAI, { user: J_SRV_MAI });
  const rec = recording(jira);
  f.setJiraUrl(URL_A);
  f.settings.set(JIRA_FLAVOR_SETTING_KEY, flavor);
  const deps = { ...f.deps, gateway: rec.gateway };
  const credentials = new JiraCredentials(f.deps);
  const get = new GetJiraConnection(f.deps);
  return {
    ...f,
    jira,
    opened: spy.opened,
    who: rec.who,
    save: new SaveJiraToken(deps),
    get,
    credentials,
    check: new CheckJiraConnection({ credentials, gateway: rec.gateway, connection: get, log: f.deps.log }),
    setFlavor: (v: string) => f.settings.set(JIRA_FLAVOR_SETTING_KEY, v),
  };
}

const noSecrets = (value: unknown) => {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  for (const s of SECRETS) expect(text, `chứa ${s}`).not.toContain(s);
};

describe("SaveJiraToken Jira Cloud (102 D-4, D-5, AC-10)", () => {
  it("email + API token: whoAmI đúng một lần với JiraCloudAuth tới địa chỉ hiện tại; niêm phong jira/cloud, JSON hai khoá, hint che API token, cột flavor cloud", async () => {
    const s = setup();
    s.clock.set("2026-12-15T01:00:00Z");
    const r = await s.save.save(MAI, { email: `  ${EMAIL_MAI} `, apiToken: ` ${API_MAI} ` });
    expect(r).toEqual({ ok: true, view: { state: "connected", masked: "…WXYZ", updatedAt: "2026-12-15T01:00:00.000Z", link: { displayName: "Mai Nguyễn", linkedAt: "2026-12-15T01:00:00.000Z" } } });
    expect(s.who).toEqual([{ url: URL_A, auth: { flavor: "cloud", email: EMAIL_MAI, apiToken: API_MAI } }]);
    expect(s.jira.stats().myselfCalls).toBe(1);
    const pat = s.repository.patOf(MAI);
    expect(pat).toMatchObject({ flavor: "cloud", tokenHint: "…WXYZ", jiraBaseUrl: URL_A, rejectedReason: null });
    expect(s.repository.linkOf(MAI)).toMatchObject({ jiraKey: ACC_MAI, jiraName: ACC_MAI, displayName: "Mai Nguyễn", flavor: "cloud" });
    // Gói Cloud: AAD bt-jira:v1:cloud:user:7; không mở được như PAT hay như người khác.
    const sealed = pat?.sealedToken ?? "";
    const opened = s.deps.cipher.open(sealed, jiraCloudContext(MAI));
    expect(opened.ok && JSON.parse(opened.plain)).toEqual({ email: EMAIL_MAI, apiToken: API_MAI });
    expect(opened.ok && Object.keys(JSON.parse(opened.plain)).sort()).toEqual(["apiToken", "email"]);
    expect(s.deps.cipher.open(sealed, jiraPatContext(MAI)).ok).toBe(false);
    expect(s.deps.cipher.open(sealed, jiraCloudContext(AN)).ok).toBe(false);
    expect(jiraCloudContext(MAI)).toEqual({ kind: { namespace: "jira", field: "cloud" }, subject: "user:7" });
    expect(s.lines).toEqual(["[jira] PAT_SAVED by=7 link=created flavor=cloud"]);
    noSecrets([r, s.lines]);
  });

  it("kiểm email trước API token: invalid_email / invalid_token, không gọi Jira, không ghi; log có flavor=cloud", async () => {
    const s = setup();
    for (const email of ["mai example.test", "a:b@example.test", "@example.test", "mai@", "a@b@c", "", "m​@example.test"]) {
      expect(await s.save.save(MAI, { email, apiToken: "short" })).toEqual({ ok: false, error: "invalid_email" });
    }
    expect(await s.save.save(MAI, { email: EMAIL_MAI, apiToken: "short" })).toEqual({ ok: false, error: "invalid_token" });
    expect(await s.save.save(MAI, { email: EMAIL_MAI, apiToken: "có dấu cách 0123456789" })).toEqual({ ok: false, error: "invalid_token" });
    expect(s.jira.stats().myselfCalls).toBe(0);
    expect(s.repository.patOf(MAI)).toBeNull();
    expect(s.lines.at(0)).toBe("[jira] PAT_SAVE_REFUSED by=7 reason=invalid_email flavor=cloud");
    expect(s.lines.at(-1)).toBe("[jira] PAT_SAVE_REFUSED by=7 reason=invalid_token flavor=cloud");
  });

  it("hình dạng khác loại đang lưu → flavor_mismatch, không gọi Jira, không kiểm giá trị, không ghi", async () => {
    const cloud = setup("cloud");
    expect(await cloud.save.save(MAI, PAT_MAI)).toEqual({ ok: false, error: "flavor_mismatch" });
    expect(await cloud.save.save(MAI, "x")).toEqual({ ok: false, error: "flavor_mismatch" });
    expect(cloud.lines).toEqual(["[jira] PAT_SAVE_REFUSED by=7 reason=flavor_mismatch flavor=cloud", "[jira] PAT_SAVE_REFUSED by=7 reason=flavor_mismatch flavor=cloud"]);
    const server = setup("server");
    expect(await server.save.save(MAI, { email: EMAIL_MAI, apiToken: API_MAI })).toEqual({ ok: false, error: "flavor_mismatch" });
    expect(server.lines).toEqual(["[jira] PAT_SAVE_REFUSED by=7 reason=flavor_mismatch"]);
    // Loại hỏng đọc như server.
    server.setFlavor("dc");
    expect(await server.save.save(MAI, { email: EMAIL_MAI, apiToken: API_MAI })).toEqual({ ok: false, error: "flavor_mismatch" });
    for (const s of [cloud, server]) {
      expect(s.jira.stats().myselfCalls).toBe(0);
      expect(s.repository.patOf(MAI)).toBeNull();
    }
  });

  it("chưa đặt địa chỉ: jira_url_not_set trước mọi kiểm khác (như 089)", async () => {
    const s = setup();
    s.settings.delete("worklog.jiraBaseUrl");
    expect(await s.save.save(MAI, PAT_MAI)).toEqual({ ok: false, error: "jira_url_not_set" });
    expect(s.lines).toEqual(["[jira] PAT_SAVE_REFUSED by=7 reason=jira_url_not_set"]);
  });

  it("email không khớp API token → 422 jira_check_failed unauthorized; log kind + flavor=cloud; không ghi", async () => {
    const s = setup();
    expect(await s.save.save(AN, { email: EMAIL_AN, apiToken: API_MAI })).toEqual({ ok: false, error: "jira_check_failed", check: { kind: "unauthorized" } });
    expect(s.lines).toEqual(["[jira] PAT_SAVE_REFUSED by=8 reason=unauthorized flavor=cloud"]);
    expect(s.repository.patOf(AN)).toBeNull();
    expect(s.repository.linkOf(AN)).toBeNull();
  });

  it("liên kết một-một theo accountId trong cùng loại: token của người Jira khác → identity_mismatch; accountId của người khác → identity_linked_elsewhere", async () => {
    const s = setup();
    expect((await s.save.save(MAI, { email: EMAIL_MAI, apiToken: API_MAI })).ok).toBe(true);
    const before = s.repository.patOf(MAI);
    s.jira.setMyself("cloud-api-t2-0123456789abcdefT2T2", { cloudUser: { accountId: ACC_OTHER, email: EMAIL_MAI } });
    expect(await s.save.save(MAI, { email: EMAIL_MAI, apiToken: "cloud-api-t2-0123456789abcdefT2T2" })).toEqual({ ok: false, error: "identity_mismatch" });
    expect(s.repository.patOf(MAI)).toEqual(before);
    s.jira.setMyself("cloud-api-an-mai-0123456789abcdefAAAA", { cloudUser: { accountId: ACC_MAI, email: EMAIL_AN } });
    expect(await s.save.save(AN, { email: EMAIL_AN, apiToken: "cloud-api-an-mai-0123456789abcdefAAAA" })).toEqual({ ok: false, error: "identity_linked_elsewhere" });
    expect(s.lines.slice(-2)).toEqual(["[jira] PAT_SAVE_REFUSED by=7 reason=identity_mismatch flavor=cloud", "[jira] PAT_SAVE_REFUSED by=8 reason=identity_linked_elsewhere flavor=cloud"]);
    // Thay API token cùng accountId → kept.
    expect((await s.save.save(MAI, { email: EMAIL_MAI, apiToken: API_MAI2 })).ok).toBe(true);
    expect(s.lines.at(-1)).toBe("[jira] PAT_SAVED by=7 link=kept flavor=cloud");
  });
});

describe("Đổi Loại Jira: flavor_changed, relink giữ linkedAt (102 D-5, D-6, AC-10)", () => {
  async function serverConnected() {
    const s = setup("server");
    s.clock.set("2026-12-01T02:00:00Z");
    expect((await s.save.save(MAI, PAT_MAI)).ok).toBe(true);
    expect(s.lines).toEqual(["[jira] PAT_SAVED by=7 link=created"]);
    s.lines.length = 0;
    return s;
  }

  it("server → cloud: needs_reentry flavor_changed; JiraCredentials không mở niêm phong, không gọi Jira", async () => {
    const s = await serverConnected();
    s.setFlavor("cloud");
    s.opened.length = 0;
    expect(s.get.read(MAI)).toEqual({ ok: true, view: { state: "needs_reentry", reason: "flavor_changed", masked: "…PATX", updatedAt: "2026-12-01T02:00:00.000Z", link: { displayName: "Mai (Server)", linkedAt: "2026-12-01T02:00:00.000Z" } } });
    expect(s.credentials.forUser(MAI)).toEqual({ ok: false, reason: "needs_reentry" });
    expect(s.opened).toEqual([]);
    expect(await s.check.check(MAI)).toEqual({ ok: false, error: "needs_reentry" });
    expect(s.jira.stats().myselfCalls).toBe(1);
    expect(s.lines).toEqual([]);
  });

  it("lưu Cloud sau khi đổi loại → relink (accountId, loại cloud), giữ linkedAt; đổi về server → flavor_changed, lưu PAT → relink về key Server", async () => {
    const s = await serverConnected();
    s.setFlavor("cloud");
    s.clock.set("2026-12-15T03:00:00Z");
    const r = await s.save.save(MAI, { email: EMAIL_MAI, apiToken: API_MAI });
    expect(r).toEqual({ ok: true, view: { state: "connected", masked: "…WXYZ", updatedAt: "2026-12-15T03:00:00.000Z", link: { displayName: "Mai Nguyễn", linkedAt: "2026-12-01T02:00:00.000Z" } } });
    expect(s.repository.linkOf(MAI)).toEqual({ userId: MAI, jiraKey: ACC_MAI, jiraName: ACC_MAI, displayName: "Mai Nguyễn", linkedAt: "2026-12-01T02:00:00.000Z", refreshedAt: "2026-12-15T03:00:00.000Z", flavor: "cloud" });
    expect(s.lines).toEqual(["[jira] PAT_SAVED by=7 link=relinked flavor=cloud"]);
    const cred = s.credentials.forUser(MAI);
    expect(cred).toMatchObject({ ok: true, flavor: "cloud", token: { flavor: "cloud", email: EMAIL_MAI, apiToken: API_MAI }, link: { jiraKey: ACC_MAI, linkedAt: "2026-12-01T02:00:00.000Z" } });

    s.setFlavor("server");
    expect(s.get.read(MAI)).toMatchObject({ ok: true, view: { state: "needs_reentry", reason: "flavor_changed" } });
    s.lines.length = 0;
    expect((await s.save.save(MAI, PAT_MAI)).ok).toBe(true);
    expect(s.lines).toEqual(["[jira] PAT_SAVED by=7 link=relinked"]);
    const link = s.repository.linkOf(MAI);
    expect(link).toMatchObject({ jiraKey: J_SRV_MAI.key, jiraName: J_SRV_MAI.name, linkedAt: "2026-12-01T02:00:00.000Z" });
    expect(link?.flavor).toBeUndefined();
    expect(s.credentials.forUser(MAI)).toMatchObject({ ok: true, flavor: "server", token: PAT_MAI });
  });

  it("relink sang accountId đang thuộc người khác → identity_linked_elsewhere, không ghi", async () => {
    const s = await serverConnected();
    s.setFlavor("cloud");
    expect((await s.save.save(AN, { email: EMAIL_AN, apiToken: API_AN })).ok).toBe(true);
    s.jira.setMyself("cloud-api-mai-as-an-0123456789abcdefBBBB", { cloudUser: { accountId: ACC_AN, email: EMAIL_MAI } });
    expect(await s.save.save(MAI, { email: EMAIL_MAI, apiToken: "cloud-api-mai-as-an-0123456789abcdefBBBB" })).toEqual({ ok: false, error: "identity_linked_elsewhere" });
    expect(s.repository.linkOf(MAI)).toMatchObject({ jiraKey: J_SRV_MAI.key });
    expect(s.repository.patOf(MAI)?.flavor).toBeUndefined();
  });

  it("danh sách liên kết của admin: hàng khác loại hiện tại là needs_reentry; sau relink là connected", async () => {
    const s = await serverConnected();
    const list = new ListJiraLinks({ ...s.deps, accountNames: { usernamesOf: (ids) => new Map(ids.map((id) => [id, `u${id}`])) } });
    s.setFlavor("cloud");
    expect(list.list()).toEqual([{ userId: MAI, username: "u7", displayName: "Mai (Server)", linkedAt: "2026-12-01T02:00:00.000Z", token: "needs_reentry" }]);
    await s.save.save(MAI, { email: EMAIL_MAI, apiToken: API_MAI });
    expect(list.list()).toEqual([{ userId: MAI, username: "u7", displayName: "Mai Nguyễn", linkedAt: "2026-12-01T02:00:00.000Z", token: "connected" }]);
  });
});

describe("JiraCredentials theo loại (102 D-5, AC-10)", () => {
  it("Cloud connected → token là JiraCloudAuth, flavor cloud; mở bằng ngữ cảnh jira/cloud", async () => {
    const s = setup();
    await s.save.save(MAI, { email: EMAIL_MAI, apiToken: API_MAI });
    s.opened.length = 0;
    const c = s.credentials.forUser(MAI);
    expect(c).toMatchObject({ ok: true, userId: MAI, baseUrl: URL_A, flavor: "cloud", token: { flavor: "cloud", email: EMAIL_MAI, apiToken: API_MAI } });
    expect(s.opened).toEqual([jiraCloudContext(MAI)]);
  });

  it("hàng ghi loại cloud nhưng gói là PAT (hoặc ngược lại) → secret_unreadable: gói một loại không mở được như loại kia", async () => {
    const s = await (async () => {
      const x = setup("server");
      await x.save.save(MAI, PAT_MAI);
      return x;
    })();
    // Đánh tráo: hàng PAT + liên kết ghi là cloud, loại hiện tại cloud.
    s.db.raw.prepare("UPDATE worklog_jira_pat SET flavor = 'cloud'").run();
    s.db.raw.prepare("UPDATE worklog_jira_link SET flavor = 'cloud'").run();
    s.setFlavor("cloud");
    expect(s.get.read(MAI)).toMatchObject({ ok: true, view: { state: "needs_reentry", reason: "secret_unreadable" } });
    expect(s.credentials.forUser(MAI)).toEqual({ ok: false, reason: "needs_reentry" });

    const c = setup("cloud");
    await c.save.save(MAI, { email: EMAIL_MAI, apiToken: API_MAI });
    c.db.raw.prepare("UPDATE worklog_jira_pat SET flavor = 'server'").run();
    c.db.raw.prepare("UPDATE worklog_jira_link SET flavor = 'server'").run();
    c.setFlavor("server");
    expect(c.get.read(MAI)).toMatchObject({ ok: true, view: { state: "needs_reentry", reason: "secret_unreadable" } });
  });

  it("gói Cloud hỏng (thừa khoá, thiếu khoá, email sai) → secret_unreadable", async () => {
    for (const plain of [
      JSON.stringify({ email: EMAIL_MAI, apiToken: API_MAI, extra: "x" }),
      JSON.stringify({ email: EMAIL_MAI }),
      JSON.stringify({ email: "bad email", apiToken: API_MAI }),
      "not json",
    ]) {
      const s = setup();
      await s.save.save(MAI, { email: EMAIL_MAI, apiToken: API_MAI });
      const pat = s.repository.patOf(MAI);
      if (pat === null) throw new Error("thiếu PAT");
      s.repository.savePat({ ...pat, sealedToken: s.deps.cipher.seal(plain, jiraCloudContext(MAI)).sealed });
      expect(s.get.read(MAI)).toMatchObject({ ok: true, view: { state: "needs_reentry", reason: "secret_unreadable" } });
    }
  });

  it("liên kết khác loại hiện tại dù hàng PAT cùng loại → flavor_changed (không mở)", async () => {
    const s = setup();
    await s.save.save(MAI, { email: EMAIL_MAI, apiToken: API_MAI });
    s.db.raw.prepare("UPDATE worklog_jira_link SET flavor = 'server'").run();
    s.opened.length = 0;
    expect(s.get.read(MAI)).toMatchObject({ ok: true, view: { state: "needs_reentry", reason: "flavor_changed" } });
    expect(s.opened).toEqual([]);
  });
});

describe("CheckJiraConnection Jira Cloud (102 D-9, AC-10)", () => {
  it("ok: whoAmI bằng JiraCloudAuth đã lưu; PAT_CHECK có flavor=cloud; 401 → jira_rejected; accountId khác → identity_changed", async () => {
    const s = setup();
    await s.save.save(MAI, { email: EMAIL_MAI, apiToken: API_MAI });
    s.lines.length = 0;
    s.who.length = 0;
    expect(await s.check.check(MAI)).toMatchObject({ ok: true, result: { kind: "ok" }, view: { state: "connected" } });
    expect(s.who).toEqual([{ url: URL_A, auth: { flavor: "cloud", email: EMAIL_MAI, apiToken: API_MAI } }]);
    expect(s.lines).toEqual(["[jira] PAT_CHECK by=7 result=ok flavor=cloud"]);

    s.jira.setMyself(API_MAI, { cloudUser: { accountId: ACC_OTHER, email: EMAIL_MAI } });
    expect(await s.check.check(MAI)).toMatchObject({ ok: true, result: { kind: "identity_changed" }, view: { state: "needs_reentry", reason: "identity_changed" } });
    expect(s.lines.slice(-2)).toEqual(["[jira] PAT_NEEDS_REENTRY user=7 cause=identity_changed", "[jira] PAT_CHECK by=7 result=identity_changed flavor=cloud"]);

    await s.save.save(MAI, { email: EMAIL_MAI, apiToken: API_MAI2 });
    s.jira.setMyself(API_MAI2, { status: 401 });
    expect(await s.check.check(MAI)).toMatchObject({ ok: true, result: { kind: "unauthorized" }, view: { state: "needs_reentry", reason: "jira_rejected" } });
    expect(s.lines.at(-1)).toBe("[jira] PAT_CHECK by=7 result=unauthorized flavor=cloud");
    noSecrets(s.lines);
  });
});
