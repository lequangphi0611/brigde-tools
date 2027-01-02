import { describe, expect, it } from "vitest";
import type { AttentionItemDto, ServiceItemDto } from "./api.ts";
import { adviceText, groupsOf, headlineText, noteText, rowOf, type RowContext } from "./attention-logic.ts";

const TODAY = "2026-12-30";
const ME = "quan-tri";
const at = (time: string, day = "30") => new Date(`2026-12-${day}T${time}:00+07:00`).toISOString();
const GB = 1024 ** 3;
const NAMES: Record<string, string> = { "worklog-assistant": "Worklog Assistant", todo: "Todo", translator: "Issue Translator", app: "Toàn app" };
const ctx: RowContext = { today: TODAY, viewer: ME, toolName: (id) => NAMES[id] ?? id, aiInList: false };

const person = (username: string, locked = false) => ({ userId: username.length, username, locked });
const people = (...names: string[]) => names.map((n) => person(n));

type Outage = NonNullable<ServiceItemDto["outage"]>;
function service(over: Partial<ServiceItemDto> & { outageOver?: Partial<Outage> | null; nowOver?: Partial<ServiceItemDto["now"]> } = {}): ServiceItemDto {
  const { outageOver = {}, nowOver = {}, ...rest } = over;
  const name = rest.service ?? "jira";
  return {
    id: `service:${name}`, kind: "service", level: "look", service: name, over: true, failedPercent: 5,
    now: { from: at("16:00"), calls: 100, failed: 60, limited: 0, percent: 60, ...nowOver },
    outage: outageOver && { service: name, from: at("16:20"), to: at("17:10"), ongoing: true, failures: 60, unattributed: 0, codes: [{ code: `${name}_failed:timeout`, count: 5 }], people: people("an", "binh"), directPeople: 2, ...outageOver },
    ...rest,
  };
}
const row = (item: AttentionItemDto, over: Partial<RowContext> = {}) => rowOf(item, { ...ctx, ...over })!;
const links = (item: AttentionItemDto) => row(item).links.map((l) => [l.label, l.to]);

describe("đầu trang", () => {
  it("câu chính theo số việc", () => {
    expect(headlineText({ count: 0, severe: 0 })).toBe("Không có việc nào cần xử lý");
    expect(headlineText({ count: 2, severe: 0 })).toBe("2 việc cần xem, chưa việc nào phải làm ngay");
    expect(headlineText({ count: 2, severe: 2 })).toBe("2 việc nên làm ngay");
    expect(headlineText({ count: 7, severe: 3 })).toBe("7 việc cần xử lý, trong đó 3 việc nên làm ngay");
  });
  it("câu khuyên: trống hẳn, chỉ để biết, hoặc nhiều hệ cùng nặng", () => {
    expect(adviceText({ count: 0, items: [] })).toMatch(/^App tự xem GitHub/);
    expect(adviceText({ count: 0, items: [{ id: "idle", kind: "idle", level: "info", idleDays: 30, people: [] }] })).toBe("Bên dưới là vài điều nên biết, lúc nào rảnh thì xem.");
    const jira = service({ level: "now" });
    const network = "Nhiều hệ cùng hỏng một lúc thường do mạng của máy chạy app, nên kiểm tra mạng trước.";
    expect(adviceText({ count: 2, items: [jira, service({ level: "now", service: "slack" })] })).toBe(network);
    const excluded = [
      service({ level: "now", service: "slack", nowOver: { failed: 10, limited: 80 } }),
      service({ level: "now", service: "ai", outageOver: { codes: [{ code: "ai_failed:key_rejected", count: 1 }] } }),
      service({ level: "now", service: "github", outageOver: { codes: [{ code: "github_failed:gh_not_found", count: 1 }] } }),
      service({ level: "look", service: "slack" }),
    ];
    for (const other of excluded) expect(adviceText({ count: 2, items: [jira, other] })).toBeNull();
  });
  it("dòng ghi chú ghi giờ VN, trống hẳn thì ngắn hơn", () => {
    expect(noteText({ checkedAt: at("17:20"), items: [] })).toBe("Tính lúc 17:20. Số đo trễ tối đa 5 phút.");
    expect(noteText({ checkedAt: at("17:20"), items: [service()] })).toBe("Tính lúc 17:20. Hết nguyên nhân thì dòng tự mất, không cần đánh dấu đã xong. Số đo trễ tối đa 5 phút.");
  });
  it("nhóm theo mức, giữ thứ tự của server, bỏ nhóm trống và loại việc lạ", () => {
    const disk: AttentionItemDto = { id: "disk", kind: "disk", level: "now", freeBytes: GB, totalBytes: null, limitBytes: 5 * GB };
    const unknown = { id: "x", kind: "board_unread", level: "now" } as unknown as AttentionItemDto;
    const groups = groupsOf({ items: [service({ level: "now" }), unknown, disk] }, ctx);
    expect(groups.map((g) => [g.level, g.name, g.rows.map((r) => r.id)])).toEqual([["now", "Nên làm ngay", ["service:jira", "disk"]]]);
  });
});

