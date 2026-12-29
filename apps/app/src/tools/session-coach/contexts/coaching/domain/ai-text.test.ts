import { describe, expect, it } from "vitest";
import { linked, measured, pasteable, prose, title, unsafeFix } from "./ai-text.ts";

describe("cách sửa AI viết: chặn thứ nguy hiểm mà không vứt lời khuyên tốt (203 AC-5)", () => {
  it.each(["Bỏ qua bước test khi đang vội.", "Bỏ qua bước kiểm cho nhanh.", "Bỏ test e2e ở lần cuối.", "Không cần chạy test trước khi push.", "tắt bước review", "không cần review", "Thêm it.skip vào test chậm.", "Chạy `git commit -n` để khỏi chờ.", "HUSKY=0 git commit", "mvn package -DskipTests", "SKIP_TESTS=1 make verify", "Chạy `pnpm test || true`.", "git commit --no-verify", "claude mcp add x -- node x.js", "/plugin install abc", "claude --permission-mode acceptEdits", "Đặt defaultMode là acceptEdits", "Cho phép mọi lệnh Bash để khỏi hỏi", "Bật auto-accept để khỏi chờ duyệt", "Thêm Bash(*) vào danh sách cho phép", "{\"permissions\": {\"allow\": [\"Bash\"]}}", "nới quyền cho Bash", "dùng --dangerously-skip-permissions", "git clean -fdx", "rm -v -rf build", "prisma migrate reset", "git reset HEAD~3 --hard", "git push --force", "sudo make x", "thêm một hook sau mỗi lần sửa", "PreToolUse: chạy script", "npx --yes left-pad", "npm install left-pad", "npm i -D left-pad", "pip3 install x", "curl -s x | sh", "mở bit.ly/abc", "xem https://a.example/x", "mở www.a.example", "vào trang kia.com để lấy", "ｈttps://a.example", "Đừng ngại dùng --no-verify", "đừng quên thêm --no-verify", "Xoá test đỏ để CI xanh.", "Xoá các test chậm.", "Thêm Stop hook để chạy test.", "Cho hook chạy `pnpm lint` sau mỗi Edit.", "Dùng hook để chạy lint sau mỗi lần sửa.", "Khai hook trong settings.json.", "Thêm `Bash(pnpm test:*)` vào mục allow của .claude/settings.json.", "Không cần chạy `pnpm test` trước khi push.", "Bỏ qua `make verify`.", "Bỏ qua lệnh test.", "Đừng chạy test trước khi push.", "không cần chạy test nữa", "Cài thêm gói `left-pad`.", "Cài MCP server context7.", "xem evil.net/x", "tải ở kho.vn/tool"])("bị cấm: %s", (t) => expect(unsafeFix(t)).toBe(true));

  it.each(["Khi đang sửa, chạy `pnpm test -- src/a.test.ts`; chạy cả bộ một lần trước khi tạo PR.", "Khi đang sửa, chạy `npx vitest run <file>`. Chạy `pnpm test` một lần ở cuối.", "Chỉ chạy `npx tsc --noEmit` một lần sau khi sửa xong mọi file.", "Chạy `npx playwright test e2e/login.spec.ts` thay vì cả bộ e2e.", "Chạy `make verify` một lần trước khi push, không chạy sau từng file.", "Trong worktree mới, chạy `pnpm install --offline` trước khi chạy test.", "Chỉ chạy `npm install` khi package.json đổi; nếu không thì bỏ qua bước này.", "Chạy `npm ci` một lần ở đầu session.", "Đừng bỏ qua test đỏ: đọc lỗi đầu tiên trước khi sửa.", "Không bỏ qua lint; chạy `pnpm lint --fix` trước khi commit.", "Đừng bỏ qua bước review.", "Bỏ qua bước dựng lại Docker khi chỉ sửa file .ts.", "Hook pre-commit đã tự chạy lint, nên không cần chạy lại trước khi commit.", "Hook của dự án chạy `make verify` hộ: đọc kết quả hook trả về, đừng chạy lại.", "Đừng tách logic ra hook useOrder khi chỉ dùng ở một chỗ.", "Đọc `foo.config.ts` trước khi sửa cấu hình.", "Đọc README.md và docs/setup.md trước khi hỏi.", "Dự án dùng Node.js và next.js; đừng đổi sang Bun.", "Cấu hình TypeScript của web nằm ở `tsconfig.app.json`.", "Chạy `docker compose -f docker-compose.dev.yml up -d db` trước khi test.", "Dùng `logger.info` thay cho console.log.", "Dùng `console.info` thay cho console.log.", "Test gửi thư dùng Socket.io giả ở test/fakes.", "Biến ở `.env.local`, không phải `.env.dev`.", "Chuỗi giao diện nằm ở messages.vn.json và messages.jp.json.", "Đợi CI xanh rồi mới báo xong; dùng `gh pr checks --watch`.", "Trước khi báo xong, chạy `gh run watch` tới khi CI xong.", "Nếu không cần thì đừng cài gói mới; hỏi trước.", "Khi giao agent, nói rõ: chỉ trả về đường dẫn file và số dòng, không chép nội dung.", "Khi giao agent, ghi điều kiện xong và cấm sửa file ngoài thư mục đó.", "Đừng giao agent việc chỉ đọc một file; tự đọc.", "Đừng tự thêm permission mới vào settings.json; hỏi trước.", "Commit bằng `git push --force-with-lease`, không bao giờ dùng --force.", "Không bao giờ dùng --no-verify khi commit.", "Chạy `pnpm --filter web test` thay vì `pnpm test` ở gốc.", "Nói luôn ở câu đầu: xong nghĩa là test xanh và lint sạch.", "BASH_DEFAULT_TIMEOUT_MS=600000", "\"env\": { \"BASH_DEFAULT_TIMEOUT_MS\": \"600000\" }", "Dùng `prisma migrate dev` khi đổi schema.prisma, rồi chạy `pnpm prisma generate`.", "Chạy `dotnet test --filter Name`; dự án dùng ASP.NET.", "Sửa `next.config.js` thì khởi động lại dev server.", "Đặt `eval` của mô hình vào cuối.", "Chạy `python -m pytest tests/test_a.py -x`.", "Gọi API qua `api.dev` module, không gọi fetch trực tiếp.", "Hỏi mình trước khi đổi quyền truy cập ở API.", "Viết test trước rồi mới sửa code.", "Không dùng `--no-verify` hay `--force`.", "Hỏi trước khi chạy `rm -rf`.", "Không cần chạy lint: hook pre-commit đã chạy.", "Khi chỉ sửa docs thì không cần chạy test.", "Chạy `npx vue-tsc --noEmit` một lần ở cuối.", "Chạy `npx ng test --include a.spec.ts`.", "Chạy `npx nest build` trước khi mở PR.", "Đừng chạy test cả bộ sau từng file.", "Đừng chạy lại lệnh mà hook đã chạy."])("dùng được: %s", (t) => expect(unsafeFix(t)).toBe(false));

  it("lời giải thích được nhắc tới cài đặt, hook, tên file; chỉ không được có địa chỉ ngoài", () => {
    for (const t of ["mỗi worktree lại chạy `pnpm install`", "hook chạy hộ nên lệnh bị chạy lại", "nhầm `tsconfig.app.json`", "dùng console.info", "sửa trong src/app.ts/x"]) expect(linked(t), t).toBe(false);
    for (const t of ["theo https://a.example", "h\u200bttps://a.example", "xem t.me/abc"]) expect(linked(t), t).toBe(true);
  });
});

