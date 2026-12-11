import type { Database } from "../../../shared/infrastructure/sqlite/open-database.ts";
import type { AiSecretRepository, StoredAiBaseUrl } from "../application/ai-secret-repository.port.ts";
import type { AiAuthHeader, AiKeyOwner, StoredAiKey } from "../domain/ai-key.ts";

interface KeyRow {
  owner: string;
  sealed_token: string;
  token_hint: string;
  model: string;
  auth_header: string;
  created_at: string;
  updated_at: string;
  updated_by: number | null;
}

interface BaseUrlRow {
  sealed_url: string;
  updated_at: string;
  updated_by: number | null;
}

export class SqliteAiSecretRepository implements AiSecretRepository {
  constructor(private readonly db: Database) {}

  baseUrl(): StoredAiBaseUrl | null {
    const r = this.db.raw.prepare("SELECT sealed_url, updated_at, updated_by FROM ai_base_url WHERE id = 1").get() as BaseUrlRow | undefined;
    return r ? { sealedUrl: r.sealed_url, updatedAt: r.updated_at, updatedBy: r.updated_by } : null;
  }

  saveBaseUrl(sealedUrl: string, at: string, by: number | null): void {
    this.db.raw
      .prepare(
        "INSERT INTO ai_base_url (id, sealed_url, updated_at, updated_by) VALUES (1, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET sealed_url = excluded.sealed_url, updated_at = excluded.updated_at, updated_by = excluded.updated_by",
      )
      .run(sealedUrl, at, by);
  }

  keyOf(owner: AiKeyOwner): StoredAiKey | null {
    const r = this.db.raw
      .prepare("SELECT owner, sealed_token, token_hint, model, auth_header, created_at, updated_at, updated_by FROM ai_key WHERE owner = ?")
      .get(owner) as KeyRow | undefined;
    if (!r) return null;
    return {
      owner: r.owner as AiKeyOwner,
      sealedToken: r.sealed_token,
      tokenHint: r.token_hint,
      model: r.model,
      authHeader: r.auth_header as AiAuthHeader,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      updatedBy: r.updated_by,
    };
  }

  saveKey(k: StoredAiKey): void {
    this.db.raw
      .prepare(
        `INSERT INTO ai_key (owner, sealed_token, token_hint, model, auth_header, created_at, updated_at, updated_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (owner) DO UPDATE SET sealed_token = excluded.sealed_token, token_hint = excluded.token_hint, model = excluded.model,
           auth_header = excluded.auth_header, updated_at = excluded.updated_at, updated_by = excluded.updated_by`,
      )
      .run(k.owner, k.sealedToken, k.tokenHint, k.model, k.authHeader, k.createdAt, k.updatedAt, k.updatedBy);
  }

  deleteKey(owner: AiKeyOwner): boolean {
    return Number(this.db.raw.prepare("DELETE FROM ai_key WHERE owner = ?").run(owner).changes) > 0;
  }
}
