import { Hono } from "hono";
import { z } from "zod";
import type { Database } from "../shared/infrastructure/sqlite/open-database.ts";
import { clearAllTables } from "../shared/testing/clear-storage.ts";
import type { ControllableClock } from "../shared/testing/controllable-clock.ts";
import { slackCatchupHarness, type SlackCatchupHarnessDeps } from "../tools/slack-catchup/test-harness/routes.ts";
import { translatorHarness, type TranslatorHarnessDeps } from "../tools/translator/test-harness/routes.ts";
import { worklogAssistantHarness, type WorklogAssistantHarnessDeps } from "../tools/worklog-assistant/test-harness/routes.ts";
import type { AttentionHarness } from "./attention.ts";
import type { HarnessBackupStatus } from "./harness-backup-status.ts";
import type { HarnessBuildInfo } from "./harness-build-info.ts";
import type { AiSecretsHarness } from "./ai-secrets.ts";
import type { IdentityHarness } from "./identity.ts";
import type { PushHarness } from "./push.ts";
import { networkRoutes, type HarnessNetwork } from "./network.ts";
import type { ErrorsHarness } from "./errors.ts";
import type { SpeedHarness } from "./speed.ts";
import type { UsageHarness } from "./usage.ts";
import type { WhatsNewHarness } from "./whats-new.ts";

/**
 * API điều khiển CHỈ dành cho e2e. Chỉ được mount khi APP_ADAPTERS=fake (xem main.ts).
 * Gốc giữ `/reset`, `/clock`, `/build-info`, `/backup-status`; route của tool mount từ `tools/<tool>/test-harness/routes.ts`.
 */
/** Route harness tự phát tín hiệu (052, D-9). `/reset` đóng luồng nên không cần. */
const AUTO_SIGNAL_PATH = /^\/__test__\/(clock|project|projects|build-info|identity\/(default|clear))$/;
/** Tài khoản/phiên/quyền: production là route `app`/`admin` → chỉ chủ đề quản trị. Phát `all` sẽ khiến trang admin đang mở tải lại Hàng đợi/Tình trạng sau khi trình duyệt đã đổi sang phiên member (061 AC-7). */
const ADMIN_SIGNAL_PATH = /^\/__test__\/identity\/(accounts|sessions|access|reset-password)$/;

const buildInfoSchema = z.object({ version: z.string().min(1), commit: z.string().min(1).nullable() }).strict();
const backupStatusSchema = z.object({ reason: z.string(), lastGoodAt: z.string().nullable(), folder: z.string().nullable() }).strict().nullable();