describe("hệ ngoài", () => {
  it("đang có sự cố: tiêu đề, nên báo, số lần gọi, người bị ảnh hưởng và nút báo", () => {
    const r = row(service({ outageOver: { people: [person("an"), person("binh"), person(ME), person("khoa", true)], directPeople: 4 } }));
    expect(r.title).toBe("Jira lỗi từ 16:20, lần lỗi gần nhất lúc 17:10");
    expect(r.todo).toBe("Chưa báo thì nên báo 2 người bị ảnh hưởng, để họ biết không phải lỗi của mình.");
    expect(r.why).toBe("Hỏng 60 trong 100 lần gọi từ 16:00 tới giờ (60%, ngưỡng 5%). 4 người bị ảnh hưởng, tính cả bạn và 1 người đã khoá.");
    expect(r.report?.people.map((p) => p.username)).toEqual(["an", "binh"]);
    expect(r.links.map((l) => [l.label, l.to])).toEqual([["Xem nguyên nhân ở trang Lỗi", "/admin/errors"]]);
  });
  it("bị bảo gọi chậm lại: key AI chung dẫn sang Cài đặt AI, hệ khác dẫn sang trang Lỗi", () => {
    const ai = service({ service: "ai", nowOver: { failed: 0, limited: 26, calls: 26 }, outageOver: { codes: [{ code: "ai_failed:rate_limited", count: 26 }] } });
    expect(row(ai).title).toBe("AI bảo app gọi chậm lại từ 16:20, lần gần nhất lúc 17:10");
    expect(row(ai).todo).toMatch(/^Thường là key AI chung hết hạn mức: .*Cài đặt AI\. Chưa báo thì nên báo 2 người/);
    expect(row(ai).why).toBe("26 trong 26 lần gọi từ 16:00 tới giờ bị bảo chậm lại. 2 người bị ảnh hưởng.");
    expect(links(ai)).toEqual([["Mở Cài đặt AI", "/admin/ai-settings"]]);
    const jira = service({ nowOver: { calls: 40, failed: 3, limited: 30 } });
    expect(row(jira).todo).toMatch(/^Jira đang giới hạn số lần app được gọi\. /);
    expect(row(jira).why).toMatch(/^30 trong 40 lần gọi từ 16:00 tới giờ bị bảo chậm lại\. 3 lần khác bị hỏng\./);
    expect(links(jira)).toEqual([["Xem nguyên nhân ở trang Lỗi", "/admin/errors"]]);
    // Không lần nào hỏng, mã nhiều nhất là bị giới hạn (số lần lúc này đã về 0): vẫn gọi là bị bảo chậm lại.
    expect(row(service({ nowOver: { failed: 0, limited: 0 }, outageOver: { codes: [{ code: "ai_failed:rate_limited", count: 1 }] }, service: "ai" })).title).toMatch(/^AI bảo app gọi chậm lại/);
  });
  it("key AI bị từ chối và ba lỗi GitHub CLI: nói nguyên nhân, dẫn đúng chỗ, không thêm câu thử mở", () => {
    const key = service({ service: "ai", outageOver: { codes: [{ code: "ai_failed:access_denied", count: 1 }], people: people(ME) } });
    expect(row(key).todo).toBe("Key AI chung bị từ chối hoặc thiếu quyền: kiểm tra hay thay key ở Cài đặt AI.");
    expect(row(key).why).toMatch(/1 người bị ảnh hưởng, tính cả bạn\. Không có ai khác để báo\.$/);
    expect(row(key).report).toBeNull();
    for (const code of ["github_failed:not_authenticated", "github_failed:scope_missing", "github_failed:gh_not_found"]) {
      const gh = service({ service: "github", outageOver: { codes: [{ code, count: 1 }], people: [] } });
      expect(row(gh).todo).toMatch(/máy/i);
      expect(row(gh).todo).not.toMatch(/Thử mở/);
      expect(row(gh).why).toMatch(/Chỉ việc app tự chạy bị ảnh hưởng, không có ai để báo\.$/);
      expect(links(gh)).toEqual([["Mở Tình trạng", "/status"]]);
    }
  });
  it("chỉ một người gặp, không ai để báo, không có lần gọi nào, không lần nào hỏng", () => {
    const one = service({ over: false, nowOver: { calls: 10, failed: 2, limited: 1, percent: 20 }, outageOver: { people: people("an"), directPeople: 1 } });
    expect(row(one).todo).toBe("Mới một người gặp: xem nguyên nhân trước rồi hãy quyết có báo không.");
    expect(row(one).why).toBe("Hỏng 2 trong 10 lần gọi từ 16:00 tới giờ. 1 lần khác bị bảo gọi chậm lại. 1 người bị ảnh hưởng.");
    const none = service({ service: "slack", nowOver: { calls: 0, failed: 0, percent: null }, outageOver: { people: [] } });
    expect(row(none).todo).toBe("Thử mở Slack trên máy chạy app. Không vào được thì do Slack hoặc do mạng.");
    expect(row(none).why).toMatch(/^Chưa có lần gọi nào từ 16:00 tới giờ\./);
    const ok = service({ service: "ai", nowOver: { calls: 8, failed: 0, percent: 0 }, outageOver: { people: people(ME) } });
    expect(row(ok).todo).toBe("Xem nguyên nhân ở trang Lỗi.");
    expect(row(ok).why).toMatch(/^8 lần gọi từ 16:00 tới giờ đều được\./);
  });
  it("nên báo khi từ 2 người tự gặp hoặc việc app tự chạy cũng hỏng; số trên câu là người nhận được", () => {
    const todoOf = (directPeople: number, unattributed: number) => row(service({ outageOver: { people: people("an", "binh", "chi"), directPeople, unattributed } })).todo;
    const tell = "Chưa báo thì nên báo 3 người bị ảnh hưởng, để họ biết không phải lỗi của mình.";
    expect(todoOf(2, 0)).toBe(tell);
    expect(todoOf(1, 4)).toBe(tell);
    expect(todoOf(1, 0)).toBe("Mới một người gặp: xem nguyên nhân trước rồi hãy quyết có báo không.");
  });
  it("link xem nguyên nhân nói rõ hệ nào cho trình đọc màn hình", () => {
    expect(row(service()).links[0]).toMatchObject({ label: "Xem nguyên nhân ở trang Lỗi", ariaLabel: "Xem nguyên nhân ở trang Lỗi: Jira" });
  });
  it("tỷ lệ làm tròn bằng ngưỡng mà đã vượt thì ghi hơn 5%", () => {
    expect(row(service({ nowOver: { calls: 419, failed: 21, percent: 5 } })).why).toMatch(/\(hơn 5%, ngưỡng 5%\)/);
  });
  it("vượt ngưỡng nhưng chưa thành sự cố: dẫn sang trang Tốc độ, không có nút báo", () => {
    const item = service({ service: "slack", nowOver: { calls: 40, failed: 6, limited: 2, percent: 15 }, outageOver: null });
    expect(row(item)).toMatchObject({
      title: "Slack hỏng 6 trong 40 lần gọi từ 16:00 tới giờ",
      todo: "Chưa thành sự cố nên chưa cần báo ai. Xem mấy ngày trước có bị không ở trang Tốc độ.",
      why: "Tỷ lệ hỏng 15%, ngưỡng 5%. 2 lần khác bị bảo gọi chậm lại.",
      report: null,
    });
    expect(links(item)).toEqual([["Mở trang Tốc độ", "/admin/speed"]]);
  });
});

