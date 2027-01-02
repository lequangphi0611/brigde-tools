import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

/**
 * Trần dung lượng web phải tải ở lần mở đầu tiên (kB gzip, 1 kB = 1000 byte), ADR-0074 "Bổ sung 199": JS của phần chung, JS của từng
 * tool (phần chung cộng phần tải sau của tool), và một file CSS cho cả app.
 * Vượt trần → tách phần nặng ra tải sau, hoặc nâng trần trong PR kèm lý do.
 */
export interface BundleBudget {
  readonly shared: number;
  readonly tools: Readonly<Record<string, number>>;
  readonly css: number;
}

// 205: worklog-assistant 280 -> 295 (đo 291,4 sau khi phần chung thêm 2 kB báo lượt mở và trang hỏng, 220, 221) và css 34 -> 35 (đo 34,3): khối hẹn giờ tự log, dòng tự log ở bảng nháp.
// 206: worklog-assistant 295 -> 300 (đo 296,3): banner kết quả ở mọi trang, kết quả ở trang ngày, dòng chưa rõ và lúc app đang log ở bảng nháp.
// 207: worklog-assistant 300 -> 305 (đo 300,9): hộp hoàn tác lần tự log. Tách tải sau không giảm số đo vì phép đo cộng cả `import()` của tool.
export const FIRST_LOAD_BUDGET_KB: BundleBudget = {
  // admin 210 → 216 (223, 233): trang Nhắn tin (soạn, Đã gửi, thu hồi) thêm khoảng 10 kB, tải sau cùng khu Quản trị; đo 214,4 kB.
  // admin 216 → 208, thêm operations (224): trang Nhắn tin chuyển sang `app/operations`, khu Quản trị không tải nó nữa; đo 205,3 kB và 170,7 kB.
  // operations 173 → 179 (224): trang Mức sử dụng thêm khoảng 6 kB, tải sau cùng nhóm Vận hành; đo 176,3 kB.
  // operations 179 → 191 (225): hai trang Lỗi thêm khoảng 11 kB (bảng câu chữ mã lỗi, luật chọn câu, tin gợi ý, biểu đồ), tải sau cùng nhóm Vận hành; đo 176,6 → 188,0 kB.
  // css 34 → 35 (225): lưới giờ, dải sự cố và cột của trang Lỗi, đã dùng chung bảng và khối của trang Mức sử dụng; đo 33,9 → 34,2 kB.
  // Gộp PR #61 (201–207) với đợt 2 vận hành (223–225, 233), hai nhánh cùng tăng từ một gốc: shared 160 → 162 (đo 160,9), admin 208 → 210 (208,7),
  // identity 178 → 180 (179,2), operations 191 → 194 (192,8), css 35 → 37 (36,7).
  // operations 194 → 204 (226): trang Tốc độ thêm khoảng 10 kB (câu chữ, luật chọn câu, biểu đồ, bảng), tải sau cùng nhóm Vận hành; form ngưỡng, tải lỗi,
  // nút chép đã dùng chung với trang 224, 225. Đo 203,3 kB.
  // operations 204 → 211, css 37 → 38 (227): trang Cần xử lý thêm khoảng 6 kB (câu chữ và luật chọn câu của chín loại việc), tải sau cùng nhóm Vận hành;
  // phần chung chỉ thêm mục menu, icon và câu hỏi số ở menu (161,0 → 161,3 kB). Đo operations 209,8 kB, css 37,0 kB.
  // worklog-assistant 305 → 306 (227): phần chung thêm 0,3 kB nên đo đúng 305,0 kB, lệch vài chục byte giữa các máy là đỏ.
  // operations 211 → 213 (234): câu "đã báo", "đã hỏi", ô "Ghi là đã …" và luật chung ở ba trang Vận hành; phần chung chỉ thêm hàng ở đầu menu
  // (161,3 → 161,4 kB). Đo operations 212,5 kB.
  // operations 213 → 227, admin 210 → 215, identity 180 → 181 (228, 018). Operations: trang Dữ liệu cùng khối board đang tạm dừng, hộp gỡ board và hộp tạm dừng / quét
  // lại của translator. Admin: trang Project thêm nút, trạng thái và hộp tạm dừng quét (018). Đều tải sau cùng nhóm; phần chung chỉ thêm mục menu, icon và board,
  // issue trong báo lượt mở (161,4 → 161,9 kB, cả 018). Đo operations 226,5 kB, admin 214,1 kB, identity 180,2 kB. Tách hộp ra tải sau không giảm số đo vì
  // phép đo cộng cả `import()`.
  // operations 227 → 234 (230): khối "Tự dọn dữ liệu cũ" ở trang Dữ liệu, hộp xem trước và danh sách chia trang thêm khoảng 6,6 kB (phần lớn là câu
  // chữ của spec: sẽ mất gì, còn gì), tải sau cùng nhóm Vận hành; phần chung không đổi. Đo operations 233,4 kB. Tách hộp ra tải sau không giảm số đo
  // vì phép đo cộng cả `import()`.
  shared: 162,
  tools: { admin: 215, operations: 234, identity: 181, "slack-catchup": 216, todo: 206, translator: 337, "worklog-assistant": 306 },
  css: 38,
};

