import { describe, expect, it } from "vitest";
import { adviceText, appCopyText, codeEntry, headlineText, reasonOf, recipientsOf, sourceLines, sourceTold } from "./errors-logic.ts";
import { at, group, outage, overview, repeated, source, toolName, who } from "./test-data.ts";

describe("câu đầu trang (225 AC-10)", () => {
  it("chưa có lỗi: hôm nay, rồi cả 7 ngày", () => {
    expect(headlineText(overview({ total: 0, weekTotal: 2 }))).toBe("Hôm nay chưa có lỗi nào");
    expect(headlineText(overview({ total: 0, weekTotal: 0, sources: [] }))).toBe("7 ngày qua chưa có lỗi nào");
  });
  it("một sự cố đang diễn ra, đã qua, không có hoặc nhiều đợt", () => {
    expect(headlineText(overview())).toBe("3 lỗi hôm nay, đều vì Jira lỗi từ 16:20");
    expect(headlineText(overview({ outages: [outage({ ongoing: false })] }))).toBe("3 lỗi hôm nay, đều vì Jira lỗi từ 16:20 tới 17:11");
    expect(headlineText(overview({ outages: [] }))).toBe("3 lỗi hôm nay, đều vì Jira");
    expect(headlineText(overview({ outages: [outage(), outage({ from: at("09:00"), to: at("09:30") })] }))).toBe("3 lỗi hôm nay, đều vì Jira");
  });
  it("sự cố bắt đầu từ hôm qua", () => {
    expect(headlineText(overview({ outages: [outage({ from: at("22:10", "2026-12-29") })] }))).toBe("3 lỗi hôm nay, đều vì Jira lỗi từ 22:10 hôm qua");
  });
  it("app, thao tác, không ai quá nửa", () => {
    const of = (a: number, b: number) => overview({ total: a + b, sources: [source({ source: "app", today: a }), source({ source: "input", today: b })] });
    expect(headlineText(of(3, 1))).toBe("4 lỗi hôm nay, phần lớn là lỗi của app");
    expect(headlineText(of(1, 3))).toBe("4 lỗi hôm nay, phần lớn là thao tác bị từ chối");
    expect(headlineText(of(2, 2))).toBe("4 lỗi hôm nay, không nguồn nào chiếm quá nửa");
  });
  it("so theo lỗi có người gặp; toàn việc nền thì nói vậy", () => {
    const github = source({ source: "github", today: 96, unattributed: 96, people: [] });
    const ai = source({ source: "ai", today: 2 });
    const input = source({ source: "input", today: 1 });
    expect(headlineText(overview({ total: 99, sources: [github, ai, input], outages: [] }))).toBe("99 lỗi hôm nay, lỗi có người gặp phần lớn vì AI");
    expect(headlineText(overview({ total: 96, sources: [github] }))).toBe("96 lỗi hôm nay, đều là việc app tự chạy");
  });
});

