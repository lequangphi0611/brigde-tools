import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";

/**
 * Kiểm tự động luật import backend (ADR-0028 mục 3 + luật DDD của `apps/app/src/CLAUDE.md`), story 028b, spec D-6.
 * Mỗi vi phạm in `from → to` (đường dẫn so với `src/`); test so với mảng rỗng.
 * Context được nhận diện cả ở `contexts/<c>/` (nền tảng) lẫn `tools/<t>/contexts/<c>/` (của tool).
 */
const SRC = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(SRC, "../../..");

/** File lắp ráp ở gốc `src/` (không tool nào được import, trừ ngoại lệ L5). */
const ROOT_FILES = ["composition-root.ts", "main.ts", "main-wiring.ts", "startup.ts", "lifecycle.ts"];

/** Các specifier (mọi kiểu import/export-from/import động) trong một đoạn mã TypeScript; bỏ qua comment. */
export function extractSpecifiers(text: string): string[] {
  return ts.preProcessFile(text, true, true).importedFiles.map((f) => f.fileName);
}

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    if (name === "node_modules") return [];
    const p = path.join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

const rel = (abs: string): string => path.relative(SRC, abs).split(path.sep).join("/");
const codeFiles = walk(SRC).filter((f) => f.endsWith(".ts") && !f.endsWith(".d.ts"));

/** Import tương đối của một file, đã giải thành đường dẫn so với `src/`. */
function relativeImports(file: string): string[] {
  return extractSpecifiers(readFileSync(file, "utf8"))
    .filter((s) => s.startsWith("."))
    .map((s) => rel(path.resolve(path.dirname(file), s)));
}

const edges: Array<{ from: string; to: string }> = codeFiles.flatMap((f) => relativeImports(f).map((to) => ({ from: rel(f), to })));

const violations = (check: (from: string, to: string) => boolean): string[] =>
  edges.filter((e) => check(e.from, e.to)).map((e) => `${e.from} → ${e.to}`);

const isTest = (p: string): boolean => p.endsWith(".test.ts");
const inDir = (p: string, dir: string): boolean => p.startsWith(`${dir}/`);
const toolOf = (p: string): string | undefined => (inDir(p, "tools") ? p.split("/")[1] : undefined);
const isRootFile = (p: string): boolean => ROOT_FILES.includes(p);

/** `{ id, layer }` của file nằm trong một context (`contexts/<c>/<layer>/` hoặc `tools/<t>/contexts/<c>/<layer>/`). */
function contextOf(p: string): { id: string; layer: string } | undefined {
  const m = /^((?:tools\/[^/]+\/)?contexts\/[^/]+)\/(domain|application|infrastructure)(?:\/|$)/.exec(p);
  return m ? { id: m[1] ?? "", layer: m[2] ?? "" } : undefined;
}

const isInfrastructure = (p: string): boolean => contextOf(p)?.layer === "infrastructure" || inDir(p, "shared/infrastructure");

describe("bộ trích import (AC-11)", () => {
  it("lấy đủ 6 specifier, bỏ chuỗi trong comment", () => {
    const sample = [
      'import { a } from "./static.ts";',
      'import type { B } from "./type-only.ts";',
      'export { c } from "./re-export.ts";',
      'export * from "./star.ts";',
      'const d = await import("./dynamic.ts");',
      "import {",
      "  e,",
      "  f,",
      '} from "./multi-line.ts";',
      '// import x from "../comment-line.ts";',
      '/* import("../comment-block.ts") */',
      'const s = "../plain-string.ts";',
    ].join("\n");
    expect(extractSpecifiers(sample)).toEqual(["./static.ts", "./type-only.ts", "./re-export.ts", "./star.ts", "./dynamic.ts", "./multi-line.ts"]);
  });

  it("quét đủ nhiều để không pass rỗng", () => {
    expect(codeFiles.length).toBeGreaterThan(300);
    expect(edges.length).toBeGreaterThan(1000);
  });
});

/**
 * Ngoại lệ L1 có tên (028b, phát hiện ở bước 3): `DomainEvent` là hợp mọi event của app nên `shared/events/domain-event.ts`
 * import KIỂU từ event của translator. Spec chưa tính trường hợp này; đề xuất đảo phụ thuộc (đăng ký event theo tool) khi có tool thứ hai.
 */
const L1_EXCEPTION_FROM = "shared/events/domain-event.ts";
const L1_EXCEPTION_TO_PREFIX = "tools/translator/shared/events/";


describe("luật tầng: shared / nền tảng / tool (ADR-0028)", () => {
  it("L1 shared/ không import tools/, contexts/, server/, test-harness/, cli/, file gốc", () => {
    expect(
      violations(
        (from, to) =>
          !(from === L1_EXCEPTION_FROM && to.startsWith(L1_EXCEPTION_TO_PREFIX)) && inDir(from, "shared") && (["tools", "contexts", "queries", "server", "test-harness", "cli"].some((d) => inDir(to, d)) || isRootFile(to)),
      ),
    ).toEqual([]);
  });

  it("L2 contexts/ (nền tảng) không import tools/", () => {
    expect(violations((from, to) => inDir(from, "contexts") && inDir(to, "tools"))).toEqual([]);
  });

  it("L3 tools/ không import contexts/ gốc", () => {
    expect(violations((from, to) => inDir(from, "tools") && inDir(to, "contexts"))).toEqual([]);
  });

  it("L4 tools/<a>/ không import tools/<b>/", () => {
    expect(violations((from, to) => toolOf(from) !== undefined && toolOf(to) !== undefined && toolOf(from) !== toolOf(to))).toEqual([]);
  });

  it("L5 tools/ chỉ import server/api-route.ts; không import test-harness/, cli/, file gốc", () => {
    // Ngoại lệ có tên: CLI của tool là điểm vào process (như main.ts) nên được import composition-root.ts, nơi duy nhất biết adapter cụ thể.
    const CLI_MAY_IMPORT_ROOT = (from: string, to: string): boolean => /^tools\/[^/]+\/cli\//.test(from) && to === "composition-root.ts";
    expect(
      violations(
        (from, to) =>
          inDir(from, "tools") &&
          !CLI_MAY_IMPORT_ROOT(from, to) &&
          ((inDir(to, "server") && to !== "server/api-route.ts") || inDir(to, "test-harness") || inDir(to, "cli") || isRootFile(to)),
      ),
    ).toEqual([]);
  });

  it("L6 cli/service/ không import tools/ hay contexts/", () => {
    expect(violations((from, to) => inDir(from, "cli/service") && (inDir(to, "tools") || inDir(to, "contexts")))).toEqual([]);
  });
});

describe("luật CLI khôi phục (060)", () => {
  it("L11 cli/user/ chỉ import contexts/identity-access/, shared/, cli/service/ (và chính nó); không tools/, server/, test-harness/, file gốc", () => {
    expect(
      violations(
        (from, to) =>
          inDir(from, "cli/user") &&
          (inDir(to, "tools") || inDir(to, "server") || inDir(to, "test-harness") || isRootFile(to) || (inDir(to, "contexts") && !inDir(to, "contexts/identity-access"))),
      ),
    ).toEqual([]);
  });
});

describe("luật CLI litellm-check (064, AC-16)", () => {
  it("file không phải test trong cli/litellm-check/ chỉ import node built-in, @app/ai-core/anthropic-api và file cùng thư mục", () => {
    const files = codeFiles.filter((f) => inDir(rel(f), "cli/litellm-check") && !isTest(rel(f)));
    expect(files.length).toBeGreaterThan(3);
    const bad = files.flatMap((f) =>
      extractSpecifiers(readFileSync(f, "utf8"))
        .filter((s) => !(s.startsWith("node:") || s === "@app/ai-core/anthropic-api" || /^\.\/[^/]+\.ts$/.test(s)))
        .map((s) => `${rel(f)} → ${s}`),
    );
    expect(bad).toEqual([]);
  });
});

describe("luật lệnh ai-check (072, AC-17; L15)", () => {
  const DIR = "cli/ai-check";
  const files = codeFiles.filter((f) => inDir(rel(f), DIR) && !isTest(rel(f)));
  const allowed = (from: string, spec: string): boolean => {
    if (spec.startsWith("node:") || spec === "@app/ai-core/anthropic-api") return true;
    if (!spec.startsWith(".")) return false;
    const to = rel(path.resolve(path.dirname(path.join(SRC, from)), spec));
    return inDir(to, "contexts/ai-secrets") || inDir(to, "shared") || path.posix.dirname(to) === path.posix.dirname(from);
  };

  it("file không phải test dưới cli/ai-check/ chỉ import node built-in, contexts/ai-secrets/, shared/, @app/ai-core/anthropic-api, file cùng thư mục", () => {
    expect(files.length).toBeGreaterThan(3);
    const bad = files.flatMap((f) =>
      extractSpecifiers(readFileSync(f, "utf8"))
        .filter((s) => !allowed(rel(f), s))
        .map((s) => `${rel(f)} → ${s}`),
    );
    expect(bad).toEqual([]);
  });

  it("không pass rỗng: runner import Kho bí mật AI và entry phụ của AI core", () => {
    const runner = extractSpecifiers(readFileSync(path.join(SRC, DIR, "run-ai-check.ts"), "utf8"));
    expect(runner).toContain("@app/ai-core/anthropic-api");
    expect(runner.some((s) => s.includes("contexts/ai-secrets/"))).toBe(true);
  });
});

describe("luật lệnh translate-parity (070, AC-17)", () => {
  const DIR = "tools/translator/cli/translate-parity";
  const files = codeFiles.filter((f) => inDir(rel(f), DIR));
  const specs = files.flatMap((f) => extractSpecifiers(readFileSync(f, "utf8")).map((s) => ({ from: rel(f), spec: s, to: s.startsWith(".") ? rel(path.resolve(path.dirname(f), s)) : s })));

  it("không file nào (kể cả test) import contexts/ai-secrets, @anthropic-ai/sdk hay @app/ai-core/anthropic-api trực tiếp", () => {
    expect(files.length).toBeGreaterThan(8);
    const bad = specs.filter((x) => inDir(x.to, "contexts") || /^@anthropic-ai\/sdk(\/|$)/.test(x.to) || x.to === "@app/ai-core/anthropic-api");
    expect(bad.map((x) => `${x.from} → ${x.spec}`)).toEqual([]);
  });

  it("chỉ main.ts (không phải runner hay file thuần) import composition-root.ts; adapter chỉ lắp ở composition root", () => {
    const importers = specs.filter((x) => x.to === "composition-root.ts" && !isTest(x.from)).map((x) => x.from);
    expect(importers).toEqual([`${DIR}/main.ts`]);
  });
});

