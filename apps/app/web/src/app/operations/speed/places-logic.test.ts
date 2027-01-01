import { describe, expect, it } from "vitest";
import { placesOf, type PlaceId, type PlaceView } from "./places-logic.ts";
import type { SpeedOverviewDto } from "./api.ts";
import { appDays, at, outage, overview, person, queue, queueDays, route, service, serviceDays } from "./test-data.ts";

const placeOf = (data: SpeedOverviewDto, id: PlaceId, viewer = "admin"): PlaceView => placesOf(data, viewer).find((p) => p.id === id)!;
const lines = (place: PlaceView): string[] => place.lines.map((l) => `${l.strong ?? ""}${l.text}`);
const app = (patch: object = {}) => ({ over: false, days: appDays(), routes: [], moreRoutes: 0, ...patch });
const jira = (patch: Parameters<typeof service>[0] = {}, now: Parameters<typeof service>[1] = {}, viewer = "admin") =>
  placeOf(overview({ services: [service(patch, now)] }), "jira", viewer);

describe("huy hiệu và thứ tự", () => {
  it("đỏ và đang có sự cố trước, rồi cảnh báo và tạm dừng, rồi còn lại; trong nhóm: hệ ngoài, hàng đợi, app", () => {
    const data = overview({
      services: [service({ service: "ai", outage: outage({ service: "ai" }) }), service({ service: "github" })],
      queue: queue({ paused: true }),
      app: app({ over: true }),
    });
    expect(placesOf(data, "admin").map((p) => [p.id, p.badge.text, p.badge.tone, p.attention])).toEqual([
      ["ai", "Đang có sự cố", "warning", true],
      ["app", "Vượt ngưỡng", "failed", true],
      ["queue", "Đang tạm dừng", "neutral", false],
      ["github", "Bình thường", "ok", false],
    ]);
  });

  it.each([
    ["Chậm hơn thường ngày", { services: [service({ service: "github" }), service({ service: "slack", days: serviceDays({ 3: { averageMs: 500 }, 4: { averageMs: 500 }, 5: { averageMs: 500 } }) }, { averageMs: 2_000 })] }, "slack"],
    ["Đang thử lại", { services: [service()], queue: queue({ later: 1 }) }, "queue"],
    ["Có việc chậm", { services: [service()], app: app({ routes: [route()] }) }, "app"],
    ["Có lúc bị đứng", { services: [service()], app: app({ days: appDays({ 6: { stalls: 3 } }) }) }, "app"],
  ] as const)("%s đứng trước chỗ bình thường, sau chỗ đỏ", (text, patch, id) => {
    const places = placesOf(overview({ ...patch, services: [...patch.services, service({ service: "ai", over: true })] }), "admin");
    expect(places.map((p) => p.id).slice(0, 2)).toEqual(["ai", id]);
    expect(places[1]!.badge.text).toBe(text);
  });

  it("Có bản dịch hỏng đứng cùng nhóm bình thường: sau hệ ngoài, trước app", () => {
    const places = placesOf(overview({ services: [service()], queue: queue({ failed: 1 }) }), "admin");
    expect(places.map((p) => [p.id, p.badge.text])).toEqual([["jira", "Bình thường"], ["queue", "Có bản dịch hỏng"], ["app", "Bình thường"]]);
  });

  it("vượt ngưỡng đứng trên đang có sự cố", () => {
    expect(jira({ over: true, outage: outage() }).badge.text).toBe("Vượt ngưỡng");
  });

  it("hàng đợi: thử lại, có bản hỏng của admin; hỏng toàn do key riêng thì bình thường", () => {
    const badge = (patch: Parameters<typeof queue>[0]) => placeOf(overview({ queue: queue(patch) }), "queue").badge.text;
    expect([badge({ over: true, paused: false }), badge({ later: 2, failed: 3 }), badge({ failed: 3, failedOwnKey: 2 }), badge({ failed: 3, failedOwnKey: 3 })]).toEqual([
      "Vượt ngưỡng", "Đang thử lại", "Có bản dịch hỏng", "Bình thường",
    ]);
  });

  it("app: route vượt, có lúc đứng, chưa có số đo", () => {
    const badge = (patch: object) => placeOf(overview({ app: app(patch) }), "app").badge.text;
    expect(badge({ routes: [route()], days: appDays({ 6: { stalls: 3 } }) })).toBe("Có việc chậm");
    expect(badge({ days: appDays({ 6: { stalls: 3 } }) })).toBe("Có lúc bị đứng");
    expect(badge({ days: appDays({ 6: { stalls: 2 } }) })).toBe("Bình thường");
    expect(badge({ days: appDays(Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((i) => [i, { percent: null }]))) })).toBe("Chưa có số đo");
  });

  it("chậm hơn thường ngày: đủ 3 lần gọi, từ 1 giây, gấp đôi trung vị của ít nhất 3 ngày", () => {
    const days = serviceDays({ 3: { averageMs: 500 }, 4: { averageMs: 600 }, 5: { averageMs: 5_000 } });
    const badge = (now: Parameters<typeof service>[1], d = days) => jira({ days: d }, now).badge.text;
    expect(badge({ calls: 3, averageMs: 1_200 })).toBe("Chậm hơn thường ngày");
    expect(badge({ calls: 2, averageMs: 1_200 })).toBe("Bình thường");
    expect(badge({ calls: 3, averageMs: 999 })).toBe("Bình thường");
    expect(badge({ calls: 3, averageMs: 1_199 })).toBe("Bình thường");
    expect(badge({ calls: 3, averageMs: 9_000 }, serviceDays({ 4: { averageMs: 500 }, 5: { averageMs: 500 } }))).toBe("Bình thường");
    const fast = serviceDays({ 3: { averageMs: 400 }, 4: { averageMs: 400 }, 5: { averageMs: 400 } });
    expect([badge({ calls: 3, averageMs: 999 }, fast), badge({ calls: 3, averageMs: 1_000 }, fast)]).toEqual(["Bình thường", "Chậm hơn thường ngày"]);
    // Số ngày chẵn: trung vị của 500, 600, 900, 1.000 là 750.
    const even = serviceDays({ 2: { averageMs: 500 }, 3: { averageMs: 1_000 }, 4: { averageMs: 600 }, 5: { averageMs: 900 } });
    expect([badge({ calls: 3, averageMs: 1_499 }, even), badge({ calls: 3, averageMs: 1_500 }, even)]).toEqual(["Bình thường", "Chậm hơn thường ngày"]);
  });
});

