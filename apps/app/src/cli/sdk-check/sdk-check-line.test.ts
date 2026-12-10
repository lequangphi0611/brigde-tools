import { describe, expect, it } from "vitest";
import { failLine, resultLine, statusLine } from "./sdk-check-line.ts";

describe("dòng output", () => {
  it("định dạng, danh sách, rỗng, null bị bỏ", () => {
    expect(statusLine("models", "OK", [["source", "gateway"], ["names", ["a", "b"]], ["x", []], ["skip", null], ["n", 3]])).toBe("sdk-check models OK source=gateway names=a,b x=none n=3");
    expect(resultLine([["g2", "pass"], ["decision", "continue"]])).toBe("sdk-check RESULT g2=pass decision=continue");
    expect(failLine("token_unset")).toBe("sdk-check FAIL token_unset");
  });
  it("lưới an toàn: ký tự lạ (khoảng trắng, ://, ký tự điều khiển) không lọt", () => {
    const s = statusLine("call", "FAIL", [["v", "a b\nc=d@e?f#g"]]);
    expect(s).toBe("sdk-check call FAIL v=a_b_c_d_e_f_g");
  });
});
