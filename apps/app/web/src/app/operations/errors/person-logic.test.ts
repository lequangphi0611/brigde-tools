import { describe, expect, it } from "vitest";
import { outageMessage, personMessage } from "./message-body.ts";
import { canMessage, personAdvice, personGroups, personSummary } from "./person-logic.ts";
import { at, outage, personErrors, row, toolName, who, TODAY } from "./test-data.ts";

const HELLO = "Chào bạn, ";
const appRow = row({ tool: "todo", kind: "web", code: "render_failed", outage: null });
const own = (over: Parameters<typeof row>[0] = {}) => row({ code: "worklog_refused:not_found", outage: null, ...over });

describe("câu kết luận của một người (225 AC-12)", () => {
  it("trùng hết sự cố, một hay nhiều lần, không biết hệ nào", () => {
    expect(personSummary(personErrors([row({ count: 5 })]))).toBe("Chưa chắc hoa làm sai: cả 5 lần lỗi hôm nay đều trùng lúc Jira lỗi");
    expect(personSummary(personErrors([row()]))).toBe("Chưa chắc hoa làm sai: lần lỗi hôm nay trùng lúc Jira lỗi");
    expect(personSummary(personErrors([row(), row({ outage: "ai" })]))).toBe("Chưa chắc hoa làm sai: cả 2 lần lỗi hôm nay đều trùng lúc Jira và AI lỗi");
    expect(personSummary(personErrors([row({ outage: null })], { duringOutage: 1 }))).toBe("Chưa chắc hoa làm sai: lần lỗi hôm nay trùng lúc một hệ ngoài lỗi");
  });
  it("không do họ, không lần nào trùng, lẫn lộn, không có lỗi", () => {
    expect(personSummary(personErrors([row(), appRow, appRow]))).toBe("Cả 3 lần lỗi hôm nay đều không phải do hoa");
    expect(personSummary(personErrors([appRow]))).toBe("Lần lỗi hôm nay không phải do hoa");
    expect(personSummary(personErrors([own({ count: 5 })]))).toBe("5 lần lỗi hôm nay, không lần nào trùng lúc hệ ngoài lỗi");
    expect(personSummary(personErrors([own({ count: 5 }), row({ count: 2 })]))).toBe("5 trong 7 lần lỗi hôm nay không trùng lúc hệ ngoài lỗi");
    expect(personSummary(personErrors([]))).toBe("Hôm nay hoa chưa gặp lỗi nào");
  });
});

describe("lời khuyên", () => {
  const advice = (data: ReturnType<typeof personErrors>, viewer = "admin") => personAdvice(data, viewer, toolName);
  it("sự cố đang diễn ra và đã qua", () => {
    expect(advice(personErrors([row()]))).toEqual([
      "Trước 16:20 hoa không gặp lỗi nào hôm nay.",
      "hoa nằm trong 2 người bị Jira ảnh hưởng. Đã báo cả nhóm thì không cần nhắn riêng.",
      "Khi Jira chạy lại mà hoa vẫn gặp lỗi này thì mới là vấn đề riêng.",
    ]);
    expect(advice(personErrors([row()], { outages: [outage({ ongoing: false })] }))[1]).toBe("Có thể nhắn hoa thử lại.");
  });
  it("lỗi có trước giờ sự cố, hay sự cố từ hôm qua, thì không nói trước đó không gặp gì", () => {
    expect(advice(personErrors([row({ firstAt: at("16:10") })]))[0]).toContain("nằm trong");
    expect(advice(personErrors([row()], { outages: [outage({ from: at("23:50", "2026-12-29") })] }))[0]).toContain("nằm trong");
  });
  it("lỗi riêng thì hỏi về tool nhiều lần nhất; chỉ lỗi app thì chỉ chỗ chép", () => {
    expect(advice(personErrors([own({ tool: "todo" }), own({ count: 4 })]))).toEqual(["Nên hỏi hoa đang vướng gì ở Worklog Assistant."]);
    expect(advice(personErrors([appRow]))).toEqual(["Lỗi của app thì cần người viết app sửa. Chép lỗi ở trang Lỗi, mục Lỗi của app."]);
    expect(advice(personErrors([]))).toEqual(["hoa báo lỗi mà ở đây không thấy: có thể hoa chưa đăng nhập, hoặc máy của hoa không kết nối được tới app. Hai trường hợp đó app không ghi được."]);
  });
  it("đang khoá, chính mình: không bảo hỏi hay nhắn, không có nút", () => {
    const locked = personErrors([own()], { person: who("hoa", 1, true) });
    expect(advice(locked)).toEqual(["Tài khoản này đang khoá nên không nhận được tin."]);
    expect(advice(personErrors([own()]), "hoa")).toEqual(["Đây là tài khoản của bạn."]);
    expect([canMessage(locked, "admin"), canMessage(personErrors([own()]), "hoa"), canMessage(personErrors([]), "admin"), canMessage(personErrors([own()]), "admin")]).toEqual([false, false, false, true]);
  });
});

describe("gom từng lần theo sự cố", () => {
  it("dòng liền nhau cùng sự cố một nhóm; khác đợt cùng hệ thì tách; lệch quá 15 phút thì không ghép", () => {
    const morning = outage({ from: at("09:00"), to: at("09:30"), ongoing: false });
    const data = personErrors(
      [row({ firstAt: at("08:50"), lastAt: at("08:50") }), row({ firstAt: at("09:10"), lastAt: at("09:10") }), own({ firstAt: at("10:00"), lastAt: at("10:00") }), row(), row({ firstAt: at("17:20"), lastAt: at("17:26") }), row({ firstAt: at("17:27"), lastAt: at("17:27") })],
      { outages: [outage(), morning] },
    );
    expect(personGroups(data).map((g) => [g.outage?.from ?? null, g.rows.length])).toEqual([[morning.from, 2], [null, 1], [at("16:20"), 2], [null, 1]]);
  });
});