describe("luật import của Kho bí mật AI (068, D-1)", () => {
  const AI_CORE = /^(@app\/ai-core|@anthropic-ai\/sdk)(\/|$)/;
  const imports = codeFiles
    .filter((f) => inDir(rel(f), "contexts/ai-secrets"))
    .flatMap((f) => extractSpecifiers(readFileSync(f, "utf8")).filter((s) => AI_CORE.test(s)).map((s) => ({ from: rel(f), to: s })));
  const allowed = (from: string, to: string): boolean => to === "@app/ai-core/anthropic-api" && inDir(from, "contexts/ai-secrets/infrastructure") && !isTest(from);

  it("L13 chỉ file không phải test dưới contexts/ai-secrets/infrastructure/ được import @app/ai-core/anthropic-api; không file nào import @app/ai-core (entry chính, đường dẫn con khác) hay @anthropic-ai/sdk", () => {
    expect(imports.filter((i) => !allowed(i.from, i.to)).map((i) => `${i.from} → ${i.to}`)).toEqual([]);
  });

  it("L13 không pass rỗng: adapter AiGatewayModels import entry phụ", () => {
    expect(imports.filter((i) => allowed(i.from, i.to)).map((i) => i.from)).toContain("contexts/ai-secrets/infrastructure/anthropic-api-gateway-models.ts");
  });
});

