import { describe, expect, it } from "vitest";
import { isAsked, outageMessage, personMessage } from "./message-body.ts";
import { bandText, canMessage, personAdvice, personGroups, personSummary, personTitle } from "./person-logic.ts";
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
    const jiraDown = row({ kind: "external", code: "jira_failed:timeout" });
    expect(personSummary(personErrors([jiraDown, appRow, appRow]))).toBe("Cả 3 lần lỗi hôm nay đều không phải do hoa");
    // Có lỗi thao tác trùng sự cố thì chưa kết luận được: không nói "không phải do".
    expect(personSummary(personErrors([row({ count: 5 }), appRow]))).toBe("Chưa chắc hoa làm sai: 5 trong 6 lần lỗi hôm nay trùng lúc Jira lỗi, còn lại không phải do hoa");
    expect(personSummary(personErrors([row(), row({ outage: "ai" }), appRow]))).toBe("Chưa chắc hoa làm sai: 2 trong 3 lần lỗi hôm nay trùng lúc một hệ ngoài lỗi, còn lại không phải do hoa");
    expect(personSummary(personErrors([appRow]))).toBe("Lần lỗi hôm nay không phải do hoa");
    expect(personSummary(personErrors([own({ count: 5 })]))).toBe("5 lần lỗi hôm nay, không lần nào trùng lúc hệ ngoài lỗi");
    expect(personSummary(personErrors([own({ count: 5 }), row({ count: 2 })]))).toBe("5 trong 7 lần lỗi hôm nay không trùng lúc hệ ngoài lỗi");
    expect(personSummary(personErrors([]))).toBe("Hôm nay hoa chưa gặp lỗi nào");
  });
});