export type BundleSizes = BundleBudget;

/** Phần của `.vite/manifest.json` mà phép đo dùng. */
export type Manifest = Readonly<
  Record<string, { readonly file: string; readonly isEntry?: boolean; readonly isDynamicEntry?: boolean; readonly imports?: readonly string[]; readonly dynamicImports?: readonly string[] }>
>;

const PAGES_KEY = /(?:^|\/)(?:tools|app)\/([^/]+)\/pages\.ts$/;

/** File JS kéo theo từ một mục manifest: mọi tầng import tĩnh và `import()`, trừ `import()` trỏ tới `pages.ts` (ranh giới giữa các tool). */
function closure(manifest: Manifest, root: string): Set<string> {
  const seen = new Set<string>();
  const files = new Set<string>();
  const visit = (key: string): void => {
    const chunk = manifest[key];
    if (chunk === undefined || seen.has(key)) return;
    seen.add(key);
    if (chunk.file.endsWith(".js")) files.add(chunk.file);
    for (const next of chunk.imports ?? []) visit(next);
    for (const next of chunk.dynamicImports ?? []) if (!PAGES_KEY.test(next)) visit(next);
  };
  visit(root);
  return files;
}

const gzipBytes = (content: Buffer): number => gzipSync(content).length;

/** Đo bản build có manifest ở `distDir`. `sizeOf` là cỡ nén của một file (test thay bằng cỡ thật). */
export function measureDist(distDir: string, sizeOf: (content: Buffer) => number = gzipBytes): BundleSizes {
  const manifest = JSON.parse(readFileSync(join(distDir, ".vite", "manifest.json"), "utf8")) as Manifest;
  const kb = (files: Iterable<string>): number => [...files].reduce((sum, file) => sum + sizeOf(readFileSync(join(distDir, file))), 0) / 1000;
  const shared = closure(manifest, "index.html");
  const tools = Object.fromEntries(
    Object.keys(manifest).flatMap((key) => {
      const tool = PAGES_KEY.exec(key)?.[1];
      return tool === undefined ? [] : [[tool, kb(new Set([...shared, ...closure(manifest, key)]))]];
    }),
  );
  // Mọi file CSS của bản build, không chỉ file index.html gắn: CSS tải sau (nếu có ngày tách) cũng phải tính.
  const css = readdirSync(join(distDir, "assets")).filter((f) => f.endsWith(".css")).map((f) => `assets/${f}`);
  return { shared: kb(shared), tools, css: kb(css) };
}

/** Tên tool của mọi `tools/<x>/pages.ts` và `app/<x>/pages.ts` trong `web/src`. */
export function pagesTools(srcDir: string): string[] {
  return ["tools", "app"]
    .flatMap((root) => {
      const dir = join(srcDir, root);
      return existsSync(dir) ? readdirSync(dir).filter((name) => existsSync(join(dir, name, "pages.ts"))) : [];
    })
    .sort();
}

/**
 * Một dòng cho phần chung, mỗi tool một dòng, một dòng CSS. `ok: false` khi vượt trần, khi số bằng 0 (build đổi dạng thì không được
 * xanh rỗng), khi có `pages.ts` mà chưa có trần, hoặc có trần mà không còn `pages.ts`.
 */
export function bundleReport(sizes: BundleSizes, pages: readonly string[], budget: BundleBudget = FIRST_LOAD_BUDGET_KB): { ok: boolean; lines: string[] } {
  let ok = true;
  const fail = (line: string): string => {
    ok = false;
    return `[bundle] FAIL ${line}`;
  };
  const row = (label: string, size: number, limit: number): string => {
    const line = `${label}=${size.toFixed(1)}kB gzip, trần ${limit}kB`;
    return size === 0 || size > limit ? fail(line) : `[bundle] OK ${line}`;
  };
  const tools = [...new Set([...pages, ...Object.keys(budget.tools)])].sort();
  const lines = [
    row("js phần chung", sizes.shared, budget.shared),
    ...tools.map((tool) => {
      const limit = budget.tools[tool];
      const size = sizes.tools[tool] ?? 0;
      if (!pages.includes(tool)) return fail(`js ${tool}: có trần mà không có pages.ts`);
      if (limit === undefined) return fail(`js ${tool}=${size.toFixed(1)}kB gzip: chưa có trần`);
      return row(`js ${tool}`, size, limit);
    }),
    row("css", sizes.css, budget.css),
  ];
  return { ok, lines };
}
