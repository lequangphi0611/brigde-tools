import path from "node:path";
import { NETWORK_HINTS, type FetchLike, type NetworkFailureKind } from "@app/ai-core/anthropic-api";
import { AiProviderSetting } from "../../contexts/ai-secrets/application/ai-provider-setting.ts";
import type { AiGatewayModels } from "../../contexts/ai-secrets/application/ai-gateway-models.port.ts";
import { readBaseUrl, ResolveAiCredential, type AiSecretsDeps } from "../../contexts/ai-secrets/application/ai-secrets.ts";
import { CheckAiConnection, type AiConnectionCheck } from "../../contexts/ai-secrets/application/check-ai-connection.ts";
import { MasterKeyStoreError, type MasterKeyStore } from "../../contexts/ai-secrets/application/master-key-store.port.ts";
import { AesGcmSecretCipher } from "../../contexts/ai-secrets/infrastructure/aes-gcm-secret-cipher.ts";
import { AnthropicApiGatewayModels } from "../../contexts/ai-secrets/infrastructure/anthropic-api-gateway-models.ts";
import { baseUrlFingerprint } from "../../contexts/ai-secrets/infrastructure/base-url-fingerprint.ts";
import { FileMasterKeyStore } from "../../contexts/ai-secrets/infrastructure/file-master-key-store.ts";
import { SqliteAiSecretRepository } from "../../contexts/ai-secrets/infrastructure/sqlite-ai-secret-repository.ts";
import { dataDirSource, isAbsoluteFor, resolveDataDir } from "../../shared/infrastructure/data-dir.ts";
import { ExistingDatabaseError, openExistingDatabase } from "../../shared/infrastructure/sqlite/open-existing-database.ts";
import type { Database } from "../../shared/infrastructure/sqlite/open-database.ts";
import { SqliteSettingStore } from "../../shared/infrastructure/sqlite/sqlite-setting-store.ts";
import { StorageError } from "../../shared/infrastructure/sqlite/storage-error.ts";
import { systemClock } from "../../shared/ports/clock.port.ts";
import { AI_CHECK_USAGE, aiCheckLine, argsFailLine, envSeen, hintLine, levelOf, storageFailLine, type AiCheckApi, type DataSource } from "./ai-check-line.ts";

/** Kho bí mật AI cần migration 0019 (như `translate-parity`, 070). */
export const AI_CHECK_MIN_SCHEMA_VERSION = 19;

interface Writer {
  write(chunk: string): void;
}

export interface AiCheckDeps {
  readonly argv: readonly string[];
  /** Chỉ đọc biến của `dataDir` và TÊN biến CA/proxy; không bao giờ đọc key hay base URL từ env. */
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly platform: string;
  readonly homedir: string;
  readonly execArgv: readonly string[];
  readonly stdout: Writer;
  readonly stderr: Writer;
  /** Chỉ test tiêm; mặc định `globalThis.fetch` (qua AI core). */
  readonly fetch?: FetchLike;
  /** Chỉ test tiêm; mặc định khoá chủ file `<dataDir>/secrets/ai-master.key` (chỉ đọc). */
  readonly masterKeys?: (dataDir: string) => MasterKeyStore;
  /** Chỉ test tiêm; mặc định số migration của code. */
  readonly latestMigration?: number;
  readonly monotonicMs?: () => number;
}

type Args = { readonly ok: true; readonly help: boolean; readonly dataDir?: string } | { readonly ok: false };

/** Tham số: `--data-dir <tuyệt đối>` (một lần), `--help`. Tham số khác → sai. */
export function parseAiCheckArgs(argv: readonly string[], platform: string): Args {
  let dataDir: string | undefined;
  let help = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--help" || a === "-h") help = true;
    else if (a === "--data-dir" && dataDir === undefined && i + 1 < argv.length) {
      const v = argv[++i] ?? "";
      if (!isAbsoluteFor(platform, v)) return { ok: false };
      dataDir = v;
    } else return { ok: false };
  }
  return { ok: true, help, ...(dataDir !== undefined ? { dataDir } : {}) };
}

/** Khoá chủ chỉ đọc: `ai-check` không bao giờ tạo hay dời file khoá (D-6). */
function readOnly(inner: MasterKeyStore): MasterKeyStore {
  return {
    read: () => inner.read(),
    ensure: () => {
      throw new MasterKeyStoreError("read_only");
    },
  };
}

/** Ánh xạ kết quả 068 sang mã của dòng (bỏ models, truncated). `total` = số id gateway trả về. */
function apiOf(check: AiConnectionCheck, total: number, cause: string | null): AiCheckApi {
  switch (check.result) {
    case "ok":
      return { api: "ok", listed: check.modelListed ?? true, models: total };
    case "base_url_not_set":
    case "base_url_needs_reentry":
    case "key_not_set":
    case "key_needs_reentry":
      return { api: "not_configured", reason: check.result };
    case "bad_response":
      return { api: "bad_response" };
    case "unreachable":
      return { api: "unreachable", network: check.reason, cause };
    default:
      return { api: check.result, status: check.status };
  }
}

