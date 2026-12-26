import { describe, expect, it } from "vitest";
import { classifyShellError, exitCodeOf, isBackgrounded, safeEnvName, shellOwnError } from "./shell-error.ts";

const bash = (t: string) => classifyShellError(t, "bash");
const pwsh = (t: string) => classifyShellError(t, "powershell");

describe("classifyShellError (201 AC-3)", () => {
  it.each([
    ["/bin/bash: line 1: DATABASE_URL: unbound variable", "env_missing", "shell_unset", "DATABASE_URL"],
    ["error: Environment variable not found: DATABASE_URL.", "env_missing", "program_reported", "DATABASE_URL"],
    ["Error: Missing required environment variable: OPENAI_BASE", "env_missing", "program_reported", "OPENAI_BASE"],
    ["Error: the APP_PORT environment variable is required", "env_missing", "program_reported", "APP_PORT"],
    ["FileNotFoundError: [Errno 2] No such file or directory: 'x'", "path_not_found", null, null],
    ["jinja2.exceptions.TemplateNotFound: x.html", "unclassified", null, null],
    ["ReferenceError: MAX_RETRIES is not defined", "unclassified", null, null],
    ["NameError: name 'MAX_SIZE' is not defined", "unclassified", null, null],
    ["(node:1) Warning: Setting the NODE_TLS_REJECT_UNAUTHORIZED environment variable to '0'", "unclassified", null, null],
    ["apps/app typecheck: sh: 1: tsc: not found", "command_not_found", null, "tsc"],
    ["C:\\Program Files\\Git\\bin\\bash.exe: line 1: jq: command not found", "command_not_found", null, "jq"],
    ["  File \"a.py\", in os.environ\nKeyError: 'APP_PORT'", "env_missing", "program_reported", "APP_PORT"],
    ["/usr/bin/bash: line 1: pnpm: command not found", "command_not_found", null, "pnpm"],
    ["sh: 1: tsx: not found", "command_not_found", null, "tsx"],
    ["(eval):1: command not found: jq", "command_not_found", null, "jq"],
    ["./deploy.sh: line 12: jq: command not found", "command_not_found", null, "jq"],
    ["/usr/bin/bash: line 1: :NODE_ENV=x: command not found", "shell_syntax", "wrong_dialect", null],
    ["/usr/bin/bash: line 1: Get-ChildItem: command not found", "shell_syntax", "wrong_dialect", null],
    ["/bin/bash: eval: line 3: syntax error near unexpected token `('", "shell_syntax", "other", null],
    ["/bin/bash: -c: line 1: unexpected EOF while looking for matching `\"'", "shell_syntax", "quoting", null],
    ["/bin/bash: line 9: warning: here-document at line 1 delimited by end-of-file (wanted `EOF')", "shell_syntax", "heredoc", null],
    ["/usr/bin/env: ‘node’: No such file or directory", "command_not_found", null, "node"],
    ["/usr/bin/env: ‘bash\\r’: No such file or directory", "shell_syntax", "other", null],
    ["ModuleNotFoundError: No module named 'x'", "module_not_found", null, null],
    ["fatal: not a git repository (or any of the parent directories): .git", "wrong_directory", null, null],
    ["Error: listen EADDRINUSE: address already in use :::3000", "port_in_use", null, null],
    ["curl: (6) Could not resolve host: x", "network", null, null],
    ["failed to connect to the docker API at unix:///var/run/docker.sock; check if the path is correct", "network", null, null],
    ["Command timed out after 2m 0.0s", "timeout", null, null],
    ["/bin/bash: line 1: ./a.sh: Permission denied", "permission_denied", null, null],
    ["ls: cannot access 'x': No such file or directory", "path_not_found", null, null],
    ["something else", "unclassified", null, null],
  ])("bash: %s", (text, kind, detail, subject) => expect(bash(text)).toEqual({ kind, detail, subject }));

  it.each([
    ["export : The term 'export' is not recognized as a name of a cmdlet", "shell_syntax", "wrong_dialect", null],
    ["The term 'NODE_ENV=test' is not recognized as the name of a cmdlet", "shell_syntax", "wrong_dialect", null],
    ["The token '&&' is not a valid statement separator in this version.", "shell_syntax", "wrong_dialect", null],
    ["'pnpm' is not recognized as an internal or external command", "command_not_found", null, "pnpm"],
    ["用語 \n    + FullyQualifiedErrorId : CommandNotFoundException", "command_not_found", null, "other"],
    ["pnpm : 用語\n    + CategoryInfo          : ObjectNotFound: (pnpm:String) [], CommandNotFoundException", "command_not_found", null, "pnpm"],
    ["ParserError: \nLine |\n   1 |  foo(\n     |      ~\n     | Missing closing ')' in expression.", "shell_syntax", "quoting", null],
    ["ParserError: \nLine |\n     | Unexpected token", "shell_syntax", "other", null],
    ["     | The term 'pnpm' is not recognized as a name of a cmdlet", "command_not_found", null, "pnpm"],
    ["    + FullyQualifiedErrorId : TerminatorExpectedAtEndOfString", "shell_syntax", "quoting", null],
    ["    + CategoryInfo : ObjectNotFound: (C:\\x:String) [Get-Item], ItemNotFoundException", "path_not_found", null, null],
  ])("powershell: %s", (text, kind, detail, subject) => expect(pwsh(text)).toEqual({ kind, detail, subject }));

  it("tên chương trình lạ và tên biến giống bí mật thì giữ lại", () => {
    expect(bash("/bin/bash: line 1: BIMAT123: command not found").subject).toBe("other");
    expect(bash("/bin/bash: line 1: P4SSW0RD: unbound variable").subject).toBe("other");
    expect(["DATABASE_URL", "PATH", "HUNTER", "A1B2_C3D4E5", "AKIA_FAKE", "x_y", `A_${"B".repeat(60)}`].map(safeEnvName)).toEqual(["DATABASE_URL", "PATH", "other", "other", "other", "other", "other"]);
  });

  it("câu giống lỗi shell trong output của chương trình không phải lỗi của shell", () => {
    expect(shellOwnError("AssertionError: expected 'jq: command not found' to be ''", "bash")).toBeNull();
    expect(shellOwnError("jq: command not found", "bash")).toBeNull();
    for (const t of ["- /bin/bash: line 1: jq: command not found", " × x > 'pnpm' is not recognized as an internal or external command", "git push: 1: x: not found"]) expect(shellOwnError(t, "bash")).toBeNull();
    expect(bash("\n FAIL a.test.ts\nError: Command timed out after 5000 milliseconds").kind).toBe("unclassified");
    expect(bash("Error: JIRA_HOST is not set")).toEqual({ kind: "env_missing", detail: "program_reported", subject: "JIRA_HOST", weak: "absent" });
    expect(bash("JIRA_HOST is set").kind).toBe("unclassified");
    expect(shellOwnError("ok\n/bin/bash: line 1: jq: command not found\n", "bash")).toMatchObject({ kind: "command_not_found" });
  });

  it("câu lỗi ở cuối output dài vẫn thấy; output rất dài không làm chậm", () => {
    const started = performance.now();
    expect(bash(`${"x".repeat(5_000_000)}\nfatal: not a git repository`).kind).toBe("wrong_directory");
    expect(bash("bash: ".repeat(1_000_000)).kind).toBe("unclassified");
    for (const t of [" ", "|", " |", "\t\n", "a: ", "x : ", "'", "bash: line 1: ", "CategoryInfo : ", "env ", "A_", `${" ".repeat(80)}\n`]) {
      for (const tail of ["", "x", "is not recognized CommandNotFoundException"]) {
        classifyShellError(t.repeat(8_000) + tail, "powershell");
        classifyShellError(t.repeat(8_000) + tail, "bash");
      }
    }
    expect(performance.now() - started).toBeLessThan(3_000);
  });

  it("mã thoát và lệnh quá giờ chuyển sang chạy nền (AC-1)", () => {
    expect(exitCodeOf("Exit code 127\nx")).toEqual({ code: 127, rest: "\nx" });
    expect(exitCodeOf("The user doesn't want to proceed")).toBeNull();
    expect(isBackgrounded("Command did not complete within its 2m timeout and was moved to the background")).toBe(true);
  });
});