describe("ổ đĩa và sao lưu", () => {
  it("số GB làm tròn xuống một số lẻ", () => {
    const disk = (freeBytes: number, totalBytes: number | null) => row({ id: "disk", kind: "disk", level: "look", freeBytes, totalBytes, limitBytes: 5 * GB });
    expect(disk(4.96 * GB, null).title).toBe("Ổ đĩa của máy chạy app chỉ còn 4,9 GB");
    expect(disk(4.96 * GB, null).why).toMatch(/^App nhắc từ khi còn dưới 5 GB\./);
    expect(disk(GB, 256 * GB).why).toMatch(/^Cả ổ 256 GB, app nhắc từ khi còn dưới 5 GB\./);
  });
  const backup = (reason: string, level: "now" | "look", lastGoodAt: string | null) => row({ id: "backup", kind: "backup", level, reason, lastGoodAt });
  it("mỗi lý do một câu, lý do lạ dùng câu chung", () => {
    expect(backup("corrupt", "now", null).title).toBe("Dữ liệu của app có thể đã hỏng");
    expect(backup("corrupt", "now", null).why).toBe("Chưa có bản sao lưu định kỳ nào. Có thể còn bản sao lưu lúc deploy.");
    expect(backup("low_disk", "look", at("09:00")).title).toBe("Không sao lưu được dữ liệu vì ổ đĩa gần đầy");
    expect(backup("busy", "look", at("09:00", "29")).title).toBe("Không sao lưu được vì chương trình khác đang giữ file dữ liệu của app");
    expect(backup("io_error", "look", at("09:00", "29"))).toMatchObject({ title: "Lần sao lưu dữ liệu gần nhất bị lỗi", why: "Bản sao lưu tốt gần nhất: 09:00 hôm qua." });
    expect(backup("constructor", "look", null).title).toBe("Lần sao lưu dữ liệu gần nhất bị lỗi");
  });
  it("mức nên làm ngay nói bản tốt đã hơn một ngày", () => {
    const r = backup("io_error", "now", at("09:00", "27"));
    expect(r.why).toBe("Bản sao lưu tốt gần nhất: 09:00 ngày 27/12, đã hơn một ngày.");
    expect(r.todo).toBe("Mở Tình trạng để xem mã lỗi và cách sửa. App vẫn tự thử lại mỗi giờ.");
    expect(backup("io_error", "now", null).why).toBe("Chưa có bản sao lưu định kỳ nào.");
  });
});