describe("câu có nên nhắn ai", () => {
  const ai = source({ source: "ai", people: [who("chi", 4)] });
  const aiOutage = outage({ service: "ai", codes: [{ code: "ai_failed:key_rejected", count: 2 }] });
  it("số người như ở nút báo: trừ chính admin và tài khoản khoá", () => {
    const jira = source({ people: [who("an", 2), who("admin", 9), who("khoa", 8, true)] });
    expect(adviceText(overview({ sources: [jira] }), "admin")).toBe("Nên báo 1 người đang bị Jira ảnh hưởng.");
    expect(recipientsOf(jira.people, "admin")).toEqual([{ userId: 2, username: "an" }]);
  });
  it("nhiều hệ cùng đang lỗi, rồi key AI chung", () => {
    expect(adviceText(overview({ sources: [source(), ai], outages: [outage(), aiOutage] }), "admin")).toBe("Nên báo những người đang bị Jira và AI ảnh hưởng. Cần kiểm tra key AI chung.");
  });
  it("tài khoản GitHub chung, gh trên máy, key AI thiếu quyền: nhắc kiểm tra, kể cả toàn việc nền", () => {
    const background = (code: string, service: "github" | "ai" = "github") =>
      adviceText(overview({ sources: [source({ source: service, people: [], unattributed: 3 })], outages: [outage({ service, ongoing: false, people: [], directPeople: 0, unattributed: 3, codes: [{ code, count: 3 }] })] }), "admin");
    expect(background("github_failed:not_authenticated")).toBe("Cần kiểm tra tài khoản GitHub chung.");
    expect(background("github_failed:scope_missing")).toBe("Cần kiểm tra tài khoản GitHub chung.");
    expect(background("github_failed:gh_not_found")).toBe("Cần cài lại công cụ gh trên máy chạy app.");
    expect(background("ai_failed:access_denied", "ai")).toBe("Cần kiểm tra key AI chung.");
    expect(background("github_failed:timeout")).toBe("Chưa có ai cần nhắn ngay.");
  });
  it("key AI chung bị giới hạn nhịp: chỉ nhắc khi sự cố còn đang diễn ra", () => {
    const of = (ongoing: boolean) => {
      const data = overview({ sources: [source({ source: "ai", people: [], errors: [group({ code: "ai_failed:rate_limited" })] })], outages: [outage({ service: "ai", ongoing, directPeople: 0, codes: [{ code: "ai_failed:rate_limited", count: 3 }] })] });
      return [adviceText(data, "admin"), sourceLines(data.sources[0]!, data, "admin").slice(1).map((l) => l.text)];
    };
    expect(of(true)).toEqual(["Cần kiểm tra key AI chung.", ["Key AI chung bị giới hạn hoặc hết hạn mức: kiểm tra hạn mức."]]);
    expect(of(false)).toEqual(["Chưa có ai cần nhắn ngay.", []]);
  });
  it("sự cố đã qua, ít người tự gặp, hay không còn người nhận thì không bảo báo", () => {
    for (const o of [outage({ ongoing: false }), outage({ directPeople: 1 })]) expect(adviceText(overview({ outages: [o] }), "admin")).toBe("Chưa có ai cần nhắn ngay.");
    expect(adviceText(overview({ sources: [source({ people: [who("admin", 9)] })] }), "admin")).toBe("Chưa có ai cần nhắn ngay.");
  });
  it("hỏi thăm: tên tới 3 người, từ 4 người thì đếm; bỏ admin, người khoá, lỗi chung", () => {
    const rows = ["a", "b", "c", "d"].map((n, i) => repeated({ person: who(n, i + 1) }));
    const ask = (list: typeof rows) => adviceText(overview({ repeated: list, outages: [] }), "admin");
    expect(ask(rows.slice(0, 2))).toBe("Nên hỏi thăm a, b.");
    expect(ask([...rows, repeated({ person: who("a", 1), code: "lines_blocked" })])).toBe("Nên hỏi thăm 4 người gặp lỗi riêng.");
    expect(
      ask([
        repeated({ person: who("admin", 9) }),
        repeated({ person: who("khoa", 8, true) }),
        repeated({ othersToday: 1 }),
        repeated({ duringOutage: 1 }),
        repeated({ kind: "system" }),
      ]),
    ).toBe("Chưa có ai cần nhắn ngay.");
  });
});

describe("cột Có thể vì", () => {
  it("đủ các nhánh", () => {
    expect(reasonOf(repeated({ kind: "web" }))).toEqual({ main: "Lỗi của app", sub: "Không phải do người này." });
    expect(reasonOf(repeated({ count: 5, duringOutage: 5, outage: "jira" }))).toEqual({ main: "Jira lỗi cùng lúc", sub: "Trùng cả 5 lần." });
    expect(reasonOf(repeated({ count: 5, duringOutage: 4, outage: "jira" }))).toEqual({ main: "Jira lỗi cùng lúc", sub: "Trùng 4 trong 5 lần." });
    expect(reasonOf(repeated({ othersToday: 9 }))).toEqual({ main: "Nguyên nhân chung", sub: "9 người khác cũng gặp hôm nay." });
    expect(reasonOf(repeated({ count: 5, duringOutage: 2 }))).toEqual({ main: "Chưa rõ", sub: "Chỉ 2 trong 5 lần trùng lúc hệ ngoài lỗi." });
    expect(reasonOf(repeated())).toEqual({ main: "Vấn đề riêng", sub: "Hôm nay chưa ai khác gặp." });
  });
});

