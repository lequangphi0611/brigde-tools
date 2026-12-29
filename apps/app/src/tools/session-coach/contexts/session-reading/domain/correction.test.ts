import { expect, it } from "vitest";
import { correctionCues } from "./correction.ts";

it.each([
  "Không phải vậy, làm lại đi", "sai rồi", "ý tôi là đổi màu nút cơ", "sao lại xoá file đó", "sao ko chay test", "bạn quên cập nhật docs rồi", "ko phai the",
  "No, that's not what I asked for", "I told you to run lint first", "why did you delete it?", "違います、一覧の方です", "前にも言いましたが、先にテストです", "勝手に変更しないで",
])("nói Claude làm sai (212 AC-5): %s", (t) => expect(correctionCues(t)).toContain("wrong"));

it.each([
  "đừng commit khi test đỏ", "lần sau nhớ chạy lint trước", "luôn viết test trước khi sửa", "khong duoc push len main", "phải hỏi tôi trước khi merge", "từ giờ dùng tiếng Việt", "cấm sửa file này",
  "always run typecheck before committing", "don't touch the config", "必ずテストを実行してください", "今後はmainにpushしないでください",
])("dặn điều phải nhớ (212 AC-5): %s", (t) => expect(correctionCues(t)).toContain("reminder"));

it.each([
  "cảm ơn", "đúng rồi, làm tiếp đi", "dùng cách một nhé", "dừng ở đây nhé", "tạo PR giúp tôi", "giải thích đoạn này", "kết quả thế nào rồi", "chưa xong à", "looks good, continue", "No problem, go ahead", "テストを実行してください",
])("câu thường không bị đánh dấu: %s", (t) => expect(correctionCues(t)).toEqual([]));