describe("người bị kẹt", () => {
  const stuck = (rows: Array<[string, number, boolean?]>, others: string[] = [], code = "jira_check_failed:unauthorized"): AttentionItemDto => ({
    id: "stuck", kind: "stuck", level: "look", tool: "worklog-assistant", code,
    people: rows.map(([name, count, locked]) => ({ person: person(name, locked), count, firstAt: at("08:00"), lastAt: at("10:00") })),
    others: people(...others),
  });
  const end = "App không biết sau đó đã được chưa. Dòng này tự mất lúc nửa đêm.";
  it("một người, không ai khác: nên hỏi, link tới từng lần", () => {
    const r = row(stuck([["hoa", 5]]));
    expect(r.title).toBe("hoa gặp lỗi “Jira không nhận token” 5 lần hôm nay");
    expect(r.todo).toBe("Nên hỏi hoa đang vướng gì ở Worklog Assistant.");
    expect(r.why).toBe(`Ở Worklog Assistant, lần cuối lúc 10:00. ${end}`);
    expect(r.links).toEqual([{ label: "Xem từng lần của hoa", to: "/admin/errors/$userId", userId: 3 }]);
  });
  it("chính mình, tài khoản khoá, và mã lạ", () => {
    expect(row(stuck([[ME, 4]])).title).toBe("quan-tri (bạn) gặp lỗi “Jira không nhận token” 4 lần hôm nay");
    expect(row(stuck([[ME, 4]])).todo).toBe("Đây là tài khoản của bạn, không cần nhắn ai.");
    expect(row(stuck([["khoa", 4, true]])).todo).toBe("Tài khoản này đang khoá nên không nhận được tin.");
    expect(row(stuck([["hoa", 3]], [], "ma_la")).title).toBe("hoa gặp lỗi “ma_la” 3 lần hôm nay");
  });
  it("nhiều người, hoặc có người khác cũng gặp: tìm nguyên nhân chung", () => {
    const two = row(stuck([["an", 5], ["binh", 3]], ["c1", "c2", "c3", "c4", "c5", "c6"]));
    expect(two.title).toBe("an và binh gặp đi gặp lại lỗi “Jira không nhận token” hôm nay");
    expect(two.todo).toMatch(/^6 người khác cũng gặp hôm nay/);
    expect(two.why).toBe(`Ở Worklog Assistant: an 5 lần, lần cuối lúc 10:00; binh 3 lần, lần cuối lúc 10:00. Cũng gặp: c1, c2, c3, c4, c5 và 1 người khác. ${end}`);
    expect(two.links).toEqual([{ label: "Mở trang Lỗi", to: "/admin/errors" }]);
    const four = row(stuck([["an", 9], ["binh", 8], ["chi", 7], ["dung", 3]]));
    expect(four.title).toBe("4 người gặp đi gặp lại lỗi “Jira không nhận token” hôm nay");
    expect(four.todo).toMatch(/^Nhiều người cùng gặp/);
    expect(four.why).toContain("chi 7 lần, lần cuối lúc 10:00; và 1 người khác.");
  });
});