/**
 * `pnpm -s ai-check` (072, D-6): mở `<dataDir>/app.db` chỉ đọc (không migrate, không ghi DB; SQLite có thể để lại `-wal`/`-shm` khi service không chạy, vô hại), đọc provider đang chọn
 * (`ai.provider`) và gọi thử LiteLLM `GET /v1/models` bằng base URL + key đã lưu **dù provider là gì** (bỏ qua khi chưa cấu hình).
 * In một dòng trạng thái + tối đa một dòng `hint`. Không ghi DB, không ghi log file, không in token/URL/host/model/đường dẫn.
 * Exit 0 = OK/WARN/SKIP, 1 = FAIL, 2 = tham số sai.
 */
export async function runAiCheck(deps: AiCheckDeps): Promise<number> {
  const out = (line: string): void => deps.stdout.write(`${line}\n`);
  const args = parseAiCheckArgs(deps.argv, deps.platform);
  if (!args.ok) {
    out(argsFailLine("bad_args"));
    deps.stderr.write(`${AI_CHECK_USAGE}\n`);
    return 2;
  }
  if (args.help) {
    out(AI_CHECK_USAGE);
    return 0;
  }

  let dataDir: string;
  let data: DataSource;
  if (args.dataDir !== undefined) {
    dataDir = args.dataDir;
    data = "arg";
  } else {
    data = dataDirSource(deps.env, deps.platform);
    try {
      dataDir = resolveDataDir(deps.env, deps.platform, deps.homedir);
    } catch {
      out(argsFailLine("data_dir_invalid", data));
      return 2;
    }
  }

  let db: Database;
  try {
    db = openExistingDatabase(path.join(dataDir, "app.db"), {
      minSchemaVersion: AI_CHECK_MIN_SCHEMA_VERSION,
      readOnly: true,
      ...(deps.latestMigration !== undefined ? { latestMigration: deps.latestMigration } : {}),
    });
  } catch (e) {
    if (e instanceof ExistingDatabaseError) out(storageFailLine(e.code, data));
    else if (e instanceof StorageError) out(storageFailLine("open_failed", data));
    else throw e;
    return 1;
  }

  try {
    const masterKeys = readOnly(deps.masterKeys?.(dataDir) ?? new FileMasterKeyStore(path.join(dataDir, "secrets"), systemClock));
    const secrets: AiSecretsDeps = { repository: new SqliteAiSecretRepository(db), cipher: new AesGcmSecretCipher(masterKeys), clock: systemClock, log: () => {} };
    const provider = new AiProviderSetting(new SqliteSettingStore(db)).read();
    const base = readBaseUrl(secrets);
    const hash = base.state === "set" ? baseUrlFingerprint(base.url) : null;

    const inner = new AnthropicApiGatewayModels(deps.fetch ? { fetch: deps.fetch } : {});
    let total = 0;
    const gateway: AiGatewayModels = {
      list: async (target, opts) => {
        const r = await inner.list(target, opts);
        if (r.kind === "ok") total = r.ids.length;
        return r;
      },
    };
    const monotonic = deps.monotonicMs ?? (() => performance.now());
    const start = monotonic();
    // Dòng `[ai-secrets] CHECK` bị bỏ: lệnh chẩn đoán không ghi log file (D-6).
    const checker = new CheckAiConnection({ ...secrets, credentials: new ResolveAiCredential(secrets), gateway, monotonicMs: monotonic });
    const res = await checker.check({}, "system");
    const ms = monotonic() - start;
    if (!res.ok) throw new Error("unexpected"); // không xảy ra: không truyền token
    const result = apiOf(res.check, total, res.cause ?? null);

    out(aiCheckLine({ provider, result, ms, hash, env: envSeen(deps.env, deps.execArgv), data }));
    if (result.api === "unreachable") out(hintLine(NETWORK_HINTS[result.network as NetworkFailureKind] ?? NETWORK_HINTS.network));
    return levelOf(result) === "FAIL" ? 1 : 0;
  } finally {
    db.close();
  }
}

/** Bọc `runAiCheck`: lỗi bất ngờ → một dòng `ai-check FAIL internal` (không in thông điệp lỗi, có thể chứa đường dẫn). */
export async function runAiCheckSafely(deps: AiCheckDeps): Promise<number> {
  try {
    return await runAiCheck(deps);
  } catch {
    deps.stdout.write("ai-check FAIL internal\n");
    return 1;
  }
}
