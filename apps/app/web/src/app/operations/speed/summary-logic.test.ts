import { describe, expect, it } from "vitest";
import { adviceText, capacityText, headlineText, lagText } from "./summary-logic.ts";
import type { SpeedOverviewDto } from "./api.ts";
import { appDays, GB, outage, overview, period, person, queue, queueDays, route, service, serviceDays, earlier, unread } from "./test-data.ts";
const at = (time: string) => new Date(`2026-12-30T${time}:00+07:00`).toISOString();

const headline = (data: SpeedOverviewDto) => headlineText(data, (id) => (id === "worklog-assistant" ? "Worklog Assistant" : id));
const noRequests = appDays(Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((i) => [i, { requests: 0, slow: 0, percent: null }])));
const app = (patch: object = {}) => ({ over: false, days: appDays(), routes: [], moreRoutes: 0, ...patch });
const stalled = app({ days: appDays({ 6: { stalls: 3, longestStallMs: 6_200 } }) });
const slowSlack = service({ service: "slack", days: serviceDays({ 3: { averageMs: 1_100 }, 4: { averageMs: 1_100 }, 5: { averageMs: 1_100 } }) }, { calls: 10, averageMs: 6_200 });
const heavy = period({ cpuUsualPercent: 88, ramBytes: 30.1 * GB, ramTotalBytes: 32 * GB, diskFreeBytes: 4.2 * GB });

describe("câu chính: dòng đúng đầu tiên", () => {
  it("chưa có số đo nào; hàng đợi còn việc thì không phải trường hợp này", () => {
    const empty = overview({ app: app({ days: noRequests }) });
    expect(headline(empty)).toBe("Chưa có số đo tốc độ nào");
    expect(lagText(empty)).toBeNull();
    expect(capacityText(empty)).toBe("App ghi số đo 5 phút một lần. Mở lại trang sau vài phút.");
    expect(headline(overview({ app: app({ days: noRequests }), queue: queue({ later: 2 }) }))).toBe("Không chỗ nào vượt ngưỡng, nhưng 2 bản dịch chưa chạy được");
    expect(headline(overview({ app: app({ days: noRequests }), queue: queue({ days: queueDays({ 2: { longestWaitMs: 60_000 } }) }) }))).not.toBe("Chưa có số đo tốc độ nào");
  });

  it.each([
    ["tạm dừng", { queue: queue({ paused: true }) }],
    ["có job chờ", { queue: queue({ waiting: 1 }) }],
    ["có bản hỏng", { queue: queue({ failed: 1 }) }],
    ["có hệ ngoài", { services: [service()] }],
  ])("%s thì không còn là chưa có số đo", (_, patch) => {
    expect(headline(overview({ app: app({ days: noRequests }), ...patch }))).not.toBe("Chưa có số đo tốc độ nào");
  });

  it("nêu chỗ nghẽn, nói app vẫn nhẹ khi app không có gì", () => {
    const jira = service({ over: true });
    expect(headline(overview({ services: [jira], queue: queue({ over: true }) }))).toBe("Đang nghẽn ở Jira và hàng đợi dịch, app vẫn nhẹ");
    expect(headline(overview({ services: [jira], app: app({ over: true }) }))).toBe("Đang nghẽn ở Jira và app");
    expect(headline(overview({ services: [jira], app: app({ routes: [route()] }) }))).toBe("Đang nghẽn ở Jira");
    expect(headline(overview({ services: [jira], app: stalled }))).toBe("Đang nghẽn ở Jira");
    expect(headline(overview({ services: [service({ outage: outage() })] }))).toBe("Đang nghẽn ở Jira, app vẫn nhẹ");
  });

  it("thứ tự khi không chỗ nào vượt: máy, route, app đứng, hệ ngoài chậm, tạm dừng, chưa chạy được", () => {
    const all = { app: app({ routes: [route()], days: stalled.days }), services: [slowSlack], queue: queue({ paused: true, later: 7 }), machine: { recent: heavy, before: null } };
    expect(headline(overview(all))).toBe("Không chỗ nào vượt ngưỡng, nhưng máy đang nặng: CPU thường lên 88%");
    const light = { ...all, machine: { recent: period(), before: null } };
    expect(headline(overview(light))).toBe("Không chỗ nào vượt ngưỡng, nhưng một việc của Worklog Assistant hay chậm");
    expect(headline(overview({ ...light, app: app({ routes: [route(), route({ route: "b" }), route({ route: "c" }), route({ route: "d", over: false })] }) }))).toBe(
      "Không chỗ nào vượt ngưỡng, nhưng 3 việc trong app hay chậm",
    );
    expect(headline(overview({ ...light, app: stalled }))).toBe("Không chỗ nào vượt ngưỡng, nhưng hôm nay app có lúc đứng tới 6,2 giây");
    expect(headline(overview({ ...light, app: app() }))).toBe("Không chỗ nào vượt ngưỡng, nhưng Slack trả lời chậm hơn thường ngày");
    expect(headline(overview({ ...light, app: app(), services: [] }))).toBe("Hàng đợi dịch đang tạm dừng, các chỗ khác không nghẽn");
    expect(headline(overview({ queue: queue({ later: 7 }) }))).toBe("Không chỗ nào vượt ngưỡng, nhưng 7 bản dịch chưa chạy được");
    expect(headline(overview())).toBe("Không chỗ nào nghẽn, app và máy vẫn nhẹ");
    expect(headline(overview({ machine: { recent: unread(), before: null } }))).toBe("Không chỗ nào nghẽn, app vẫn nhẹ");
  });
});