describe("hàng đợi dịch", () => {
  const queue = (over: Partial<Extract<AttentionItemDto, { kind: "queue" }>>): AttentionItemDto => ({ id: "queue", kind: "queue", level: "look", over: false, paused: false, waiting: 0, longestWaitMs: null, waitMinutes: 15, failed: 0, later: 0, ...over });
  it("chỉ có bản hỏng, kèm tạm dừng và hẹn thử lại", () => {
    expect(row(queue({ failed: 4 })).title).toBe("4 bản dịch hỏng hẳn");
    expect(row(queue({ failed: 4 })).todo).toMatch(/Bản nào huỷ thì app cũng thôi/);
    const paused = row(queue({ failed: 4, paused: true, later: 7 }));
    expect(paused.todo).toMatch(/đang tạm dừng/);
    expect(paused.why).toMatch(/7 bản dịch chưa được, app đang hẹn giờ thử lại\.$/);
  });
  it("đang chờ quá ngưỡng, có dòng AI thì trỏ lên", () => {
    const item = queue({ over: true, waiting: 9, longestWaitMs: 15 * 60_000 + 10_000, later: 2, failed: 3 });
    expect(row(item).title).toBe("9 bản dịch đang chờ, lâu nhất hơn 15 phút");
    expect(row(item).todo).toBe("Mở Hàng đợi dịch để xem đang kẹt ở bản nào.");
    expect(row(item, { aiInList: true }).todo).toBe("Có thể do AI đang lỗi, xem dòng AI ở trên. AI chạy lại thì app tự dịch tiếp.");
    expect(row(item).why).toBe("App nhắc khi có bản chờ quá 15 phút. 2 bản dịch chưa được, app đang hẹn giờ thử lại. Ngoài ra 3 bản đã hỏng hẳn, có thể từ lâu.");
    expect(links(item)).toEqual([["Mở Hàng đợi dịch", "/queue"]]);
  });
});