describe("cột Nên làm gì", () => {
  const lines = (s: ReturnType<typeof source>, over: Parameters<typeof overview>[0] = {}) => sourceLines(s, overview(over), "admin").map((l) => l.text);
  it("đang lỗi, đã qua, tối đa 3 đợt gần nhất", () => {
    expect(lines(source())).toEqual(["Đang lỗi từ 16:20, gần nhất lúc 17:11."]);
    const past = (h: string) => outage({ ongoing: false, from: at(`${h}:00`), to: at(`${h}:30`) });
    const four = lines(source(), { outages: ["14", "12", "10", "08"].map(past) });
    expect(four).toHaveLength(3);
    expect(four[0]).toBe("Lỗi từ 14:00 tới 14:30. Từ đó chưa ai gặp lại, nhưng app không biết chắc Jira đã chạy lại chưa.");
  });
  it("không thành sự cố: có người gặp, chỉ việc nền", () => {
    expect(lines(source(), { outages: [] })).toEqual(["Lẻ tẻ, chưa thành sự cố. Chưa cần báo ai."]);
    expect(lines(source({ today: 2, unattributed: 2, people: [] }), { outages: [] })).toEqual(["Chưa thành sự cố.", "Cả 2 lần là việc app tự chạy, không biết ai bị ảnh hưởng."]);
  });
  it("AI: key chung bị từ chối kèm chỗ thay key, AI chậm là câu khác; key riêng không tính", () => {
    const of = (code: string, kind: "external" | "input" = "external") => sourceLines(source({ source: "ai", today: 14, unattributed: 12, errors: [group({ code, kind })] }), overview({ outages: [] }), "admin");
    expect(of("ai_failed:key_rejected").map((l) => l.text)).toEqual([
      "Lẻ tẻ, chưa thành sự cố. Chưa cần báo ai.",
      "Key AI chung bị từ chối: thay key ở ",
      "12 lần là việc app tự chạy, không biết ai bị ảnh hưởng.",
    ]);
    expect(of("ai_failed:key_rejected")[1]).toMatchObject({ fixLink: true });
    expect(of("ai_failed:timeout").map((l) => l.text)).toContain("AI trả lời quá lâu, không phải do key.");
    expect(of("ai_failed:key_rejected", "input").map((l) => l.text)).not.toContain("Key AI chung bị từ chối: thay key ở ");
  });
  it("GitHub: thêm việc cần làm với tài khoản chung và gh; AI thiếu quyền dùng chung câu key", () => {
    const of = (name: "github" | "ai", code: string) => lines(source({ source: name, errors: [group({ code })] }), { outages: [] }).slice(1);
    expect(of("github", "github_failed:not_authenticated")).toEqual(["GitHub CLI trên máy chạy app chưa đăng nhập. Đăng nhập lại trên máy đó."]);
    expect(of("github", "github_failed:scope_missing")).toEqual(["Token của GitHub CLI trên máy chạy app thiếu quyền. Cấp lại quyền trên máy đó."]);
    expect(of("github", "github_failed:gh_not_found")).toEqual(["Máy chạy app chưa cài GitHub CLI. Cài, đăng nhập rồi khởi động lại app."]);
    expect(of("github", "github_failed:timeout")).toEqual([]);
    expect(of("ai", "ai_failed:access_denied")).toEqual(["Key AI chung bị từ chối: thay key ở "]);
  });
  it("thao tác bị từ chối: theo danh sách lặp lại", () => {
    const input = source({ source: "input" });
    const first = "Nhập chưa đúng, dữ liệu vừa đổi, hoặc token của họ hết hạn.";
    expect(lines(input, { repeated: [repeated()] })).toEqual([first, "Người cần hỏi thăm có ở danh sách trên."]);
    expect(lines(input, { repeated: [] })).toEqual([first, "Chưa cần làm gì, chưa ai gặp một lỗi từ 3 lần."]);
  });
  it("thao tác bị từ chối: danh sách lặp lại có người mà đầu trang không bảo hỏi thăm ai thì không thêm câu nào", () => {
    const input = source({ source: "input" });
    for (const row of [
      repeated({ kind: "web" }),
      repeated({ outage: "jira" }),
      repeated({ othersToday: 1 }),
      repeated({ duringOutage: 1 }),
      repeated({ person: who("admin", 9) }),
      repeated({ person: who("khoa", 8, true) }),
    ]) {
      const data = overview({ repeated: [row], outages: [] });
      expect(adviceText(data, "admin")).not.toContain("Nên hỏi thăm");
      expect(sourceLines(input, data, "admin").map((l) => l.text)).toEqual(["Nhập chưa đúng, dữ liệu vừa đổi, hoặc token của họ hết hạn."]);
    }
  });
  it("lỗi của app và hôm nay không có", () => {
    const first = "Cần người viết app sửa. Mở ra để chép rồi gửi họ.";
    expect(lines(source({ source: "app" }))).toEqual([first]);
    expect(lines(source({ source: "app", unattributed: 1 }))).toEqual([first, "1 lần là việc app tự chạy, không của ai."]);
    expect(lines(source({ today: 0 }))).toEqual(["Hôm nay không có."]);
  });
});