const ADMIN_CODES = ["ai_failed:key_rejected", "ai_failed:access_denied", "github_failed:not_authenticated", "github_failed:scope_missing", "github_failed:gh_not_found"];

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
  it("sự cố chỉ có một người thì không nói nằm trong nhóm", () => {
    expect(advice(personErrors([row()], { outages: [outage({ people: [who("hoa", 1)] })] }))).toEqual([
      "Trước 16:20 hoa không gặp lỗi nào hôm nay.",
      "Khi Jira chạy lại mà hoa vẫn gặp lỗi này thì mới là vấn đề riêng.",
    ]);
  });
  it("lời khuyên và tin cùng nói về một sự cố: đang diễn ra trước, rồi nhiều lần nhất", () => {
    const past = outage({ service: "ai", ongoing: false, failures: 9, codes: [{ code: "ai_failed:timeout", count: 9 }] });
    const small = outage({ failures: 2 });
    const data = personErrors([row({ count: 9, outage: "ai" }), row()], { outages: [past, small] });
    expect(advice(data).join(" ")).toContain("bị Jira ảnh hưởng");
    expect(personMessage(data, toolName)?.body).toContain("Jira đang lỗi");
    const bothPast = personErrors([row({ outage: "ai" }), row({ count: 5 })], { outages: [outage({ ongoing: false, failures: 2 }), past] });
    expect(advice(bothPast).join(" ")).toContain("Khi AI chạy lại");
    expect(personMessage(bothPast, toolName)?.body).toContain("AI bị lỗi");
  });
  it("sự cố do key AI chung hay tài khoản GitHub chung: không khuyên thử lại, cần admin", () => {
    for (const code of ADMIN_CODES) {
      const service = code.startsWith("ai_") ? "ai" : "github";
      for (const ongoing of [true, false]) {
        const data = personErrors([row({ outage: service })], { outages: [outage({ service, ongoing, codes: [{ code, count: 3 }], people: [who("hoa", 1)] })] });
        const lines = advice(data);
        expect([code, lines]).toEqual([code, expect.arrayContaining(["Cần admin xử lý trước."])]);
        expect(lines.join(" ")).not.toContain("thử lại");
        expect(advice(data, "hoa")).toContain("Cần admin xử lý trước.");
      }
    }
  });
  it("key AI chung bị giới hạn nhịp: đang lỗi thì cần admin, đã qua thì thử lại được", () => {
    const of = (ongoing: boolean) => advice(personErrors([row({ outage: "ai" })], { outages: [outage({ service: "ai", ongoing, codes: [{ code: "ai_failed:rate_limited", count: 3 }], people: [who("hoa", 1)] })] }));
    expect(of(true)).toContain("Cần admin xử lý trước.");
    expect(of(false)).toContain("Có thể nhắn hoa thử lại.");
    expect(of(false)).not.toContain("Cần admin xử lý trước.");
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
  it("lỗi riêng lẫn lỗi trùng sự cố: nói luôn phần trùng không cần hỏi", () => {
    const ASK = "Nên hỏi hoa đang vướng gì ở Worklog Assistant.";
    expect(advice(personErrors([own(), row({ count: 2 })]))).toEqual([ASK, "2 lần còn lại trùng lúc Jira lỗi, không cần hỏi về phần đó."]);
    expect(advice(personErrors([own(), row(), row({ outage: "ai" })]))[1]).toBe("2 lần còn lại trùng lúc một hệ ngoài lỗi, không cần hỏi về phần đó.");
    expect(advice(personErrors([own()], { duringOutage: 1, total: 2 }))[1]).toBe("1 lần còn lại trùng lúc một hệ ngoài lỗi, không cần hỏi về phần đó.");
    // Còn lỗi khác ngoài phần riêng và phần trùng thì không gọi là "còn lại".
    for (const other of [appRow, row({ kind: "external", code: "jira_failed:timeout", outage: null })]) {
      expect(advice(personErrors([own(), row({ count: 2 }), other]))[1]).toBe("2 lần trùng lúc Jira lỗi, không cần hỏi về phần đó.");
    }
  });
  it("lỗi không thuộc tool nào thì nói Bridge Tools", () => {
    expect(advice(personErrors([own({ tool: "app" })]))).toEqual(["Nên hỏi hoa đang vướng gì ở Bridge Tools."]);
    expect(personMessage(personErrors([own({ tool: "app" })]), toolName)?.body).toContain("1 lần ở Bridge Tools.");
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
    outageMessage(service, [outage({ service, ...over }), ...more.map((m) => outage({ service, ...m }))], TODAY, ["Issue Translator"]).body;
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
  it("'vài lần' chỉ đếm đợt kết thúc hôm nay", () => {
    const yesterday = { ongoing: false, from: at("09:00", "2026-12-29"), to: at("09:30", "2026-12-29") };
    expect(msg("jira", { ongoing: false }, [yesterday])).toContain("từ 16:20 tới 17:11 ngày 30/12 Jira bị lỗi");
  });
  it("AI: key chung, AI chậm, lỗi khác", () => {
    const code = (c: string) => ({ codes: [{ code: c, count: 2 }] });
    const key = HELLO + "phần AI của Bridge Tools đang trục trặc từ 16:20 ngày 30/12 vì key AI chung có vấn đề. Bạn không cần làm gì, mình đang xử lý. Trong lúc chờ, bạn vẫn dùng được các phần không cần AI.";
    expect(msg("ai", code("ai_failed:key_rejected"))).toBe(key);
    expect(msg("ai", code("ai_failed:rate_limited"))).toBe(key);
    expect(msg("ai", code("ai_failed:access_denied"))).toBe(key);
    expect(msg("ai", code("ai_failed:timeout"))).toBe(HELLO + "AI đang trả lời chậm từ 16:20 ngày 30/12 nên phần dịch và soạn nháp có thể báo lỗi. Đây không phải lỗi của bạn. Bạn chờ vài phút rồi thử lại nhé.");
    expect(msg("ai", code("ai_failed:unreachable"))).toBe(HELLO + "AI đang lỗi từ 16:20 ngày 30/12 nên Issue Translator có thể báo lỗi. Đây không phải lỗi của bạn. Lát nữa bạn thử lại nhé.");
  });
  it("giới hạn nhịp đã qua thì dùng tin đã qua thường", () => {
    expect(msg("ai", { ongoing: false, codes: [{ code: "ai_failed:rate_limited", count: 2 }] })).toContain("AI bị lỗi nên có thể bạn đã gặp lỗi ở Issue Translator.");
  });
  it("key AI chung đã qua vẫn nói như đang lỗi, vì key có thể vẫn hỏng", () => {
    for (const c of ["ai_failed:key_rejected", "ai_failed:access_denied"]) {
      expect(msg("ai", { ongoing: false, codes: [{ code: c, count: 2 }] })).toBe(msg("ai", { codes: [{ code: c, count: 2 }] }));
    }
  });
  it("tài khoản GitHub chung hay gh trên máy: không bảo thử lại, đang lỗi hay đã qua", () => {
    const text = HELLO + "phần GitHub của Bridge Tools đang trục trặc từ 16:20 ngày 30/12. Đây không phải lỗi của bạn. Bạn không cần làm gì, mình đang xử lý.";
    for (const reason of ["not_authenticated", "scope_missing", "gh_not_found"]) {
      for (const ongoing of [true, false]) expect(msg("github", { ongoing, codes: [{ code: `github_failed:${reason}`, count: 2 }] })).toBe(text);
    }
  });
  it("một người: lỗi riêng trước, kèm câu token và mã lạ", () => {
    const of = (rows: Parameters<typeof personErrors>[0]) => personMessage(personErrors(rows), toolName)?.body;
    expect(of([own({ count: 3 }), row({ count: 9 })])).toBe('Chào hoa, mình thấy ngày 30/12 bạn gặp lỗi "Jira không tìm thấy ticket" 3 lần ở Worklog Assistant. Bạn có đang vướng không? Nhắn mình qua chat nếu cần giúp nhé.');
    expect(of([own({ code: "jira_check_failed:unauthorized", count: 3 })])).toContain("Bạn có đang vướng không? Nếu Jira không nhận token, bạn tạo token mới rồi dán lại ở trang Kết nối Jira. Nhắn mình");
    expect(of([own({ code: "ma_la", count: 3 })])).toContain("bạn gặp lỗi 3 lần ở Worklog Assistant.");
  });
  it("một người: rồi sự cố, rồi lỗi của app", () => {
    expect(personMessage(personErrors([row(), appRow]), toolName)?.body).toContain("Jira đang lỗi từ 16:20");
    expect(personMessage(personErrors([appRow]), toolName)?.body).toBe("Chào hoa, ngày 30/12 bạn gặp lỗi ở Todo. Đây là lỗi của app, không phải do bạn, mình đang nhờ sửa. Bạn thử tải lại trang giúp mình nhé.");
  });
});

describe("chỉ có lỗi hệ ngoài lẻ tẻ", () => {
  const ext = (code: string, over: Parameters<typeof row>[0] = {}) => row({ kind: "external", code, outage: null, ...over });
  const tail = "Đây không phải lỗi của bạn. Bạn thử lại giúp mình, vẫn lỗi thì nhắn mình qua chat nhé.";
  const APP_ONLY = "Lỗi của app thì cần người viết app sửa. Chép lỗi ở trang Lỗi, mục Lỗi của app.";

  it("khuyên thử lại, kèm câu lỗi app khi có; tin nói đúng lỗi nhiều lần nhất, trước lỗi app", () => {
    const rows = [ext("jira_failed:timeout", { count: 2 }), ext("slack_failed:timeout", { tool: "slack-catchup" })];
    expect(personAdvice(personErrors(rows), "admin", toolName)).toEqual(["Lỗi của hệ ngoài, chưa thành sự cố. Có thể nhắn hoa thử lại."]);
    expect(personAdvice(personErrors([...rows, appRow]), "admin", toolName)).toEqual(["Lỗi của hệ ngoài, chưa thành sự cố. Có thể nhắn hoa thử lại.", APP_ONLY]);
    expect(personMessage(personErrors([...rows, appRow]), toolName)?.body).toBe(`Chào hoa, ngày 30/12 bạn gặp lỗi "Jira không trả lời kịp" ở Worklog Assistant. ${tail}`);
    expect(personMessage(personErrors([ext("ma_la", { tool: "app" })]), toolName)?.body).toBe(`Chào hoa, ngày 30/12 bạn gặp lỗi ở Bridge Tools. ${tail}`);
  });
  it("thử lại cũng vô ích: key AI chung, board hay tài khoản GitHub", () => {
    for (const code of ["ai_failed:key_rejected", "ai_failed:access_denied", "github_failed:project_not_found", "github_failed:scope_missing", "github_failed:not_authenticated", "github_failed:gh_not_found"]) {
      const data = personErrors([ext("jira_failed:timeout", { count: 9 }), ext(code)]);
      expect([code, personAdvice(data, "admin", toolName)]).toEqual([code, ["Lỗi của hệ ngoài, hoa thử lại cũng chưa được. Cần admin xử lý trước."]]);
      expect(personMessage(data, toolName)?.body).toMatch(/Đây không phải lỗi của bạn\. Bạn không cần làm gì, mình đang xử lý\.$/);
    }
  });
  it("giới hạn nhịp lẻ tẻ: thử lại được", () => {
    const data = personErrors([ext("ai_failed:rate_limited")]);
    expect(personAdvice(data, "admin", toolName)).toEqual(["Lỗi của hệ ngoài, chưa thành sự cố. Có thể nhắn hoa thử lại."]);
    expect(personMessage(data, toolName)?.body).toContain(tail);
  });
  it("đang khoá hay chính mình thì không bảo nhắn", () => {
    expect(personAdvice(personErrors([ext("jira_failed:timeout")]), "hoa", toolName)).toEqual(["Đây là tài khoản của bạn."]);
  });
});

describe("tiêu đề trang của một người", () => {
  it("chưa biết tên thì vẫn có tiêu đề", () => {
    expect([personTitle(null), personTitle(personErrors([]))]).toEqual(["Lỗi của một người", "Lỗi của hoa hôm nay"]);
  });
});

describe("việc tin nói tới đi theo đúng câu chữ (234)", () => {
  const outageAbout = (outages: Parameters<typeof outageMessage>[1], service: "jira" | "ai" | "github" = "jira") => outageMessage(service, outages, TODAY, []).about;
  const jira = (from: string, to: string | null) => ({ kind: "outage", service: "jira", from, to });
  const past = (from: string, to: string, fromDay?: string) => outage({ ongoing: false, from: at(from, fromDay), to: at(to) });

  it("câu nói đang lỗi thì không có giờ kết thúc", () => {
    expect(outageAbout([outage()])).toEqual(jira(at("16:20"), null));
    expect(outageAbout([outage({ service: "ai", codes: [{ code: "ai_failed:timeout", count: 3 }] })], "ai")).toEqual({ kind: "outage", service: "ai", from: at("16:20"), to: null });
  });
  it("key AI và tài khoản GitHub chung: kể cả khi đợt đó đã qua", () => {
    for (const [service, code] of [["ai", "ai_failed:key_rejected"], ["github", "github_failed:gh_not_found"]] as const) {
      expect(outageAbout([outage({ service, ongoing: false, codes: [{ code, count: 3 }] })], service)).toEqual({ kind: "outage", service, from: at("16:20"), to: null });
    }
  });
  it("câu từ … tới … lấy đúng hai giờ được nêu, kể cả khác ngày", () => {
    expect(outageAbout([past("23:10", "09:30", "2026-12-29")])).toEqual(jira(at("23:10", "2026-12-29"), at("09:30")));
  });
  it("câu lỗi vài lần: từ đầu đợt đầu tới cuối đợt cuối", () => {
    expect(outageAbout([past("14:00", "14:30"), past("11:00", "11:10"), past("09:00", "09:30")])).toEqual(jira(at("09:00"), at("14:30")));
  });
  it("lỗi riêng, lỗi lẻ: tool và mã của dòng được nêu; lỗi app: mã nhiều nhất ở tool đó", () => {
    const about = (rows: Parameters<typeof personErrors>[0]) => personMessage(personErrors(rows), toolName)?.about;
    const app = (code: string, count: number) => row({ kind: "system", tool: "todo", code, count, outage: null });
    expect(about([row({ outage: null, code: "worklog_refused:not_found" })])).toEqual({ kind: "error", tool: "worklog-assistant", code: "worklog_refused:not_found" });
    expect(about([row({ kind: "external", code: "jira_failed:timeout", outage: null })])).toEqual({ kind: "error", tool: "worklog-assistant", code: "jira_failed:timeout" });
    expect(about([app("internal", 1), app("unhandled", 4)])).toEqual({ kind: "error", tool: "todo", code: "unhandled" });
    expect(about([row({ kind: "external", code: "jira_failed:timeout" })])).toEqual(jira(at("16:20"), null));
  });
  it("bị kẹt hai mã: nháp ưu tiên mã chưa hỏi", () => {
    const rows = [row({ outage: null, count: 5 }), row({ outage: null, code: "worklog_refused:not_found", count: 3 })];
    const told = [{ messageId: 1, sentAt: at("17:00"), sentBy: "admin", recipients: 1, tool: "worklog-assistant", code: "jira_check_failed:unauthorized" }];
    const message = personMessage(personErrors(rows, { told }), toolName)!;
    expect(message.about).toEqual({ kind: "error", tool: "worklog-assistant", code: "worklog_refused:not_found" });
    expect(message.body).toContain('"Jira không tìm thấy ticket" 3 lần');
  });
});

describe("trang một người khi đã hỏi, đã báo (234)", () => {
  const TOKEN = "jira_check_failed:unauthorized";
  const ask = (over: { sentBy?: string | null; code?: string; time?: string; day?: string } = {}) => ({
    messageId: 1, sentAt: at(over.time ?? "17:00", over.day), sentBy: over.sentBy === undefined ? "sep" : over.sentBy, recipients: 1, tool: "worklog-assistant", code: over.code ?? TOKEN,
  });
  const advice = (rows: Parameters<typeof personErrors>[0], told: ReturnType<typeof ask>[], over: Parameters<typeof personErrors>[1] = {}) => personAdvice(personErrors(rows, { told, ...over }), "admin", toolName);
  const token = row({ outage: null, count: 5 });
  const ticket = (count: number) => row({ outage: null, code: "worklog_refused:not_found", count });

  it("ai hỏi: mình, người khác, không rõ; sau đó vẫn gặp thì nói thêm", () => {
    expect(advice([token], [ask({ sentBy: "admin" })])).toEqual(["Bạn đã hỏi hoa lúc 17:00 về lỗi “Jira không nhận token”."]);
    expect(advice([token], [ask({ sentBy: null })])).toEqual(["Đã hỏi hoa lúc 17:00 về lỗi “Jira không nhận token”."]);
    expect(advice([token], [ask({ time: "10:05" })])).toEqual(["sep đã hỏi hoa lúc 10:05 về lỗi “Jira không nhận token”. Sau đó vẫn gặp, lần cuối lúc 16:25."]);
  });
  it("mỗi mã một câu, lấy tin mới nhất", () => {
    expect(advice([token], [ask(), ask({ time: "16:30" })])).toHaveLength(1);
  });
  it("còn mã chưa hỏi gặp từ 3 lần mới nhắc hỏi thêm", () => {
    expect(advice([token, ticket(3)], [ask()])[1]).toBe("Nên hỏi thêm về lỗi “Jira không tìm thấy ticket”.");
    expect(advice([token, ticket(2)], [ask()])).toHaveLength(1);
    expect(advice([token], [])).toEqual(["Nên hỏi hoa đang vướng gì ở Worklog Assistant."]);
  });
  it("lỗi hệ ngoài lẻ đã hỏi thì bỏ vế nhắn thử lại", () => {
    const external = row({ kind: "external", code: "jira_failed:timeout", outage: null });
    expect(advice([external], [ask({ code: "jira_failed:timeout" })])[1]).toBe("Lỗi của hệ ngoài, chưa thành sự cố.");
  });

  const told = [{ messageId: 2, sentAt: at("17:00"), sentBy: "sep", recipients: 1 }];
  const hit = (name: string, toldAt: string | null = null) => ({ ...who(name, name === "hoa" ? 1 : 2), toldAt });
  const during = (people: ReturnType<typeof hit>[], over: Parameters<typeof outage>[0] = {}) => personErrors([row()], { outages: [outage({ people, told, ...over })] });
  const of = (data: ReturnType<typeof during>) => personAdvice(data, "admin", toolName).join(" ");

  it("đã được báo, chưa được báo trong khi người khác đã, và người gửi", () => {
    const mine = during([hit("hoa", at("17:00")), hit("an")]);
    expect(of(mine)).toContain("Đã báo hoa về lần Jira lỗi này, không cần nhắn riêng.");
    expect(bandText(mine.outages[0]!, mine)).toBe("2 người bị ảnh hưởng. Đã báo hoa lúc 17:00.");
    const others = during([hit("hoa"), hit("an", at("17:00"))]);
    expect(of(others)).toContain("hoa nằm trong 2 người bị Jira ảnh hưởng, nhưng chưa được báo.");
    expect(bandText(others.outages[0]!, others)).toBe("2 người bị ảnh hưởng");
    const sender = during([hit("hoa", at("17:00")), hit("an")], { told: [{ ...told[0]!, sentBy: "hoa" }] });
    expect(of(sender)).not.toMatch(/nhắn riêng|được báo|Đã báo/);
    expect(bandText(sender.outages[0]!, sender)).toBe("2 người bị ảnh hưởng");
  });
  it("sự cố đã qua mà đã báo thì không bảo nhắn thử lại", () => {
    expect(of(during([hit("hoa", at("17:00"))], { ongoing: false }))).not.toContain("thử lại");
  });
});

describe("nhãn lỗi lấy của đúng dòng đang hiện (234)", () => {
  const CODE = "ai_failed:key_rejected";
  const shared = row({ kind: "external", code: CODE, tool: "translator", outage: null });
  const mine = row({ kind: "input", code: CODE, tool: "translator", outage: null });
  const told = [{ messageId: 1, sentAt: at("17:00"), sentBy: "sep", recipients: 1, tool: "translator", code: CODE }];
  const first = (rows: Parameters<typeof personErrors>[0]) => personAdvice(personErrors(rows, { told }), "admin", toolName)[0];

  it("câu đã hỏi: key chung, key riêng; có cả hai hoặc không còn dòng nào thì không khẳng định", () => {
    expect(first([shared])).toContain("“Key AI chung bị từ chối”");
    expect(first([mine])).toContain("“Key AI riêng bị từ chối”");
    expect(first([shared, mine])).toContain("“Key AI bị từ chối”");
    expect(first([row({ outage: null })])).toContain("“Key AI bị từ chối”");
  });
  it("tin gợi ý mang loại lỗi của dòng được nêu", () => {
    expect(personMessage(personErrors([shared]), toolName)?.errorKind).toBe("external");
    expect(personMessage(personErrors([mine]), toolName)?.errorKind).toBe("input");
  });
});

describe("tin đã hỏi đúng tool, đúng mã (234)", () => {
  const CODE = "jira_check_failed:unauthorized";
  const tin = (tool: string, time: string) => ({ messageId: 1, sentAt: at(time), sentBy: "sep", recipients: 1, tool, code: CODE });
  const mine = row({ outage: null });
  const elsewhere = row({ outage: null, tool: "todo", firstAt: at("18:00"), lastAt: at("18:00") });

  it("lấy tin mới nhất của đúng tool; lần gặp ở tool khác không tính", () => {
    const told = [tin("todo", "17:10"), tin("worklog-assistant", "17:00"), tin("worklog-assistant", "16:30")];
    const lines = personAdvice(personErrors([mine, elsewhere], { told }), "admin", toolName);
    expect(lines.filter((l) => l.includes("đã hỏi"))).toEqual([
      "sep đã hỏi hoa lúc 17:10 về lỗi “Jira không nhận token”. Sau đó vẫn gặp, lần cuối lúc 18:00.",
      "sep đã hỏi hoa lúc 17:00 về lỗi “Jira không nhận token”.",
    ]);
  });
  it("cùng mã ở hai tool: hỏi ở tool này chưa phải hỏi ở tool kia", () => {
    const data = personErrors([mine, elsewhere], { told: [tin("worklog-assistant", "17:00")] });
    expect([isAsked(data, mine), isAsked(data, elsewhere)]).toEqual([true, false]);
  });
  it("gặp lần cuối đúng giờ hỏi thì không nói sau đó vẫn gặp", () => {
    expect(personAdvice(personErrors([mine], { told: [tin("worklog-assistant", "16:25")] }), "admin", toolName)[0]).not.toContain("Sau đó");
  });
  it("lỗi app: mã nhiều nhất trong tool được nêu, không lấy mã của tool khác", () => {
    const app = (tool: string, code: string, count: number) => row({ kind: "system", tool, code, count, outage: null });
    const rows = [app("todo", "internal", 2), app("todo", "unhandled", 2), app("translator", "poll_failed", 3)];
    expect(personMessage(personErrors(rows), toolName)?.about).toEqual({ kind: "error", tool: "todo", code: "internal" });
  });
});