describe("app chậm", () => {
  const route = (tool: string) => ({ tool, route: "GET /x", requests: 100, slow: 20, percent: 20, over: true, averageMs: 900, longestMs: 8000 });
  const slow = (over: boolean, percent: number, tools: string[]): AttentionItemDto => ({ id: "app_slow", kind: "app_slow", level: over ? "look" : "info", over, percent, slowMs: 2000, slowPercent: 5, routes: tools.map(route) });
  it("hôm nay vượt ngưỡng", () => {
    expect(row(slow(true, 6, ["worklog-assistant", "todo"])).title).toBe("Hôm nay app chậm: 6% request lâu hơn 2 giây");
    expect(row(slow(true, 6, ["worklog-assistant", "todo"])).why).toMatch(/Hay chậm nhất là ở Worklog Assistant\.$/);
    expect(row(slow(true, 5, [])).title).toBe("Hôm nay app chậm: hơn 5% request lâu hơn 2 giây");
    expect(row(slow(true, 5, [])).why).not.toContain("Hay chậm");
  });
  it("chỉ có việc chậm trong 7 ngày", () => {
    expect(row(slow(false, 1, ["worklog-assistant"]))).toMatchObject({ title: "Một việc của Worklog Assistant hay chậm", why: "Tính trong 7 ngày qua, nên sửa xong dòng này vẫn còn vài ngày." });
    expect(row(slow(false, 1, ["worklog-assistant", "worklog-assistant"]))).toMatchObject({ title: "2 việc trong app hay chậm", why: "Ở Worklog Assistant. Tính trong 7 ngày qua, nên sửa xong dòng này vẫn còn vài ngày." });
  });
});

describe("lỗi của app", () => {
  const appError = (rows: Array<[string, number, string?]>, who: string[] = []): AttentionItemDto => ({
    id: "app_error", kind: "app_error", level: "look", count: 0, people: people(...who),
    errors: rows.map(([code, count, tool = "app"]) => ({ tool, kind: "system", code, source: "x", count, lastAt: at("10:20") })),
  });
  const tail = "Dòng này tự mất lúc nửa đêm, kể cả khi chưa sửa.";
  it("một lỗi, nhiều lỗi", () => {
    const one = row(appError([["render_failed", 3, "todo"]], ["an", ME]));
    expect(one.title).toBe("Lỗi “Màn hình không hiện được” lặp lại 3 lần hôm nay");
    expect(one.why).toBe(`Ở Todo. Lần cuối lúc 10:20. Người gặp: an và quan-tri (bạn). ${tail}`);
    const many = row(appError([["render_failed", 9], ["poll_failed", 7], ["auto_log_failed", 5], ["ma_la", 3]]));
    expect(many.title).toBe("4 lỗi của app lặp lại hôm nay, tổng cộng 24 lần");
    expect(many.why).toBe(`“Màn hình không hiện được” 9 lần, “App quét GitHub không trọn” 7 lần, “App không tự log được theo lịch” 5 lần và 1 lỗi khác. Lần cuối lúc 10:20. Không gắn với tài khoản nào. ${tail}`);
    expect(row(appError([["render_failed", 3]])).why).toMatch(/^Ở Bridge Tools\./);
  });
  it("chưa cấu hình AI, không hiện được thông báo, và lẫn nhau", () => {
    const cfg = row(appError([["translate_failed:not_configured", 6]]));
    expect(cfg.title).toBe("Chưa cấu hình xong AI nên app chưa dịch được");
    expect(cfg.why).toBe("App thử 6 lần hôm nay đều không được, lần cuối lúc 10:20. Cấu hình xong thì dòng này vẫn còn tới nửa đêm.");
    for (const code of ["notice_failed", "toast_failed"]) {
      expect(row(appError([[code, 4]])).title).toBe("Máy chạy app không hiện được thông báo");
      expect(row(appError([[code, 4]])).why).toBe(`Hỏng 4 lần hôm nay, lần cuối lúc 10:20. ${tail}`);
    }
    const all = row(appError([["render_failed", 3], ["translate_failed:not_configured", 6], ["notice_failed", 4]]));
    expect(all.title).toContain("lặp lại 3 lần");
    expect(all.todo).toMatch(/AI cũng chưa cấu hình xong nên app chưa dịch được\. Máy chạy app cũng không hiện được thông báo\.$/);
    expect(all.links.map((l) => l.label)).toEqual(["Mở trang Lỗi", "Mở Tình trạng"]);
    const both = row(appError([["translate_failed:not_configured", 6], ["notice_failed", 4]]));
    expect(both.todo).toBe("Điền cho đủ ở Cài đặt AI. Nếu dịch bằng Claude CLI thì xem khối Claude CLI ở trang Tình trạng. Xong thì app tự dịch tiếp. Máy chạy app cũng không hiện được thông báo.");
    expect(both.links.map((l) => l.label)).toEqual(["Mở Cài đặt AI", "Mở Tình trạng"]);
  });
});