describe("một loại lỗi và nội dung chép (225 AC-11)", () => {
  const render = group({ tool: "todo", kind: "web", code: "render_failed", source: "a.js:1:2", count: 3, people: [who("a", 1), who("b", 2)], times: [at("08:14"), at("10:20")], lastAt: at("10:31") });
  const backup = group({ tool: "app", kind: "system", code: "backup_failed:busy", source: "backup", count: 1, people: [], times: [at("03:00")], lastAt: at("03:00") });
  it("dòng tóm tắt, câu chữ, giờ bắt đầu chỉ của lỗi app từ 2 lần", () => {
    expect(codeEntry(render, "app", toolName)).toMatchObject({ label: "Màn hình không hiện được", meta: "Todo, 3 lần, 2 người, gần nhất lúc 10:31", starts: "Bắt đầu lúc 08:14, 10:20" });
    expect(codeEntry(backup, "app", toolName)).toMatchObject({ meta: "Toàn app, 1 lần, việc app tự chạy, lúc 03:00", starts: null });
    expect(codeEntry(render, "jira", toolName).starts).toBeNull();
    expect(codeEntry(group({ code: "ma_la" }), "jira", toolName).label).toBeNull();
  });
  it("không có tên ai; mã lạ bỏ ngoặc; nói còn bao nhiêu loại không có", () => {
    const text = appCopyText("2026-12-30", source({ source: "app", errors: [render, { ...backup, code: "ma_la" }], moreErrors: 5 }), toolName);
    expect(text.split("\n")).toEqual([
      "Lỗi của Bridge Tools, ngày 30/12/2026",
      "1. render_failed (Màn hình không hiện được)",
      "   Tool: Todo (todo)",
      "   Chỗ: a.js:1:2",
      "   Số lần: 3, số người: 2",
      "   Lúc (giờ VN): 08:14, 10:20; lần cuối 10:31",
      "2. ma_la",
      "   Tool: Toàn app (app)",
      "   Chỗ: backup",
      "   Số lần: 1, việc app tự chạy",
      "   Lúc (giờ VN): 03:00",
      "Còn 5 loại lỗi khác không có trong danh sách này.",
    ]);
  });
});