describe("câu nên làm gì", () => {
  it("không có gì thì ẩn", () => expect(adviceText(overview(), "admin")).toBeNull());

  it("khuyên kiểm tra mạng theo số hệ cần để ý, có sự cố hay không", () => {
    const network = "Nhiều hệ cùng hỏng một lúc thường do mạng của máy chạy app, nên kiểm tra mạng trước.";
    expect(adviceText(overview({ services: [service({ over: true }), service({ service: "ai", over: true })] }), "admin")).toBe(network);
    expect(adviceText(overview({ services: [service({ over: true }), service({ service: "ai" })] }), "admin")).toBeNull();
  });

  it("hai hệ cùng lỗi, báo người, bản dịch hỏng hẳn", () => {
    const services = [service({ outage: outage() }), service({ service: "ai", outage: outage({ service: "ai" }) })];
    expect(adviceText(overview({ services, queue: queue({ failed: 5, failedOwnKey: 1 }) }), "admin")).toBe(
      "Nhiều hệ cùng hỏng một lúc thường do mạng của máy chạy app, nên kiểm tra mạng trước. Nên báo những người đang bị Jira và AI ảnh hưởng. Có 4 bản dịch hỏng hẳn, xem ở trang Hàng đợi dịch.",
    );
  });

  it("chỉ báo khi sự cố có từ 2 người gặp trực tiếp và còn người nhận", () => {
    const jira = (patch: Parameters<typeof outage>[0]) => overview({ services: [service({ outage: outage(patch) })] });
    expect(adviceText(jira({}), "an")).toBe("Nên báo 1 người đang bị Jira ảnh hưởng.");
    expect(adviceText(jira({ directPeople: 1 }), "admin")).toBeNull();
    expect(adviceText(jira({ people: [person("admin", 9), person("khoa", 3, true)] }), "admin")).toBeNull();
  });

  it("hỏng toàn do key riêng, hoặc còn bản đang thử lại, thì không nhắc bản hỏng", () => {
    expect(adviceText(overview({ queue: queue({ failed: 3, failedOwnKey: 3 }) }), "admin")).toBeNull();
    expect(adviceText(overview({ queue: queue({ failed: 3, later: 1 }) }), "admin")).toBeNull();
  });
});