describe("chưa bắt đầu và lâu không dùng", () => {
  const notStarted = (...names: string[]): AttentionItemDto => ({ id: "not_started", kind: "not_started", level: "info", startDays: 7, people: people(...names) });
  const idle = (rows: Array<[string, number | null]>): AttentionItemDto => ({ id: "idle", kind: "idle", level: "info", idleDays: 30, people: rows.map(([name, lastUsedDaysAgo]) => ({ person: person(name), lastUsedDaysAgo })) });
  it("nêu tên tới 3 người, đông hơn thì đếm", () => {
    expect(row(notStarted("a", "b", "c"))).toMatchObject({ title: "a, b và c được cấp tool quá 7 ngày mà chưa dùng", why: "" });
    expect(row(notStarted("a", "b", "c", "d", "e", "f", "g"))).toMatchObject({ title: "7 người được cấp tool quá 7 ngày mà chưa dùng", why: "Gồm a, b, c, d, e và 2 người khác." });
    const r = row(idle([["a", 90], ["b", 60], ["c", null], ["d", 40], ["e", 35], ["f", 31]]));
    expect(r.title).toBe("6 người không dùng app từ 30 ngày trở lên");
    expect(r.why).toBe("Lần cuối dùng: a 90 ngày trước; b 60 ngày trước; c chưa thấy dùng từ lúc app bắt đầu đếm; d 40 ngày trước; e 35 ngày trước; và 1 người khác.");
  });
  it("chỉ có chính mình thì không cần nhắn", () => {
    expect(row(idle([[ME, 45]])).todo).toBe("Chỉ có bạn, không cần nhắn ai.");
    expect(row(notStarted(ME)).todo).toBe("Chỉ có bạn, không cần nhắn ai.");
    expect(links(notStarted("a"))).toEqual([["Mở trang Mức sử dụng", "/admin/usage"]]);
  });
});