describe("chữ của hệ ngoài", () => {
  it.each([
    [{ calls: 0, failed: 0 }, "Chưa có lần gọi nào từ 16:00 tới giờ."],
    [{ calls: 46, failed: 1 }, "Hỏng 1 trong 46 lần gọi từ 16:00 tới giờ, chưa vượt ngưỡng."],
    [{ calls: 40, failed: 2 }, "Hỏng 2 trong 40 lần gọi từ 16:00 tới giờ, chưa vượt ngưỡng."],
    [{ calls: 4, failed: 2 }, "Hỏng 2 trong 4 lần gọi từ 16:00 tới giờ, chưa đủ 3 lần hỏng để tính là vượt."],
    [{ calls: 1_200, failed: 0 }, "1.200 lần gọi từ 16:00 tới giờ đều được."],
  ])("%o", (now, text) => expect(lines(jira({}, now))).toEqual([text]));

  it("bị bảo gọi chậm lại", () => {
    expect(lines(jira({}, { calls: 40, failed: 0, limited: 6 }))).toEqual(["Không hỏng lần nào trong 40 lần gọi từ 16:00 tới giờ.", "6 lần Jira bảo gọi chậm lại, không tính là hỏng."]);
  });

  it("vượt ngưỡng, giờ bắt đầu hôm qua, làm tròn bằng ngưỡng", () => {
    const view = jira({ over: true, days: serviceDays({ 6: { calls: 1_000, failed: 50, percent: 5, over: true } }) }, { from: at("23:00", "2026-12-29"), calls: 1_000, failed: 50, percent: 5 });
    expect(view.lines[0]).toEqual({ strong: "hơn 5%", text: " lần gọi hỏng từ 23:00 hôm qua tới giờ: 50 trong 1.000 lần." });
    expect(lines(view)[1]).toBe("Chưa thành sự cố, không có ai để báo.");
    expect(view.message).toBeNull();
    expect(view.errorsLink).toBe(false);
  });

  it("sự cố: số người, chính admin và người khoá, nút và link", () => {
    const both = jira({ outage: outage() });
    expect(lines(both)[1]).toBe("Đang lỗi từ 16:20, gần nhất lúc 17:11. 2 người bị ảnh hưởng.");
    expect(both.message).toEqual({ service: "jira", people: [{ userId: 1, username: "an" }, { userId: 2, username: "binh" }], partial: false });
    expect(both.errorsLink).toBe(true);
    const mixed = jira({ outage: outage({ people: [person("admin", 9), person("an", 1), person("khoa", 3, true)] }) });
    expect(lines(mixed)[1]).toBe("Đang lỗi từ 16:20, gần nhất lúc 17:11. 3 người bị ảnh hưởng, tính cả bạn và 1 người đã khoá.");
    expect(lines(jira({ outage: outage({ people: [person("khoa", 3, true)] }) }))[1]).toContain("1 người bị ảnh hưởng, tính cả 1 người đã khoá. Không có ai khác để báo.");
    const alone = jira({ outage: outage({ people: [person("admin", 9)] }) });
    expect(lines(alone)[1]).toContain("tính cả bạn. Không có ai khác để báo.");
    expect(alone.message).toBeNull();
    const background = jira({ outage: outage({ people: [], directPeople: 0 }) });
    expect(lines(background).slice(1)).toEqual(["Đang lỗi từ 16:20, gần nhất lúc 17:11.", "Chỉ việc app tự chạy bị ảnh hưởng, không có ai để báo."]);
  });

  it.each([
    ["đủ 6 ngày, chưa vượt", Array(6).fill("ok"), "Mới vượt hôm nay, 6 ngày trước chưa vượt lần nào."],
    ["thiếu ngày, chưa vượt", ["ok", null, "ok", "ok", "ok", "ok"], "Mới vượt hôm nay, 5 ngày có số đo trước đó chưa vượt lần nào."],
    ["đủ 6 ngày, đã vượt", ["over", "over", "ok", "ok", "ok", "ok"], "Đã vượt 2 trong 6 ngày trước."],
    ["thiếu ngày, đã vượt", ["over", null, null, "ok", null, "ok"], "Đã vượt 1 trong 3 ngày có số đo trước đó."],
  ])("lịch sử: %s", (_, past, text) => {
    const days = serviceDays({ ...Object.fromEntries(past.map((p, i) => [i, { percent: p === null ? null : p === "over" ? 50 : 0, over: p === "over" }])), 6: { percent: 9, over: true } });
    expect(lines(jira({ over: true, days }, { failed: 9, percent: 9 }))).toContain(text);
  });

  it.each([
    ["hôm qua", 5],
    ["hôm nay", 6],
  ])("%s đã vượt thì không nói lần hỏng ở hai bên nửa đêm", (_, day) => {
    const view = jira({ over: true, days: serviceDays({ [day]: { percent: 50, over: true } }) }, { failed: 9, percent: 9 });
    expect(lines(view).join(" ")).not.toContain("nửa đêm");
  });

  it("không ngày nào trước đó có số thì bỏ câu lịch sử; hôm nay, hôm qua chưa vượt thì nói lần hỏng ở hai bên nửa đêm", () => {
    const view = jira({ over: true, days: serviceDays() }, { failed: 9, percent: 9 });
    expect(lines(view)).toEqual(["9% lần gọi hỏng từ 16:00 tới giờ: 9 trong 100 lần.", "Chưa thành sự cố, không có ai để báo.", "Lần hỏng nằm ở hai bên nửa đêm, nên chưa hiện trên biểu đồ."]);
  });
});

