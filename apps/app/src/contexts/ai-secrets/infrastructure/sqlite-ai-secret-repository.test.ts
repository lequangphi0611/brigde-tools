import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../shared/infrastructure/sqlite/app-storage.ts";
import type { Database } from "../../../shared/infrastructure/sqlite/open-database.ts";
import type { StoredAiKey } from "../domain/ai-key.ts";
import { SqliteAiSecretRepository } from "./sqlite-ai-secret-repository.ts";

const T = "2026-12-10T01:00:00.000Z";
const T1 = "2026-12-10T02:00:00.000Z";
const key: StoredAiKey = { owner: "app", sealedToken: "v1:aaaaaaaa:i:c:t", tokenHint: "sk-…WXYZ", model: "corp/Fast@2", authHeader: "bearer", createdAt: T, updatedAt: T, updatedBy: 1 };

describe("067 SqliteAiSecretRepository", () => {
  let db: Database;
  let repo: SqliteAiSecretRepository;
  beforeEach(() => {
    db = openAppStorage({ path: ":memory:" });
    repo = new SqliteAiSecretRepository(db);
  });

  it("base URL: null khi chưa đặt; upsert một hàng duy nhất", () => {
    expect(repo.baseUrl()).toBeNull();
    repo.saveBaseUrl("v1:a:b:c:d", T, 1);
    repo.saveBaseUrl("v1:e:f:g:h", T1, 2);
    expect(repo.baseUrl()).toEqual({ sealedUrl: "v1:e:f:g:h", updatedAt: T1, updatedBy: 2 });
    expect((db.raw.prepare("SELECT COUNT(*) AS n FROM ai_base_url").get() as { n: number }).n).toBe(1);
  });

  it("key: null khi chưa có; saveKey rồi keyOf trả đúng; upsert giữ created_at", () => {
    expect(repo.keyOf("app")).toBeNull();
    repo.saveKey(key);
    expect(repo.keyOf("app")).toEqual(key);
    repo.saveKey({ ...key, sealedToken: "v1:x:y:z:w", model: "m2", authHeader: "x-api-key", createdAt: T1, updatedAt: T1, updatedBy: null });
    expect(repo.keyOf("app")).toEqual({ ...key, sealedToken: "v1:x:y:z:w", model: "m2", authHeader: "x-api-key", updatedAt: T1, updatedBy: null });
  });

  it("deleteKey idempotent", () => {
    repo.saveKey(key);
    expect(repo.deleteKey("app")).toBe(true);
    expect(repo.deleteKey("app")).toBe(false);
    expect(repo.keyOf("app")).toBeNull();
  });

  it("owner user:<id> được; owner sai dạng và auth_header lạ bị CHECK chặn", () => {
    repo.saveKey({ ...key, owner: "user:12" });
    expect(repo.keyOf("user:12")?.owner).toBe("user:12");
    const raw = (owner: string, header = "bearer") =>
      db.raw.prepare("INSERT INTO ai_key (owner, sealed_token, token_hint, model, auth_header, created_at, updated_at) VALUES (?, 's', 'h', 'm', ?, 't', 't')").run(owner, header);
    for (const bad of ["user:0", "user:", "user:1a", "user:-1", "admin", "App"]) expect(() => raw(bad)).toThrow(/CHECK/);
    expect(() => raw("app", "basic")).toThrow(/CHECK/);
  });

  it("ai_base_url chỉ nhận id = 1", () => {
    expect(() => db.raw.prepare("INSERT INTO ai_base_url (id, sealed_url, updated_at) VALUES (2, 's', 't')").run()).toThrow(/CHECK/);
  });
});
