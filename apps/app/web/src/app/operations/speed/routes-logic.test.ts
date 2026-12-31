import { describe, expect, it } from "vitest";
import { routesCopyText } from "./routes-logic.ts";
import { appDays, overview, route } from "./test-data.ts";

const names: Record<string, string> = { "worklog-assistant": "Worklog Assistant", todo: "Todo" };
const toolName = (id: string) => names[id] ?? id;

describe("nội dung chép để gửi người viết app", () => {
  it("app đứng, việc vượt và chưa vượt, còn mấy việc", () => {
    const data = overview({
      app: {
        over: false,
        days: appDays({ 6: { stalls: 4, longestStallMs: 6_200 } }),
        routes: [route(), route({ tool: "todo", route: "POST /api/todo/stickies", requests: 4_640, slow: 49, percent: 1.1, over: false, averageMs: 100, longestMs: 75_000 })],
        moreRoutes: 6,
      },
    });
    expect(routesCopyText(data, toolName)).toBe(
      [
        "Việc chậm của Bridge Tools, 7 ngày tới 30/12/2026, chậm là quá 2 giây",
        "App đứng hôm nay: 4 lượt đo 5 phút, lâu nhất 6,2 giây",
        "1. GET /api/worklog/month/:month",
        "   Tool: Worklog Assistant (worklog-assistant)",
        "   Chậm: 42 trong 380 lần (11,1%), vượt ngưỡng",
        "   Trung bình 1,4 giây, lâu nhất 8,2 giây",
        "2. POST /api/todo/stickies",
        "   Tool: Todo (todo)",
        "   Chậm: 49 trong 4.640 lần (1,1%)",
        "   Trung bình 0,1 giây, lâu nhất 1 phút 15 giây",
        "Còn 6 việc khác không có trong danh sách này.",
      ].join("\n"),
    );
  });

  it("app không đứng, không còn việc nào khác; tỷ lệ làm tròn bằng ngưỡng ghi hơn", () => {
    const data = overview({ app: { over: false, days: appDays(), routes: [route({ percent: 5 })], moreRoutes: 0 } });
    const text = routesCopyText(data, toolName);
    expect(text).not.toContain("App đứng");
    expect(text).not.toContain("Còn");
    expect(text).toContain("(hơn 5%), vượt ngưỡng");
  });
});