describe("câu mời thêm người: dòng đúng đầu tiên", () => {
  it("chưa đọc được máy, máy nặng, app nghẽn, app đứng", () => {
    expect(capacityText(overview({ machine: { recent: unread(), before: null } }))).toBe("Chưa đọc được số của máy, nên chưa biết có mời thêm người được không.");
    expect(capacityText(overview({ machine: { recent: heavy, before: null }, app: app({ over: true }) }))).toBe(
      "Chưa nên mời thêm người: CPU thường lên 88%, RAM lên 30,1 GB trên 32 GB và ổ đĩa chỉ còn 4,2 GB.",
    );
    expect(capacityText(overview({ app: app({ over: true }) }))).toBe("Chưa nên mời thêm người khi app còn nghẽn.");
    expect(capacityText(overview({ app: stalled }))).toBe("Chưa nên mời thêm người khi app còn bị đứng.");
    expect(capacityText(overview({ app: app({ over: true, days: stalled.days }) }))).toBe("Chưa nên mời thêm người khi app còn nghẽn.");
  });

  it("chưa có gì để so: chưa đủ ngày, hoặc khoảng trước không có số đo", () => {
    const expected = "Máy còn chỗ: CPU cao nhất 34%, RAM 7,3 GB trên 16 GB. Chưa có gì để so nên chưa biết thêm người thì máy nặng lên bao nhiêu.";
    expect(capacityText(overview({ machine: { recent: period(), before: null } }))).toBe(expected);
    expect(capacityText(overview({ machine: { recent: period(), before: earlier({ measuredDays: 0 }) } }))).toBe(expected);
  });

  it("còn chỗ; chưa có RAM thì bỏ phần đó", () => {
    expect(capacityText(overview())).toBe(
      "Máy còn chỗ: ngày đông nhất tuần này có 20 người dùng, CPU cao nhất 34%, RAM 7,3 GB trên 16 GB. Có thể mời thêm từng nhóm nhỏ rồi xem lại bảng Máy chủ.",
    );
    expect(capacityText(overview({ machine: { recent: period({ ramBytes: null }), before: null } }))).toBe(
      "Máy còn chỗ: CPU cao nhất 34%. Chưa có gì để so nên chưa biết thêm người thì máy nặng lên bao nhiêu.",
    );
  });

  it("cả tuần không đọc được CPU: chưa biết, app vẫn nhẹ; nặng vì RAM hay ổ đĩa thì vẫn nêu", () => {
    const noCpu = (patch: Parameters<typeof period>[0] = {}) => overview({ machine: { recent: period({ cpuPercent: null, cpuPeakAt: null, cpuUsualPercent: null, ...patch }), before: earlier() } });
    expect(capacityText(noCpu())).toBe("Chưa đọc được số của máy, nên chưa biết có mời thêm người được không.");
    expect(headline(noCpu())).toBe("Không chỗ nào nghẽn, app vẫn nhẹ");
    expect(capacityText(noCpu({ diskFreeBytes: 4 * GB }))).toBe("Chưa nên mời thêm người: ổ đĩa chỉ còn 4 GB.");
    expect(headline(noCpu({ ramBytes: 15 * GB }))).toBe("Không chỗ nào vượt ngưỡng, nhưng máy đang nặng: RAM lên 15 GB trên 16 GB");
  });

  it("mốc máy nặng: CPU thường gặp 80, RAM 90%, ổ đĩa dưới 5 GB", () => {
    const of = (patch: Parameters<typeof period>[0]) => capacityText(overview({ machine: { recent: period(patch), before: null } }));
    expect(of({ cpuUsualPercent: 80 })).toContain("Chưa nên mời thêm người: CPU thường lên 80%.");
    expect(of({ ramBytes: 14.4 * GB })).toContain("RAM lên 14,4 GB trên 16 GB");
    expect(of({ ramBytes: 14.3 * GB, cpuUsualPercent: 79, diskFreeBytes: 5 * GB })).toContain("Máy còn chỗ");
  });
});

describe("câu khuyên khi đã báo (234)", () => {
  const hit = (name: string, id: number, toldAt: string | null = null) => ({ ...person(name, id), toldAt });
  const told = [{ messageId: 1, sentAt: at("17:00"), sentBy: "sep", recipients: 1 }];
  const of = (...people: ReturnType<typeof hit>[]) => overview({ services: [service({ outage: outage({ people, told }) })] });

  it("báo một phần nói còn bao nhiêu; báo hết thì ẩn", () => {
    expect(adviceText(of(hit("an", 1, at("17:00")), hit("binh", 2)), "admin")).toBe("Còn 1 người bị Jira ảnh hưởng chưa được báo.");
    expect(adviceText(of(hit("an", 1, at("17:00"))), "admin")).toBeNull();
  });
});
