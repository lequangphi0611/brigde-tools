import { beforeEach, describe, expect, it } from "vitest";
import type { ErrorReport } from "../../../shared/ports/error-reporter.port.ts";
import { ControllableClock } from "../../../shared/testing/controllable-clock.ts";
import { MemorySettingStore } from "../../../shared/testing/memory-setting-store.ts";
import type { BackupFailure } from "./backup-health.port.ts";
import type { ToldPerson } from "./error-overview.ts";
import type { MachineNotice, NoticeResult } from "./machine-notifier.port.ts";
import { ATTENTION_PAGE_PATH, NotifySevere, SEVERE_NOTICES_SETTING_KEY } from "./notify-severe.ts";
import { DEFAULT_SPEED_THRESHOLDS } from "../domain/bottleneck.ts";
import type { ServiceSpeed, SpeedOverview } from "./speed-overview.ts";

const GB = 1024 ** 3;
const at = (time: string, day = "2026-12-30"): string => new Date(`${day}T${time}:00+07:00`).toISOString();
const people: ToldPerson[] = ["hoa-le", "an-pham"].map((username, i) => ({ userId: i + 1, username, locked: false, toldAt: null }));
const service = (name: "jira" | "github", over: Partial<ServiceSpeed["outage"] & object> = {}): ServiceSpeed => ({
  service: name, attention: true, over: true, now: { from: at("16:00"), calls: 10, failed: 9, limited: 0, percent: 90, averageMs: null, longestMs: null }, days: [],
  outage: { service: name, from: at("16:20"), to: at("16:55"), ongoing: true, failures: 9, unattributed: 0, codes: [], directPeople: 2, people, told: [], ...over },
});

let services: ServiceSpeed[];
let savedFree: number | null;
let measuresBroken: boolean;
let failure: BackupFailure | null;
let result: NoticeResult;
let settings: MemorySettingStore;
let clock: ControllableClock;
let shown: MachineNotice[];
let lines: string[];
let reported: ErrorReport[];
let notify: NotifySevere;

/** Như app chạy lại: bộ nhớ trống, chỗ lưu còn nguyên. */
const boot = (): NotifySevere =>
  new NotifySevere({
    speed: {
      execute: () => {
        if (measuresBroken) throw new Error("database is locked");
        return { services, thresholds: DEFAULT_SPEED_THRESHOLDS, machine: { recent: { diskFreeBytes: savedFree, diskTotalBytes: 256 * GB }, before: null } } as unknown as SpeedOverview;
      },
    },
    backup: { failure: () => failure },
    notifier: { show: async (n) => (shown.push(n), result) },
    settings, clock, errors: { report: (e) => void reported.push(e) }, log: (l) => void lines.push(l),
  });
const free = (bytes: number | null) => ({ diskFreeBytes: bytes, diskTotalBytes: 256 * GB });

beforeEach(() => {
  services = [];
  savedFree = 200 * GB;
  measuresBroken = false;
  failure = null;
  result = { kind: "shown" };
  settings = new MemorySettingStore();
  clock = new ControllableClock();
  clock.set(at("17:00"));
  shown = [];
  lines = [];
  reported = [];
  notify = boot();
});