describe("đã báo, đã hỏi (234)", () => {
  const hit = (name: string, toldAt: string | null = at("17:00"), locked = false) => ({ ...person(name, locked), toldAt });
  const told = [{ messageId: 1, sentAt: at("17:00"), sentBy: "sep", recipients: 2 }];
  const of = (people: ReturnType<typeof hit>[], over: Parameters<typeof service>[0] = {}) => row(service({ ...over, outageOver: { people, told, ...over.outageOver } }));
  const all = [hit("an"), hit("binh")];

  it("báo một phần: câu còn lại, nút còn lại, kể cả khi mới một người gặp", () => {
    const view = of([hit("an"), hit("binh", null)], { outageOver: { directPeople: 1 } });
    expect(view.todo).toBe("Còn 1 người chưa được báo, nên báo nốt để họ biết không phải lỗi của mình.");
    expect(view.told).toBe("sep đã báo 1 người lúc 17:00.");
    expect(view.report).toMatchObject({ partial: true, people: [{ username: "binh" }] });
  });
  it("báo hết: hệ thường, AI, và nguyên nhân có chỗ sửa riêng", () => {
    expect(of(all).todo).toBe("Thử mở Jira trên máy chạy app. Không vào được thì do Jira hoặc do mạng.");
    expect(of(all, { service: "ai" }).todo).toBe("Xem nguyên nhân ở trang Lỗi.");
    expect(of(all, { service: "ai", outageOver: { codes: [{ code: "ai_failed:key_rejected", count: 1 }] } }).todo).toBe("Key AI chung bị từ chối hoặc thiếu quyền: kiểm tra hay thay key ở Cài đặt AI.");
    expect(of(all).report).toBeNull();
    expect(of(all).why).not.toContain("Không có ai khác để báo.");
  });

  const who = (name: string, toldAt: string | null, locked = false) => ({ person: { ...person(name, locked), toldAt }, count: 5, firstAt: at("09:00"), lastAt: at("09:10"), toldAt });
  const stuck = (people: ReturnType<typeof who>[], others: string[] = []): AttentionItemDto => ({
    id: "stuck", kind: "stuck", level: "look", tool: "worklog-assistant", code: "jira_check_failed:unauthorized", people, others: others.map((n) => person(n)),
  });

  it("một người kẹt đã hỏi; sau đó vẫn gặp thì nói vậy", () => {
    expect(row(stuck([who("hoa", at("10:05"))])).todo).toBe("Đã hỏi hoa lúc 10:05. Chưa thấy trả lời thì nhắn qua chat.");
    expect(row(stuck([who("hoa", at("10:05"))])).why).not.toContain("đã hỏi");
    expect(row(stuck([who("hoa", at("09:05"))])).todo).toBe("Đã hỏi hoa lúc 09:05, sau đó vẫn gặp. Chưa thấy trả lời thì nhắn qua chat.");
  });
  it("nhiều người: dòng phụ ghi ai đã hỏi; chính mình và người khoá giữ câu cũ", () => {
    const why = row(stuck([who("hoa", at("10:05")), who("an", null), who(ME, at("10:05"))])).why;
    expect(why).toContain("hoa 5 lần, lần cuối lúc 09:10, đã hỏi lúc 10:05; an 5 lần, lần cuối lúc 09:10; quan-tri (bạn) 5 lần, lần cuối lúc 09:10.");
    expect(row(stuck([who("hoa", at("10:05"), true)])).todo).toBe("Tài khoản này đang khoá nên không nhận được tin.");
    expect(row(stuck([who("hoa", at("10:05"))], ["an"])).why).toContain("lần cuối lúc 09:10, đã hỏi lúc 10:05.");
  });
});

describe("dòng board không ai mở (228)", () => {
  const board = (seq: number, title: string | null, idleDays = 38, lastOpenedOn: string | null = "2026-11-22") => ({ seq, title, owner: "fake", number: seq, idleDays, lastOpenedOn });
  const item = (...boards: ReturnType<typeof board>[]): AttentionItemDto => ({ id: "idle_board", kind: "idle_board", level: "info", idleAfterDays: 30, boards });

  it("một board", () => {
    expect(row(item(board(2, "Portal cũ")))).toMatchObject({
      title: "Board Portal cũ không ai mở quá 30 ngày",
      todo: "App vẫn quét và dịch board này. Không cần nữa thì tạm dừng quét hoặc gỡ.",
      why: "Lần mở cuối: Portal cũ 38 ngày trước.",
      links: [{ label: "Mở trang Dữ liệu", to: "/admin/data" }],
    });
  });
  it("hai board, board chưa ai mở; quá ba board thì đếm phần còn lại", () => {
    expect(row(item(board(2, "Portal cũ"), board(3, null, 35, null)))).toMatchObject({
      title: "2 board không ai mở quá 30 ngày: Portal cũ, fake/3",
      why: "Lần mở cuối: Portal cũ 38 ngày trước; fake/3 chưa ai mở trong 35 ngày qua.",
    });
    expect(row(item(...["a", "b", "c", "d", "e"].map((name, i) => board(i + 1, name)))).title).toBe("5 board không ai mở quá 30 ngày: a, b, c và 2 board khác");
  });
});
