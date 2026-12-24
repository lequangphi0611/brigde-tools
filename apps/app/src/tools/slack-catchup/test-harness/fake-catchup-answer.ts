/**
 * Câu trả lời của AI giả cho app fake (176), dựng từ chính nội dung gửi đi nên luôn dẫn mã có thật: bước tóm cho mỗi thread một ý và phán
 * quyết đủ thread (channel không có thread thì một ý từ tin đầu); bước gộp cho mỗi ý một mục. Không gọi AI.
 */
export function fakeCatchupAnswer(content: string): unknown {
  const request = JSON.parse(content) as {
    readonly messages?: readonly { readonly code: string }[];
    readonly threadsToJudge?: readonly string[];
    readonly points?: readonly { readonly code: string; readonly group: string; readonly text: string }[];
  };
  if (request.points) return { items: request.points.map((p) => ({ group: p.group, text: `Memo: ${p.text}`, pointCodes: [p.code] })) };
  const threads = request.threadsToJudge ?? [];
  const cited = threads.length > 0 ? threads : (request.messages ?? []).slice(0, 1).map((m) => m.code);
  return {
    points: cited.map((code, i) => ({ group: i === 0 ? "waiting_on_me" : "fyi", text: `Ý giả từ tin ${code}`, messageCodes: [code] })),
    threads: threads.map((threadCode) => ({ threadCode, verdict: "has_points" })),
  };
}