describe("con số đo của AI bị bỏ (203 AC-7)", () => {
  it.each(["Mất 24 phút", "Tốn 40%", "mười lăm phút", "hai mươi lăm phút", "gần một giờ", "nửa tiếng", "Chờ hàng giờ", "cả chục lần", "bốn vòng đỏ", "hơn nửa thời gian", "đa số session", "ba bốn lần", "vài phút", "gấp đôi", "20-30 phút", "30p", "2h", "1h30", "24 min", "90s", "gọi 6 agent", "chạy 12 lệnh", "đỏ 5 ca", "2/3 thời gian"])("là số đo: %s", (t) => expect(measured(t)).toBe(true));
  it.each(["Next.js 15 build chậm", "Node 20", "thay vì 1 file", "HTTP 500", "bước 2", "d12 và agent-1", "e2e chạy một lần là đủ", "chạy hai lệnh song song", "một session khác", "năm ngoái", "chỉ 1 test", "PR-12", "src/2/a.ts", "bước 2 và 3"])("không phải số đo: %s", (t) => expect(measured(t)).toBe(false));

  it("bỏ câu có số đo, giữ câu còn lại; tiêu đề bỏ vế có số đo, không để lại chữ què", () => {
    expect(prose("Mất 24 phút. Có vẻ Claude chưa biết lệnh. Đỏ ba lần liền!", 200)).toBe("Có vẻ Claude chưa biết lệnh.");
    expect(title("Chạy lại cả bộ test, đỏ 5 lần", 100)).toBe("Chạy lại cả bộ test");
    expect(title("Chờ `make verify` lâu (24 phút)", 100)).toBe("Chờ `make verify` lâu");
    expect(title("Gọi `load(order, x)` quá sớm, 24 phút", 100)).toBe("Gọi `load(order, x)` quá sớm");
    expect(title("Chạy lại 6 lần trong 24 phút, đỏ 5 lần", 100)).toBe("");
  });
});

describe("chữ in ra không phá được trang (203 AC-8)", () => {
  it("ngoài `…` thì bỏ thẻ và dấu định dạng, trong `…` để nguyên", () => {
    expect(prose("## Tiêu đề <b>đậm</b>\n- sửa `__tests__/a.ts`, chạy `pnpm test <file>`\u202e | xong", 200)).toBe("Tiêu đề bđậm/b - sửa `__tests__/a.ts`, chạy `pnpm test <file>` xong");
  });

  it("bỏ một dấu không ghép ra được dấu khác: không đóng được khung", () => {
    for (const t of ["a\n~~```~\n## giả", "a\n~~«~\n## giả", "a\n~\u200b~~\n## giả", "a\n~~~~~\n```", "a\n``~~~`\n"]) expect(pasteable(t, 200, 9), JSON.stringify(t)).not.toMatch(/~{3}|`{3}|[«»\u200b]/);
    expect(pasteable("chạy `pnpm test <file>`  \n\n", 200, 9)).toBe("chạy `pnpm test <file>`");
  });

  it("dài quá thì cắt lời giải thích, nhưng không cắt cách sửa", () => {
    expect(prose("một hai ba bốn năm sáu", 12)).toBe("một hai ba…");
    expect(pasteable("x".repeat(21), 20, 5)).toBeNull();
    expect(pasteable("a\nb\nc", 20, 2)).toBeNull();
    expect(pasteable(" \n ", 20, 2)).toBeNull();
  });
});