describe("trang Lỗi khi đã báo, đã hỏi (234)", () => {
  const hit = (name: string, id: number, toldAt: string | null = at("17:00")) => ({ ...who(name, id), toldAt });
  const told = [{ messageId: 1, sentAt: at("17:00"), sentBy: "sep", recipients: 2 }];
  const jira = (...people: ReturnType<typeof hit>[]) => source({ people });
  const data = (...people: ReturnType<typeof hit>[]) => overview({ sources: [jira(...people)], outages: [outage({ told })] });

  it("báo một phần, rồi báo hết", () => {
    expect(adviceText(data(hit("an", 2), hit("binh", 3, null)), "admin")).toBe("Còn 1 người bị Jira ảnh hưởng chưa được báo.");
    expect(adviceText(data(hit("an", 2), hit("binh", 3)), "admin")).toBe("Không còn ai cần nhắn ngay.");
  });
  it("nhiều hệ: hệ đã báo hết không góp câu; có hệ báo một phần thì nói còn người", () => {
    const aiOutage = (people: ReturnType<typeof hit>[]) => outage({ service: "ai", people, told: [] });
    const two = (jiraPeople: ReturnType<typeof hit>[], aiPeople: ReturnType<typeof hit>[]) =>
      adviceText(overview({ sources: [jira(...jiraPeople), source({ source: "ai", people: aiPeople })], outages: [outage({ told }), aiOutage(aiPeople)] }), "admin");
    expect(two([hit("an", 2), hit("binh", 3, null)], [hit("chi", 4, null)])).toBe("Còn người bị Jira và AI ảnh hưởng chưa được báo.");
    expect(two([hit("an", 2)], [hit("chi", 4, null)])).toBe("Nên báo 1 người đang bị AI ảnh hưởng.");
  });
  it("hệ không có đợt nào hôm nay thì không có dòng đã báo", () => {
    const past = overview({ outages: [] });
    expect(sourceTold(past.sources[0]!, past, "admin")).toBeNull();
    expect(sourceTold(source({ source: "input" }), overview(), "admin")).toBeNull();
  });
  it("đã hỏi hết thì thôi nhắc và bỏ câu chỉ lên danh sách; còn một dòng chưa hỏi thì vẫn nêu", () => {
    const asked = repeated({ toldAt: at("10:05") });
    const other = repeated({ code: "jira_check_failed:unauthorized" });
    const of = (rows: ReturnType<typeof repeated>[]) => overview({ repeated: rows, outages: [], sources: [source({ source: "input" })] });
    expect(adviceText(of([asked]), "admin")).toBe("Không còn ai cần nhắn ngay.");
    expect(adviceText(of([asked, other]), "admin")).toBe("Nên hỏi thăm nam.");
    expect(sourceLines(of([asked]).sources[0]!, of([asked]), "admin").map((l) => l.text).join(" ")).not.toContain("Người cần hỏi thăm");
  });
});

describe('"Không còn ai cần nhắn ngay." chỉ khi không hệ nào báo dở (234)', () => {
  const hit = (name: string, id: number, toldAt: string | null) => ({ ...who(name, id), toldAt });
  const told = [{ messageId: 1, sentAt: at("10:00"), sentBy: "sep", recipients: 1 }];
  const morning = (service: "jira" | "ai" = "jira") => outage({ service, ongoing: false, from: at("09:00"), to: at("09:30"), told });
  const partial = source({ people: [hit("an", 2, at("10:00")), hit("binh", 3, null)] });
  const full = source({ source: "ai", people: [hit("chi", 4, at("10:00"))] });

  it("đợt đã qua mới báo một phần thì giữ câu cũ, kể cả khi hệ khác đã báo hết hay đã hỏi", () => {
    expect(adviceText(overview({ sources: [partial], outages: [morning()] }), "admin")).toBe("Chưa có ai cần nhắn ngay.");
    expect(adviceText(overview({ sources: [partial, full], outages: [morning(), morning("ai")], repeated: [repeated({ toldAt: at("10:00") })] }), "admin")).toBe("Chưa có ai cần nhắn ngay.");
  });
  it("hệ chưa báo ai không chặn câu hết việc", () => {
    const untold = source({ people: [hit("binh", 3, null)] });
    expect(adviceText(overview({ sources: [untold, full], outages: [outage({ ongoing: false }), morning("ai")] }), "admin")).toBe("Không còn ai cần nhắn ngay.");
  });
  it("hai đợt mà tin nằm ở đợt cũ: vẫn lấy được người gửi", () => {
    const data = overview({ outages: [outage({ told: [] }), morning()], sources: [source({ people: [hit("an", 2, at("10:00"))] })] });
    expect(sourceTold(data.sources[0]!, data, "admin")?.line).toBe("sep đã báo 1 người lúc 10:00.");
  });
});