describe("tin gợi ý (225 AC-13)", () => {
  const msg = (service: "jira" | "slack" | "github" | "ai", over: Parameters<typeof outage>[0] = {}, more: Parameters<typeof outage>[0][] = []) =>
    outageMessage(service, [outage({ service, ...over }), ...more.map((m) => outage({ service, ...m }))], TODAY, ["Issue Translator"]);
  it("đang lỗi theo từng hệ", () => {
    expect(msg("jira")).toBe(HELLO + "Jira đang lỗi từ 16:20 ngày 30/12 nên Worklog Assistant có thể báo lỗi. Đây không phải lỗi của bạn, chưa cần đổi token hay làm gì thêm. Lát nữa bạn thử lại nhé.");
    expect(msg("slack")).toBe(HELLO + "Slack đang lỗi từ 16:20 ngày 30/12 nên Slack Catchup có thể báo lỗi. Đây không phải lỗi của bạn. Lát nữa bạn thử lại nhé.");
    expect(msg("github")).toContain("GitHub đang lỗi từ 16:20 ngày 30/12 nên Issue Translator có thể báo lỗi.");
  });
  it("đã qua, qua nửa đêm, nhiều đợt", () => {
    expect(msg("jira", { ongoing: false })).toBe(HELLO + "từ 16:20 tới 17:11 ngày 30/12 Jira bị lỗi nên có thể bạn đã gặp lỗi ở Worklog Assistant. Đây không phải lỗi của bạn. Bạn thử lại giúp mình, vẫn lỗi thì nhắn mình qua chat nhé.");
    expect(msg("jira", { ongoing: false, from: at("23:50", "2026-12-29"), to: at("00:05") })).toContain("từ 23:50 ngày 29/12 tới 00:05 ngày 30/12 Jira bị lỗi");
    expect(msg("jira", { ongoing: false }, [{ ongoing: false, from: at("09:00"), to: at("09:30") }])).toBe(HELLO + "hôm nay 30/12 Jira lỗi vài lần nên có thể bạn đã gặp lỗi ở Worklog Assistant. Đây không phải lỗi của bạn. Bạn thử lại giúp mình, vẫn lỗi thì nhắn mình qua chat nhé.");
  });
  it("AI: key chung, AI chậm, lỗi khác", () => {
    const code = (c: string) => ({ codes: [{ code: c, count: 2 }] });
    const key = HELLO + "phần AI của Bridge Tools đang trục trặc từ 16:20 ngày 30/12 vì key AI chung có vấn đề. Bạn không cần làm gì, mình đang xử lý. Trong lúc chờ, bạn vẫn dùng được các phần không cần AI.";
    expect(msg("ai", code("ai_failed:key_rejected"))).toBe(key);
    expect(msg("ai", code("ai_failed:rate_limited"))).toBe(key);
    expect(msg("ai", code("ai_failed:timeout"))).toBe(HELLO + "AI đang trả lời chậm từ 16:20 ngày 30/12 nên phần dịch và soạn nháp có thể báo lỗi. Đây không phải lỗi của bạn. Bạn chờ vài phút rồi thử lại nhé.");
    expect(msg("ai", code("ai_failed:unreachable"))).toBe(HELLO + "AI đang lỗi từ 16:20 ngày 30/12 nên Issue Translator có thể báo lỗi. Đây không phải lỗi của bạn. Lát nữa bạn thử lại nhé.");
  });
  it("một người: lỗi riêng trước, kèm câu token và mã lạ", () => {
    const of = (rows: Parameters<typeof personErrors>[0]) => personMessage(personErrors(rows), toolName);
    expect(of([own({ count: 3 }), row({ count: 9 })])).toBe('Chào hoa, mình thấy ngày 30/12 bạn gặp lỗi "Jira không tìm thấy ticket" 3 lần ở Worklog Assistant. Bạn có đang vướng không? Nhắn mình qua chat nếu cần giúp nhé.');
    expect(of([own({ code: "jira_check_failed:unauthorized", count: 3 })])).toContain("Bạn có đang vướng không? Nếu Jira không nhận token, bạn tạo token mới rồi dán lại ở trang Kết nối Jira. Nhắn mình");
    expect(of([own({ code: "ma_la", count: 3 })])).toContain("bạn gặp lỗi 3 lần ở Worklog Assistant.");
  });
  it("một người: rồi sự cố, rồi lỗi của app; chỉ lỗi hệ ngoài lẻ tẻ thì không gợi ý chữ", () => {
    expect(personMessage(personErrors([row(), appRow]), toolName)).toContain("Jira đang lỗi từ 16:20");
    expect(personMessage(personErrors([appRow]), toolName)).toBe("Chào hoa, ngày 30/12 bạn gặp lỗi ở Todo. Đây là lỗi của app, không phải do bạn, mình đang nhờ sửa. Bạn thử tải lại trang giúp mình nhé.");
    expect(personMessage(personErrors([row({ kind: "external", code: "jira_failed:timeout", outage: null })]), toolName)).toBeNull();
  });
});