describe("chữ của hàng đợi dịch", () => {
  const of = (patch: Parameters<typeof queue>[0]) => placeOf(overview({ queue: queue(patch) }), "queue");

  it("không có, đang chờ, vượt ngưỡng", () => {
    expect(lines(of({}))).toEqual(["Không có bản dịch nào đang chờ."]);
    expect(of({}).queueLink).toBe(false);
    expect(lines(of({ waiting: 3, longestWaitMs: 130_000 }))).toEqual(["3 bản dịch đang chờ, lâu nhất 2 phút."]);
    const over = of({ over: true, waiting: 9, longestWaitMs: 22 * 60_000, days: queueDays({ 5: { longestWaitMs: 60_000 }, 6: { longestWaitMs: 22 * 60_000, over: true } }) });
    expect(over.lines[0]).toEqual({ strong: "22 phút", text: " là lần chờ lâu nhất, 9 bản dịch đang chờ." });
    expect(lines(over)[1]).toBe("Mới vượt hôm nay, 1 ngày có số đo trước đó chưa vượt lần nào.");
    expect(over.queueLink).toBe(true);
  });

  it("chỉ có bản hỏng hoặc chỉ có bản đang thử lại cũng có link", () => {
    expect([of({ failed: 1 }).queueLink, of({ later: 1 }).queueLink]).toEqual([true, true]);
  });

  it("vượt mà số phút bằng ngưỡng thì ghi hơn", () => {
    expect(of({ over: true, waiting: 2, longestWaitMs: 15.5 * 60_000 }).lines[0]).toEqual({ strong: "hơn 15 phút", text: " là lần chờ lâu nhất, 2 bản dịch đang chờ." });
  });

  it("tạm dừng, có và không có gì chờ", () => {
    expect(lines(of({ paused: true, waiting: 9 }))).toEqual(["Đang tạm dừng nên không tính là nghẽn. 9 bản dịch đang chờ bật lại."]);
    expect(lines(of({ paused: true }))).toEqual(["Đang tạm dừng nên không tính là nghẽn. Không có bản dịch nào đang chờ."]);
    expect(of({ paused: true }).queueLink).toBe(true);
  });

  it.each([
    [{ failed: 4 }, "4 bản dịch hỏng hẳn, có thể từ lâu."],
    [{ failed: 4, failedOwnKey: 2 }, "4 bản dịch hỏng hẳn, có thể từ lâu. Trong đó 2 do key AI riêng của người yêu cầu, họ phải tự sửa key."],
    [{ failed: 3, failedOwnKey: 3 }, "3 bản dịch hỏng hẳn vì key AI riêng của người yêu cầu. Họ phải tự sửa key."],
  ])("bản hỏng %o", (patch, text) => {
    expect(lines(of({ later: 7, ...patch }))).toEqual(["Không có bản dịch nào đang chờ.", "7 bản dịch chưa được, app đang hẹn giờ thử lại.", text]);
  });
});