describe("NotifySevere (227 AC-7)", () => {
  it("không có việc nặng thì im lặng", async () => {
    services = [service("jira", { directPeople: 1 })];
    expect(await notify.run(free(3 * GB))).toBe(0);
    expect([shown, lines]).toEqual([[], []]);
  });

  it("Jira hỏng kéo dài: một thông báo không có tên người, mở trang Cần xử lý", async () => {
    services = [service("jira")];
    expect(await notify.run()).toBe(1);
    expect(shown).toEqual([{ title: "Jira lỗi từ 16:20", body: "2 người bị ảnh hưởng, lần lỗi gần nhất lúc 16:55.", path: ATTENTION_PAGE_PATH }]);
    expect(lines).toEqual(["[attention] NOTIFIED count=1"]);
  });

  it("chữ của từng loại việc; sự cố từ hôm qua có ngày; không có ai thì nói việc nền", async () => {
    services = [service("github", { from: at("23:30", "2026-12-29"), people: [], directPeople: 0, unattributed: 9 })];
    await notify.run();
    services = [];
    await notify.run(free(1.96 * GB));
    failure = { reason: "write_failed", lastGoodAt: at("07:05", "2026-12-28") };
    await notify.run();
    failure = { reason: "corrupt", lastGoodAt: null };
    await notify.run();
    expect(shown.map((n) => [n.title, n.body])).toEqual([
      ["GitHub lỗi từ 23:30 ngày 29/12", "Việc chạy nền của app bị ảnh hưởng, lần lỗi gần nhất lúc 16:55."],
      ["Ổ đĩa của máy chạy app chỉ còn 1,9 GB", "Hết chỗ thì app không lưu và không sao lưu được dữ liệu."],
      ["Sao lưu dữ liệu bị lỗi", "Bản sao lưu tốt gần nhất: 07:05 ngày 28/12."],
      ["Dữ liệu của app có thể đã hỏng", "Chưa có bản sao lưu nào dùng được."],
    ]);
  });

  it("nhiều việc cùng lúc nằm trong một thông báo; việc đã báo không nhắc lại", async () => {
    services = [service("jira")];
    failure = { reason: "busy", lastGoodAt: null };
    expect(await notify.run(free(GB))).toBe(3);
    services = [service("jira"), service("github")];
    expect(await notify.run(free(GB))).toBe(1);
    expect(shown.map((n) => [n.title, n.body])).toEqual([
      ["3 việc cần xử lý ngay", "Jira lỗi từ 16:20. Ổ đĩa của máy chạy app chỉ còn 1,0 GB. Sao lưu dữ liệu bị lỗi."],
      ["GitHub lỗi từ 16:20", "2 người bị ảnh hưởng, lần lỗi gần nhất lúc 16:55."],
    ]);
  });

  it("mỗi việc một lần mỗi ngày, kể cả khi app chạy lại; sang ngày mới và đủ 8 giờ thì báo lại", async () => {
    services = [service("jira")];
    const runAt = async (time: string, day: string) => (clock.set(at(time, day)), await notify.run());
    expect(await runAt("23:50", "2026-12-30")).toBe(1);
    notify = boot();
    expect([await runAt("23:55", "2026-12-30"), await runAt("07:49", "2026-12-31"), await runAt("07:50", "2026-12-31"), await runAt("23:59", "2026-12-31")]).toEqual([0, 0, 1, 0]);
  });

  it("đã báo sao lưu lỗi mà sau đó dữ liệu gốc hỏng thì vẫn báo", async () => {
    failure = { reason: "write_failed", lastGoodAt: null };
    await notify.run();
    failure = { reason: "corrupt", lastGoodAt: null };
    expect(await notify.run()).toBe(1);
  });

  it("DB hỏng: vẫn báo được ổ đĩa theo số vừa đọc và sao lưu, không báo lại ở nhịp sau, in một dòng", async () => {
    measuresBroken = true;
    settings.get = settings.set = () => {
      throw new Error("disk full");
    };
    failure = { reason: "corrupt", lastGoodAt: null };
    expect(await notify.run(free(0.5 * GB))).toBe(2);
    expect(await notify.run(free(0.5 * GB))).toBe(0);
    expect(lines).toEqual(["[attention] FAIL check source=measures", "[attention] NOTIFIED count=2"]);
  });

  it("chỉ ghi là hỏng (ổ đĩa đầy): dấu trong bộ nhớ thắng dấu cũ đã lưu, nên không báo lại mỗi nhịp", async () => {
    settings.set(SEVERE_NOTICES_SETTING_KEY, JSON.stringify({ disk: at("08:00", "2026-12-29") }));
    settings.set = () => {
      throw new Error("disk full");
    };
    expect([await notify.run(free(GB)), await notify.run(free(GB))]).toEqual([1, 0]);
  });

  it("số vừa đọc thắng số đã lưu; máy không cho đọc thì dùng số đã lưu", async () => {
    savedFree = GB;
    expect(await notify.run(free(200 * GB))).toBe(0);
    expect(await notify.run(free(null))).toBe(1);
  });

  it("dấu đã lưu bị hỏng thì coi như chưa báo; dấu cũ được dọn", async () => {
    services = [service("jira")];
    settings.set(SEVERE_NOTICES_SETTING_KEY, "{hỏng");
    expect(await notify.run()).toBe(1);
    settings.set(SEVERE_NOTICES_SETTING_KEY, JSON.stringify({ disk: at("09:00", "2026-12-20"), backup: at("09:00", "2026-12-29"), x: 5 }));
    services = [service("github")];
    await notify.run();
    expect(JSON.parse(settings.get(SEVERE_NOTICES_SETTING_KEY)!)).toEqual({ backup: at("09:00", "2026-12-29"), "service:github": at("17:00") });
  });

  it("lượt trước còn đang gửi thì lượt sau bỏ qua", async () => {
    services = [service("jira")];
    expect(await Promise.all([notify.run(), notify.run()])).toEqual([1, 0]);
  });
});

