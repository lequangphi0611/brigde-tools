import { describe, expect, it } from "vitest";
import { parseSessionReviewArgv as parse } from "./review-input.ts";

const prepare = { kind: "prepare", session: null, days: 30, maxMinutes: 15, dataDir: null };
describe("tham số của session-review (203 AC-10)", () => {
  it.each([
    [[], prepare],
    [["--"], prepare],
    [["--session", "0A1B2C3D"], { ...prepare, session: "0a1b2c3d" }],
    [["--session", "0a1b2c3d-0000-4000-8000-000000000000", "--days", "60", "--max-minutes", "5"], { ...prepare, session: "0a1b2c3d", days: 60, maxMinutes: 5 }],
    [["--send"], { kind: "send", code: null, newAi: false, dataDir: null }],
    [["--send", "0a1b2c3d", "--new-ai"], { kind: "send", code: "0a1b2c3d", newAi: true, dataDir: null }],
    [["--new-ai", "--send", "--data-dir", "/d"], { kind: "send", code: null, newAi: true, dataDir: "/d" }],
    [["--setup", "--days", "90"], { kind: "setup", days: 90 }],
    [["--delete"], { kind: "delete" }],
    [["-h"], { kind: "help" }],
  ])("%j", (argv, want) => expect(parse(argv)).toEqual(want));

  it.each([[["--x"]], [["--session"]], [["--session", "abc"]], [["--send", "zz"]], [["--send", "0a1b2c3d", "--days", "3"]], [["--new-ai"]], [["--setup", "--send"]], [["--days", "0"]], [["--days", "3", "--days", "4"]], [["--delete", "--send"]], [["--data-dir"]], [["0a1b2c3d"]]])("sai cách dùng: %j", (argv) => expect(parse(argv)).toEqual({ kind: "usage" }));
});