describe("chữ của app", () => {
  const of = (patch: object) => placeOf(overview({ app: app(patch) }), "app");
  const tail = "Không tính lúc app chờ GitHub, Jira, Slack và AI.";

  it("có request, không có request, app đứng", () => {
    expect(of({}).lines[0]).toEqual({ strong: "1,2%", text: " request hôm nay chậm hơn 2 giây: 12 trong 1.000." });
    expect(lines(of({ days: appDays({ 6: { requests: 0, slow: 0, percent: null, stalls: 4, longestStallMs: 6_200 } }) }))).toEqual([
      "Hôm nay chưa có request nào.",
      "App bị đứng ở 4 lượt đo 5 phút hôm nay, lâu nhất 6,2 giây. Lúc đó mọi người cùng phải chờ.",
      tail,
    ]);
  });

  it.each([1, 2])("app đứng %i nhịp vẫn có câu", (stalls) => {
    expect(lines(of({ days: appDays({ 6: { stalls, longestStallMs: 3_000 } }) }))).toContain(`App bị đứng ở ${stalls} lượt đo 5 phút hôm nay, lâu nhất 3 giây. Lúc đó mọi người cùng phải chờ.`);
  });

  it("lịch sử của app bỏ ngày không có số đo", () => {
    const days = appDays({ 1: { percent: null }, 2: { over: true }, 6: { slow: 60, percent: 6, over: true } });
    expect(lines(of({ over: true, days }))).toContain("Đã vượt 1 trong 5 ngày có số đo trước đó.");
  });

  it("trên ngưỡng mà chưa đủ 10 request chậm", () => {
    expect(lines(of({ days: appDays({ 6: { requests: 20, slow: 9, percent: 45 } }) }))).toEqual(["45% request hôm nay chậm hơn 2 giây: 9 trong 20.", "Chưa đủ 10 request chậm để tính là nghẽn.", tail]);
  });

  it("vượt ngưỡng: không route nào vượt thì gửi người viết app; có route thì đếm", () => {
    const days = appDays({ 6: { slow: 51, percent: 5, over: true } });
    expect(lines(of({ over: true, days }))).toEqual([
      "hơn 5% request hôm nay chậm hơn 2 giây: 51 trong 1.000.",
      "Xem bảng Việc chậm nhiều nhất để gửi người viết app.",
      "Mới vượt hôm nay, 6 ngày trước chưa vượt lần nào.",
      tail,
    ]);
    expect(lines(of({ over: true, days, routes: [route(), route({ route: "b" }), route({ route: "c", over: false })] }))[1]).toBe(
      "2 việc chậm quá ngưỡng trong 7 ngày qua, xem bảng Việc chậm nhiều nhất.",
    );
  });
});