describe("luật kernel bí mật (087, AC-8; L16)", () => {
  const PORTS = ["shared/ports/secret-cipher.port.ts", "shared/ports/master-key-store.port.ts"];
  const ADAPTER_DIR = "shared/infrastructure/secrets";
  /** File của kernel bí mật: hai port, hàm AAD, adapter (kể cả test). */
  const kernelFiles = codeFiles.map(rel).filter((p) => PORTS.includes(p) || /^shared\/seal-aad(\.test)?\.ts$/.test(p) || inDir(p, ADAPTER_DIR));
  const read = (p: string): string => readFileSync(path.join(SRC, p), "utf8");
  const nonTest = codeFiles.map(rel).filter((p) => !isTest(p));

  it("L16 SecretCipher, MasterKeyStore chỉ khai báo ở shared/ports/; lớp cài chúng (không phải test, trừ FakeCipher) chỉ ở shared/infrastructure/secrets/", () => {
    const declared = codeFiles.map(rel).filter((p) => /(^|\n)\s*(export\s+)?(interface\s+(SecretCipher|MasterKeyStore)\b|type\s+(SecretCipher|MasterKeyStore)\s*(<[^>]*>)?\s*=|class\s+(SecretCipher|MasterKeyStore)\b)/.test(read(p)));
    expect(declared.sort()).toEqual([...PORTS].sort());
    const impls = nonTest.flatMap((p) => [...read(p).matchAll(/class\s+(\w+)\s+implements\s+[^{]*\b(SecretCipher|MasterKeyStore)\b/g)].map((m) => ({ p, name: m[1] ?? "" })));
    expect(impls.filter((i) => i.name !== "FakeCipher" && !inDir(i.p, ADAPTER_DIR)).map((i) => `${i.p}: ${i.name}`)).toEqual([]);
    expect(impls.filter((i) => inDir(i.p, ADAPTER_DIR)).map((i) => i.name).sort()).toEqual(["AesGcmSecretCipher", "FileMasterKeyStore", "InMemoryMasterKeyStore"]);
  });

  it("L16 adapter niêm phong/khoá chủ (không phải test) chỉ được dựng bằng new ở composition root, cli/ và chính shared/infrastructure/secrets/", () => {
    const ALLOWED = (p: string) => p === "composition-root.ts" || inDir(p, "cli") || inDir(p, ADAPTER_DIR);
    const builders = nonTest.filter((p) => /new\s+(AesGcmSecretCipher|FileMasterKeyStore|InMemoryMasterKeyStore)\s*\(/.test(read(p)));
    expect(builders).toContain("composition-root.ts");
    expect(builders.filter((p) => !ALLOWED(p))).toEqual([]);
  });

  it("L16 contexts/ai-secrets/ (không phải test) dùng port kernel; không còn port/adapter niêm phong riêng trong context nào", () => {
    const importers = edges.filter((e) => inDir(e.from, "contexts/ai-secrets") && !isTest(e.from) && e.to === "shared/ports/secret-cipher.port.ts").map((e) => e.from);
    expect(importers).toContain("contexts/ai-secrets/application/ai-secrets.ts");
    const OLD = ["secret-cipher.port.ts", "master-key-store.port.ts", "aes-gcm-secret-cipher.ts", "file-master-key-store.ts", "in-memory-master-key-store.ts", "master-key-id.ts"];
    expect(codeFiles.map(rel).filter((p) => !inDir(p, "shared") && OLD.includes(path.posix.basename(p)))).toEqual([]);
  });

  it("L16 kernel không biết loại bí mật nào: không file nào dưới shared/ chứa \"bt-ai\"; file kernel bí mật không nhắc tên context/tool", () => {
    expect(kernelFiles.length).toBeGreaterThanOrEqual(9);
    expect(walk(path.join(SRC, "shared")).map(rel).filter((p) => readFileSync(path.join(SRC, p), "utf8").includes("bt-ai"))).toEqual([]);
    const names = [
      ...readdirSync(path.join(SRC, "contexts")),
      ...readdirSync(path.join(SRC, "tools")).flatMap((t) => [t, ...(existsSync(path.join(SRC, "tools", t, "contexts")) ? readdirSync(path.join(SRC, "tools", t, "contexts")) : [])]),
    ];
    expect(names).toEqual(expect.arrayContaining(["ai-secrets", "identity-access", "translator"]));
    expect(kernelFiles.flatMap((p) => names.filter((n) => read(p).includes(n)).map((n) => `${p}: ${n}`))).toEqual([]);
  });

  it("L16 (174, ADR-0043 Hệ quả) mỗi loại bí mật (namespace, field) khai đúng một lần, ở context chủ của nó", () => {
    const kinds = nonTest.flatMap((p) => [...read(p).matchAll(/\{\s*namespace:\s*"([^"]+)",\s*field:\s*"([^"]+)"\s*\}/g)].map((m) => `${m[1]}/${m[2]} ${p}`));
    expect(kinds.sort()).toEqual([
      "ai/base_url contexts/ai-secrets/application/ai-secrets.ts",
      "ai/token contexts/ai-secrets/application/ai-secrets.ts",
      "jira/cloud tools/worklog-assistant/contexts/worklog/application/jira-pat-seal.ts",
      "jira/pat tools/worklog-assistant/contexts/worklog/application/jira-pat-seal.ts",
      "slack/user_token tools/slack-catchup/contexts/catchup/application/slack-credentials.ts",
    ]);
  });
});

describe("luật Worklog Assistant và cổng Jira (088, AC-17; L17)", () => {
  const TOOL = "tools/worklog-assistant";
  const PORT = `${TOOL}/shared/ports/jira-gateway.port.ts`;
  const files = codeFiles.map(rel).filter((p) => inDir(p, TOOL));
  const read = (p: string): string => readFileSync(path.join(SRC, p), "utf8");

  it("L17 tools/worklog-assistant/ (kể cả test) không import tools/translator, contexts/ gốc, test-harness/ gốc, @app/ai-core hay @anthropic-ai/sdk", () => {
    expect(files.length).toBeGreaterThan(5);
    const relBad = edges.filter((e) => inDir(e.from, TOOL) && (inDir(e.to, "tools/translator") || inDir(e.to, "contexts") || inDir(e.to, "test-harness")));
    const pkgBad = files.flatMap((p) => extractSpecifiers(read(p)).filter((x) => /^(@app\/ai-core|@anthropic-ai\/sdk)(\/|$)/.test(x)).map((x) => ({ from: p, to: x })));
    expect([...relBad, ...pkgBad].map((e) => `${e.from} → ${e.to}`)).toEqual([]);
  });

  it("L17 JiraGateway chỉ khai báo ở tools/worklog-assistant/shared/ports/; lớp cài nó (không phải test) chỉ là FakeJiraGateway và HttpJiraGateway", () => {
    const declared = codeFiles.map(rel).filter((p) => /(^|\n)\s*(export\s+)?(interface\s+JiraGateway\b|type\s+JiraGateway\s*=|class\s+JiraGateway\b)/.test(read(p)));
    expect(declared).toEqual([PORT]);
    const impls = codeFiles
      .map(rel)
      .filter((p) => !isTest(p))
      .flatMap((p) => [...read(p).matchAll(/class\s+(\w+)\s+implements\s+[^{]*\bJiraGateway\b/g)].map((m) => `${p}: ${m[1] ?? ""}`));
    expect(impls.sort()).toEqual([
      `${TOOL}/contexts/worklog/infrastructure/jira-http/http-jira-gateway.ts: HttpJiraGateway`,
      `${TOOL}/test-harness/fake-jira-gateway.ts: FakeJiraGateway`,
    ]);
  });

  it("L17 HttpJiraGateway (không phải test) chỉ được dựng bằng new ở composition-root.ts", () => {
    const builders = codeFiles.map(rel).filter((p) => !isTest(p) && /new\s+HttpJiraGateway\s*\(/.test(read(p)));
    expect(builders).toEqual(["composition-root.ts"]);
  });
  const nonTest = files.filter((p) => !isTest(p));
  const APP = `${TOOL}/contexts/worklog/application`;
  // 221: bọc cổng Jira để báo lỗi, chỉ chuyển tiếp nguyên tham số và kết quả; composition root lắp.
  const JIRA_WATCH = `${TOOL}/contexts/worklog/infrastructure/jira-http/jira-error-watch.ts`;

  it("L17 (089 AC-23) tools/worklog-assistant/ (không phải test) không import shared/infrastructure/secrets: chỉ nhận SecretCipher qua constructor", () => {
    expect(nonTest.length).toBeGreaterThan(10);
    const bad = edges.filter((e) => nonTest.includes(e.from) && inDir(e.to, "shared/infrastructure/secrets"));
    expect(bad.map((e) => `${e.from} → ${e.to}`)).toEqual([]);
    expect(edges.filter((e) => e.from === `${APP}/jira-credentials.ts`).map((e) => e.to)).toContain("shared/ports/secret-cipher.port.ts");
  });

  it("L17 (089 AC-23) JiraConnectionRepository, AppAccountNames chỉ khai báo ở application của Worklog; JiraConnectionRepository chỉ cài ở infrastructure của Worklog", () => {
    const declared = (name: string) => codeFiles.map(rel).filter((p) => new RegExp(`(^|\\n)\\s*(export\\s+)?(interface\\s+${name}\\b|type\\s+${name}\\s*=|class\\s+${name}\\b)`).test(read(p)));
    expect(declared("JiraConnectionRepository")).toEqual([`${APP}/jira-connection-repository.port.ts`]);
    expect(declared("AppAccountNames")).toEqual([`${APP}/app-account-names.port.ts`]);
    const impls = codeFiles
      .map(rel)
      .filter((p) => !isTest(p))
      .flatMap((p) => [...read(p).matchAll(/class\s+(\w+)\s+implements\s+[^{]*\bJiraConnectionRepository\b/g)].map((m) => `${p}: ${m[1] ?? ""}`));
    expect(impls).toEqual([`${TOOL}/contexts/worklog/infrastructure/sqlite-jira-connection-repository.ts: SqliteJiraConnectionRepository`]);
  });

  it("L17 (091 AC-17, AC-18) DayOffRepository chỉ khai báo ở application của Worklog; chỉ cài bởi SqliteDayOffRepository ở infrastructure của Worklog", () => {
    const declared = codeFiles.map(rel).filter((p) => /(^|\n)\s*(export\s+)?(interface\s+DayOffRepository\b|type\s+DayOffRepository\s*=|class\s+DayOffRepository\b)/.test(read(p)));
    expect(declared).toEqual([`${APP}/day-off-repository.port.ts`]);
    const impls = codeFiles
      .map(rel)
      .filter((p) => !isTest(p))
      .flatMap((p) => [...read(p).matchAll(/class\s+(\w+)\s+implements\s+[^{]*\bDayOffRepository\b/g)].map((m) => `${p}: ${m[1] ?? ""}`));
    expect(impls).toEqual([`${TOOL}/contexts/worklog/infrastructure/sqlite-day-off-repository.ts: SqliteDayOffRepository`]);
    const builders = codeFiles.map(rel).filter((p) => !isTest(p) && /new\s+SqliteDayOffRepository\s*\(/.test(read(p)));
    expect(builders.filter((p) => p !== "composition-root.ts")).toEqual([]);
  });

  it("L17 (092 AC-16) ReminderTimeRepository chỉ khai báo ở application của Worklog; chỉ cài bởi SqliteReminderTimeRepository ở infrastructure của Worklog; chỉ composition root dựng", () => {
    const declared = codeFiles.map(rel).filter((p) => /(^|\n)\s*(export\s+)?(interface\s+ReminderTimeRepository\b|type\s+ReminderTimeRepository\s*=|class\s+ReminderTimeRepository\b)/.test(read(p)));
    expect(declared).toEqual([`${APP}/reminder-time-repository.port.ts`]);
    const impls = codeFiles
      .map(rel)
      .filter((p) => !isTest(p))
      .flatMap((p) => [...read(p).matchAll(/class\s+(\w+)\s+implements\s+[^{]*\bReminderTimeRepository\b/g)].map((m) => `${p}: ${m[1] ?? ""}`));
    expect(impls).toEqual([`${TOOL}/contexts/worklog/infrastructure/sqlite-reminder-time-repository.ts: SqliteReminderTimeRepository`]);
    const builders = codeFiles.map(rel).filter((p) => !isTest(p) && /new\s+SqliteReminderTimeRepository\s*\(/.test(read(p)));
    expect(builders.filter((p) => p !== "composition-root.ts")).toEqual([]);
  });

  it("L17 (089 AC-23, D-7) bản rõ PAT chỉ mở trong JiraCredentials; whoAmI bằng PAT đã lưu đi qua JiraCredentials", () => {
    const opens = nonTest.filter((p) => /\.open\s*\(/.test(read(p)) && /cipher/.test(read(p)));
    expect(opens).toEqual([`${APP}/jira-credentials.ts`]);
    const callers = nonTest.filter((p) => inDir(p, APP) && /\.whoAmI\s*\(/.test(read(p))).sort();
    // Lưu token gọi whoAmI bằng token vừa dán (chưa lưu); Kiểm tra kết nối dùng PAT đã lưu, lấy qua JiraCredentials.forUser.
    // 096, 204: mọi use case ghi lên Jira kiểm danh tính một lần trước lần ghi, qua checkJiraIdentity, bằng PAT lấy qua JiraCredentials.forUser.
    expect(callers).toEqual([`${APP}/check-jira-connection.ts`, `${APP}/jira-connection.ts`, `${APP}/jira-identity-check.ts`]);
    expect(read(`${APP}/check-jira-connection.ts`)).toMatch(/credentials\.forUser\(/);
    for (const writer of ["log-draft-batch.ts", "run-auto-log.ts", "move-logged-worklog.ts", "undo-auto-log.ts"]) {
      expect(read(`${APP}/${writer}`), writer).toMatch(/credentials\.forUser\(/);
      expect(read(`${APP}/${writer}`), writer).toMatch(/await checkJiraIdentity\(/);
    }
    expect(read(`${APP}/jira-connection.ts`)).not.toMatch(/cipher\.open|patOf\(/);
  });

  it("L17 (090 AC-18) listWorklogs trong application chỉ ở read-my-worklogs.ts, với PAT lấy qua JiraCredentials.forUser; không đọc PAT/cipher trực tiếp", () => {
    const callers = nonTest.filter((p) => inDir(p, APP) && /\.listWorklogs\s*\(/.test(read(p)));
    expect(callers).toEqual([`${APP}/read-my-worklogs.ts`]);
    const src = read(`${APP}/read-my-worklogs.ts`);
    expect(src).toMatch(/credentials\.forUser\(/);
    expect(src).toMatch(/listWorklogs\(credential\.baseUrl, credential\.token,/);
    expect(src).not.toMatch(/cipher|patOf\(|settings\./);
    // Ngoài application, chỉ adapter/fake/contract (và test) gọi listWorklogs: không route HTTP hay composition root gọi thẳng cổng.
    const outside = codeFiles.map(rel).filter((p) => !isTest(p) && !inDir(p, APP) && /\.listWorklogs\s*\(/.test(read(p)));
    expect(outside.filter((p) => p !== JIRA_WATCH && !p.startsWith(`${TOOL}/shared/ports/testing/`) && !p.startsWith(`${TOOL}/test-harness/`))).toEqual([]);
  });

  it.each([
    // 204: sửa worklog đã có chỉ ở use case chuyển ngày.
    ["readWorklog", ["move-logged-worklog.ts", "undo-auto-log.ts"]],
    ["updateWorklogStarted", ["move-logged-worklog.ts"]],
    // 207: xoá worklog chỉ ở use case hoàn tác lần tự log.
    ["deleteWorklog", ["undo-auto-log.ts"]],
    // 093b D-11: kiểm ticket bộ rule là file application thứ hai được đọc ticket; 201: title cho bảng nháp là file thứ ba; 207: hoàn tác hỏi ticket còn xem được không.
    ["readIssue", ["check-rule-tickets.ts", "preview-log-batch.ts", "read-ticket-titles.ts", "undo-auto-log.ts"]],
  ] as const)("L17 (096 AC-14, 093b AC-18) %s trong application chỉ ở %j, với PAT lấy qua JiraCredentials.forUser; ngoài application chỉ adapter/fake/contract", (method, fileList) => {
    const call = new RegExp(`\\.${method}\\s*\\(`);
    expect(nonTest.filter((p) => inDir(p, APP) && call.test(read(p))).sort()).toEqual(fileList.map((f) => `${APP}/${f}`));
    for (const file of fileList) {
      const src = read(`${APP}/${file}`);
      expect(src, file).toMatch(/credentials\.forUser\(/);
      expect(src, file).toMatch(new RegExp(`${method}\\(credential\\.baseUrl, credential\\.token,`));
      expect(src, file).not.toMatch(/cipher|patOf\(|settings\./);
    }
    const outside = codeFiles.map(rel).filter((p) => !isTest(p) && !inDir(p, APP) && call.test(read(p)));
    expect(
      outside.filter(
        (p) => p !== JIRA_WATCH && !p.startsWith(`${TOOL}/shared/ports/testing/`) && !p.startsWith(`${TOOL}/test-harness/`) && p !== `${TOOL}/contexts/worklog/infrastructure/jira-http/http-jira-gateway.ts`,
      ),
    ).toEqual([]);
  });

  it("L17 (221) lớp bọc báo lỗi của cổng Jira không log, không đọc token, và chỉ composition root dùng", () => {
    expect(read(JIRA_WATCH)).not.toMatch(/\blog\(|cipher|patOf\(|settings\./);
    expect(codeFiles.map(rel).filter((p) => !isTest(p) && p !== JIRA_WATCH && /watchJiraErrors/.test(read(p)))).toEqual(["composition-root.ts"]);
  });

  it("L17 (206, ADR-0077 mục 5) một đường ghi worklog: addWorklog chỉ ở draft-batch-writer.ts, chỉ log tay và tự log gọi nó, cả hai qua LogBatchGate; tự log không dùng JiraReadCache", () => {
    // Lớp bọc báo lỗi (221) chỉ chuyển tiếp cùng lời gọi, không tự ghi.
    const adds = codeFiles.map(rel).filter((p) => !isTest(p) && p !== JIRA_WATCH && /\.addWorklog\s*\(/.test(read(p)) && !p.startsWith(`${TOOL}/shared/ports/testing/`) && !p.startsWith(`${TOOL}/test-harness/`));
    expect(adds).toEqual([`${APP}/draft-batch-writer.ts`]);
    const src = read(`${APP}/draft-batch-writer.ts`);
    expect(src).toMatch(/addWorklog\(credential\.baseUrl, credential\.token,/);
    expect(src).not.toMatch(/cipher|patOf\(|settings\./);
    const callers = nonTest.filter((p) => /\bwriter\.write\s*\(/.test(read(p))).sort();
    expect(callers).toEqual([`${APP}/log-draft-batch.ts`, `${APP}/run-auto-log.ts`]);
    for (const caller of callers) expect(read(caller), caller).toMatch(/gate\.tryEnter\(/);
    expect(read(`${APP}/run-auto-log.ts`)).not.toMatch(/import .*jira-read-cache/);
  });

  it.each([
    [
      "draft-batch-writer.ts",
      ["`[worklog] LOG_BATCH user=<v> lines=<v> logged=<v> failed=<v> uncertain=<v> skipped=<v> stopped=<v> verify=<v> aiLines=<v> keptTicket=<v> g2s=<v> examples=<v> ms=<v> by=<v>`"],
    ],
    ["run-auto-log.ts", ["`[worklog] AUTO_LOG_FAIL internal user=<v>`", "`[worklog] AUTO_LOG_RUN user=<v> outcome=<v> logged=<v> left=<v> uncertain=<v> guessed=<v> stopped=<v> late=<v>`"]],
    ["undo-auto-log.ts", ["`[worklog] AUTO_LOG_UNDO user=<v> lines=<v> undone=<v> kept=<v> failed=<v> uncertain=<v> skipped=<v> stopped=<v> ms=<v>`"]],
    ["auto-log-schedule.ts", ["`[worklog] AUTO_LOG user=<v> enabled=off`", "`[worklog] AUTO_LOG user=<v> enabled=on weekdays=<v>`"]],
  ])("L17 (096 D-11, AC-14, 205) dòng [worklog] ở %s chỉ mang số đếm, mã, thời gian", (file, expected) => {
    expect([...read(`${APP}/${file}`).matchAll(/`\[worklog\] [A-Z_]+ [^`]*`/g)].map((m) => m[0].replace(/\$\{[^}]+\}/g, "<v>"))).toEqual(expected);
  });

  it("L17 (096 D-11, 205) dòng [worklog] chỉ ghi ở các file trên", () => {
    const writers = files.filter((p) => !isTest(p) && /`\[worklog\] [A-Z_]+ /.test(read(p)));
    expect(writers).toEqual([`${APP}/auto-log-schedule.ts`, `${APP}/draft-batch-writer.ts`, `${APP}/run-auto-log.ts`, `${APP}/undo-auto-log.ts`]);
  });

  it("L17 (091 AC-18) ReadWorklogCalendar đọc Jira chỉ qua ReadMyWorklogs.range: không import cổng Jira, không dùng token hay cipher", () => {
    const file = `${APP}/read-worklog-calendar.ts`;
    const imports = edges.filter((e) => e.from === file).map((e) => e.to);
    expect(imports).not.toContain(PORT);
    expect(imports.filter((t) => inDir(t, `${TOOL}/shared/ports`) || inDir(t, `${TOOL}/test-harness`) || inDir(t, "shared/infrastructure"))).toEqual([]);
    const src = read(file);
    expect(src).toMatch(/readMyWorklogs\.range\(/);
    expect(src).not.toMatch(/\.listWorklogs\s*\(|\.whoAmI\s*\(|\.token\b|cipher|patOf\(/);
  });

  it("L17 (092 AC-16) ShortDayTracker đọc Jira chỉ qua ReadMyWorklogs.range: không import cổng Jira, không dùng token hay cipher", () => {
    const file = `${APP}/short-day-tracker.ts`;
    const imports = edges.filter((e) => e.from === file).map((e) => e.to);
    expect(imports).not.toContain(PORT);
    expect(imports.filter((t) => inDir(t, `${TOOL}/shared/ports`) || inDir(t, `${TOOL}/test-harness`) || inDir(t, "shared/infrastructure"))).toEqual([]);
    const src = read(file);
    expect(src).toMatch(/readMyWorklogs\.range\(/);
    expect(src).not.toMatch(/\.listWorklogs\s*\(|\.whoAmI\s*\(|\.token\b|cipher|patOf\(/);
  });

  it("L17 (093b AC-18, D-11) CheckRuleTickets chỉ đọc ticket: bộ rule qua RuleSetVersionReader, không gọi listWorklogs/whoAmI/addWorklog, không /rest/api/, không nhánh theo loại Jira, không cipher", () => {
    const file = `${APP}/check-rule-tickets.ts`;
    const src = read(file);
    expect(src).toMatch(/ruleSets\.of\(/);
    expect(src).not.toMatch(/\.listWorklogs\s*\(|\.whoAmI\s*\(|\.addWorklog\s*\(/);
    for (const banned of ["/rest/api/", "flavor", "cipher"]) expect(src, banned).not.toContain(banned);
    const imports = edges.filter((e) => e.from === file).map((e) => e.to);
    expect(imports).toContain(`${APP}/rule-set-version-reader.port.ts`);
    expect(imports.filter((t) => inDir(t, `${TOOL}/contexts/logging-rules`) || inDir(t, `${TOOL}/test-harness`) || inDir(t, "shared/infrastructure") || inDir(t, `${TOOL}/contexts/worklog/infrastructure`))).toEqual([]);
  });

  it("L17 (201 AC-7) ReadTicketTitles chỉ đọc ticket: không đụng nháp, không gọi AI, không gọi listWorklogs/whoAmI/addWorklog, không nhánh theo loại Jira", () => {
    const file = `${APP}/read-ticket-titles.ts`;
    const src = read(file);
    expect(src).not.toMatch(/\.listWorklogs\s*\(|\.whoAmI\s*\(|\.addWorklog\s*\(/);
    for (const banned of ["/rest/api/", "flavor", "cipher"]) expect(src, banned).not.toContain(banned);
    const imports = edges.filter((e) => e.from === file).map((e) => e.to);
    for (const port of ["draft-repository.port.ts", "draft-assistant-ai.port.ts"]) expect(imports, port).not.toContain(`${APP}/${port}`);
    expect(imports.filter((t) => inDir(t, `${TOOL}/test-harness`) || inDir(t, "shared/infrastructure") || inDir(t, `${TOOL}/contexts/worklog/infrastructure`))).toEqual([]);
  });

  it("L17 (097 AC-7) PreviewLogBatch đọc worklog đã có chỉ qua ReadMyWorklogs.range: không gọi listWorklogs, không dùng cipher", () => {
    const src = read(`${APP}/preview-log-batch.ts`);
    expect(src).toMatch(/myWorklogs\.range\(/);
    expect(src).not.toMatch(/\.listWorklogs\s*\(|\.whoAmI\s*\(|cipher|patOf\(/);
    const imports = edges.filter((e) => e.from === `${APP}/preview-log-batch.ts`).map((e) => e.to);
    expect(imports.filter((t) => inDir(t, `${TOOL}/test-harness`) || inDir(t, "shared/infrastructure"))).toEqual([]);
  });

  // ---- 102 (ADR-0047) D-13: biến thể Jira Cloud tự chứa sau cổng ----
  const WORKLOG_CTX = `${TOOL}/contexts/worklog`;
  const JIRA_HTTP = `${WORKLOG_CTX}/infrastructure/jira-http`;

  it("L17 (102 D-13) chuỗi /rest/api/ không có trong domain, application, http, test-harness của Worklog (code không phải test)", () => {
    const layers = [`${WORKLOG_CTX}/domain`, `${WORKLOG_CTX}/application`, `${TOOL}/http`, `${TOOL}/test-harness`];
    expect(nonTest.filter((p) => layers.some((d) => inDir(p, d))).length).toBeGreaterThan(5);
    expect(nonTest.filter((p) => layers.some((d) => inDir(p, d)) && read(p).includes("/rest/api/"))).toEqual([]);
  });

  it("L17 (102 D-13) dựng header Basic và ADF chỉ trong infrastructure/jira-http/**", () => {
    const basic = /["'`]Basic\s/;
    const adf = /hardBreak|type:\s*["']doc["']/;
    // Contract dùng chung (shared/ports/testing/) chỉ tìm chuỗi "Basic " để chắc lỗi không lộ header; nó là phụ trợ test, không dựng header.
    const allowed = (p: string): boolean => inDir(p, JIRA_HTTP) || inDir(p, `${TOOL}/shared/ports/testing`);
    expect(nonTest.filter((p) => basic.test(read(p)) && !allowed(p))).toEqual([]);
    expect(nonTest.filter((p) => adf.test(read(p)) && !inDir(p, JIRA_HTTP))).toEqual([]);
    expect(nonTest.filter((p) => inDir(p, JIRA_HTTP) && basic.test(read(p))).length).toBeGreaterThan(0);
  });

  it("L17 (102 D-13) gói bí mật jira/cloud chỉ mở ở JiraCredentials (khai loại ở jira-pat-seal.ts, niêm phong ở jira-connection.ts); email/apiToken không đọc ở application ngoài hai file đó", () => {
    const usesCloudKind = nonTest.filter((p) => /\bjiraCloudContext\b|\bJIRA_CLOUD_KIND\b/.test(read(p))).sort();
    expect(usesCloudKind).toEqual([`${APP}/jira-connection.ts`, `${APP}/jira-credentials.ts`, `${APP}/jira-pat-seal.ts`]);
    const decodes = nonTest.filter((p) => /decodeJiraCloudSecret\s*\(/.test(read(p)) && !inDir(p, `${WORKLOG_CTX}/domain`));
    expect(decodes).toEqual([`${APP}/jira-credentials.ts`]);
    // jira-connection.ts đọc email/apiToken của thân người dùng vừa gửi để parse và niêm phong; không đọc lại từ một JiraCloudAuth hay JiraCredential.
    const readers = nonTest.filter((p) => inDir(p, APP) && /\.(email|apiToken)\b/.test(read(p))).sort();
    expect(readers).toEqual([`${APP}/jira-connection.ts`, `${APP}/jira-credentials.ts`]);
    expect(read(`${APP}/jira-connection.ts`)).not.toMatch(/\b(auth|credential(\.token)?)\.(email|apiToken)\b|cipher\.open/);
  });

  // ---- 093 (ADR-0045): context Logging Rules ----
  const RULES = `${TOOL}/contexts/logging-rules`;
  const WORKLOG = `${TOOL}/contexts/worklog`;

  it("L17 (093 AC-13) logging-rules và worklog (code không phải test) không import nhau", () => {
    expect(files.filter((p) => inDir(p, RULES)).length).toBeGreaterThan(5);
    const bad = edges.filter((e) => !isTest(e.from) && ((inDir(e.from, RULES) && inDir(e.to, WORKLOG)) || (inDir(e.from, WORKLOG) && inDir(e.to, RULES))));
    expect(bad.map((e) => `${e.from} → ${e.to}`)).toEqual([]);
  });

  it("L17 (093 AC-13, 093b AC-18) logging-rules (kể cả test) không import cổng Jira, không nhắc tới JiraGateway (Logging Rules không gọi Jira; kiểm ticket ở Worklog, 093b)", () => {
    const rulesFiles = files.filter((p) => inDir(p, RULES));
    expect(edges.filter((e) => inDir(e.from, RULES) && (e.to === PORT || inDir(e.to, `${TOOL}/shared/ports`))).map((e) => `${e.from} → ${e.to}`)).toEqual([]);
    expect(rulesFiles.filter((p) => /\bJiraGateway\b/.test(read(p)))).toEqual([]);
  });

  it("L17 (093 AC-13) RuleSetRepository chỉ khai báo ở application của Logging Rules; chỉ cài bởi SqliteRuleSetRepository ở infrastructure của Logging Rules; chỉ composition root dựng", () => {
    const declared = codeFiles.map(rel).filter((p) => /(^|\n)\s*(export\s+)?(interface\s+RuleSetRepository\b|type\s+RuleSetRepository\s*=|class\s+RuleSetRepository\b)/.test(read(p)));
    expect(declared).toEqual([`${RULES}/application/rule-set-repository.port.ts`]);
    const impls = codeFiles
      .map(rel)
      .filter((p) => !isTest(p))
      .flatMap((p) => [...read(p).matchAll(/class\s+(\w+)\s+implements\s+[^{]*\bRuleSetRepository\b/g)].map((m) => `${p}: ${m[1] ?? ""}`));
    expect(impls).toEqual([`${RULES}/infrastructure/sqlite-rule-set-repository.ts: SqliteRuleSetRepository`]);
    const builders = codeFiles.map(rel).filter((p) => !isTest(p) && /new\s+SqliteRuleSetRepository\s*\(/.test(read(p)));
    expect(builders.filter((p) => p !== "composition-root.ts")).toEqual([]);
  });

  it.each([
    ["DraftRepository", "draft-repository.port.ts", "sqlite-draft-repository.ts", "SqliteDraftRepository"],
    ["ChatRepository", "chat-repository.port.ts", "sqlite-chat-repository.ts", "SqliteChatRepository"],
    ["LoggedWorklogRepository", "logged-worklog-repository.port.ts", "sqlite-logged-worklog-repository.ts", "SqliteLoggedWorklogRepository"],
    ["EditExampleRepository", "edit-example-repository.port.ts", "sqlite-edit-example-repository.ts", "SqliteEditExampleRepository"],
    ["AutoLogScheduleRepository", "auto-log-schedule-repository.port.ts", "sqlite-auto-log-schedule-repository.ts", "SqliteAutoLogScheduleRepository"],
    ["AutoLogRunRepository", "auto-log-run-repository.port.ts", "sqlite-auto-log-run-repository.ts", "SqliteAutoLogRunRepository"],
  ])("L17 (095 AC-14, 096 AC-14, 099 AC-11) %s chỉ khai báo ở application của Worklog; chỉ cài ở infrastructure của Worklog; chỉ composition root dựng", (name, port, implFile, implClass) => {
    const declared = codeFiles.map(rel).filter((p) => new RegExp(`(^|\\n)\\s*(export\\s+)?(interface\\s+${name}\\b|type\\s+${name}\\s*=|class\\s+${name}\\b)`).test(read(p)));
    expect(declared).toEqual([`${APP}/${port}`]);
    const impls = codeFiles
      .map(rel)
      .filter((p) => !isTest(p))
      .flatMap((p) => [...read(p).matchAll(new RegExp(`class\\s+(\\w+)\\s+implements\\s+[^{]*\\b${name}\\b`, "g"))].map((m) => `${p}: ${m[1] ?? ""}`));
    expect(impls).toEqual([`${TOOL}/contexts/worklog/infrastructure/${implFile}: ${implClass}`]);
    const builders = codeFiles.map(rel).filter((p) => !isTest(p) && new RegExp(`new\\s+${implClass}\\s*\\(`).test(read(p)));
    expect(builders.filter((p) => p !== "composition-root.ts")).toEqual([]);
  });

  it("L17 (205, ADR-0077) JiraReadCache chỉ phục vụ nhìn trước: hộp xác nhận và lần ghi thật luôn đọc Jira; nhìn trước không gọi thẳng cổng Jira", () => {
    const users = nonTest.filter((p) => inDir(p, APP) && /\bJiraReadCache\b/.test(read(p))).sort();
    expect(users).toEqual(["jira-read-cache.ts", "preview-auto-log.ts", "read-my-worklogs.ts", "read-ticket-titles.ts"].map((f) => `${APP}/${f}`));
    expect(read(`${APP}/preview-auto-log.ts`)).not.toMatch(/JiraGateway|gateway/);
  });

  it("L17 (095 AC-15, ADR-0046) DraftAssistantAi, ActiveRuleSetReader chỉ khai báo ở application của Worklog; không lớp nào trong tool cài chúng (adapter ở composition root); Worklog không import Logging Rules hay Kho bí mật AI", () => {
    for (const [name, port] of [
      ["DraftAssistantAi", "draft-assistant-ai.port.ts"],
      ["ActiveRuleSetReader", "active-rule-set-reader.port.ts"],
      ["RuleSetVersionReader", "rule-set-version-reader.port.ts"],
    ] as const) {
      const declared = codeFiles.map(rel).filter((p) => new RegExp(`(^|\\n)\\s*(export\\s+)?(interface\\s+${name}\\b|type\\s+${name}\\s*=|class\\s+${name}\\b)`).test(read(p)));
      expect(declared).toEqual([`${APP}/${port}`]);
      const impls = files.filter((p) => !isTest(p) && new RegExp(`implements\\s+[^{]*\\b${name}\\b`).test(read(p)));
      expect(impls).toEqual([]);
    }
    const draftFiles = ["send-chat-message.ts", "save-draft-day.ts", "chat-thread.ts", "draft-views.ts"].map((f) => `${APP}/${f}`);
    const bad = edges.filter((e) => draftFiles.includes(e.from) && (inDir(e.to, RULES) || inDir(e.to, "contexts/ai-secrets") || e.to.endsWith("jira-gateway.port.ts")));
    expect(bad.map((e) => `${e.from} → ${e.to}`)).toEqual([]);
  });

  it("L17 (095 D-8, 101 D-6, 098 D-5, 114 D-5) dòng [worklog-ai] chỉ ghi ở send-chat-message.ts (TURN) và review-instruction.ts (REVIEW), chỉ mang mã, số đếm và nguồn key", () => {
    const writers = files.filter((p) => !isTest(p) && read(p).includes("[worklog-ai]"));
    expect(writers.sort()).toEqual([`${RULES}/application/review-instruction.ts`, `${APP}/send-chat-message.ts`].sort());
    const reviewSrc = read(`${RULES}/application/review-instruction.ts`);
    const review = [...reviewSrc.matchAll(/`\[worklog-ai\] [A-Z]+ [^`]*`/g)].map((m) => m[0].replace(/\$\{key\}/g, "<key>").replace(/\$\{[^}]+\}/g, "<v>"));
    expect(review.sort()).toEqual(
      [
        "`[worklog-ai] REVIEW user=<v> failed=error ms=<v><key>`",
        "`[worklog-ai] REVIEW user=<v> failed=<v> ms=<v><key>`",
        "`[worklog-ai] REVIEW user=<v> findings=<v> rewrite=<v> ms=<v><key>`",
      ].sort(),
    );
    // (114) Hậu tố nguồn key: rỗng hoặc ` key=user|app` (kiểu `AiKeySource` của port), không gì khác.
    expect([...reviewSrc.matchAll(/\bkey = (call[^;]*);/g)].map((m) => m[1])).toEqual(['call.keySource === undefined ? "" : ` key=${call.keySource}`']);
    const chatSrc = read(`${APP}/send-chat-message.ts`);
    const templates = [...chatSrc.matchAll(/`\[worklog-ai\] TURN user=[^`]*`/g)].map((m) => m[0].replace(/\$\{keyOf\(counter\)\}/g, "<key>").replace(/\$\{[^}]+\}/g, "<v>"));
    expect(templates.sort()).toEqual(
      [
        "`[worklog-ai] TURN user=<v> failed=<v> ms=<v><key>`",
        "`[worklog-ai] TURN user=<v> failed=error ms=<v><key>`",
        "`[worklog-ai] TURN user=<v> kind=<v> ops=<v> ex=<v> ms=<v><key>`",
        "`[worklog-ai] TURN user=<v> kind=question q=<v> status=<v> ex=<v> ms=<v><key>`",
      ].sort(),
    );
    expect(chatSrc).toContain('const keyOf = (counter: TurnCounter): string => (counter.keySource === undefined ? "" : ` key=${counter.keySource}`);');
  });

  it("L17 (101 AC-11) chat-question.ts thuần (chỉ import domain của Worklog); answer-question.ts chỉ dùng domain + port của Worklog, đọc Jira chỉ qua ReadMyWorklogs.range", () => {
    const domainFile = `${WORKLOG}/domain/chat-question.ts`;
    const domainImports = edges.filter((e) => e.from === domainFile).map((e) => e.to);
    expect(domainImports.length).toBeGreaterThan(0);
    expect(domainImports.filter((t) => !inDir(t, `${WORKLOG}/domain`))).toEqual([]);
    const appFile = `${APP}/answer-question.ts`;
    const appImports = edges.filter((e) => e.from === appFile).map((e) => e.to);
    expect(appImports.filter((t) => !inDir(t, `${WORKLOG}/domain`) && !inDir(t, APP) && t !== "shared/ports/clock.port.ts")).toEqual([]);
    expect(appImports.filter((t) => inDir(t, APP)).every((t) => t.endsWith(".port.ts") || t === `${APP}/read-my-worklogs.ts`)).toBe(true);
    const src = read(appFile);
    expect(src).toMatch(/worklogs\.range\(/);
    expect(src).not.toMatch(/\.listWorklogs\s*\(|\.whoAmI\s*\(|\.token\b|cipher|patOf\(|\.log\(/);
    const bad = edges.filter((e) => (e.from === domainFile || e.from === appFile) && (inDir(e.to, RULES) || inDir(e.to, "contexts/ai-secrets") || e.to.startsWith("@app/ai-core")));
    expect(bad.map((e) => `${e.from} → ${e.to}`)).toEqual([]);
  });

  it("L17 (094 AC-9, AC-11; 098 D-5) logging-rules (code không phải test) không ghi log, không phát event: nội dung, instruction, tên bộ là dữ liệu công ty; ngoại lệ duy nhất là dòng [worklog-ai] REVIEW (chỉ mã/số) của review-instruction.ts", () => {
    const rulesCode = files.filter((p) => inDir(p, RULES) && !isTest(p));
    expect(rulesCode.length).toBeGreaterThan(10);
    expect(rulesCode.filter((p) => /DomainEventPublisher|\.publish\(|\bconsole\./.test(read(p)))).toEqual([]);
    expect(rulesCode.filter((p) => /\blog\(|\.log\b|\breadonly\s+log\s*:/.test(read(p)))).toEqual([`${RULES}/application/review-instruction.ts`]);
    const calls = [...read(`${RULES}/application/review-instruction.ts`).matchAll(/\.log\(([^;]*)\);/g)].map((m) => m[1] ?? "");
    expect(calls.length).toBeGreaterThan(0);
    expect(calls.every((c) => c.startsWith("`[worklog-ai] REVIEW user="))).toBe(true);
  });

  it("L17 (098 AC-10) instruction-review.ts thuần (chỉ import domain của Logging Rules); review-instruction.ts chỉ dùng domain + port của Logging Rules; logging-rules (kể cả test) không import Kho bí mật AI", () => {
    const domainFile = `${RULES}/domain/instruction-review.ts`;
    const domainImports = edges.filter((e) => e.from === domainFile).map((e) => e.to);
    expect(domainImports.length).toBeGreaterThan(0);
    expect(domainImports.filter((t) => !inDir(t, `${RULES}/domain`))).toEqual([]);
    const appFile = `${RULES}/application/review-instruction.ts`;
    const appImports = edges.filter((e) => e.from === appFile).map((e) => e.to);
    expect(appImports.filter((t) => !inDir(t, `${RULES}/domain`) && t !== `${RULES}/application/instruction-review-ai.port.ts`)).toEqual([]);
    expect(edges.filter((e) => inDir(e.from, RULES) && inDir(e.to, "contexts/ai-secrets")).map((e) => `${e.from} → ${e.to}`)).toEqual([]);
    const declared = codeFiles.map(rel).filter((p) => /(^|\n)\s*(export\s+)?(interface\s+InstructionReviewAi\b|type\s+InstructionReviewAi\s*=|class\s+InstructionReviewAi\b)/.test(read(p)));
    expect(declared).toEqual([`${RULES}/application/instruction-review-ai.port.ts`]);
    expect(files.filter((p) => !isTest(p) && /implements\s+[^{]*\bInstructionReviewAi\b/.test(read(p)))).toEqual([]);
  });

  it("L17 (100 AC-10) ShareOwnerDirectory chỉ khai báo ở application của Logging Rules; không lớp nào cài nó (adapter ở composition root); logging-rules (kể cả test) không import Identity", () => {
    const declared = codeFiles.map(rel).filter((p) => /(^|\n)\s*(export\s+)?(interface\s+ShareOwnerDirectory\b|type\s+ShareOwnerDirectory\s*=|class\s+ShareOwnerDirectory\b)/.test(read(p)));
    expect(declared).toEqual([`${RULES}/application/share-owner-directory.port.ts`]);
    expect(codeFiles.map(rel).filter((p) => !isTest(p) && /implements\s+[^{]*\bShareOwnerDirectory\b/.test(read(p)))).toEqual([]);
    expect(read("composition-root.ts")).toMatch(/function shareOwnerDirectoryOf\(/);
    expect(edges.filter((e) => inDir(e.from, RULES) && inDir(e.to, "contexts/identity-access")).map((e) => `${e.from} → ${e.to}`)).toEqual([]);
  });
});

describe("luật bộ chọn engine của job dịch (071)", () => {
  const DIR = "tools/translator/contexts/translation";
  const files = codeFiles.filter((f) => inDir(rel(f), DIR) && !isTest(rel(f)));
  const specs = files.flatMap((f) => extractSpecifiers(readFileSync(f, "utf8")).map((s) => ({ from: rel(f), spec: s, to: s.startsWith(".") ? rel(path.resolve(path.dirname(f), s)) : s })));

  it("L14 Translation phía app (không phải test) không import Kho bí mật AI, provider phía API (@app/ai-core/anthropic-api, @anthropic-ai/sdk); provider chỉ dựng ở composition root", () => {
    expect(files.length).toBeGreaterThan(10);
    const bad = specs.filter((x) => inDir(x.to, "contexts/ai-secrets") || /^@anthropic-ai\/sdk(\/|$)/.test(x.to) || x.to === "@app/ai-core/anthropic-api" || x.to === "composition-root.ts");
    expect(bad.map((x) => `${x.from} → ${x.spec}`)).toEqual([]);
  });

  it("L14 không pass rỗng: worker dùng port bộ chọn engine; apiEngineVersion nằm ở domain của Translation", () => {
    expect(specs.filter((x) => x.to === `${DIR}/application/translation-engine-selector.port.ts`).map((x) => x.from)).toContain(`${DIR}/application/translation-worker.ts`);
    expect(existsSync(path.join(SRC, DIR, "domain/engine-version.ts"))).toBe(true);
  });
});

describe("luật DDD trong context và read model (L7-L10)", () => {
  it("L7 domain/ không import application/, infrastructure/, domain context khác, shared/infrastructure, queries/, http/, test-harness/", () => {
    expect(
      violations((from, to) => {
        const f = contextOf(from);
        if (f?.layer !== "domain") return false;
        const t = contextOf(to);
        if (t && (t.layer !== "domain" || t.id !== f.id)) return true;
        return inDir(to, "shared/infrastructure") || /(^|\/)(queries|http|test-harness)\//.test(to);
      }),
    ).toEqual([]);
  });

  it("ngoại lệ L1 của domain-event.ts chỉ gồm `import type`", () => {
    const lines = readFileSync(path.join(SRC, L1_EXCEPTION_FROM), "utf8").split("\n").filter((l) => l.includes(L1_EXCEPTION_TO_PREFIX));
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.filter((l) => !l.startsWith("import type "))).toEqual([]);
  });

  // L8, L9 chỉ áp cho file không phải test: test tích hợp của use case/adapter được dựng sqlite thật và đọc chéo context để seed dữ liệu.
  it("L8 application/ (không phải test) không import infrastructure/ và không import context khác", () => {
    expect(
      violations((from, to) => {
        const f = contextOf(from);
        if (f?.layer !== "application" || isTest(from)) return false;
        const t = contextOf(to);
        return isInfrastructure(to) || (t !== undefined && t.id !== f.id);
      }),
    ).toEqual([]);
  });

  it("L9 context (không phải test) không import context khác, trừ infrastructure/ -> <C2>/application/*.port.ts (port đọc)", () => {
    expect(
      violations((from, to) => {
        const f = contextOf(from);
        const t = contextOf(to);
        if (!f || !t || f.id === t.id || isTest(from)) return false;
        const readPort = f.layer === "infrastructure" && t.layer === "application" && /\.port\.ts$/.test(to);
        return !readPort;
      }),
    ).toEqual([]);
  });

  it("L10 queries/ (không phải test) không import infrastructure/ của context", () => {
    expect(violations((from, to) => /^(tools\/[^/]+\/)?queries\//.test(from) && !isTest(from) && contextOf(to)?.layer === "infrastructure")).toEqual([]);
  });

  // 029: `contexts/` gốc là chỗ của context nền tảng (identity-access); chỉ context nền tảng đã khai báo mới được nằm ở đây.
  const PLATFORM_CONTEXTS = ["identity-access", "ai-secrets", "whats-new", "monitoring", "messaging"];
  it("L12 không còn file nào ở queries/ gốc; contexts/ gốc chỉ chứa context nền tảng đã khai báo", () => {
    expect(codeFiles.map(rel).filter((p) => inDir(p, "queries") || (inDir(p, "contexts") && !PLATFORM_CONTEXTS.some((c) => inDir(p, `contexts/${c}`))))).toEqual([]);
  });
});

describe("luật context Có gì mới (122, AC-10; L18)", () => {
  const CTX = "contexts/whats-new";
  const files = codeFiles.filter((f) => inDir(rel(f), CTX));
  const specs = files.flatMap((f) =>
    extractSpecifiers(readFileSync(f, "utf8")).map((s) => ({ from: rel(f), spec: s, to: s.startsWith(".") ? rel(path.resolve(path.dirname(f), s)) : s })),
  );

  it("L18 context nằm ở contexts/ gốc, có domain/ và infrastructure/, có trong PLATFORM_CONTEXTS (L12)", () => {
    expect(existsSync(path.join(SRC, CTX, "domain"))).toBe(true);
    expect(existsSync(path.join(SRC, CTX, "infrastructure"))).toBe(true);
    expect(readFileSync(fileURLToPath(import.meta.url), "utf8")).toMatch(/const PLATFORM_CONTEXTS = \[[^\]]*"whats-new"/);
  });

  it("L18 domain/ chỉ import file trong domain/ của chính nó (không zod, node:*, gói ngoài); test chỉ thêm vitest", () => {
    const domain = specs.filter((x) => inDir(x.from, `${CTX}/domain`));
    expect(domain.length).toBeGreaterThan(0);
    const allowed = (x: { from: string; spec: string; to: string }): boolean =>
      (x.spec.startsWith(".") && inDir(x.to, `${CTX}/domain`)) || (isTest(x.from) && x.spec === "vitest");
    expect(domain.filter((x) => !allowed(x)).map((x) => `${x.from} → ${x.spec}`)).toEqual([]);
  });

  it("L18 không pass rỗng: domain có kiểu, từ cấm, quy tắc chưa phát hành; luật mục dùng danh sách từ cấm", () => {
    for (const f of ["whats-new.ts", "forbidden-terms.ts", "release-rules.ts"]) expect(existsSync(path.join(SRC, CTX, "domain", f))).toBe(true);
    expect(specs.filter((x) => x.to === `${CTX}/domain/forbidden-terms.ts`).map((x) => x.from)).toContain(`${CTX}/domain/whats-new.ts`);
  });

  it("L18 whats-new (kể cả test) không import tools/, server/, test-harness/, context khác", () => {
    expect(files.length).toBeGreaterThan(5);
    const bad = specs.filter((x) => {
      if (!x.spec.startsWith(".")) return false;
      const t = contextOf(x.to);
      return inDir(x.to, "tools") || inDir(x.to, "server") || /(^|\/)test-harness\//.test(x.to) || (t !== undefined && t.id !== CTX) || (inDir(x.to, "contexts") && !inDir(x.to, CTX));
    });
    expect(bad.map((x) => `${x.from} → ${x.spec}`)).toEqual([]);
  });

  const readSrc = (p: string): string => readFileSync(path.join(SRC, p), "utf8");

  it("L18 (125 AC-14) application/ (không phải test) chỉ import domain/ và application/ của chính nó và shared/ports/ (không infrastructure/, Identity, server/, gói ngoài)", () => {
    const app = specs.filter((x) => inDir(x.from, `${CTX}/application`) && !isTest(x.from));
    expect(app.length).toBeGreaterThan(0);
    const allowed = (x: { spec: string; to: string }): boolean =>
      x.spec.startsWith(".") && (inDir(x.to, `${CTX}/domain`) || inDir(x.to, `${CTX}/application`) || inDir(x.to, "shared/ports"));
    expect(app.filter((x) => !allowed(x)).map((x) => `${x.from} → ${x.spec}`)).toEqual([]);
    // Không pass rỗng: use case đánh dấu dùng UnitOfWork của shared/ports.
    expect(app.map((x) => x.to)).toContain("shared/ports/unit-of-work.port.ts");
  });

  it("L18 (125 AC-14) WhatsNewSeenRepository chỉ khai báo ở application của whats-new; chỉ SqliteWhatsNewSeenRepository cài; chỉ composition-root.ts dựng", () => {
    const declared = codeFiles.map(rel).filter((p) => /(^|\n)\s*(export\s+)?(interface\s+WhatsNewSeenRepository\b|type\s+WhatsNewSeenRepository\s*=|class\s+WhatsNewSeenRepository\b)/.test(readSrc(p)));
    expect(declared).toEqual([`${CTX}/application/whats-new-seen-repository.port.ts`]);
    const impls = codeFiles
      .map(rel)
      .filter((p) => !isTest(p))
      .flatMap((p) => [...readSrc(p).matchAll(/class\s+(\w+)\s+implements\s+[^{]*\bWhatsNewSeenRepository\b/g)].map((m) => `${p}: ${m[1] ?? ""}`));
    expect(impls).toEqual([`${CTX}/infrastructure/sqlite-whats-new-seen-repository.ts: SqliteWhatsNewSeenRepository`]);
    const builders = codeFiles.map(rel).filter((p) => !isTest(p) && /new\s+SqliteWhatsNewSeenRepository\s*\(/.test(readSrc(p)));
    expect(builders).toEqual(["composition-root.ts"]);
  });

  it("L18 (125 AC-10, D-9) ngoài migration và test, chỉ infrastructure/sqlite-whats-new-seen-repository.ts nhắc \"whats_new_seen\" (không pass rỗng)", () => {
    const mentions = codeFiles.map(rel).filter((p) => !isTest(p) && readSrc(p).includes("whats_new_seen"));
    expect(mentions).toEqual([`${CTX}/infrastructure/sqlite-whats-new-seen-repository.ts`]);
    const migrations = readdirSync(path.join(SRC, "shared/infrastructure/sqlite/migrations")).filter((n) => readSrc(`shared/infrastructure/sqlite/migrations/${n}`).includes("whats_new_seen"));
    expect(migrations).toEqual(["0040-whats-new-seen.sql"]);
  });

  it("L18 test toàn repo scripts/whats-new chỉ gọi hàm export của context (và WHATS_NEW_TOOLS của tool-catalog), không tự viết luật", () => {
    const dir = path.join(REPO_ROOT, "scripts/whats-new");
    const scriptFiles = readdirSync(dir).filter((n) => n.endsWith(".ts")).map((n) => path.join(dir, n));
    const fromRepo = (abs: string): string => path.relative(REPO_ROOT, abs).split(path.sep).join("/");
    const scriptSpecs = scriptFiles.flatMap((f) =>
      extractSpecifiers(readFileSync(f, "utf8")).map((s) => ({ from: fromRepo(f), spec: s, to: s.startsWith(".") ? fromRepo(path.resolve(path.dirname(f), s)) : s })),
    );
    const allowed = (x: { spec: string; to: string }): boolean =>
      x.spec.startsWith(".")
        ? inDir(x.to, `apps/app/src/${CTX}`) || x.to === "apps/app/src/server/tool-catalog.ts"
        : x.spec === "vitest" || x.spec.startsWith("node:");
    expect(scriptSpecs.filter((x) => !allowed(x)).map((x) => `${x.from} → ${x.spec}`)).toEqual([]);
    expect(scriptSpecs.map((x) => x.to)).toEqual(expect.arrayContaining([`apps/app/src/${CTX}/infrastructure/whats-new-files.ts`, "apps/app/src/server/tool-catalog.ts"]));
    const own = scriptFiles.map((f) => readFileSync(f, "utf8")).join("\n");
    expect(own).not.toMatch(/\bz\.|new RegExp\(|FORBIDDEN/);
  });
});

describe("script package.json gốc (AC-7)", () => {
  const pkg = JSON.parse(readFileSync(path.join(REPO_ROOT, "package.json"), "utf8")) as { scripts: Record<string, string> };

  it("mọi script dạng `tsx <đường dẫn>` trỏ tới file tồn tại", () => {
    const tsxScripts = Object.entries(pkg.scripts).filter(([, cmd]) => /^tsx\s+\S+/.test(cmd));
    expect(tsxScripts.map(([name]) => name)).toEqual(expect.arrayContaining(["translate-issue", "translate-parity", "github-check", "toast-check", "service"]));
    const missing = tsxScripts.filter(([, cmd]) => !existsSync(path.join(REPO_ROOT, /^tsx\s+(\S+)/.exec(cmd)?.[1] ?? ""))).map(([name]) => name);
    expect(missing).toEqual([]);
  });
});

describe("luật Slack Catchup và cổng Slack chỉ đọc (170, AC-14; L19)", () => {
  const TOOL = "tools/slack-catchup";
  const PORT = `${TOOL}/shared/ports/slack-gateway.port.ts`;
  const TRANSPORT = `${TOOL}/contexts/catchup/infrastructure/slack-http/slack-web-api.ts`;
  const files = codeFiles.map(rel).filter((p) => inDir(p, TOOL));
  const read = (p: string): string => readFileSync(path.join(SRC, p), "utf8");

  it("L19 tools/slack-catchup/ (kể cả test) không import tool khác, contexts/ gốc, test-harness/ gốc, @app/ai-core hay @anthropic-ai/sdk", () => {
    expect(files.length).toBeGreaterThan(5);
    const relBad = edges.filter((e) => inDir(e.from, TOOL) && ((inDir(e.to, "tools") && !inDir(e.to, TOOL)) || inDir(e.to, "contexts") || inDir(e.to, "test-harness")));
    const pkgBad = files.flatMap((p) => extractSpecifiers(read(p)).filter((x) => /^(@app\/ai-core|@anthropic-ai\/sdk)(\/|$)/.test(x)).map((x) => ({ from: p, to: x })));
    expect([...relBad, ...pkgBad].map((e) => `${e.from} → ${e.to}`)).toEqual([]);
  });

  it("L19 SlackGateway chỉ khai báo ở tools/slack-catchup/shared/ports/; lớp cài nó (không phải test) chỉ là FakeSlackGateway và HttpSlackGateway", () => {
    const declared = codeFiles.map(rel).filter((p) => /(^|\n)\s*(export\s+)?(interface\s+SlackGateway\b|type\s+SlackGateway\s*=|class\s+SlackGateway\b)/.test(read(p)));
    expect(declared).toEqual([PORT]);
    const impls = codeFiles
      .map(rel)
      .filter((p) => !isTest(p))
      .flatMap((p) => [...read(p).matchAll(/class\s+(\w+)\s+implements\s+[^{]*\bSlackGateway\b/g)].map((m) => `${p}: ${m[1] ?? ""}`));
    expect(impls.sort()).toEqual([
      `${TOOL}/contexts/catchup/infrastructure/slack-http/http-slack-gateway.ts: HttpSlackGateway`,
      `${TOOL}/test-harness/fake-slack-gateway.ts: FakeSlackGateway`,
    ]);
  });

  it("L19 HttpSlackGateway (không phải test) chỉ được dựng bằng new ở composition-root.ts", () => {
    const builders = codeFiles.map(rel).filter((p) => !isTest(p) && /new\s+HttpSlackGateway\s*\(/.test(read(p)));
    expect(builders).toEqual(["composition-root.ts"]);
  });

  it("L19 địa chỉ API của Slack (code không phải test hay đồ test trong testing/, toàn src/) chỉ có ở lớp vận chuyển", () => {
    const holders = codeFiles.map(rel).filter((p) => !isTest(p) && !(inDir(p, TOOL) && p.includes("/testing/")) && /slack\.com\/api|SLACK_API_ORIGIN\s*=/.test(read(p)));
    expect(holders).toEqual([TRANSPORT]);
  });

  it("L19 port Slack không có thao tác ghi", () => {
    const body = read(PORT);
    const methods = [...body.matchAll(/^\s{2}(\w+)\(/gm)].map((m) => m[1]);
    expect(methods).toEqual(["probe", "authTest", "listMyChannels", "history", "replies", "userInfo"]);
  });

  it("L19 (173) AllowedWorkspaceRepository, CurrentAiGateway chỉ khai báo ở application của catchup; chỉ SqliteAllowedWorkspaceRepository cài kho và chỉ composition-root.ts dựng nó; ngoài migration và test, chỉ nó nhắc bảng catchup_workspace", () => {
    const APP = `${TOOL}/contexts/catchup/application`;
    const SQLITE = `${TOOL}/contexts/catchup/infrastructure/sqlite-allowed-workspace-repository.ts`;
    const code = codeFiles.map(rel).filter((p) => !isTest(p));
    const declaring = (name: string) => code.filter((p) => new RegExp(`(^|\\n)\\s*(export\\s+)?(interface\\s+${name}\\b|type\\s+${name}\\s*=|class\\s+${name}\\b)`).test(read(p)));
    expect(declaring("AllowedWorkspaceRepository")).toEqual([`${APP}/allowed-workspace-repository.port.ts`]);
    expect(declaring("CurrentAiGateway")).toEqual([`${APP}/current-ai-gateway.port.ts`]);
    expect(code.filter((p) => /implements\s+[^{]*\bAllowedWorkspaceRepository\b/.test(read(p)))).toEqual([SQLITE]);
    expect(code.filter((p) => /new\s+SqliteAllowedWorkspaceRepository\s*\(/.test(read(p)))).toEqual(["composition-root.ts"]);
    expect(code.filter((p) => /\bcatchup_workspace\b/.test(read(p)))).toEqual([SQLITE]);
  });

  it("L19 (174) token Slack đã lưu: kho chỉ khai ở application, chỉ SqliteSlackConnectionRepository cài và nhắc bảng catchup_connection; chỉ slack-credentials.ts mở niêm phong, chỉ slack-connections.ts niêm phong; tool không import adapter kernel bí mật", () => {
    const APP = `${TOOL}/contexts/catchup/application`;
    const SQLITE = `${TOOL}/contexts/catchup/infrastructure/sqlite-slack-connection-repository.ts`;
    const code = codeFiles.map(rel).filter((p) => !isTest(p));
    const tool = code.filter((p) => inDir(p, TOOL));
    expect(code.filter((p) => /(^|\n)\s*export\s+interface\s+SlackConnectionRepository\b/.test(read(p)))).toEqual([`${APP}/slack-connection-repository.port.ts`]);
    expect(code.filter((p) => /implements\s+[^{]*\bSlackConnectionRepository\b/.test(read(p)))).toEqual([SQLITE]);
    expect(code.filter((p) => /new\s+(SqliteSlackConnectionRepository|SlackCredentials)\s*\(/.test(read(p)))).toEqual(["composition-root.ts"]);
    expect(code.filter((p) => /\bcatchup_connection\b/.test(read(p)))).toEqual([SQLITE]);
    expect(tool.filter((p) => /cipher\.open\s*\(/.test(read(p)))).toEqual([`${APP}/slack-credentials.ts`]);
    expect(tool.filter((p) => /cipher\.seal\s*\(/.test(read(p)))).toEqual([`${APP}/slack-connections.ts`]);
    expect(edges.filter((e) => tool.includes(e.from) && inDir(e.to, "shared/infrastructure/secrets")).map((e) => `${e.from} → ${e.to}`)).toEqual([]);
  });

  it("L19 (176) MemoRepository chỉ khai ở application, chỉ SqliteMemoRepository cài và nhắc các bảng catchup_memo*; chỉ composition-root.ts dựng kho và MemoRuns; mọi nơi gọi AI của tool đi qua MemoAiCalls", () => {
    const APP = `${TOOL}/contexts/catchup/application`;
    const SQLITE = `${TOOL}/contexts/catchup/infrastructure/sqlite-memo-repository.ts`;
    const code = codeFiles.map(rel).filter((p) => !isTest(p));
    expect(code.filter((p) => /(^|\n)\s*export\s+interface\s+MemoRepository\b/.test(read(p)))).toEqual([`${APP}/memo-repository.port.ts`]);
    expect(code.filter((p) => /implements\s+[^{]*\bMemoRepository\b/.test(read(p)))).toEqual([SQLITE]);
    expect(code.filter((p) => /\bcatchup_memo\w*\b/.test(read(p)))).toEqual([SQLITE]);
    expect(code.filter((p) => /new\s+(SqliteMemoRepository|MemoRuns)\s*\(/.test(read(p)))).toEqual(["composition-root.ts"]);
    // Bước tóm và bước gộp chỉ nhận AI đã bọc: trần song song, gọi lại và dừng chung cho cả memo.
    const built = code.flatMap((p) => [...read(p).matchAll(/new\s+(?:SummarizeChannel|MergeMemo)\s*\(([^\n]*)/g)].map((m) => `${p}: ${m[1] ?? ""}`));
    expect(built).toHaveLength(4);
    expect(built.filter((b) => !/: (calls\.of\(|ai\))/.test(b))).toEqual([]);
  });

  const AI_PORT = `${TOOL}/contexts/catchup/application/catchup-ai.port.ts`;

  it("L19 (171) CatchupAi chỉ khai báo ở application của catchup; lớp cài nó (không phải test) chỉ là ScriptedCatchupAi; adapter thật là catchupAiOf ở composition-root.ts", () => {
    const declared = codeFiles.map(rel).filter((p) => /(^|\n)\s*(export\s+)?(interface\s+CatchupAi\b|type\s+CatchupAi\s*=|class\s+CatchupAi\b)/.test(read(p)));
    expect(declared).toEqual([AI_PORT]);
    const impls = codeFiles
      .map(rel)
      .filter((p) => !isTest(p))
      .flatMap((p) => [...read(p).matchAll(/class\s+(\w+)\s+implements\s+[^{]*\bCatchupAi\b/g)].map((m) => `${p}: ${m[1] ?? ""}`));
    expect(impls).toEqual([`${TOOL}/test-harness/scripted-catchup-ai.ts: ScriptedCatchupAi`]);
    expect(read("composition-root.ts")).toMatch(/export function catchupAiOf\(/);
    // Ngoài composition root, AI của tool chỉ dựng bằng buildRealCatchupAi (luôn AnthropicApiProvider), không truyền provider tự chọn.
    const callers = codeFiles.map(rel).filter((p) => !isTest(p) && /\bcatchupAiOf\(/.test(read(p)));
    expect(callers).toEqual(["composition-root.ts"]);
  });

  it("L19 (171, ADR-0071) không có đường từ Slack Catchup sang claude CLI: tool không nhắc ClaudeCliProvider, runClaudeCli, child_process; adapter AI thật chỉ dựng AnthropicApiProvider", () => {
    const bad = files.filter((p) => /ClaudeCliProvider|runClaudeCli|claude-cli|child_process|\bspawn\(/.test(read(p)));
    expect(bad).toEqual([]);
    const root = read("composition-root.ts");
    const start = root.indexOf("export function catchupAiOf(");
    const end = root.indexOf("/** Adapter GitHub thật", start);
    expect(start).toBeGreaterThan(0);
    expect(end).toBeGreaterThan(start);
    const block = root.slice(start, end);
    expect(block).not.toMatch(/ClaudeCliProvider|runClaudeCli|FakeAiProvider|createApiProvider|translationEngine/);
    expect([...block.matchAll(/new\s+(\w+Provider)\s*\(/g)].map((m) => m[1])).toEqual(["AnthropicApiProvider"]);
  });
});

describe("luật context Số đo vận hành (220, 221, 222, ADR-0086; L20)", () => {
  const CTX = "contexts/monitoring";
  const specs = codeFiles
    .filter((f) => inDir(rel(f), CTX))
    .flatMap((f) => extractSpecifiers(readFileSync(f, "utf8")).map((s) => ({ from: rel(f), spec: s, to: s.startsWith(".") ? rel(path.resolve(path.dirname(f), s)) : s })));

  it("L20 chỉ import chính nó và shared/ (test thêm vitest): không tools/, server/, context khác, gói ngoài", () => {
    expect(specs.length).toBeGreaterThan(5);
    const allowed = (x: { from: string; spec: string; to: string }): boolean =>
      x.spec.startsWith(".") ? inDir(x.to, CTX) || inDir(x.to, "shared") : isTest(x.from) && x.spec === "vitest";
    expect(specs.filter((x) => !allowed(x)).map((x) => `${x.from} → ${x.spec}`)).toEqual([]);
  });

  it("L20 ngoài migration và test, chỉ sqlite-usage-repository.ts nhắc usage_day, usage_peak", () => {
    const mentions = codeFiles.map(rel).filter((p) => !isTest(p) && /usage_(day|peak)/.test(readFileSync(path.join(SRC, p), "utf8")));
    expect(mentions).toEqual([`${CTX}/infrastructure/sqlite-usage-repository.ts`]);
  });

  it("L20 ngoài migration và test, chỉ sqlite-error-log-repository.ts nhắc error_event, error_day", () => {
    const mentions = codeFiles.map(rel).filter((p) => !isTest(p) && /\berror_(event|day)\b/.test(readFileSync(path.join(SRC, p), "utf8")));
    expect(mentions).toEqual([`${CTX}/infrastructure/sqlite-error-log-repository.ts`]);
  });

  it("L20 ngoài migration và test, chỉ sqlite-speed-repository.ts nhắc speed_hour, speed_day, machine_day", () => {
    const mentions = codeFiles.map(rel).filter((p) => !isTest(p) && /\b(speed_(hour|day)|machine_day)\b/.test(readFileSync(path.join(SRC, p), "utf8")));
    expect(mentions).toEqual([`${CTX}/infrastructure/sqlite-speed-repository.ts`]);
  });

  it("L20 (222) lớp đo của GitHub, Slack, lượt dịch không log, và chỉ composition root dùng", () => {
    const wrappers = ["tools/translator/contexts/tracking/infrastructure/gh-cli/measured-github.ts", "tools/slack-catchup/contexts/catchup/infrastructure/slack-http/measured-slack.ts", "tools/translator/contexts/translation/infrastructure/measured-translator.ts"];
    const read = (p: string): string => readFileSync(path.join(SRC, p), "utf8");
    for (const p of wrappers) expect(read(p)).not.toMatch(/\blog\b|console\./);
    const users = codeFiles.map(rel).filter((p) => !isTest(p) && !wrappers.includes(p) && /\bmeasured(GitHub|Slack|Translator)\b/.test(read(p)));
    expect(users).toEqual(["composition-root.ts"]);
  });
});

describe("luật context Tin nhắn và góp ý (223, ADR-0087; L21)", () => {
  const CTX = "contexts/messaging";
  const read = (p: string): string => readFileSync(path.join(SRC, p), "utf8");
  const specs = codeFiles
    .filter((f) => inDir(rel(f), CTX))
    .flatMap((f) => extractSpecifiers(readFileSync(f, "utf8")).map((s) => ({ from: rel(f), spec: s, to: s.startsWith(".") ? rel(path.resolve(path.dirname(f), s)) : s })));

  it("L21 chỉ import chính nó và shared/ (test thêm vitest): không tools/, server/, Identity, gói ngoài", () => {
    expect(specs.length).toBeGreaterThan(5);
    const allowed = (x: { from: string; spec: string; to: string }): boolean =>
      x.spec.startsWith(".") ? inDir(x.to, CTX) || inDir(x.to, "shared") : isTest(x.from) && x.spec === "vitest";
    expect(specs.filter((x) => !allowed(x)).map((x) => `${x.from} → ${x.spec}`)).toEqual([]);
  });

  it("L21 ngoài migration và test, chỉ kho SQLite của context và lệnh xoá của harness nhắc member_message", () => {
    const mentions = codeFiles.map(rel).filter((p) => !isTest(p) && read(p).includes("member_message"));
    expect(mentions.sort()).toEqual([`${CTX}/infrastructure/sqlite-message-repository.ts`, "test-harness/identity.ts"]);
  });

  it("L21 nội dung tin là chuyện riêng: context và route không ghi log", () => {
    const files = codeFiles.map(rel).filter((p) => !isTest(p) && (inDir(p, CTX) || inDir(p, "server/messaging")));
    expect(files.length).toBeGreaterThan(5);
    expect(files.filter((p) => /console\.|\blog\(/.test(read(p)))).toEqual([]);
  });
});