export function testHarnessRoutes(deps: TranslatorHarnessDeps & {
  storage: Database;
  clock: ControllableClock;
  buildInfo: HarnessBuildInfo;
  backupStatus: HarnessBackupStatus;
  identity: IdentityHarness;
  push: PushHarness;
  /** Khoá chủ giả của Kho bí mật AI (067): `POST /__test__/ai-secrets/master-key`; `/reset` về rỗng. */
  aiSecrets: AiSecretsHarness;
  /** Chế độ mạng của app fake (032): `POST /__test__/network`; `/reset` về loopback. */
  network: HarnessNetwork;
  /** Đồ giả của Worklog Assistant (088): `/__test__/worklog-assistant/*`; `/reset` về kịch bản mặc định. */
  worklogAssistant: WorklogAssistantHarnessDeps;
  /** Slack giả của Slack Catchup (174f): `/__test__/slack-catchup/*`; `/reset` về workspace giả ban đầu. */
  slackCatchup: SlackCatchupHarnessDeps;
  /** Thư mục đợt "Có gì mới" giả (125): `POST /__test__/whats-new/batches`; `/reset` về rỗng (0 đợt). */
  whatsNew: WhatsNewHarness;
  /** Số đếm lượt dùng (220): `GET`, `POST /__test__/usage`. */
  usage: UsageHarness;
  /** Sổ lỗi của app (221): `GET /__test__/errors`. */
  errors: ErrorsHarness;
  /** Số đo tốc độ (222, 226): `GET`, `POST /__test__/speed`. */
  speed: SpeedHarness;
  /** Thông báo việc nặng (227): `POST /__test__/attention/check`. */
  attention: AttentionHarness;
}) {
  const r = new Hono();
  const translator = translatorHarness(deps);
  const worklogAssistant = worklogAssistantHarness(deps.worklogAssistant);
  const slackCatchup = slackCatchupHarness(deps.slackCatchup);
  // 052 (D-9): route đổi trạng thái NGOÀI luồng ứng dụng mà production có route/tiến trình riêng → phát mọi chủ đề + kiểm lại
  // kết nối sau khi xong. Route chạy luồng nền thật (/poll, /translate…) và route chỉ nạp đồ giả không phát: tín hiệu phải đến từ nối dây thật.
  r.use("*", async (c, next) => {
    await next();
    if (c.req.method === "POST" || c.req.method === "PUT") {
      if (c.res.ok && AUTO_SIGNAL_PATH.test(c.req.path)) deps.push.signalAllAndRevalidate();
      else if (c.res.ok && ADMIN_SIGNAL_PATH.test(c.req.path)) deps.push.signalAdminAndRevalidate();
    }
  });
  r.post("/reset", async (c) => {
    deps.clock.reset();
    await slackCatchup.stopMemos(); // 176f: trước khi xoá bảng, nếu không test sau nhận `memo_running`
    await translator.resetBeforeStorage();
    clearAllTables(deps.storage);
    deps.buildInfo.reset();
    deps.backupStatus.reset(); // 156: về không lỗi
    translator.resetAfterStorage();
    deps.identity.reset(); // 029: xoá đếm đăng nhập sai, địa chỉ giả, tạo lại admin mặc định
    deps.push.reset(); // 052: đóng mọi luồng đẩy, tắt từ chối
    deps.network.reset(); // 032: về loopback
    deps.aiSecrets.reset(); // 067: khoá chủ giả rỗng (bảng ai_* đã bị clearAllTables xoá)
    worklogAssistant.reset(); // 088: FakeJiraGateway về mặc định, calls = 0 (worklog.jiraBaseUrl đã bị clearAllTables xoá)
    slackCatchup.reset(); // 174f: Slack giả về FAKE_SLACK_WORKSPACES, xoá lỗi xếp hàng và sổ lời gọi
    deps.whatsNew.reset(); // 125: thư mục đợt giả rỗng + nạp lại (0 đợt); bảng dấu đã xem đã bị clearAllTables xoá
    deps.usage.reset(); // 220: quên ai đang dùng; hai bảng số đếm đã bị clearAllTables xoá
    deps.errors.reset(); // 221: bỏ lỗi đang chờ ghi; hai bảng lỗi đã bị clearAllTables xoá
    deps.speed.reset(); // 222: bỏ số đo đang gộp; các bảng số đo đã bị clearAllTables xoá
    deps.attention.reset(); // 227: quên việc nào đã báo; dấu đã lưu đã bị clearAllTables xoá
    return c.json({ ok: true });
  });
  /** Đặt BuildInfo của app fake (020a): body `{ version, commit }` hoặc `null`/rỗng (về `dev`); sai dạng → 400; `/reset` về `dev`. */
  r.post("/build-info", async (c) => {
    const text = await c.req.text();
    let raw: unknown = null;
    if (text.trim() !== "") {
      try {
        raw = JSON.parse(text);
      } catch {
        return c.json({ error: "invalid_json" }, 400);
      }
    }
    if (raw === null) {
      deps.buildInfo.set(null);
      return c.json({ ok: true });
    }
    const body = buildInfoSchema.safeParse(raw);
    if (!body.success) return c.json({ error: "invalid_body" }, 400);
    deps.buildInfo.set(body.data);
    return c.json({ ok: true });
  });
  /** Trạng thái sao lưu của app fake (156): body `{ reason, lastGoodAt, folder }` hoặc `null`; sai dạng → 400; `/reset` về `null`. Không phát tín hiệu đẩy. */
  r.post("/backup-status", async (c) => {
    let raw: unknown;
    try {
      raw = JSON.parse(await c.req.text());
    } catch {
      return c.json({ error: "invalid_json" }, 400);
    }
    const body = backupStatusSchema.safeParse(raw);
    if (!body.success) return c.json({ error: "invalid_body" }, 400);
    deps.backupStatus.set(body.data);
    return c.json({ ok: true });
  });
  r.post("/clock", async (c) => {
    const { now } = await c.req.json<{ now: string }>();
    deps.clock.set(now);
    return c.json({ ok: true });
  });
  r.route("/identity", deps.identity.routes);
  r.route("/push", deps.push.routes);
  r.route("/ai-secrets", deps.aiSecrets.routes);
  r.route("/worklog-assistant", worklogAssistant.routes);
  r.route("/slack-catchup", slackCatchup.routes);
  r.route("/whats-new", deps.whatsNew.routes);
  r.route("/usage", deps.usage.routes);
  r.route("/errors", deps.errors.routes);
  r.route("/speed", deps.speed.routes);
  r.route("/attention", deps.attention.routes);
  r.route("/", networkRoutes(deps.network));
  r.route("/", translator.routes);
  return r;
}