describe("đã báo ai ở từng chỗ (234)", () => {
  const hit = (name: string, id: number, toldAt: string | null = null) => ({ ...person(name, id), toldAt });
  const told = [{ messageId: 1, sentAt: at("17:00"), sentBy: "sep", recipients: 1 }];
  const of = (people: ReturnType<typeof hit>[]) => jira({ outage: outage({ people, told }) });

  it("báo một phần: dòng đã báo, nút chỉ còn người chưa báo", () => {
    const view = of([hit("an", 1, at("17:00")), hit("binh", 2)]);
    expect(view.told).toBe("sep đã báo 1 người lúc 17:00.");
    expect(view.message).toEqual({ service: "jira", people: [{ userId: 2, username: "binh" }], partial: true });
  });
  it("báo hết: không còn nút, không nói 'Không có ai khác để báo.'", () => {
    const view = of([hit("an", 1, at("17:00"))]);
    expect([view.told, view.message]).toEqual(["sep đã báo 1 người lúc 17:00.", null]);
    expect(lines(view).join(" ")).not.toContain("Không có ai khác để báo.");
  });
});

it("228: hàng đợi nghẽn thì nói bao nhiêu bản đang chờ là của board không ai mở", () => {
  const idleBoards = [
    { seq: 2, title: "Portal cũ", idleDays: 38, waiting: 4 },
    { seq: 3, title: null, idleDays: 35, waiting: 2 },
  ];
  const text = (patch: Parameters<typeof queue>[0]) => placeOf(overview({ queue: queue(patch) }), "queue").lines.find((l) => l.idleBoards)?.text;
  const stuck = { over: true, waiting: 9, longestWaitMs: 22 * 60_000 };
  expect(text({ ...stuck, idleBoards })).toBe("6 trong 9 là của board không ai mở: Portal cũ (4), Board #3 (2). Tạm dừng quét các board đó thì hàng đợi ngắn lại.");
  expect(text({ ...stuck, idleBoards: idleBoards.slice(0, 1) })).toBe("4 trong 9 là của board không ai mở: Portal cũ (4). Tạm dừng quét board đó thì hàng đợi ngắn lại.");
  expect(text({ ...stuck, idleBoards: [] })).toBeUndefined();
  expect(text({ waiting: 9, idleBoards })).toBeUndefined();
});