describe("NotifySevere (227 AC-8)", () => {
  it("gửi hỏng: ghi vào sổ lỗi, không lưu dấu, một giờ sau thử lại", async () => {
    services = [service("jira")];
    result = { kind: "failed", reason: "timeout" };
    expect(await notify.run()).toBe(0);
    expect(reported).toEqual([{ kind: "system", tool: "app", code: "notice_failed", detail: "timeout", source: "attention", userId: null }]);
    expect([lines, settings.get(SEVERE_NOTICES_SETTING_KEY)]).toEqual([["[attention] FAIL notice reason=timeout"], null]);
    result = { kind: "shown" };
    clock.set(at("17:59"));
    expect(await notify.run()).toBe(0);
    clock.set(at("18:00"));
    expect(await notify.run()).toBe(1);
    clock.set(at("19:30"));
    expect(await notify.run()).toBe(0);
  });

  it("gửi hỏng một thông báo gộp: mọi việc trong đó cùng chờ thử lại; gửi được thì mọi việc cùng có dấu, kể cả sau khi chạy lại", async () => {
    services = [service("jira"), service("github")];
    result = { kind: "failed", reason: "timeout" };
    await notify.run();
    result = { kind: "shown" };
    clock.set(at("17:30"));
    expect(await notify.run()).toBe(0);
    clock.set(at("18:00"));
    expect(await notify.run()).toBe(2);
    notify = boot();
    expect(await notify.run()).toBe(0);
  });

  it("đồng hồ bị chỉnh lùi sau khi gửi hỏng: không chờ mãi", async () => {
    services = [service("jira")];
    result = { kind: "failed", reason: "timeout" };
    await notify.run();
    result = { kind: "shown" };
    clock.set(at("09:00"));
    expect(await notify.run()).toBe(1);
  });

  it("máy không có thông báo: in một dòng mỗi ngày, không tính là lỗi của app, không lưu dấu", async () => {
    services = [service("jira")];
    result = { kind: "unsupported" };
    expect([await notify.run(), await notify.run()]).toEqual([0, 0]);
    expect([lines, reported, settings.get(SEVERE_NOTICES_SETTING_KEY)]).toEqual([["[attention] FAIL notice reason=unsupported_platform"], [], null]);
  });

  it("bộ gửi ném ngoài dự kiến: không làm hỏng app, nhịp sau vẫn chạy", async () => {
    services = [service("jira")];
    const broken = new NotifySevere({ speed: { execute: () => { throw new Error("x"); } }, backup: { failure: () => ({ reason: "corrupt", lastGoodAt: null }) }, notifier: { show: async () => { throw new Error("x"); } }, settings, clock, errors: { report: () => {} }, log: () => { throw new Error("log"); } });
    expect([await broken.run(), await broken.run()]).toEqual([0, 0]);
  });
});
